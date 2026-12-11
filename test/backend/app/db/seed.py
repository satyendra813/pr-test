"""
seed.py — Database seeder for initializing default catalog rules and dev demo data.
"""
from datetime import datetime, timedelta, timezone
import logging

from sqlalchemy.orm import Session

from app.agent.rules_catalog import RULES_CATALOG
from app.config import settings
from app.db.models import (
    AnalysisRun,
    ConnectedRepository,
    FindingCategory,
    FindingSeverity,
    GitHubInstallation,
    PRStatus,
    PullRequest,
    Repository,
    RepositoryOwnership,
    ReviewFinding,
    RuleDefinition,
    Tenant,
    TenantMembership,
    User,
)

logger = logging.getLogger("db.seed")

_RUN1_WALKTHROUGH_SUMMARY = """## Walkthrough

This PR introduces OAuth2 login and session persistence across `auth.py` and `db.py`. While the high-level token flow is wired end-to-end, static and specialist checks identified **1 critical hardcoded secret**, **1 high-severity SQL injection vector**, and **1 minor PEP-8 naming issue**.

```mermaid
sequenceDiagram
    participant Client
    participant Auth as auth.py
    participant DB as db.py
    Client->>Auth: POST /login (credentials)
    Auth->>DB: SELECT user WHERE username=...
    DB-->>Auth: User record
    Auth-->>Client: Signed JWT session token
```

### Changes Summary

| File | Summary | Risk |
| --- | --- | --- |
| `auth.py` | Added JWT signing and session initialization | Critical |
| `db.py` | Added username lookup query for authentication | High |

### Quality Gate
- **Status:** `FAILED` (Security Rating `E`, Reliability Rating `C`, Technical Debt `75m`)
"""


def _seed_global_rules_catalog(db: Session) -> None:
    """Seed global RULES_CATALOG entries (tenant_id=None, repo_id=None) and backfill impact."""
    existing_catalog_rules = {
        r.rule_id: r
        for r in db.query(RuleDefinition).filter(
            RuleDefinition.rule_id.in_(list(RULES_CATALOG.keys())),
            RuleDefinition.repo_id.is_(None),
        ).all()
    }

    changed = False
    for r_id, r_info in RULES_CATALOG.items():
        existing = existing_catalog_rules.get(r_id)
        if existing is None:
            db.add(RuleDefinition(
                rule_id=r_id,
                tenant_id=None,
                repo_id=None,
                title=r_info.get("title", r_id),
                description=r_info.get("description", ""),
                category=r_info.get("category", "BUG"),
                severity=r_info.get("severity", "MEDIUM"),
                impact=r_info.get("impact", ""),
                remediation=r_info.get("remediation", ""),
                non_compliant=r_info.get("non_compliant", ""),
                compliant=r_info.get("compliant", ""),
                remediation_minutes=r_info.get("remediation_minutes", 10),
                is_custom=False,
            ))
            changed = True
        elif not existing.impact and r_info.get("impact"):
            existing.impact = r_info["impact"]
            changed = True

    if changed:
        db.commit()


def _ensure_dev_ownership(db: Session, tenant_id: int, user_id: int) -> None:
    """Ensure dev-bypass owns all active ConnectedRepository rows in default-org."""
    active_repos = db.query(ConnectedRepository).filter(
        ConnectedRepository.tenant_id == tenant_id,
        ConnectedRepository.is_active == True,
    ).all()
    if not active_repos:
        return

    existing_owned_ids = {
        row.repository_id
        for row in db.query(RepositoryOwnership).filter(
            RepositoryOwnership.user_id == user_id
        ).all()
    }
    added = False
    for cr in active_repos:
        if cr.id not in existing_owned_ids:
            db.add(RepositoryOwnership(
                tenant_id=tenant_id,
                user_id=user_id,
                repository_id=cr.id,
            ))
            added = True
    if added:
        db.commit()


