"""
github.py — API endpoints for GitHub App installations, repo listings, onboarding, and callbacks.
"""
import logging
from typing import Optional
from urllib.parse import quote

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.auth import get_current_tenant_id, get_current_user
from app.config import settings
from app.db.models import (
    ConnectedRepository,
    GitHubInstallation,
    Repository,
    RepositoryOwnership,
    User,
)
from app.db.session import get_db
from app.utils.github_app import get_app_jwt

logger = logging.getLogger("routes.github")

router = APIRouter(prefix="/api/github", tags=["GitHub Multi-Tenant Integration"])


class RepoToggleRequest(BaseModel):
    github_repo_id: int
    name: str
    owner_login: str
    installation_id: Optional[str] = "oauth"
    is_active: bool


def _get_memory_status_safe(repo_id: Optional[int], tenant_id: int) -> dict:
    """Safely fetch repository memory index status without failing the repo listing."""
    default_status = {
        "repo_id": repo_id,
        "indexed": False,
        "chunks_count": 0,
        "files_indexed": 0,
        "last_indexed_at": None,
        "status": "not_indexed",
    }
    if not repo_id:
        return default_status
    try:
        from app.agent.repo_memory import repo_memory_service
        status = repo_memory_service.get_memory_status(repo_id, tenant_id)
        if isinstance(status, dict):
            return status
    except Exception as e:
        logger.debug(f"Could not fetch memory status for repo {repo_id}: {e}")
    return default_status


def _tenant_match(col, tenant_id: int):
    """Match integer tenant_id safely across PostgreSQL INT and legacy SQLite VARCHAR(36) columns."""
    if settings.DATABASE_URL.startswith("sqlite"):
        return or_(col == tenant_id, col == str(tenant_id))
    return col == tenant_id


def _ensure_repository(
    db: Session,
    github_repo_id: Optional[int],
    full_name: str,
    tenant_id: int,
    webhook_active: bool = True,
    default_branch: str = "main",
) -> Repository:
    """Ensure a unified Repository row exists for a ConnectedRepository."""
    filters = [Repository.full_name == full_name]
    if github_repo_id is not None:
        filters.append(Repository.github_repo_id == github_repo_id)

    repo = db.query(Repository).filter(or_(*filters)).first()
    if not repo:
        repo = Repository(
            tenant_id=tenant_id,
            github_repo_id=github_repo_id,
            full_name=full_name,
            default_branch=default_branch,
            webhook_active=webhook_active,
        )
        db.add(repo)
        db.commit()
        db.refresh(repo)
    else:
        changed = False
        if github_repo_id is not None and repo.github_repo_id != github_repo_id:
            repo.github_repo_id = github_repo_id
            changed = True
        if repo.full_name != full_name:
            repo.full_name = full_name
            changed = True
        if repo.tenant_id is None:
            repo.tenant_id = tenant_id
            changed = True
        if repo.webhook_active != webhook_active:
            repo.webhook_active = webhook_active
            changed = True
        if changed:
            db.commit()
            db.refresh(repo)
    return repo


