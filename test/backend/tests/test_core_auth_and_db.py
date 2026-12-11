"""
test_core_auth_and_db.py — Unit & integration tests for config normalization,
GitHub App auth helpers, OAuth/JWT/tenant auth, ORM models, and database seeding.
"""
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlparse

from fastapi import HTTPException
import pytest
from starlette.requests import Request

from app.auth import create_jwt, decode_jwt, get_current_tenant_id
from app.config import _BACKEND_DIR, _DEFAULT_JWT_SECRET, Settings, settings
from app.db.models import (
    AnalysisRun,
    ConnectedRepository,
    FindingStatus,
    GitHubInstallation,
    RepositoryOwnership,
    RuleDefinition,
    Tenant,
    TenantMembership,
    User,
)
from app.db.seed import seed_data
from app.utils import github_app


# ── Config Normalization & Validation ────────────────────────────────────────

def test_config_normalizes_relative_sqlite_and_chroma_paths():
    cfg = Settings(
        _env_file=None,
        ENVIRONMENT="development",
        ENABLE_DEV_LOGIN=None,
        DATABASE_URL="sqlite:///./ai_review.db",
        CHROMA_PERSIST_DIR="./chroma_db",
    )
    expected_db = f"sqlite:///{(_BACKEND_DIR / 'ai_review.db').as_posix()}"
    expected_chroma = str(_BACKEND_DIR / "chroma_db")

    assert cfg.DATABASE_URL == expected_db
    assert cfg.CHROMA_PERSIST_DIR == expected_chroma
    assert cfg.ENABLE_DEV_LOGIN is True


def test_config_sets_enable_dev_login_false_in_production_and_blocks_default_jwt():
    prod_cfg = Settings(
        _env_file=None,
        ENVIRONMENT="production",
        ENABLE_DEV_LOGIN=None,
        JWT_SECRET="custom-strong-secret-for-prod-tests",
        DATABASE_URL="sqlite:///./ai_review.db",
        CHROMA_PERSIST_DIR="./chroma_db",
    )
    assert prod_cfg.ENABLE_DEV_LOGIN is False

    with pytest.raises(ValueError, match="JWT_SECRET"):
        Settings(
            _env_file=None,
            ENVIRONMENT="production",
            JWT_SECRET=_DEFAULT_JWT_SECRET,
        )


# ── github_app.py ────────────────────────────────────────────────────────────

def test_parse_expires_at_utc_accuracy_independent_of_local_timezone(monkeypatch):
    # Regression guard against naive time.mktime() local-TZ drift
    monkeypatch.setenv("TZ", "America/New_York")
    if hasattr(github_app.time, "tzset"):
        github_app.time.tzset()

    iso_z = "2026-07-15T18:30:45Z"
    expected_epoch = datetime(2026, 7, 15, 18, 30, 45, tzinfo=timezone.utc).timestamp()

    assert github_app._parse_expires_at(iso_z, fallback_now=0.0) == pytest.approx(expected_epoch)
    assert github_app._parse_expires_at("2026-07-15T18:30:45+00:00", fallback_now=0.0) == pytest.approx(expected_epoch)
    assert github_app._parse_expires_at(None, fallback_now=100.0) == pytest.approx(3700.0)
    assert github_app._parse_expires_at("not-a-timestamp", fallback_now=200.0) == pytest.approx(3800.0)


def test_get_gh_client_sync_does_not_fallback_to_pat_on_installation_failure(monkeypatch):
    monkeypatch.setattr(settings, "GITHUB_TOKEN", "ghp_should_never_be_used_as_fallback")
    monkeypatch.setattr(settings, "GITHUB_APP_ID", "")
    monkeypatch.setattr(settings, "GITHUB_APP_PRIVATE_KEY", "")

    def _fail_token(inst_id: str) -> str:
        raise ValueError(f"Installation {inst_id} token exchange failed")

    monkeypatch.setattr(github_app, "get_installation_token_sync", _fail_token)

    with pytest.raises(ValueError, match="token exchange failed"):
        github_app.get_gh_client_sync(installation_id="99999")


# ── auth.py ──────────────────────────────────────────────────────────────────

def test_dev_login_blocked_when_disabled(client, monkeypatch):
    monkeypatch.setattr(settings, "ENABLE_DEV_LOGIN", False)
    resp = client.get("/api/auth/dev-login", follow_redirects=False)
    assert resp.status_code == 403
    assert "disabled" in resp.json()["detail"].lower()


def test_dev_login_creates_user_tenant_and_repository_ownership(client, isolated_env, monkeypatch):
    monkeypatch.setattr(settings, "ENABLE_DEV_LOGIN", True)
    SessionLocal = isolated_env["SessionLocal"]

    # Ensure an active ConnectedRepository exists in default-org before dev-login
    with SessionLocal() as db:
        tenant = db.query(Tenant).filter(Tenant.slug == "default-org").first()
        assert tenant is not None
        inst = db.query(GitHubInstallation).first()
        if not inst:
            inst = GitHubInstallation(
                tenant_id=tenant.id,
                installation_id="77777",
                account_name="test-org",
                account_id=77777,
            )
            db.add(inst)
            db.commit()
            db.refresh(inst)

        extra_cr = ConnectedRepository(
            tenant_id=tenant.id,
            installation_id=inst.id,
            github_repo_id=888001,
            name="ownership-check-repo",
            owner_login="test-org",
            is_active=True,
        )
        db.add(extra_cr)
        db.commit()
        extra_cr_id = extra_cr.id

    resp = client.get("/api/auth/dev-login", follow_redirects=False)
    assert resp.status_code in (302, 307)
    location = resp.headers["location"]
    parsed = urlparse(location)
    token = parse_qs(parsed.query).get("token", [None])[0]
    assert token is not None

    payload = decode_jwt(token)
    assert payload["username"] == "dev-bypass"

    with SessionLocal() as db:
        dev_user = db.query(User).filter(User.username == "dev-bypass").first()
        assert dev_user is not None
        ownership = db.query(RepositoryOwnership).filter(
            RepositoryOwnership.user_id == dev_user.id,
            RepositoryOwnership.repository_id == extra_cr_id,
        ).first()
        assert ownership is not None


