"""
dashboard_prs.py — Dashboard PR stats, listing, detail, merge, chat, commit-fix, reanalyze, and history routes.
"""
import asyncio
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from app.auth import get_current_tenant_id, get_current_user
from app.config import settings
from app.db.models import (
    AnalysisRun,
    FindingComment,
    PRStatus,
    PullRequest,
    Repository,
    ReviewFinding,
    User,
)
from app.db.session import get_db
from app.routes.dashboard_shared import (
    ChatRequest,
    CommitFixRequest,
    _call_with_accepted_kwargs,
    _compute_runs_cost_totals,
    _get_repo_github_client,
    _get_tenant_pr,
    _normalize_chunk_content,
    _safe_exc_str,
    _safe_json_loads,
    _serialize_enum_value,
    _serialize_run_cost,
    _tenant_match,
    get_allowed_repo_ids,
    serialize_review_finding,
)

logger = logging.getLogger("dashboard")

router = APIRouter()


# ── GET /stats ──────────────────────────────────────────────────────────────

@router.get("/stats")
async def get_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Return aggregated dashboard statistics scoped to the active tenant."""
    allowed_repo_ids = get_allowed_repo_ids(db, current_user, tenant_id)
    if not allowed_repo_ids:
        return {
            "total_prs": 0,
            "approved": 0,
            "changes_requested": 0,
            "pending": 0,
            "merged": 0,
            "avg_risk_score": 0.0,
            "total_findings": 0,
            "category_breakdown": {},
            "severity_breakdown": {},
            "recent_activity": [],
            "quality_gate_pass_rate": 100.0,
            "open_issues": 0,
            "resolved_issues": 0,
            "false_positives": 0,
            "wont_fix": 0,
            "total_llm_cost_usd": 0.0,
            "avg_cost_per_pr_usd": 0.0,
            "total_tokens_used": 0,
        }

    # 1. PR status counts in a single GROUP BY query
    pr_status_rows = (
        db.query(PullRequest.status, func.count(PullRequest.id))
        .filter(PullRequest.repo_id.in_(allowed_repo_ids))
        .group_by(PullRequest.status)
        .all()
    )
    pr_status_map = {_serialize_enum_value(s, "PENDING"): c for s, c in pr_status_rows}
    total_prs = sum(pr_status_map.values())
    approved = pr_status_map.get(PRStatus.APPROVED.value, 0)
    changes_requested = pr_status_map.get(PRStatus.CHANGES_REQUESTED.value, 0)
    pending = pr_status_map.get(PRStatus.PENDING.value, 0) + pr_status_map.get(PRStatus.REVIEWING.value, 0)
    merged = pr_status_map.get(PRStatus.MERGED.value, 0)

    # 2. Average risk score across tenant runs
    avg_risk = (
        db.query(func.avg(AnalysisRun.risk_score))
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(PullRequest.repo_id.in_(allowed_repo_ids))
        .scalar()
        or 0.0
    )

    # 3. Category breakdown in 1 GROUP BY query
    cat_rows = (
        db.query(ReviewFinding.category, func.count(ReviewFinding.id))
        .join(AnalysisRun, ReviewFinding.run_id == AnalysisRun.id)
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(PullRequest.repo_id.in_(allowed_repo_ids))
        .group_by(ReviewFinding.category)
        .all()
    )
    category_counts = {
        _serialize_enum_value(cat, "INFO"): count
        for cat, count in cat_rows
        if count > 0
    }
    total_findings = sum(category_counts.values())

    # 4. Severity breakdown in 1 GROUP BY query
    sev_rows = (
        db.query(ReviewFinding.severity, func.count(ReviewFinding.id))
        .join(AnalysisRun, ReviewFinding.run_id == AnalysisRun.id)
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(PullRequest.repo_id.in_(allowed_repo_ids))
        .group_by(ReviewFinding.severity)
        .all()
    )
    severity_counts = {
        _serialize_enum_value(sev, "INFO"): count
        for sev, count in sev_rows
        if count > 0
    }

    # 5. Recent activity (last 10 analysis runs)
    recent_runs = (
        db.query(AnalysisRun)
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(PullRequest.repo_id.in_(allowed_repo_ids))
        .order_by(AnalysisRun.started_at.desc())
        .limit(10)
        .all()
    )
    activity = [
        {
            "id": run.id,
            "risk_score": run.risk_score,
            "issues_found": run.issues_found,
            "files_analyzed": run.files_analyzed,
            "date": run.started_at.isoformat() if run.started_at else None,
            "quality_gate_status": run.quality_gate_status or "PASSED",
            "reliability_rating": run.reliability_rating or "A",
            "security_rating": run.security_rating or "A",
            "maintainability_rating": run.maintainability_rating or "A",
        }
        for run in recent_runs
    ]

    # 6. Latest run per PR via single subquery (no N+1)
    latest_run_ids_subq = (
        db.query(func.max(AnalysisRun.id).label("max_id"))
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(PullRequest.repo_id.in_(allowed_repo_ids))
        .group_by(AnalysisRun.pr_id)
        .subquery()
    )
    latest_runs = (
        db.query(AnalysisRun)
        .filter(AnalysisRun.id.in_(db.query(latest_run_ids_subq.c.max_id)))
        .all()
    )

    if not latest_runs:
        gate_pass_rate = 100.0
    else:
        gate_passed = sum(1 for r in latest_runs if (r.quality_gate_status or "PASSED") == "PASSED")
        gate_pass_rate = round((gate_passed / len(latest_runs)) * 100, 1)

    # 7. Issue status breakdown (explicitly handling NULL status safely)
    open_count = (
        db.query(func.count(ReviewFinding.id))
        .join(AnalysisRun, ReviewFinding.run_id == AnalysisRun.id)
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(
            PullRequest.repo_id.in_(allowed_repo_ids),
            or_(
                ReviewFinding.status.in_(["OPEN", "CONFIRMED"]),
                ReviewFinding.status.is_(None),
            ),
        )
        .scalar()
        or 0
    )
    status_rows = (
        db.query(ReviewFinding.status, func.count(ReviewFinding.id))
        .join(AnalysisRun, ReviewFinding.run_id == AnalysisRun.id)
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(
            PullRequest.repo_id.in_(allowed_repo_ids),
            ReviewFinding.status.in_(["RESOLVED", "FALSE_POSITIVE", "WONT_FIX"]),
        )
        .group_by(ReviewFinding.status)
        .all()
    )
    status_map = {s: c for s, c in status_rows}

    cost_totals = _compute_runs_cost_totals(db, allowed_repo_ids)
    total_llm_cost = cost_totals["total_llm_cost_usd"]
    avg_cost_per_pr = round(total_llm_cost / total_prs, 6) if total_prs > 0 else 0.0

    return {
        "total_prs": total_prs,
        "approved": approved,
        "changes_requested": changes_requested,
        "pending": pending,
        "merged": merged,
        "avg_risk_score": round(float(avg_risk), 1),
        "total_findings": total_findings,
        "category_breakdown": category_counts,
        "severity_breakdown": severity_counts,
        "recent_activity": activity,
        "quality_gate_pass_rate": gate_pass_rate,
        "open_issues": open_count,
        "resolved_issues": status_map.get("RESOLVED", 0),
        "false_positives": status_map.get("FALSE_POSITIVE", 0),
        "wont_fix": status_map.get("WONT_FIX", 0),
        "total_llm_cost_usd": total_llm_cost,
        "avg_cost_per_pr_usd": avg_cost_per_pr,
        "total_tokens_used": cost_totals["total_tokens_used"],
    }


# ── GET /prs ────────────────────────────────────────────────────────────────

@router.get("/prs")
async def list_prs(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """List all tracked pull requests with their latest analysis (batched, no N+1)."""
    allowed_repo_ids = get_allowed_repo_ids(db, current_user, tenant_id)
    if not allowed_repo_ids:
        return {"pull_requests": []}

    prs = (
        db.query(PullRequest)
        .options(joinedload(PullRequest.repository))
        .filter(PullRequest.repo_id.in_(allowed_repo_ids))
        .order_by(PullRequest.updated_at.desc())
        .all()
    )
    if not prs:
        return {"pull_requests": []}

    pr_ids = [pr.id for pr in prs]
    latest_run_subq = (
        db.query(func.max(AnalysisRun.id).label("max_id"))
        .filter(AnalysisRun.pr_id.in_(pr_ids))
        .group_by(AnalysisRun.pr_id)
        .subquery()
    )
    latest_runs = (
        db.query(AnalysisRun)
        .filter(AnalysisRun.id.in_(db.query(latest_run_subq.c.max_id)))
        .all()
    )
    latest_run_by_pr = {r.pr_id: r for r in latest_runs}
    pr_cost_map = _compute_runs_cost_totals(db, allowed_repo_ids)["pr_totals"]

    results = []
    for pr in prs:
        repo = pr.repository
        latest_run = latest_run_by_pr.get(pr.id)
        latest_cost = _serialize_run_cost(latest_run) if latest_run else {
            "prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0,
            "estimated_cost_usd": 0.0, "cost_is_estimated": False,
        }
        cum_cost = pr_cost_map.get(pr.id, {
            "cost_usd": 0.0, "total_tokens": 0, "prompt_tokens": 0,
            "completion_tokens": 0, "run_count": 0, "is_estimated": False,
        })
        repo_name = repo.full_name if repo else "unknown"
        results.append({
            "id": pr.id,
            "pr_number": pr.pr_number,
            "title": pr.title,
            "author": pr.author,
            "author_avatar": pr.author_avatar,
            "repo_name": repo_name,
            "repo_id": pr.repo_id,
            "source_branch": pr.source_branch,
            "target_branch": pr.target_branch,
            "status": _serialize_enum_value(pr.status, "PENDING"),
            "html_url": pr.html_url or f"https://github.com/{repo_name}/pull/{pr.pr_number}",
            "risk_score": latest_run.risk_score if latest_run else None,
            "issues_found": latest_run.issues_found if latest_run else None,
            "files_analyzed": latest_run.files_analyzed if latest_run else None,
            "reliability_rating": latest_run.reliability_rating if latest_run else "A",
            "security_rating": latest_run.security_rating if latest_run else "A",
            "maintainability_rating": latest_run.maintainability_rating if latest_run else "A",
            "total_debt_minutes": latest_run.total_debt_minutes if latest_run else 0,
            "quality_gate_status": (latest_run.quality_gate_status or "PASSED") if latest_run else "PASSED",
            "latest_run_cost_usd": latest_cost["estimated_cost_usd"],
            "total_cost_usd": cum_cost["cost_usd"],
            "total_tokens": cum_cost["total_tokens"],
            "prompt_tokens": cum_cost["prompt_tokens"],
            "completion_tokens": cum_cost["completion_tokens"],
            "run_count": cum_cost["run_count"],
            "executed_model": (latest_run.executed_model or "gemini-2.5-flash") if latest_run else None,
            "cost_is_estimated": cum_cost["is_estimated"],
            "created_at": pr.created_at.isoformat() if pr.created_at else None,
            "updated_at": pr.updated_at.isoformat() if pr.updated_at else None,
        })

    return {"pull_requests": results}


# ── GET /prs/{pr_id} ────────────────────────────────────────────────────────

@router.get("/prs/{pr_id}")
async def get_pr_detail(
    pr_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Get detailed PR information including all analysis runs, findings, and live diff."""
    pr = (
        db.query(PullRequest)
        .options(joinedload(PullRequest.repository))
        .join(Repository, PullRequest.repo_id == Repository.id)
        .filter(
            PullRequest.id == pr_id,
            _tenant_match(Repository.tenant_id, tenant_id),
        )
        .first()
    )
    if not pr:
        raise HTTPException(status_code=404, detail="Pull request not found")

    repo = pr.repository
    repo_name = repo.full_name if repo else "unknown"

    # Eager-load runs, findings, assignees, and comments (+ comment authors)
    runs = (
        db.query(AnalysisRun)
        .options(
            selectinload(AnalysisRun.findings).joinedload(ReviewFinding.assignee),
            selectinload(AnalysisRun.findings)
            .selectinload(ReviewFinding.comments)
            .joinedload(FindingComment.user),
        )
        .filter(AnalysisRun.pr_id == pr.id)
        .order_by(AnalysisRun.started_at.desc())
        .all()
    )

    severity_rank = {
        "CRITICAL": 0,
        "HIGH": 1,
        "MEDIUM": 2,
        "LOW": 3,
        "INFO": 4,
    }

    runs_data = []
    pr_total_cost = 0.0
    pr_total_tokens = 0
    pr_prompt_tokens = 0
    pr_completion_tokens = 0
    for run in runs:
        sorted_findings = sorted(
            run.findings or [],
            key=lambda f: severity_rank.get(_serialize_enum_value(f.severity, "INFO"), 5),
        )
        specialist_summary = _safe_json_loads(getattr(run, "specialist_summary_json", None), [])
        if not isinstance(specialist_summary, list):
            specialist_summary = []

        run_cost = _serialize_run_cost(run)
        pr_total_cost += run_cost["estimated_cost_usd"]
        pr_total_tokens += run_cost["total_tokens"]
        pr_prompt_tokens += run_cost["prompt_tokens"]
        pr_completion_tokens += run_cost["completion_tokens"]

        runs_data.append({
            "id": run.id,
            "commit_sha": run.commit_sha,
            "conclusion": _serialize_enum_value(run.conclusion, "PENDING"),
            "risk_score": run.risk_score,
            "summary": run.summary,
            "specialist_summary": specialist_summary,
            "files_analyzed": run.files_analyzed,
            "issues_found": run.issues_found,
            "started_at": run.started_at.isoformat() if run.started_at else None,
            "completed_at": run.completed_at.isoformat() if run.completed_at else None,
            "reliability_rating": run.reliability_rating or "A",
            "security_rating": run.security_rating or "A",
            "maintainability_rating": run.maintainability_rating or "A",
            "total_debt_minutes": run.total_debt_minutes or 0,
            "quality_gate_status": run.quality_gate_status or "PASSED",
            "quality_gate_details": run.quality_gate_details,
            "debt_ratio": run.debt_ratio or 0.0,
            "lines_analyzed": run.lines_analyzed or 0,
            "trigger_event": run.trigger_event or "PR_OPENED",
            "executed_model": run.executed_model or "gemini-2.5-flash",
            "execution_duration": run.execution_duration or 0.0,
            "prompt_tokens": run_cost["prompt_tokens"],
            "completion_tokens": run_cost["completion_tokens"],
            "total_tokens": run_cost["total_tokens"],
            "estimated_cost_usd": run_cost["estimated_cost_usd"],
            "cost_breakdown": run_cost["cost_breakdown"],
            "cost_is_estimated": run_cost["cost_is_estimated"],
            "findings": [serialize_review_finding(f) for f in sorted_findings],
        })

    # Fetch live diff from GitHub for display (non-fatal if offline/mock)
    diff_files = []
    if repo:
        try:
            user_gh, _ = _get_repo_github_client(db, repo, current_user)

            def _fetch_diff() -> List[Dict[str, Any]]:
                gh_repo = user_gh.get_repo(repo.full_name)
                gh_pr = gh_repo.get_pull(pr.pr_number)
                return [
                    {
                        "filename": f.filename,
                        "status": f.status,
                        "additions": f.additions,
                        "deletions": f.deletions,
                        "patch": f.patch or "",
                    }
                    for f in gh_pr.get_files()
                ]

            diff_files = await asyncio.to_thread(_fetch_diff)
        except Exception as e:
            logger.warning(f"Could not fetch live diff for {repo_name}#{pr.pr_number}: {_safe_exc_str(e)}")

    return {
        "id": pr.id,
        "repo_id": pr.repo_id,
        "pr_number": pr.pr_number,
        "title": pr.title,
        "author": pr.author,
        "author_avatar": pr.author_avatar,
        "repo_name": repo_name,
        "source_branch": pr.source_branch,
        "target_branch": pr.target_branch,
        "status": _serialize_enum_value(pr.status, "PENDING"),
        "html_url": pr.html_url or f"https://github.com/{repo_name}/pull/{pr.pr_number}",
        "created_at": pr.created_at.isoformat() if pr.created_at else None,
        "updated_at": pr.updated_at.isoformat() if pr.updated_at else None,
        "total_cost_usd": round(pr_total_cost, 6),
        "total_tokens": pr_total_tokens,
        "prompt_tokens": pr_prompt_tokens,
        "completion_tokens": pr_completion_tokens,
        "run_count": len(runs_data),
        "analysis_runs": runs_data,
        "diff_files": diff_files,
    }