@router.get("/callback")
async def github_app_callback(
    installation_id: Optional[str] = Query(None),
    setup_action: str = Query("install"),
    db: Session = Depends(get_db),
):
    """
    Callback endpoint redirect from GitHub App installation setup.
    Fetches the installation metadata from GitHub and upserts it in our DB.
    """
    if not installation_id:
        return RedirectResponse(
            url=f"{settings.FRONTEND_URL}/repos/connect?error=missing_installation_id"
        )

    logger.info(
        f"Received App installation callback for installation_id: {installation_id}, action: {setup_action}"
    )

    try:
        app_jwt = get_app_jwt()
        url = f"https://api.github.com/app/installations/{installation_id}"

        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(
                url,
                headers={
                    "Authorization": f"Bearer {app_jwt}",
                    "Accept": "application/vnd.github+json",
                    "X-GitHub-Api-Version": "2022-11-28",
                },
            )
            if resp.status_code != 200:
                logger.error(
                    f"Failed to fetch installation details from GitHub: {resp.status_code} - {resp.text}"
                )
                return RedirectResponse(
                    url=f"{settings.FRONTEND_URL}/repos/connect?error=fetch_failed"
                )

            inst_data = resp.json()
            account = inst_data.get("account") or {}
            account_name = account.get("login", "unknown")
            account_id = account.get("id", 0)
            avatar_url = account.get("avatar_url", "")

            inst = db.query(GitHubInstallation).filter(
                GitHubInstallation.installation_id == installation_id
            ).first()
            if not inst:
                inst = GitHubInstallation(
                    installation_id=installation_id,
                    account_name=account_name,
                    account_id=account_id,
                    avatar_url=avatar_url,
                )
                db.add(inst)
            else:
                inst.account_name = account_name
                inst.account_id = account_id
                inst.avatar_url = avatar_url

            db.commit()
    except Exception as e:
        logger.error(f"GitHub App callback error for installation {installation_id}: {e}")
        err_msg = quote(str(e)[:120], safe="")
        return RedirectResponse(
            url=f"{settings.FRONTEND_URL}/repos/connect?error={err_msg}"
        )

    return RedirectResponse(
        url=f"{settings.FRONTEND_URL}/repos/connect?installation_id={installation_id}&status=success"
    )


