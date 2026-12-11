"""
auth.py — GitHub OAuth SSO authentication flow & multi-tenant context.

Endpoints:
  GET  /api/auth/github          → Redirect to GitHub authorization page
  GET  /api/auth/github/callback → Handle OAuth callback, issue JWT
  GET  /api/auth/dev-login       → Instant developer bypass login (dev only)
  GET  /api/auth/tenants         → List tenants user belongs to
  POST /api/auth/tenants/switch  → Switch active tenant and re-issue JWT
  GET  /api/auth/me              → Return current authenticated user info
"""
from datetime import datetime, timedelta, timezone
import re
import secrets
from typing import Optional
from urllib.parse import quote, urlencode

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
import httpx
import jwt
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import settings
from app.db.models import (
    ConnectedRepository,
    RepositoryOwnership,
    Tenant,
    TenantMembership,
    User,
)
from app.db.session import get_db

router = APIRouter(prefix="/api/auth", tags=["Authentication"])

GITHUB_AUTH_URL = "https://github.com/login/oauth/authorize"
GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token"
GITHUB_USER_URL = "https://api.github.com/user"
GITHUB_USER_EMAILS_URL = "https://api.github.com/user/emails"
OAUTH_STATE_COOKIE = "oauth_state"


class SwitchTenantRequest(BaseModel):
    tenant_id: int


# ── Helpers ──────────────────────────────────────────────────────────────────

def create_jwt(
    user_id: int,
    username: str,
    tenant_id: Optional[int] = None,
) -> str:
    """Create a signed JWT for the authenticated user."""
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "username": username,
        "exp": now + timedelta(minutes=settings.JWT_EXPIRE_MINUTES),
        "iat": now,
    }
    if tenant_id is not None:
        payload["tenant_id"] = tenant_id
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_jwt(token: str) -> dict:
    """Decode and validate a JWT token."""
    try:
        return jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token has expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")


def _provision_personal_tenant(db: Session, user: User) -> Tenant:
    """Create an isolated personal tenant and ADMIN membership for a user."""
    safe_username = re.sub(r"[^a-z0-9-]+", "-", user.username.lower()).strip("-") or "user"
    base_slug = f"personal-{user.id}-{safe_username}"[:240]
    slug = base_slug
    if db.query(Tenant).filter(Tenant.slug == slug).first():
        slug = f"{base_slug[:230]}-{secrets.token_hex(3)}"

    tenant = Tenant(
        name=f"{user.username}'s Workspace",
        slug=slug,
        status="ACTIVE",
        plan="FREE",
    )
    db.add(tenant)
    db.flush()

    membership = TenantMembership(
        tenant_id=tenant.id,
        user_id=user.id,
        role="ADMIN",
    )
    db.add(membership)
    user.tenant_id = tenant.id
    db.commit()
    db.refresh(tenant)
    return tenant


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    """FastAPI dependency to extract and validate the current user from the
    Authorization header (Bearer token)."""
    auth_header = request.headers.get("Authorization", "")
    parts = auth_header.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise HTTPException(status_code=401, detail="Missing or invalid authorization header")

    token = parts[1].strip()
    payload = decode_jwt(token)

    try:
        user_id = int(payload["sub"])
    except (KeyError, ValueError, TypeError):
        raise HTTPException(status_code=401, detail="Invalid token subject")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")

    if "tenant_id" in payload and payload["tenant_id"] is not None:
        try:
            claimed_tenant_id = int(payload["tenant_id"])
        except (ValueError, TypeError):
            raise HTTPException(status_code=401, detail="Invalid tenant claim in token")

        membership = db.query(TenantMembership).filter(
            TenantMembership.tenant_id == claimed_tenant_id,
            TenantMembership.user_id == user.id,
        ).first()
        if not membership:
            raise HTTPException(status_code=403, detail="Token tenant claim is not authorized")

    return user