def seed_data(db: Session) -> None:
    """Seed global rule catalog and (in dev/local/test) demo repositories & PRs."""
    # Ensure default tenant exists
    tenant = db.query(Tenant).filter(Tenant.slug == "default-org").first()
    if not tenant:
        logger.info("Seeding default tenant...")
        tenant = Tenant(name="Default Org", slug="default-org", status="ACTIVE", plan="ENTERPRISE")
        db.add(tenant)
        db.commit()
        db.refresh(tenant)

    # Always ensure global RULES_CATALOG entries exist and have impact populated
    _seed_global_rules_catalog(db)

    # Gate demo PR/user seeding to non-production environments
    if settings.ENVIRONMENT.lower() not in ("development", "dev", "local", "test"):
        logger.info("Skipping demo PR seeding in non-development environment.")
        return

    # Ensure dev-bypass user and ownership exist even on already-seeded DBs
    dev_user = db.query(User).filter(User.github_id == 99999).first()
    if dev_user:
        if not dev_user.tenant_id:
            dev_user.tenant_id = tenant.id
            db.commit()
        if not db.query(TenantMembership).filter(
            TenantMembership.tenant_id == tenant.id,
            TenantMembership.user_id == dev_user.id,
        ).first():
            db.add(TenantMembership(tenant_id=tenant.id, user_id=dev_user.id, role="ADMIN"))
            db.commit()
        _ensure_dev_ownership(db, tenant.id, dev_user.id)

    # Check if demo repositories already exist
    if db.query(Repository).first():
        return

    logger.info("Seeding database with demo review data...")

    # 1. Create or reuse Dev Bypass User
    if not dev_user:
        dev_user = User(
            github_id=99999,
            username="dev-bypass",
            email="dev@bypass.local",
            avatar_url="https://avatars.githubusercontent.com/u/9919?v=4",
            access_token="mock_access_token_12345",
            tenant_id=tenant.id,
        )
        db.add(dev_user)
        db.commit()
        db.refresh(dev_user)

    if not db.query(TenantMembership).filter(
        TenantMembership.tenant_id == tenant.id,
        TenantMembership.user_id == dev_user.id,
    ).first():
        db.add(TenantMembership(
            tenant_id=tenant.id,
            user_id=dev_user.id,
            role="ADMIN",
        ))
        db.commit()

    # Create or reuse GitHub Installation
    inst = db.query(GitHubInstallation).filter(
        GitHubInstallation.installation_id == "12345"
    ).first()
    if not inst:
        inst = GitHubInstallation(
            installation_id="12345",
            account_name="demo-org",
            account_id=99999,
            avatar_url="https://avatars.githubusercontent.com/u/9919?v=4",
            tenant_id=tenant.id,
        )
        db.add(inst)
        db.commit()
        db.refresh(inst)

    # 2. Create Repositories & ConnectedRepositories
    repo1 = Repository(
        github_repo_id=101,
        full_name="google/agentic-ai-reviewer",
        default_branch="main",
        tenant_id=tenant.id,
    )
    repo2 = Repository(
        github_repo_id=102,
        full_name="openai/secure-billing-system",
        default_branch="main",
        tenant_id=tenant.id,
    )
    repo3 = Repository(
        github_repo_id=103,
        full_name="fastapi/high-performance-api",
        default_branch="master",
        tenant_id=tenant.id,
    )
    db.add_all([repo1, repo2, repo3])
    db.commit()

    cr1 = ConnectedRepository(
        installation_id=inst.id,
        github_repo_id=101,
        name="agentic-ai-reviewer",
        owner_login="google",
        is_active=True,
        tenant_id=tenant.id,
    )
    cr2 = ConnectedRepository(
        installation_id=inst.id,
        github_repo_id=102,
        name="secure-billing-system",
        owner_login="openai",
        is_active=True,
        tenant_id=tenant.id,
    )
    cr3 = ConnectedRepository(
        installation_id=inst.id,
        github_repo_id=103,
        name="high-performance-api",
        owner_login="fastapi",
        is_active=True,
        tenant_id=tenant.id,
    )
    db.add_all([cr1, cr2, cr3])
    db.commit()

    db.add_all([
        RepositoryOwnership(tenant_id=tenant.id, user_id=dev_user.id, repository_id=cr1.id),
        RepositoryOwnership(tenant_id=tenant.id, user_id=dev_user.id, repository_id=cr2.id),
        RepositoryOwnership(tenant_id=tenant.id, user_id=dev_user.id, repository_id=cr3.id),
    ])
    db.commit()

    now = datetime.now(timezone.utc)

    # 3. Create Pull Requests
    # --- PR 1: Changes Requested ---
    pr1 = PullRequest(
        repo_id=repo1.id,
        pr_number=42,
        title="feature: implement oauth2 login and sessions",
        author="alice-coder",
        author_avatar="https://avatars.githubusercontent.com/u/1?v=4",
        source_branch="feat/oauth2",
        target_branch="main",
        status=PRStatus.CHANGES_REQUESTED,
        html_url="https://github.com/google/agentic-ai-reviewer/pull/42",
        created_at=now - timedelta(days=2),
        updated_at=now - timedelta(days=1),
        tenant_id=tenant.id,
    )
    db.add(pr1)
    db.commit()

    run1_start = now - timedelta(hours=26)
    run1 = AnalysisRun(
        pr_id=pr1.id,
        commit_sha="a2f8b9c1d0e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7",
        conclusion=PRStatus.CHANGES_REQUESTED,
        risk_score=72.0,
        summary=_RUN1_WALKTHROUGH_SUMMARY,
        files_analyzed=3,
        issues_found=3,
        started_at=run1_start,
        completed_at=run1_start + timedelta(minutes=2, seconds=18),
        execution_duration=138.0,
        quality_gate_status="FAILED",
        security_rating="E",
        reliability_rating="C",
        maintainability_rating="B",
        total_debt_minutes=75,
        lines_analyzed=142,
        trigger_event="PR_OPENED",
        executed_model=settings.GEMINI_FLASH_MODEL,
        tenant_id=tenant.id,
    )
    db.add(run1)
    db.commit()

    f1 = ReviewFinding(
        run_id=run1.id,
        file_path="auth.py",
        line_number=24,
        category=FindingCategory.SECURITY,
        severity=FindingSeverity.CRITICAL,
        title="Hardcoded JWT Secret Key",
        description=(
            "Using a hardcoded string key for signing and verifying JWTs in production is a "
            "severe security risk. If public, attackers can forge auth credentials."
        ),
        suggestion=(
            "JWT_SECRET = os.environ.get('JWT_SECRET')\n"
            "# Ensure JWT_SECRET is loaded from safe environment configurations."
        ),
        code_snippet=(
            'JWT_SECRET = "super-secret-jwt-signing-key-12345"\n'
            'token = jwt.encode(payload, JWT_SECRET, algorithm="HS256")'
        ),
        rule_id="RULE-SEC-SECRET",
        hotspot_status="TO_REVIEW",
        remediation_minutes=20,
        tenant_id=tenant.id,
    )
    f2 = ReviewFinding(
        run_id=run1.id,
        file_path="db.py",
        line_number=45,
        category=FindingCategory.BUG,
        severity=FindingSeverity.HIGH,
        title="SQL Injection Vulnerability",
        description=(
            "Query constructed via string formatting can be manipulated by malicious input "
            "if users provide special characters in their name input."
        ),
        suggestion=(
            'query = "SELECT * FROM users WHERE username = :username"\n'
            'result = db.execute(text(query), {"username": username})'
        ),
        code_snippet=(
            'query = f"SELECT * FROM users WHERE username = \'{username}\'"\n'
            "result = db.execute(query)"
        ),
        rule_id="RULE-SEC-SQLI",
        hotspot_status="TO_REVIEW",
        remediation_minutes=30,
        tenant_id=tenant.id,
    )
    f3 = ReviewFinding(
        run_id=run1.id,
        file_path="auth.py",
        line_number=12,
        category=FindingCategory.STYLE,
        severity=FindingSeverity.LOW,
        title="Non PEP-8 variable naming convention",
        description="In Python, local variables should use snake_case rather than camelCase.",
        suggestion="is_authenticated = False",
        code_snippet="isAuthenticated = False",
        rule_id="RULE-STYLE-PEP8",
        remediation_minutes=5,
        tenant_id=tenant.id,
    )
    db.add_all([f1, f2, f3])
    db.commit()

    # --- PR 2: Approved ---
    pr2 = PullRequest(
        repo_id=repo2.id,
        pr_number=18,
        title="refactor: optimize database query performance",
        author="bob-builder",
        author_avatar="https://avatars.githubusercontent.com/u/2?v=4",
        source_branch="perf/db-queries",
        target_branch="main",
        status=PRStatus.APPROVED,
        html_url="https://github.com/openai/secure-billing-system/pull/18",
        created_at=now - timedelta(days=5),
        updated_at=now - timedelta(days=3),
        tenant_id=tenant.id,
    )
    db.add(pr2)
    db.commit()

    run2_start = now - timedelta(days=3, hours=5)
    run2 = AnalysisRun(
        pr_id=pr2.id,
        commit_sha="c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2",
        conclusion=PRStatus.APPROVED,
        risk_score=15.0,
        summary=(
            "### Review Successful\n\n"
            "- **1 Performance warning:** Found a potential N+1 query loop when reading transaction logs.\n"
            "- No security or logical bugs found."
        ),
        files_analyzed=2,
        issues_found=1,
        started_at=run2_start,
        completed_at=run2_start + timedelta(minutes=1, seconds=45),
        execution_duration=105.0,
        quality_gate_status="PASSED",
        security_rating="A",
        reliability_rating="A",
        maintainability_rating="B",
        total_debt_minutes=20,
        lines_analyzed=96,
        trigger_event="PR_OPENED",
        executed_model=settings.GEMINI_FLASH_MODEL,
        tenant_id=tenant.id,
    )
    db.add(run2)
    db.commit()

    f4 = ReviewFinding(
        run_id=run2.id,
        file_path="billing.py",
        line_number=88,
        category=FindingCategory.PERFORMANCE,
        severity=FindingSeverity.MEDIUM,
        title="N+1 Query loop issue",
        description=(
            "Querying the invoice record for each transaction sequentially inside a loop "
            "creates excessive DB overhead (N+1 queries)."
        ),
        suggestion="Use joined load or select in load options to fetch transactions and invoices in a single query.",
        code_snippet="for tx in db.query(Transaction).all():\n    print(tx.invoice.amount)  # triggers query for invoice",
        rule_id="RULE-PERF-N1",
        remediation_minutes=20,
        tenant_id=tenant.id,
    )
    db.add(f4)
    db.commit()

    # --- PR 3: Merged ---
    pr3 = PullRequest(
        repo_id=repo3.id,
        pr_number=224,
        title="fix: add input validation for API endpoints",
        author="charlie-tester",
        author_avatar="https://avatars.githubusercontent.com/u/3?v=4",
        source_branch="bugfix/input-validation",
        target_branch="master",
        status=PRStatus.MERGED,
        html_url="https://github.com/fastapi/high-performance-api/pull/224",
        created_at=now - timedelta(days=12),
        updated_at=now - timedelta(days=8),
        tenant_id=tenant.id,
    )
    db.add(pr3)
    db.commit()

    run3_start = now - timedelta(days=12, hours=1)
    run3 = AnalysisRun(
        pr_id=pr3.id,
        commit_sha="f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7",
        conclusion=PRStatus.APPROVED,
        risk_score=5.0,
        summary=(
            "### Merged Review Summary\n\n"
            "- Clean implementation of payload checks.\n"
            "- Minor documentation suggestion."
        ),
        files_analyzed=1,
        issues_found=1,
        started_at=run3_start,
        completed_at=run3_start + timedelta(minutes=1, seconds=12),
        execution_duration=72.0,
        quality_gate_status="PASSED",
        security_rating="A",
        reliability_rating="A",
        maintainability_rating="A",
        total_debt_minutes=5,
        lines_analyzed=64,
        trigger_event="PR_OPENED",
        executed_model=settings.GEMINI_FLASH_MODEL,
        tenant_id=tenant.id,
    )
    db.add(run3)
    db.commit()

    f5 = ReviewFinding(
        run_id=run3.id,
        file_path="main.py",
        line_number=102,
        category=FindingCategory.DOCUMENTATION,
        severity=FindingSeverity.INFO,
        title="Add validation description docstring",
        description=(
            "Public API endpoints are more user friendly when their arguments and criteria "
            "are fully documented in the FastAPI schema."
        ),
        suggestion="Add a docstring detailing parameters and expected behavior.",
        code_snippet='@app.post("/users")\ndef create_user(user: UserSchema):\n    return db_create(user)',
        rule_id="RULE-DOC-MISSING",
        remediation_minutes=5,
        tenant_id=tenant.id,
    )
    db.add(f5)
    db.commit()

    logger.info("Seeding complete! Database is initialized and populated.")