@router.get("/user-repos")
async def get_user_repositories(
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
):
    """
    Lists all repositories from all installed organizations/accounts
    that the logged-in user has access to.
    """
    user_token = current_user.access_token
    if not user_token:
        raise HTTPException(
            status_code=400,
            detail="User GitHub access token is missing. Please log in again.",
        )

    # Local development / bypass mode fallback
    if current_user.username == "dev-bypass" or user_token.startswith("mock_"):
        mock_list = []
        installations = db.query(GitHubInstallation).filter(
            or_(
                GitHubInstallation.tenant_id == tenant_id,
                GitHubInstallation.tenant_id.is_(None),
            )
        ).all()
        if not installations:
            inst = GitHubInstallation(
                tenant_id=tenant_id,
                installation_id="12345",
                account_name="demo-org",
                account_id=99999,
                avatar_url="https://avatars.githubusercontent.com/u/9919?v=4",
            )
            db.add(inst)
            db.commit()
            db.refresh(inst)
            installations = [inst]

        for inst in installations:
            if inst.tenant_id is None:
                inst.tenant_id = tenant_id
                db.commit()
            connected_repos = db.query(ConnectedRepository).filter(
                ConnectedRepository.installation_id == inst.id,
                or_(
                    ConnectedRepository.tenant_id == tenant_id,
                    ConnectedRepository.tenant_id.is_(None),
                ),
            ).all()
            if not connected_repos:
                defaults = [
                    (101, "agentic-ai-reviewer", "google"),
                    (102, "secure-billing-system", "openai"),
                    (103, "high-performance-api", "fastapi"),
                ]
                for gh_id, r_name, owner in defaults:
                    existing_cr = db.query(ConnectedRepository).filter(
                        ConnectedRepository.github_repo_id == gh_id
                    ).first()
                    if existing_cr:
                        connected_repos.append(existing_cr)
                    else:
                        cr = ConnectedRepository(
                            tenant_id=tenant_id,
                            installation_id=inst.id,
                            github_repo_id=gh_id,
                            name=r_name,
                            owner_login=owner,
                            is_active=True,
                        )
                        db.add(cr)
                        connected_repos.append(cr)
                db.commit()

            for cr in connected_repos:
                full_name = f"{cr.owner_login}/{cr.name}"
                repo = _ensure_repository(
                    db,
                    github_repo_id=cr.github_repo_id,
                    full_name=full_name,
                    tenant_id=tenant_id,
                    webhook_active=cr.is_active,
                )
                mock_list.append({
                    "id": repo.id,
                    "db_id": repo.id,
                    "repository_id": repo.id,
                    "connected_repo_id": cr.id,
                    "github_repo_id": cr.github_repo_id,
                    "name": cr.name,
                    "full_name": full_name,
                    "owner_login": cr.owner_login,
                    "private": False,
                    "html_url": f"https://github.com/{full_name}",
                    "description": "Mock repo for local dev",
                    "installation_id": inst.installation_id,
                    "installation_account": inst.account_name,
                    "installation_avatar": inst.avatar_url,
                    "is_active": cr.is_active,
                    "memory_status": _get_memory_status_safe(repo.id, tenant_id),
                })
        return mock_list

    headers = {
        "Authorization": f"Bearer {user_token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "AI-Code-Review-Agent/1.0.0",
    }

    # Batch-load connected repos and Repository rows for this tenant in 1 query each (no N+1)
    tenant_connected = db.query(ConnectedRepository).filter(
        ConnectedRepository.tenant_id == tenant_id
    ).all()
    connected_by_gh_id = {cr.github_repo_id: cr for cr in tenant_connected}

    tenant_repos = db.query(Repository).filter(
        _tenant_match(Repository.tenant_id, tenant_id)
    ).all()
    repo_by_gh_id = {r.github_repo_id: r for r in tenant_repos if r.github_repo_id is not None}
    repo_by_full_name = {r.full_name: r for r in tenant_repos}

    all_repos = []

    async with httpx.AsyncClient(timeout=20.0) as client:
        inst_resp = await client.get(
            "https://api.github.com/user/installations?per_page=100",
            headers=headers,
        )

        # Fall back cleanly to /user/repos when token is a classic OAuth token or PAT (401/403)
        if inst_resp.status_code in (401, 403):
            logger.info(
                f"GitHub /user/installations returned {inst_resp.status_code}; falling back to /user/repos"
            )
            user_repos_resp = await client.get(
                "https://api.github.com/user/repos?per_page=100&sort=updated",
                headers=headers,
            )
            if user_repos_resp.status_code != 200:
                logger.error(
                    f"Failed to fetch /user/repos fallback: {user_repos_resp.status_code} - {user_repos_resp.text}"
                )
                raise HTTPException(
                    status_code=502,
                    detail="Failed to fetch repositories from GitHub",
                )

            for r in user_repos_resp.json():
                github_repo_id = r["id"]
                full_name = r["full_name"]
                owner_info = r.get("owner") or {}
                owner_login = owner_info.get("login", "unknown")
                cr = connected_by_gh_id.get(github_repo_id)
                repo = repo_by_gh_id.get(github_repo_id) or repo_by_full_name.get(full_name)
                if cr and not repo:
                    repo = _ensure_repository(
                        db,
                        github_repo_id=github_repo_id,
                        full_name=full_name,
                        tenant_id=tenant_id,
                        webhook_active=cr.is_active,
                    )
                repo_id = repo.id if repo else None

                all_repos.append({
                    "id": repo_id,
                    "db_id": repo_id,
                    "repository_id": repo_id,
                    "connected_repo_id": cr.id if cr else None,
                    "github_repo_id": github_repo_id,
                    "name": r["name"],
                    "full_name": full_name,
                    "owner_login": owner_login,
                    "private": r.get("private", False),
                    "html_url": r.get("html_url", f"https://github.com/{full_name}"),
                    "description": r.get("description") or "",
                    "installation_id": "oauth",
                    "installation_account": owner_login,
                    "installation_avatar": owner_info.get("avatar_url", ""),
                    "is_active": cr.is_active if cr else False,
                    "memory_status": _get_memory_status_safe(repo_id, tenant_id),
                })
            return all_repos

        if inst_resp.status_code != 200:
            logger.error(
                f"Failed to fetch user installations: {inst_resp.status_code} - {inst_resp.text}"
            )
            raise HTTPException(
                status_code=502,
                detail=f"Failed to fetch installations from GitHub: {inst_resp.text}",
            )

        installations = inst_resp.json().get("installations", [])

        for inst in installations:
            inst_id = str(inst["id"])
            inst_account = inst.get("account") or {}
            inst_name = inst_account.get("login", "unknown")
            inst_avatar = inst_account.get("avatar_url", "")

            repo_url = f"https://api.github.com/user/installations/{inst_id}/repositories?per_page=100"
            repo_resp = await client.get(repo_url, headers=headers)

            if repo_resp.status_code != 200:
                logger.warning(
                    f"Failed to fetch repos for installation {inst_id}: {repo_resp.status_code}"
                )
                continue

            repos = repo_resp.json().get("repositories", [])
            for r in repos:
                github_repo_id = r["id"]
                full_name = r["full_name"]
                owner_login = (r.get("owner") or {}).get("login", inst_name)

                cr = connected_by_gh_id.get(github_repo_id)
                repo = repo_by_gh_id.get(github_repo_id) or repo_by_full_name.get(full_name)
                if cr and not repo:
                    repo = _ensure_repository(
                        db,
                        github_repo_id=github_repo_id,
                        full_name=full_name,
                        tenant_id=tenant_id,
                        webhook_active=cr.is_active,
                    )
                repo_id = repo.id if repo else None

                all_repos.append({
                    "id": repo_id,
                    "db_id": repo_id,
                    "repository_id": repo_id,
                    "connected_repo_id": cr.id if cr else None,
                    "github_repo_id": github_repo_id,
                    "name": r["name"],
                    "full_name": full_name,
                    "owner_login": owner_login,
                    "private": r.get("private", False),
                    "html_url": r.get("html_url", f"https://github.com/{full_name}"),
                    "description": r.get("description") or "",
                    "installation_id": inst_id,
                    "installation_account": inst_name,
                    "installation_avatar": inst_avatar,
                    "is_active": cr.is_active if cr else False,
                    "memory_status": _get_memory_status_safe(repo_id, tenant_id),
                })

    return all_repos