# ── POST /prs/{pr_id}/merge ────────────────────────────────────────────────

@router.post("/prs/{pr_id}/merge")
async def merge_pr(
    pr_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Merge the pull request on GitHub."""
    pr = _get_tenant_pr(db, pr_id, tenant_id)
    if not pr:
        raise HTTPException(status_code=404, detail="Pull request not found")

    repo = db.query(Repository).filter(
        Repository.id == pr.repo_id,
        _tenant_match(Repository.tenant_id, tenant_id),
    ).first()
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")

    # Quality Gate enforcement — block merge if gate FAILED
    latest_run = (
        db.query(AnalysisRun)
        .filter(AnalysisRun.pr_id == pr.id)
        .order_by(AnalysisRun.started_at.desc())
        .first()
    )
    if latest_run and latest_run.quality_gate_status == "FAILED":
        raise HTTPException(
            status_code=403,
            detail="Cannot merge: Quality Gate FAILED. Fix critical issues first or mark them as Won't Fix / False Positive / Waived.",
        )

    try:
        user_gh, _ = _get_repo_github_client(db, repo, current_user)
        repo_full_name = repo.full_name
        pr_number = pr.pr_number
        pr_title = pr.title
        pr_source_branch = pr.source_branch
        repo_default_branch = repo.default_branch or "main"

        def _do_merge() -> Dict[str, Any]:
            gh_repo = user_gh.get_repo(repo_full_name)
            gh_pr = gh_repo.get_pull(pr_number)

            if gh_pr.merged:
                return {"status": "already_merged", "message": "This PR is already merged."}

            if gh_pr.mergeable is False:
                return {"status": "conflict", "detail": "PR has merge conflicts and cannot be merged automatically."}

            result = gh_pr.merge(
                merge_method="squash",
                commit_message=f"Merge PR #{pr_number}: {pr_title}\n\nMerged via AI Code Review Agent",
            )
            if not result.merged:
                return {
                    "status": "declined",
                    "detail": getattr(result, "message", None) or "GitHub declined to merge this pull request.",
                }

            # Delete source branch only if it is not the default branch and not from a fork
            default_branch = getattr(gh_repo, "default_branch", None) or repo_default_branch
            is_same_repo = (
                gh_pr.head is not None
                and gh_pr.head.repo is not None
                and gh_pr.head.repo.full_name == gh_repo.full_name
            )
            if pr_source_branch and pr_source_branch != default_branch and is_same_repo:
                try:
                    ref = gh_repo.get_git_ref(f"heads/{pr_source_branch}")
                    ref.delete()
                    logger.info(f"Deleted source branch: {pr_source_branch}")
                except Exception as branch_err:
                    logger.info(f"Could not delete source branch (may be protected or already deleted): {branch_err}")

            return {
                "status": "merged",
                "message": f"PR #{pr_number} merged successfully.",
                "sha": result.sha,
            }

        merge_outcome = await asyncio.to_thread(_do_merge)
        if merge_outcome["status"] == "already_merged":
            pr.status = PRStatus.MERGED
            db.commit()
            return merge_outcome
        if merge_outcome["status"] in ("conflict", "declined"):
            raise HTTPException(status_code=409, detail=merge_outcome["detail"])

        pr.status = PRStatus.MERGED
        pr.updated_at = datetime.now(timezone.utc)
        db.commit()
        return merge_outcome
    except HTTPException:
        raise
    except Exception as e:
        err_msg = _safe_exc_str(e)
        logger.error(f"GitHub merge failed: {err_msg}")
        raise HTTPException(status_code=502, detail=f"GitHub merge failed: {err_msg}")


# ── POST /prs/{pr_id}/chat ─────────────────────────────────────────────────

@router.post("/prs/{pr_id}/chat")
async def chat_about_pr(
    pr_id: int,
    req: ChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """
    Chat with the AI about a specific PR. Injects repository memory, walkthrough,
    findings, and conversation history, streaming plain text back token-by-token.
    """
    pr = _get_tenant_pr(db, pr_id, tenant_id)
    if not pr:
        raise HTTPException(status_code=404, detail="Pull request not found")

    latest_run = (
        db.query(AnalysisRun)
        .filter(AnalysisRun.pr_id == pr.id)
        .order_by(AnalysisRun.started_at.desc())
        .first()
    )

    findings = []
    findings_text = ""
    if latest_run:
        findings = db.query(ReviewFinding).filter(ReviewFinding.run_id == latest_run.id).all()
        for f in findings:
            sev = _serialize_enum_value(f.severity, "INFO")
            cat = _serialize_enum_value(f.category, "INFO")
            findings_text += (
                f"\n- [{sev}][{cat}] ({f.status or 'OPEN'}) {f.title} "
                f"in {f.file_path}:{f.line_number}\n  {f.description}\n"
            )

    # Query repository memory for architectural/convention context
    repo_memory_text = ""
    try:
        from app.agent.repo_memory import repo_memory_service
        mem_results = _call_with_accepted_kwargs(
            repo_memory_service.query_repo_context,
            repo_id=pr.repo_id,
            tenant_id=tenant_id,
            query=req.message,
            n_results=5,
        )
        if isinstance(mem_results, str):
            repo_memory_text = mem_results
        elif isinstance(mem_results, list):
            snippets = []
            for item in mem_results:
                if isinstance(item, str):
                    snippets.append(item)
                elif isinstance(item, dict):
                    snippets.append(item.get("content") or item.get("text") or str(item))
            repo_memory_text = "\n---\n".join(s for s in snippets if s)
    except Exception as e:
        logger.debug(f"Repo memory lookup skipped in PR chat: {e}")

    history_text = ""
    for msg in (req.history or [])[-10:]:
        role = str(msg.get("role", "user")).upper()
        content = str(msg.get("content", "")).strip()
        if content:
            history_text += f"\n{role}: {content}"

    pr_status_str = _serialize_enum_value(pr.status, "PENDING")
    context_prompt = f"""You are CodeShodhak, an expert AI code review assistant discussing a pull request.

## PR Context:
- Title: {pr.title}
- Author: {pr.author}
- Branch: {pr.source_branch} -> {pr.target_branch}
- Status: {pr_status_str}
- Risk Score: {latest_run.risk_score if latest_run else 'N/A'}
- Quality Gate: {latest_run.quality_gate_status if latest_run else 'N/A'}
- Ratings: Reliability={latest_run.reliability_rating if latest_run else 'N/A'}, Security={latest_run.security_rating if latest_run else 'N/A'}, Maintainability={latest_run.maintainability_rating if latest_run else 'N/A'}

## PR Walkthrough & Summary:
{latest_run.summary if (latest_run and latest_run.summary) else 'No analysis has been performed yet.'}

## Review Findings:
{findings_text if findings_text else 'No findings available.'}

## Repository Memory Context:
{repo_memory_text if repo_memory_text else 'No indexed repository memory available.'}

## Conversation History:
{history_text if history_text else 'None'}

## User Question:
{req.message}

Provide a clear, concrete, helpful response. If asked for code fixes, provide clean code examples.
"""

    async def generate_chunks():
        # Deterministic offline reply when using Google provider without an API key
        if settings.PROVIDER_TYPE == "google" and not settings.GOOGLE_API_KEY:
            offline_lines = [
                f"**Offline PR Assistant Summary for PR #{pr.pr_number}: {pr.title}**",
                f"- **Status:** {pr_status_str}",
                f"- **Risk Score:** {latest_run.risk_score if latest_run else 'N/A'} | **Quality Gate:** {latest_run.quality_gate_status if latest_run else 'N/A'}",
                f"- **Findings Count:** {len(findings)}",
            ]
            if findings:
                offline_lines.append("\n**Top Findings:**")
                for f in findings[:5]:
                    sev = _serialize_enum_value(f.severity, "INFO")
                    offline_lines.append(f"- `[{sev}]` **{f.title}** (`{f.file_path}:{f.line_number}`)")
            offline_lines.append(
                "\n*(Configure `GOOGLE_API_KEY` or an offline `PROVIDER_TYPE` such as `ollama` for live LLM streaming replies.)*"
            )
            yield "\n".join(offline_lines)
            return

        try:
            from app.agent.model_router import get_optimal_llm
            llm = get_optimal_llm(is_high_risk=False)
            async for chunk in llm.astream(context_prompt):
                text = _normalize_chunk_content(getattr(chunk, "content", chunk))
                if text:
                    yield text
        except Exception as e:
            logger.error(f"PR chat stream failed: {e}")
            yield f"Error generating response: {str(e)}"

    return StreamingResponse(generate_chunks(), media_type="text/plain")


# ── POST /prs/{pr_id}/commit-fix ────────────────────────────────────────────

@router.post("/prs/{pr_id}/commit-fix")
async def commit_fix(
    pr_id: int,
    req: CommitFixRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """
    Push a code fix directly to the PR branch on GitHub.
    """
    if not req.original_content or not req.original_content.strip():
        raise HTTPException(status_code=400, detail="original_content cannot be empty.")

    pr = _get_tenant_pr(db, pr_id, tenant_id)
    if not pr:
        raise HTTPException(status_code=404, detail="Pull request not found")

    repo_record = db.query(Repository).filter(
        Repository.id == pr.repo_id,
        _tenant_match(Repository.tenant_id, tenant_id),
    ).first()
    if not repo_record:
        raise HTTPException(status_code=404, detail="Repository not found")

    from app.agent.diff_utils import strip_code_fences

    cleaned_original = strip_code_fences(req.original_content)
    cleaned_fixed = strip_code_fences(req.fixed_content)
    if not cleaned_original.strip():
        raise HTTPException(status_code=400, detail="original_content cannot be empty after stripping code fences.")

    try:
        user_gh, _ = _get_repo_github_client(db, repo_record, current_user)
        repo_full_name = repo_record.full_name
        source_branch = pr.source_branch

        def _do_commit_fix() -> Dict[str, Any]:
            gh_repo = user_gh.get_repo(repo_full_name)
            file_content = gh_repo.get_contents(req.file_path, ref=source_branch)
            if isinstance(file_content, list):
                return {"error_status": 400, "detail": "Target path is a directory, not a file."}

            current_text = file_content.decoded_content.decode("utf-8")

            normalized_current = current_text.replace("\r\n", "\n")
            normalized_original = cleaned_original.replace("\r\n", "\n")
            normalized_fixed = cleaned_fixed.replace("\r\n", "\n")

            if normalized_original not in normalized_current:
                return {
                    "error_status": 400,
                    "detail": "Original code snippet not found in the target file on branch.",
                }

            new_normalized = normalized_current.replace(normalized_original, normalized_fixed, 1)
            new_text = new_normalized.replace("\n", "\r\n") if "\r\n" in current_text else new_normalized

            result = gh_repo.update_file(
                path=req.file_path,
                message=req.commit_message,
                content=new_text,
                sha=file_content.sha,
                branch=source_branch,
            )
            return {
                "status": "committed",
                "message": f"Fix committed to {source_branch}",
                "commit_sha": result["commit"].sha,
            }

        commit_outcome = await asyncio.to_thread(_do_commit_fix)
        if "error_status" in commit_outcome:
            raise HTTPException(status_code=commit_outcome["error_status"], detail=commit_outcome["detail"])
        return commit_outcome
    except HTTPException:
        raise
    except Exception as e:
        err_msg = _safe_exc_str(e)
        logger.error(f"Failed to commit fix on GitHub: {err_msg}")
        raise HTTPException(status_code=502, detail=f"GitHub commit failed: {err_msg}")


# ── POST /prs/{pr_id}/reanalyze ─────────────────────────────────────────────

@router.post("/prs/{pr_id}/reanalyze")
async def reanalyze_pr(
    pr_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """
    Manually trigger an on-demand re-review for a pull request.
    Falls back to latest AnalysisRun.commit_sha or 'HEAD' when GitHub is unreachable in offline/mock mode.
    """
    pr = _get_tenant_pr(db, pr_id, tenant_id)
    if not pr:
        raise HTTPException(status_code=404, detail="Pull request not found")

    repo = db.query(Repository).filter(
        Repository.id == pr.repo_id,
        _tenant_match(Repository.tenant_id, tenant_id),
    ).first()
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")

    latest_sha: Optional[str] = None
    installation_id: Optional[str] = None
    try:
        user_gh, installation_id = _get_repo_github_client(db, repo, current_user)
        repo_full_name = repo.full_name
        pr_number = pr.pr_number

        def _fetch_head_sha() -> str:
            gh_repo = user_gh.get_repo(repo_full_name)
            gh_pr = gh_repo.get_pull(pr_number)
            return gh_pr.head.sha

        latest_sha = await asyncio.to_thread(_fetch_head_sha)
    except Exception as e:
        logger.warning(f"GitHub fetch failed during reanalysis for {repo.full_name}#{pr.pr_number}: {_safe_exc_str(e)}")
        latest_run = (
            db.query(AnalysisRun)
            .filter(AnalysisRun.pr_id == pr.id)
            .order_by(AnalysisRun.started_at.desc())
            .first()
        )
        latest_sha = (latest_run.commit_sha if latest_run and latest_run.commit_sha else "HEAD")

    pr.status = PRStatus.REVIEWING
    pr.updated_at = datetime.now(timezone.utc)
    db.commit()

    from app.webhook import _run_review_pipeline, _schedule_background_task

    _schedule_background_task(
        _run_review_pipeline(
            repo.full_name,
            pr.pr_number,
            latest_sha,
            installation_id=installation_id,
            trigger_event="MANUAL",
        )
    )

    return {
        "status": "reanalysis_triggered",
        "message": "Re-analysis triggered successfully.",
        "commit_sha": latest_sha,
    }


# ── GET /prs/{pr_id}/history ──────────────────────────────────────────────

@router.get("/prs/{pr_id}/history")
async def get_pr_history(
    pr_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Return the latest 20 analysis runs in chronological order for trend charts."""
    pr = _get_tenant_pr(db, pr_id, tenant_id)
    if not pr:
        raise HTTPException(status_code=404, detail="Pull request not found")

    runs = (
        db.query(AnalysisRun)
        .filter(AnalysisRun.pr_id == pr.id)
        .order_by(AnalysisRun.started_at.desc())
        .limit(20)
        .all()
    )

    history = []
    for run in reversed(runs):
        rc = _serialize_run_cost(run)
        history.append({
            "id": run.id,
            "commit_sha": (run.commit_sha or "")[:7],
            "date": run.started_at.isoformat() if run.started_at else None,
            "risk_score": run.risk_score or 0,
            "reliability_rating": run.reliability_rating or "A",
            "security_rating": run.security_rating or "A",
            "maintainability_rating": run.maintainability_rating or "A",
            "total_debt_minutes": run.total_debt_minutes or 0,
            "issues_found": run.issues_found or 0,
            "quality_gate_status": run.quality_gate_status or "PASSED",
            "debt_ratio": run.debt_ratio or 0.0,
            "executed_model": run.executed_model or "gemini-2.5-flash",
            "estimated_cost_usd": rc["estimated_cost_usd"],
            "total_tokens": rc["total_tokens"],
            "cost_is_estimated": rc["cost_is_estimated"],
        })

    return {"history": history}