def get_current_tenant_id(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> int:
    """Resolve active tenant ID from headers or verified user membership."""
    # 1. Explicit X-Tenant-ID header
    tenant_id_header = request.headers.get("X-Tenant-ID")
    if tenant_id_header is not None and tenant_id_header.strip() != "":
        try:
            t_id = int(tenant_id_header)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid X-Tenant-ID header")

        membership = db.query(TenantMembership).filter(
            TenantMembership.tenant_id == t_id,
            TenantMembership.user_id == current_user.id,
        ).first()
        if not membership:
            raise HTTPException(status_code=403, detail="User is not a member of the requested tenant")
        return t_id

    # 2. Active user.tenant_id backed by membership
    if current_user.tenant_id:
        membership = db.query(TenantMembership).filter(
            TenantMembership.tenant_id == current_user.tenant_id,
            TenantMembership.user_id == current_user.id,
        ).first()
        if membership:
            return current_user.tenant_id

    # 3. Fallback to any existing membership for this user
    membership = db.query(TenantMembership).filter(
        TenantMembership.user_id == current_user.id
    ).first()
    if membership:
        current_user.tenant_id = membership.tenant_id
        db.commit()
        return membership.tenant_id

    # 4. Provision an isolated personal tenant (never auto-promote to default-org)
    personal_tenant = _provision_personal_tenant(db, current_user)
    return personal_tenant.id


# ── Routes ───────────────────────────────────────────────────────────────────

@router.get("/github")
async def github_login():
    """Redirect the browser to GitHub's OAuth authorization page with CSRF state."""
    now = datetime.now(timezone.utc)
    state_nonce = secrets.token_urlsafe(24)
    signed_state = jwt.encode(
        {
            "purpose": "oauth_state",
            "nonce": state_nonce,
            "iat": now,
            "exp": now + timedelta(minutes=10),
        },
        settings.JWT_SECRET,
        algorithm=settings.JWT_ALGORITHM,
    )
    query = urlencode({
        "client_id": settings.GITHUB_CLIENT_ID,
        "redirect_uri": settings.GITHUB_REDIRECT_URI,
        "scope": "repo,user:email",
        "state": signed_state,
    })
    response = RedirectResponse(url=f"{GITHUB_AUTH_URL}?{query}")
    response.set_cookie(
        key=OAUTH_STATE_COOKIE,
        value=signed_state,
        httponly=True,
        samesite="lax",
        max_age=600,
        secure=settings.ENVIRONMENT.lower() == "production",
    )
    return response


@router.get("/github/callback")
async def github_callback(
    request: Request,
    code: Optional[str] = None,
    error: Optional[str] = None,
    state: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """
    Exchange the authorization code for an access token, fetch the GitHub
    user profile, upsert the user in our database, and redirect to the
    frontend with a JWT.
    """
    if error or not code:
        err_param = quote(error or "oauth_cancelled", safe="")
        resp = RedirectResponse(url=f"{settings.FRONTEND_URL}/login?error={err_param}")
        resp.delete_cookie(OAUTH_STATE_COOKIE)
        return resp

    cookie_state = request.cookies.get(OAUTH_STATE_COOKIE)
    if not state or not cookie_state or not secrets.compare_digest(state, cookie_state):
        resp = RedirectResponse(url=f"{settings.FRONTEND_URL}/login?error=invalid_oauth_state")
        resp.delete_cookie(OAUTH_STATE_COOKIE)
        return resp

    try:
        state_payload = decode_jwt(state)
    except HTTPException:
        resp = RedirectResponse(url=f"{settings.FRONTEND_URL}/login?error=expired_oauth_state")
        resp.delete_cookie(OAUTH_STATE_COOKIE)
        return resp

    if state_payload.get("purpose") != "oauth_state":
        resp = RedirectResponse(url=f"{settings.FRONTEND_URL}/login?error=invalid_oauth_state")
        resp.delete_cookie(OAUTH_STATE_COOKIE)
        return resp

    # Exchange code -> access_token
    async with httpx.AsyncClient(timeout=15.0) as client:
        token_resp = await client.post(
            GITHUB_TOKEN_URL,
            json={
                "client_id": settings.GITHUB_CLIENT_ID,
                "client_secret": settings.GITHUB_CLIENT_SECRET,
                "code": code,
            },
            headers={"Accept": "application/json"},
        )
        if token_resp.status_code != 200:
            raise HTTPException(
                status_code=502,
                detail="Failed to exchange authorization code with GitHub",
            )
        token_data = token_resp.json()
        access_token = token_data.get("access_token")
        if not access_token:
            raise HTTPException(
                status_code=400,
                detail="Failed to obtain access token from GitHub",
            )

        # Fetch GitHub user profile
        user_resp = await client.get(
            GITHUB_USER_URL,
            headers={
                "Authorization": f"Bearer {access_token}",
                "Accept": "application/json",
            },
        )
        if user_resp.status_code != 200:
            raise HTTPException(
                status_code=502,
                detail="Failed to fetch user profile from GitHub",
            )
        gh_user = user_resp.json()

        email = gh_user.get("email")
        if not email:
            emails_resp = await client.get(
                GITHUB_USER_EMAILS_URL,
                headers={
                    "Authorization": f"Bearer {access_token}",
                    "Accept": "application/json",
                },
            )
            if emails_resp.status_code == 200:
                emails_data = emails_resp.json()
                if isinstance(emails_data, list):
                    primary_verified = next(
                        (e.get("email") for e in emails_data if e.get("primary") and e.get("verified")),
                        None,
                    )
                    any_verified = next(
                        (e.get("email") for e in emails_data if e.get("verified")),
                        None,
                    )
                    email = primary_verified or any_verified or ""

    # Upsert user in DB
    user = db.query(User).filter(User.github_id == gh_user["id"]).first()
    if user:
        user.username = gh_user["login"]
        user.access_token = access_token
        user.avatar_url = gh_user.get("avatar_url") or ""
        user.email = email or user.email or ""
        user.last_login = datetime.now(timezone.utc)
    else:
        user = User(
            github_id=gh_user["id"],
            username=gh_user["login"],
            email=email or "",
            avatar_url=gh_user.get("avatar_url") or "",
            access_token=access_token,
        )
        db.add(user)

    db.commit()
    db.refresh(user)

    # Ensure the user has a personal tenant & ADMIN membership if unassigned
    if user.tenant_id is None:
        _provision_personal_tenant(db, user)
        db.refresh(user)
    else:
        has_membership = db.query(TenantMembership).filter(
            TenantMembership.tenant_id == user.tenant_id,
            TenantMembership.user_id == user.id,
        ).first()
        if not has_membership:
            _provision_personal_tenant(db, user)
            db.refresh(user)

    token = create_jwt(user.id, user.username, tenant_id=user.tenant_id)
    redirect_url = f"{settings.FRONTEND_URL}/auth/callback?token={token}"
    response = RedirectResponse(url=redirect_url)
    response.delete_cookie(OAUTH_STATE_COOKIE)
    return response


@router.get("/dev-login")
def dev_login(db: Session = Depends(get_db)):
    """Bypass GitHub SSO and log in instantly with a mock developer profile."""
    if not settings.ENABLE_DEV_LOGIN:
        raise HTTPException(status_code=403, detail="Developer bypass login is disabled")

    tenant = db.query(Tenant).filter(Tenant.slug == "default-org").first()
    if not tenant:
        tenant = Tenant(name="Default Org", slug="default-org", status="ACTIVE", plan="ENTERPRISE")
        db.add(tenant)
        db.commit()
        db.refresh(tenant)

    user = db.query(User).filter(User.username == "dev-bypass").first()
    if not user:
        user = User(
            github_id=99999,
            username="dev-bypass",
            email="dev@bypass.local",
            avatar_url="https://avatars.githubusercontent.com/u/9919?v=4",
            access_token="mock_access_token_12345",
            tenant_id=tenant.id,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    elif not user.tenant_id:
        user.tenant_id = tenant.id
        db.commit()

    membership = db.query(TenantMembership).filter(
        TenantMembership.tenant_id == tenant.id,
        TenantMembership.user_id == user.id,
    ).first()
    if not membership:
        db.add(TenantMembership(tenant_id=tenant.id, user_id=user.id, role="ADMIN"))
        db.commit()

    # Ensure RepositoryOwnership rows exist for active ConnectedRepositories in default-org
    active_repos = db.query(ConnectedRepository).filter(
        ConnectedRepository.tenant_id == tenant.id,
        ConnectedRepository.is_active == True,
    ).all()
    if active_repos:
        existing_owned_ids = {
            row.repository_id
            for row in db.query(RepositoryOwnership).filter(
                RepositoryOwnership.user_id == user.id
            ).all()
        }
        added_ownership = False
        for repo in active_repos:
            if repo.id not in existing_owned_ids:
                db.add(RepositoryOwnership(
                    tenant_id=tenant.id,
                    user_id=user.id,
                    repository_id=repo.id,
                ))
                added_ownership = True
        if added_ownership:
            db.commit()

    token = create_jwt(user.id, user.username, tenant_id=user.tenant_id)
    redirect_url = f"{settings.FRONTEND_URL}/auth/callback?token={token}"
    return RedirectResponse(url=redirect_url)


@router.get("/tenants")
def list_user_tenants(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List all tenants user belongs to."""
    memberships = db.query(TenantMembership).filter(
        TenantMembership.user_id == current_user.id
    ).all()
    tenant_ids = [m.tenant_id for m in memberships]
    if not tenant_ids:
        return []
    tenants = db.query(Tenant).filter(Tenant.id.in_(tenant_ids)).all()
    roles_map = {m.tenant_id: m.role for m in memberships}

    return [
        {
            "id": t.id,
            "name": t.name,
            "slug": t.slug,
            "role": roles_map.get(t.id, "DEVELOPER"),
            "is_active": t.id == current_user.tenant_id,
        }
        for t in tenants
    ]


@router.post("/tenants/switch")
def switch_tenant(
    req: SwitchTenantRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Switch active tenant context and mint a new JWT."""
    membership = db.query(TenantMembership).filter(
        TenantMembership.tenant_id == req.tenant_id,
        TenantMembership.user_id == current_user.id,
    ).first()
    if not membership:
        raise HTTPException(status_code=403, detail="User is not a member of this tenant")

    t = db.query(Tenant).filter(Tenant.id == req.tenant_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Tenant not found")

    current_user.tenant_id = t.id
    db.commit()

    new_token = create_jwt(current_user.id, current_user.username, tenant_id=t.id)
    return {
        "status": "switched",
        "tenant": {
            "id": t.id,
            "name": t.name,
            "slug": t.slug,
            "role": membership.role,
        },
        "access_token": new_token,
        "token": new_token,
    }


@router.get("/me")
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return the profile of the currently authenticated user with tenant context."""
    active_tenant_info = None
    if current_user.tenant_id:
        t = db.query(Tenant).filter(Tenant.id == current_user.tenant_id).first()
        if t:
            m = db.query(TenantMembership).filter(
                TenantMembership.tenant_id == t.id,
                TenantMembership.user_id == current_user.id,
            ).first()
            active_tenant_info = {
                "id": t.id,
                "name": t.name,
                "slug": t.slug,
                "role": m.role if m else "DEVELOPER",
            }

    return {
        "id": current_user.id,
        "username": current_user.username,
        "email": current_user.email,
        "avatar_url": current_user.avatar_url,
        "active_tenant": active_tenant_info,
    }