@router.post("/repos/toggle")
async def toggle_repository(
    req: RepoToggleRequest,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
):
    """
    Onboard or deprovision a repository for AI reviews.
    Creates/updates unified Repository, ConnectedRepository, and RepositoryOwnership records.
    """
    installation_id_str = (req.installation_id or "oauth").strip() or "oauth"

    # 1. Verify/create GitHubInstallation record
    inst = db.query(GitHubInstallation).filter(
        GitHubInstallation.installation_id == installation_id_str
    ).first()

    if not inst:
        fetched = False
        if installation_id_str != "oauth" and settings.GITHUB_APP_ID and settings.GITHUB_APP_PRIVATE_KEY:
            try:
                app_jwt = get_app_jwt()
                async with httpx.AsyncClient(timeout=15.0) as client:
                    resp = await client.get(
                        f"https://api.github.com/app/installations/{installation_id_str}",
                        headers={
                            "Authorization": f"Bearer {app_jwt}",
                            "Accept": "application/vnd.github+json",
                            "X-GitHub-Api-Version": "2022-11-28",
                        },
                    )
                    if resp.status_code == 200:
                        inst_data = resp.json()
                        account = inst_data.get("account") or {}
                        inst = GitHubInstallation(
                            tenant_id=tenant_id,
                            installation_id=installation_id_str,
                            account_name=account.get("login", req.owner_login),
                            account_id=account.get("id", 0),
                            avatar_url=account.get("avatar_url", ""),
                        )
                        db.add(inst)
                        db.commit()
                        db.refresh(inst)
                        fetched = True
                    else:
                        logger.warning(
                            f"GitHub installation fetch failed for {installation_id_str}: {resp.status_code}"
                        )
            except Exception as e:
                logger.warning(f"Could not fetch GitHub App installation {installation_id_str}: {e}")

        if not fetched:
            inst = GitHubInstallation(
                tenant_id=tenant_id,
                installation_id=installation_id_str,
                account_name=req.owner_login,
                account_id=0,
                avatar_url=current_user.avatar_url or "",
            )
            db.add(inst)
            db.commit()
            db.refresh(inst)
    elif inst.tenant_id is None:
        inst.tenant_id = tenant_id
        db.commit()

    # 2. Check/create ConnectedRepository
    connected_repo = db.query(ConnectedRepository).filter(
        ConnectedRepository.github_repo_id == req.github_repo_id
    ).first()

    if not connected_repo:
        connected_repo = ConnectedRepository(
            tenant_id=tenant_id,
            installation_id=inst.id,
            github_repo_id=req.github_repo_id,
            name=req.name,
            owner_login=req.owner_login,
            is_active=req.is_active,
        )
        db.add(connected_repo)
        db.commit()
        db.refresh(connected_repo)
    else:
        connected_repo.is_active = req.is_active
        connected_repo.name = req.name
        connected_repo.owner_login = req.owner_login
        if connected_repo.tenant_id is None:
            connected_repo.tenant_id = tenant_id
        db.commit()

    # 3. Ensure unified Repository row exists
    full_name = f"{req.owner_login}/{req.name}"
    repo = _ensure_repository(
        db,
        github_repo_id=req.github_repo_id,
        full_name=full_name,
        tenant_id=tenant_id,
        webhook_active=req.is_active,
    )

    # 4. Associate ownership to user
    ownership = db.query(RepositoryOwnership).filter(
        RepositoryOwnership.user_id == current_user.id,
        RepositoryOwnership.repository_id == connected_repo.id,
    ).first()

    if req.is_active and not ownership:
        ownership = RepositoryOwnership(
            tenant_id=tenant_id,
            user_id=current_user.id,
            repository_id=connected_repo.id,
        )
        db.add(ownership)
        db.commit()
    elif not req.is_active and ownership:
        db.delete(ownership)
        db.commit()

    return {
        "status": "success",
        "id": repo.id,
        "db_id": repo.id,
        "repository_id": repo.id,
        "connected_repo_id": connected_repo.id,
        "github_repo_id": connected_repo.github_repo_id,
        "full_name": full_name,
        "is_active": connected_repo.is_active,
        "memory_status": _get_memory_status_safe(repo.id, tenant_id),
    }