def test_github_callback_redirects_cleanly_on_access_denied(client):
    resp = client.get("/api/auth/github/callback?error=access_denied", follow_redirects=False)
    assert resp.status_code in (302, 307)
    assert "/login?error=access_denied" in resp.headers["location"]

    resp_no_code = client.get("/api/auth/github/callback", follow_redirects=False)
    assert resp_no_code.status_code in (302, 307)
    assert "/login?error=oauth_cancelled" in resp_no_code.headers["location"]


def test_get_current_tenant_id_enforces_membership(seeded_db):
    t1 = seeded_db.query(Tenant).filter(Tenant.slug == "default-org").first()
    t2 = Tenant(name="Other Org", slug="other-org", status="ACTIVE", plan="FREE")
    seeded_db.add(t2)
    seeded_db.commit()
    seeded_db.refresh(t2)

    user = seeded_db.query(User).filter(User.username == "dev-bypass").first()
    assert user is not None

    def _make_request(tenant_header: str) -> Request:
        scope = {
            "type": "http",
            "method": "GET",
            "path": "/api/dashboard/stats",
            "headers": [(b"x-tenant-id", tenant_header.encode("utf-8"))],
        }
        return Request(scope)

    # Allowed tenant
    resolved = get_current_tenant_id(_make_request(str(t1.id)), current_user=user, db=seeded_db)
    assert resolved == t1.id

    # Unauthorized tenant
    with pytest.raises(HTTPException) as exc_info:
        get_current_tenant_id(_make_request(str(t2.id)), current_user=user, db=seeded_db)
    assert exc_info.value.status_code == 403


def test_switch_tenant_mints_new_access_token(client, isolated_env):
    SessionLocal = isolated_env["SessionLocal"]
    # Login via dev-login
    login_resp = client.get("/api/auth/dev-login", follow_redirects=False)
    token1 = parse_qs(urlparse(login_resp.headers["location"]).query)["token"][0]

    with SessionLocal() as db:
        user = db.query(User).filter(User.username == "dev-bypass").first()
        second_tenant = Tenant(name="Second Workspace", slug="second-ws", status="ACTIVE", plan="PRO")
        db.add(second_tenant)
        db.flush()
        db.add(TenantMembership(tenant_id=second_tenant.id, user_id=user.id, role="GOVERNANCE_LEAD"))

        third_tenant = Tenant(name="Forbidden Org", slug="forbidden-org", status="ACTIVE", plan="FREE")
        db.add(third_tenant)
        db.commit()
        second_id = second_tenant.id
        third_id = third_tenant.id

    # Switch to authorized second tenant
    resp = client.post(
        "/api/auth/tenants/switch",
        json={"tenant_id": second_id},
        headers={"Authorization": f"Bearer {token1}"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "switched"
    assert body["tenant"]["id"] == second_id
    assert body["access_token"]
    assert body["token"] == body["access_token"]

    decoded = decode_jwt(body["access_token"])
    assert decoded["tenant_id"] == second_id

    # Switching to non-member tenant must fail with 403
    forbidden_resp = client.post(
        "/api/auth/tenants/switch",
        json={"tenant_id": third_id},
        headers={"Authorization": f"Bearer {token1}"},
    )
    assert forbidden_resp.status_code == 403


# ── models.py & seed.py ──────────────────────────────────────────────────────

def test_models_and_seed_data_populate_ownership_impact_durations_and_walkthrough(seeded_db):
    assert FindingStatus.WAIVED.value == "WAIVED"

    dev_user = seeded_db.query(User).filter(User.username == "dev-bypass").first()
    assert dev_user is not None

    ownerships = seeded_db.query(RepositoryOwnership).filter(
        RepositoryOwnership.user_id == dev_user.id
    ).all()
    assert len(ownerships) >= 3

    rules = seeded_db.query(RuleDefinition).all()
    assert len(rules) > 0
    assert all(r.impact is not None and len(r.impact.strip()) > 0 for r in rules)

    runs = seeded_db.query(AnalysisRun).all()
    assert len(runs) >= 3
    for run in runs:
        assert run.started_at is not None
        assert run.completed_at is not None
        assert run.completed_at > run.started_at
        assert run.execution_duration is not None and run.execution_duration > 0

    run1 = seeded_db.query(AnalysisRun).order_by(AnalysisRun.id.asc()).first()
    assert run1 is not None
    assert "## Walkthrough" in (run1.summary or "")
    assert "```mermaid" in (run1.summary or "")
    assert "| File | Summary | Risk |" in (run1.summary or "")
