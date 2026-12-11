"""
webhook.py — GitHub Webhook receiver for automatic PR review triggering
and interactive @codeshodhak PR comment replies.

Listens for 'pull_request', 'pull_request_review_comment', and 'issue_comment'
events, validates the HMAC-SHA256 signature, and dispatches async background tasks.
"""
import asyncio
import hashlib
import hmac
import logging
from datetime import datetime, timezone
from typing import Coroutine, Optional, Set

from fastapi import APIRouter, Request, HTTPException
from sqlalchemy import or_

from app.config import settings
from app.db.session import SessionLocal
from app.db.models import Repository, PullRequest, PRStatus

logger = logging.getLogger("webhook")

router = APIRouter(prefix="/api/webhooks", tags=["Webhooks"])

# Retain strong references to background tasks so GC cannot cancel them mid-flight
_background_tasks: Set[asyncio.Task] = set()


def _schedule_background_task(coro: Coroutine) -> asyncio.Task:
    task = asyncio.create_task(coro)
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return task


def verify_signature(payload_body: bytes, signature: str) -> bool:
    """Verify the GitHub webhook HMAC-SHA256 signature."""
    if not settings.GITHUB_WEBHOOK_SECRET:
        logger.warning("GITHUB_WEBHOOK_SECRET is not configured; rejecting webhook request")
        return False
    if not signature or not signature.startswith("sha256="):
        return False
    expected = hmac.new(
        settings.GITHUB_WEBHOOK_SECRET.encode("utf-8"),
        payload_body,
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(f"sha256={expected}", signature)


async def _run_review_pipeline(
    repo_full_name: str,
    pr_number: int,
    commit_sha: str,
    installation_id: Optional[str] = None,
    trigger_event: str = "MANUAL",
):
    """
    Background task: import and execute the LangGraph review graph.
    Wrapped in its own DB session since it runs outside the request lifecycle.
    """
    # Lazy import to avoid circular dependencies during startup
    from app.agent.graph import run_review

    db = SessionLocal()
    try:
        await run_review(
            db,
            repo_full_name,
            pr_number,
            commit_sha,
            installation_id=installation_id,
            trigger_event=trigger_event,
        )
    except Exception as e:
        logger.exception(f"Review pipeline failed for {repo_full_name}#{pr_number}: {e}")
        # Roll back any failed transaction before querying/updating PR status
        try:
            db.rollback()
            pr = db.query(PullRequest).join(Repository).filter(
                Repository.full_name == repo_full_name,
                PullRequest.pr_number == pr_number,
            ).first()
            if pr:
                pr.status = PRStatus.PENDING
                pr.updated_at = datetime.now(timezone.utc)
                db.commit()
        except Exception as cleanup_err:
            logger.error(f"Failed to revert PR status after pipeline error: {cleanup_err}")
            db.rollback()
    finally:
        db.close()


async def _run_pr_comment_handler(payload: dict, event_type: str):
    """Background task: dispatch interactive @codeshodhak PR comment handler."""
    from app.agent.graph import handle_pr_comment_webhook

    try:
        await handle_pr_comment_webhook(payload, event_type)
    except Exception as e:
        logger.exception(f"PR comment webhook handler failed ({event_type}): {e}")


@router.post("/github")
async def github_webhook(request: Request):
    """
    Receive GitHub webhook events.

    Validates the signature, handles pull_request lifecycle events and
    interactive @codeshodhak comment events, and dispatches async tasks.
    """
    # 1. Validate signature
    payload_body = await request.body()
    signature = request.headers.get("X-Hub-Signature-256", "")
    if not verify_signature(payload_body, signature):
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    # 2. Parse event header
    x_github_event = request.headers.get("X-GitHub-Event", "")
    if x_github_event == "ping":
        return {"status": "pong"}

    if x_github_event not in ("pull_request", "pull_request_review_comment", "issue_comment"):
        return {"status": "ignored", "reason": f"Event type '{x_github_event}' not handled"}

    try:
        payload = await request.json()
        if not isinstance(payload, dict):
            raise ValueError("Webhook payload must be a JSON object")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid JSON payload: {e}")

    action = payload.get("action", "")

    # 3. Interactive @codeshodhak PR Chat Events
    if x_github_event in ("pull_request_review_comment", "issue_comment"):
        if action != "created":
            return {"status": "ignored", "reason": f"Comment action '{action}' not handled"}

        # For issue_comment, ignore non-PR issues
        if x_github_event == "issue_comment" and not (payload.get("issue") or {}).get("pull_request"):
            return {"status": "ignored", "reason": "Issue comment is not on a pull request"}

        sender = payload.get("sender") or {}
        sender_type = str(sender.get("type") or "")
        sender_login = str(sender.get("login") or "").lower()
        comment = payload.get("comment") or {}
        comment_body = str(comment.get("body") or "")

        if (
            sender_type == "Bot"
            or "[bot]" in sender_login
            or "<!-- codeshodhak-reply -->" in comment_body
        ):
            return {"status": "ignored", "reason": "Bot or self comment ignored"}

        mentions_agent = "@codeshodhak" in comment_body.lower()
        is_review_reply = (
            x_github_event == "pull_request_review_comment"
            and bool(comment.get("in_reply_to_id"))
        )
        if not (mentions_agent or is_review_reply):
            return {"status": "ignored", "reason": "Comment did not target @codeshodhak"}

        _schedule_background_task(_run_pr_comment_handler(payload, x_github_event))
        return {
            "status": "comment_triggered",
            "event": x_github_event,
        }

    # 4. Handle pull_request events
    try:
        pr_data = payload["pull_request"]
        repo_data = payload["repository"]
        repo_full_name = repo_data["full_name"]
        github_repo_id = repo_data["id"]
        pr_number = pr_data["number"]
    except (KeyError, TypeError) as e:
        raise HTTPException(status_code=400, detail=f"Missing required PR payload field: {e}")

    # Handle PR closed/merged events to keep DB in sync
    if action == "closed":
        db = SessionLocal()
        try:
            repo = db.query(Repository).filter(
                or_(
                    Repository.github_repo_id == github_repo_id,
                    Repository.full_name == repo_full_name,
                )
            ).first()
            if repo:
                pr = db.query(PullRequest).filter(
                    PullRequest.repo_id == repo.id,
                    PullRequest.pr_number == pr_number,
                ).first()
                if pr:
                    if pr_data.get("merged"):
                        pr.status = PRStatus.MERGED
                        logger.info(f"PR {repo_full_name}#{pr_number} merged on GitHub — DB updated")
                    else:
                        pr.status = PRStatus.CLOSED
                        logger.info(f"PR {repo_full_name}#{pr_number} closed on GitHub — DB updated")
                    pr.updated_at = datetime.now(timezone.utc)
                    db.commit()
        finally:
            db.close()
        return {"status": "updated", "action": "closed"}

    if action not in ("opened", "synchronize", "reopened"):
        return {"status": "ignored", "reason": f"Action '{action}' not handled"}

    try:
        commit_sha = pr_data["head"]["sha"]
        pr_title = pr_data["title"]
        pr_author = pr_data["user"]["login"]
        pr_author_avatar = pr_data["user"].get("avatar_url", "")
        source_branch = pr_data["head"]["ref"]
        target_branch = pr_data["base"]["ref"]
        html_url = pr_data.get("html_url") or f"https://github.com/{repo_full_name}/pull/{pr_number}"
    except (KeyError, TypeError) as e:
        raise HTTPException(status_code=400, detail=f"Malformed PR metadata in payload: {e}")

    # 5. Multi-tenant Check & Tenant Resolution
    tenant_id = None
    installation = payload.get("installation") or {}
    installation_id = str(installation["id"]) if installation.get("id") else None

    if settings.GITHUB_APP_ID:
        from app.db.models import ConnectedRepository, GitHubInstallation

        db = SessionLocal()
        try:
            if installation_id:
                inst = db.query(GitHubInstallation).filter(
                    GitHubInstallation.installation_id == installation_id
                ).first()
                if inst and inst.tenant_id:
                    tenant_id = inst.tenant_id

            connected_repo = db.query(ConnectedRepository).filter(
                ConnectedRepository.github_repo_id == github_repo_id,
                ConnectedRepository.is_active == True,
            ).first()
            if not connected_repo:
                logger.info(
                    f"Ignoring PR event for unconnected/inactive repo: {repo_full_name} (ID: {github_repo_id})"
                )
                return {"status": "ignored", "reason": "Repository is not onboarded or inactive"}

            # Prioritize inst.tenant_id, then connected_repo.tenant_id
            if not tenant_id and connected_repo.tenant_id:
                tenant_id = connected_repo.tenant_id
        finally:
            db.close()

    # 6. Upsert repo and PR in database
    db = SessionLocal()
    try:
        repo = db.query(Repository).filter(
            or_(
                Repository.github_repo_id == github_repo_id,
                Repository.full_name == repo_full_name,
            )
        ).first()

        # Only fall back to existing repo.tenant_id if inst/connected_repo didn't resolve one
        if not tenant_id and repo and repo.tenant_id:
            tenant_id = repo.tenant_id

        # If we still don't have a tenant, default to default-org
        if not tenant_id:
            from app.db.models import Tenant
            t = db.query(Tenant).filter(Tenant.slug == "default-org").first()
            if t:
                tenant_id = t.id

        # Upsert repository (handling renames safely)
        if not repo:
            repo = Repository(
                github_repo_id=github_repo_id,
                full_name=repo_full_name,
                default_branch=repo_data.get("default_branch", "main"),
                tenant_id=tenant_id,
            )
            db.add(repo)
            db.commit()
            db.refresh(repo)
        else:
            if repo.github_repo_id != github_repo_id:
                repo.github_repo_id = github_repo_id
            if repo.full_name != repo_full_name:
                repo.full_name = repo_full_name
            if tenant_id and repo.tenant_id != tenant_id:
                repo.tenant_id = tenant_id
            db.commit()

        # Upsert pull request
        pr = db.query(PullRequest).filter(
            PullRequest.repo_id == repo.id,
            PullRequest.pr_number == pr_number,
        ).first()
        if pr:
            pr.title = pr_title
            pr.status = PRStatus.REVIEWING
            pr.tenant_id = tenant_id
            pr.html_url = html_url
            pr.source_branch = source_branch
            pr.target_branch = target_branch
            pr.updated_at = datetime.now(timezone.utc)
        else:
            pr = PullRequest(
                repo_id=repo.id,
                pr_number=pr_number,
                title=pr_title,
                author=pr_author,
                author_avatar=pr_author_avatar,
                source_branch=source_branch,
                target_branch=target_branch,
                html_url=html_url,
                status=PRStatus.REVIEWING,
                tenant_id=tenant_id,
            )
            db.add(pr)

        db.commit()
    finally:
        db.close()

    # 7. Fire-and-forget the review pipeline with strong task reference
    trigger_event = "PR_OPENED" if action in ("opened", "reopened") else "PR_UPDATED"
    _schedule_background_task(
        _run_review_pipeline(
            repo_full_name,
            pr_number,
            commit_sha,
            installation_id=installation_id,
            trigger_event=trigger_event,
        )
    )

    logger.info(
        f"Review triggered for {repo_full_name}#{pr_number} @ {commit_sha[:7]} "
        f"(Installation: {installation_id}, Tenant: {tenant_id})"
    )
    return {
        "status": "review_triggered",
        "repo": repo_full_name,
        "pr": pr_number,
        "commit": commit_sha,
        "installation_id": installation_id,
    }