@router.get("/connected-repos")
async def get_connected_repositories(
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
):
    """
    Returns the list of active repositories for the current tenant, unifying
    ConnectedRepository and Repository rows so seeded/webhook repos always appear.
    """
    connected_repos = db.query(ConnectedRepository).filter(
        ConnectedRepository.tenant_id == tenant_id,
        ConnectedRepository.is_active == True,
    ).all()

    results = []
    seen_repo_ids = set()

    for cr in connected_repos:
        full_name = f"{cr.owner_login}/{cr.name}"
        repo = _ensure_repository(
            db,
            github_repo_id=cr.github_repo_id,
            full_name=full_name,
            tenant_id=tenant_id,
            webhook_active=cr.is_active,
        )
        seen_repo_ids.add(repo.id)
        results.append({
            "id": repo.id,
            "db_id": repo.id,
            "repository_id": repo.id,
            "connected_repo_id": cr.id,
            "github_repo_id": cr.github_repo_id,
            "name": cr.name,
            "owner_login": cr.owner_login,
            "full_name": full_name,
            "is_active": cr.is_active,
            "created_at": cr.created_at.isoformat() if cr.created_at else None,
            "memory_status": _get_memory_status_safe(repo.id, tenant_id),
        })

    # Fallback: include active tenant Repository rows that don't have a ConnectedRepository row
    tenant_repos = db.query(Repository).filter(
        _tenant_match(Repository.tenant_id, tenant_id),
        Repository.webhook_active == True,
    ).all()
    for repo in tenant_repos:
        if repo.id in seen_repo_ids:
            continue
        parts = repo.full_name.split("/", 1)
        owner_login = parts[0] if len(parts) == 2 else ""
        repo_name = parts[1] if len(parts) == 2 else repo.full_name
        results.append({
            "id": repo.id,
            "db_id": repo.id,
            "repository_id": repo.id,
            "connected_repo_id": None,
            "github_repo_id": repo.github_repo_id,
            "name": repo_name,
            "owner_login": owner_login,
            "full_name": repo.full_name,
            "is_active": repo.webhook_active,
            "created_at": repo.created_at.isoformat() if repo.created_at else None,
            "memory_status": _get_memory_status_safe(repo.id, tenant_id),
        })

    return results


@router.get("/config")
async def get_github_config():
    """
    Returns public config metadata for the GitHub App integration.
    """
    app_name = settings.GITHUB_APP_NAME or "ai-code-reviewer-agent"
    return {
        "is_multitenant": bool(settings.GITHUB_APP_ID and settings.GITHUB_APP_PRIVATE_KEY),
        "app_install_url": f"https://github.com/apps/{app_name}/installations/new",
    }

