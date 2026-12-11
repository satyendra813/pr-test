"""
session.py — Database engine and session management.
"""
import logging
from typing import Optional

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.db.models import Base

logger = logging.getLogger("db")

_DEFAULT_ANALYZE_SYSTEM_PROMPT = (
    "You are an expert code reviewer. Analyze the pull request diff changes, "
    "apply the provided rules catalog and coding standards, and return a JSON "
    "array of findings strictly for modified or added lines."
)

# Use check_same_thread=False and generous timeout for SQLite with FastAPI
connect_args = {}
is_sqlite_url = settings.DATABASE_URL.startswith("sqlite")
if is_sqlite_url:
    connect_args = {"check_same_thread": False, "timeout": 30}

engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
    echo=False,
)

if is_sqlite_url:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.execute("PRAGMA busy_timeout=5000;")
        finally:
            cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def _add_column_if_missing(
    table_name: str,
    existing_columns: set,
    col_name: str,
    col_type_sql: str,
    default_sql: Optional[str] = None,
) -> None:
    """Execute a single ALTER TABLE statement in its own isolated transaction."""
    if col_name in existing_columns:
        return
    alter_query = f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_type_sql}"
    if default_sql is not None:
        alter_query += f" DEFAULT {default_sql}"
    try:
        with engine.begin() as conn:
            conn.execute(text(alter_query))
        existing_columns.add(col_name)
    except Exception as err:
        logger.warning(f"Failed to add column {table_name}.{col_name}: {err}")


def init_db() -> None:
    """Create all tables if they don't exist, and apply migrations dynamically."""
    Base.metadata.create_all(bind=engine)

    try:
        inspector = inspect(engine)
        is_sqlite = settings.DATABASE_URL.startswith("sqlite")
        is_postgres = "postgresql" in settings.DATABASE_URL
        datetime_type = "TIMESTAMP" if is_postgres else "DATETIME"
        float_type = "DOUBLE PRECISION" if is_postgres else "FLOAT"
        bigint_type = "BIGINT" if is_postgres else "INTEGER"

        pre_existing_tables = [
            "users", "repositories", "pull_requests", "analysis_runs",
            "review_findings", "finding_comments", "rule_configurations",
            "rule_exclusions", "rule_definitions", "rule_feedbacks",
            "github_installations", "connected_repositories",
            "repository_ownership", "workflow_node_configs",
        ]

        # 1. Ensure tenant_id exists on all legacy tables (each ALTER in its own tx)
        for table in pre_existing_tables:
            if not inspector.has_table(table):
                continue
            cols = {col["name"] for col in inspector.get_columns(table)}
            default_clause = "NULL" if is_sqlite else None
            _add_column_if_missing(
                table,
                cols,
                "tenant_id",
                "INTEGER REFERENCES tenants(id)",
                default_clause,
            )

        # 2. repositories migrations
        if inspector.has_table("repositories"):
            repo_cols = {col["name"] for col in inspector.get_columns("repositories")}
            _add_column_if_missing("repositories", repo_cols, "github_repo_id", bigint_type, "NULL")

        # 3. review_findings migrations
        if inspector.has_table("review_findings"):
            findings_cols = {col["name"] for col in inspector.get_columns("review_findings")}
            migrations = [
                ("end_line_number", "INTEGER", "NULL"),
                ("specialist_agent", "VARCHAR(64)", "NULL"),
                ("exploit_verified", "BOOLEAN", "NULL"),
                ("exploit_log", "TEXT", "NULL"),
                ("remediation_minutes", "INTEGER", "5"),
                ("status", "VARCHAR(20)", "'OPEN'"),
                ("resolved_at", datetime_type, "NULL"),
                ("resolution_comment", "TEXT", "NULL"),
                ("complexity_score", "INTEGER", "1"),
                ("hotspot_status", "VARCHAR(20)", "NULL"),
                ("rule_id", "VARCHAR(120)", "NULL"),
                ("assigned_to_id", "INTEGER", "NULL"),
                ("code_flow_steps", "TEXT", "NULL"),
                ("risk_context", "VARCHAR(50)", "NULL"),
                ("remediation_hint", "TEXT", "NULL"),
                ("validation_status", "VARCHAR(20)", "'PENDING'"),
                ("validation_log", "TEXT", "NULL"),
            ]
            for col_name, col_type, default_val in migrations:
                _add_column_if_missing("review_findings", findings_cols, col_name, col_type, default_val)

        # 4. analysis_runs migrations
        if inspector.has_table("analysis_runs"):
            runs_cols = {col["name"] for col in inspector.get_columns("analysis_runs")}
            migrations = [
                ("specialist_summary_json", "TEXT", "NULL"),
                ("reliability_rating", "VARCHAR(5)", "'A'"),
                ("security_rating", "VARCHAR(5)", "'A'"),
                ("maintainability_rating", "VARCHAR(5)", "'A'"),
                ("total_debt_minutes", "INTEGER", "0"),
                ("quality_gate_status", "VARCHAR(10)", "'PASSED'"),
                ("quality_gate_details", "TEXT", "NULL"),
                ("debt_ratio", float_type, "0.0"),
                ("lines_analyzed", "INTEGER", "0"),
                ("trigger_event", "VARCHAR(50)", "NULL"),
                ("executed_model", "VARCHAR(100)", "NULL"),
                ("execution_duration", float_type, "NULL"),
                ("prompt_tokens", "INTEGER", "0"),
                ("completion_tokens", "INTEGER", "0"),
                ("total_tokens", "INTEGER", "0"),
                ("estimated_cost_usd", float_type, "0.0"),
                ("cost_breakdown_json", "TEXT", "NULL"),
            ]
            for col_name, col_type, default_val in migrations:
                _add_column_if_missing("analysis_runs", runs_cols, col_name, col_type, default_val)

        # 5. rule_definitions migrations
        if inspector.has_table("rule_definitions"):
            rules_cols = {col["name"] for col in inspector.get_columns("rule_definitions")}
            for col_name, col_type, default_val in [
                ("repo_id", "INTEGER", "NULL"),
                ("impact", "TEXT", "NULL"),
                ("ast_tags", "VARCHAR(200)", "NULL"),
                ("exclusions_json", "TEXT", "NULL"),
            ]:
                _add_column_if_missing("rule_definitions", rules_cols, col_name, col_type, default_val)

        # 6. tenants migrations
        if inspector.has_table("tenants"):
            tenants_col_info = inspector.get_columns("tenants")
            tenants_cols = {col["name"] for col in tenants_col_info}
            for col_name, col_type, default_val in [
                ("status", "VARCHAR(50)", "'ACTIVE'"),
                ("plan", "VARCHAR(50)", "'FREE'"),
                ("settings_json", "TEXT", "NULL"),
                ("created_at", datetime_type, "NULL"),
                ("updated_at", datetime_type, "NULL"),
            ]:
                _add_column_if_missing("tenants", tenants_cols, col_name, col_type, default_val)

            # Repair legacy SQLite tenants table where id was VARCHAR(36) instead of INTEGER PK
            if is_sqlite:
                id_col = next((c for c in tenants_col_info if c["name"] == "id"), None)
                if id_col and "INT" not in str(id_col["type"]).upper():
                    with engine.begin() as conn:
                        conn.execute(text("PRAGMA foreign_keys=OFF;"))
                        conn.execute(text(
                            "CREATE TABLE tenants_new ("
                            "id INTEGER PRIMARY KEY AUTOINCREMENT, "
                            "name VARCHAR(255) NOT NULL, "
                            "slug VARCHAR(255) NOT NULL UNIQUE, "
                            "status VARCHAR(50) DEFAULT 'ACTIVE', "
                            "plan VARCHAR(50) DEFAULT 'FREE', "
                            "settings_json TEXT, "
                            "created_at DATETIME, "
                            "updated_at DATETIME)"
                        ))
                        old_rows = conn.execute(text(
                            "SELECT id, name, slug, status, plan, settings_json, created_at, updated_at FROM tenants"
                        )).fetchall()
                        for row in old_rows:
                            res = conn.execute(
                                text(
                                    "INSERT INTO tenants_new "
                                    "(name, slug, status, plan, settings_json, created_at, updated_at) "
                                    "VALUES (:name, :slug, :status, :plan, :settings_json, :created_at, :updated_at)"
                                ),
                                {
                                    "name": row[1],
                                    "slug": row[2],
                                    "status": row[3] or "ACTIVE",
                                    "plan": row[4] or "FREE",
                                    "settings_json": row[5],
                                    "created_at": row[6],
                                    "updated_at": row[7],
                                },
                            )
                            new_id = res.lastrowid
                            if row[0] is not None and str(row[0]) != str(new_id):
                                for tbl in pre_existing_tables:
                                    if inspector.has_table(tbl):
                                        conn.execute(
                                            text(f"UPDATE {tbl} SET tenant_id = :new_id WHERE tenant_id = :old_id"),
                                            {"new_id": new_id, "old_id": row[0]},
                                        )
                        conn.execute(text("DROP TABLE tenants"))
                        conn.execute(text("ALTER TABLE tenants_new RENAME TO tenants"))
                        conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_tenants_slug ON tenants (slug)"))

        # 7. connected_repositories migrations
        if inspector.has_table("connected_repositories"):
            conn_cols = {col["name"] for col in inspector.get_columns("connected_repositories")}
            for col_name, col_type, default_val in [
                ("token_cap_monthly", "INTEGER", "1000000"),
                ("token_cap_per_pr", "INTEGER", "100000"),
                ("token_usage_monthly", "INTEGER", "0"),
            ]:
                _add_column_if_missing("connected_repositories", conn_cols, col_name, col_type, default_val)

    except Exception as e:
        logger.warning(f"Database migration framework failure: {e}")

    # Seed default workflow node configuration if empty (avoid importing app.agent.nodes)
    db = SessionLocal()
    try:
        from app.db.models import WorkflowNodeConfig
        try:
            from app.agent.prompts import ANALYSIS_PROMPT as default_prompt
        except ImportError:
            default_prompt = _DEFAULT_ANALYZE_SYSTEM_PROMPT

        existing = db.query(WorkflowNodeConfig).filter(
            WorkflowNodeConfig.node_id == "analyze_code"
        ).first()
        if not existing:
            db.add(WorkflowNodeConfig(
                node_id="analyze_code",
                system_prompt=default_prompt,
                model_name=settings.GEMINI_FLASH_MODEL,
                temperature=0.1,
                max_tokens=8192,
                is_active=True,
            ))
            db.commit()

        _backfill_legacy_tenant_ownership(db)
    except Exception as seed_err:
        db.rollback()
        logger.warning(f"Failed to seed workflow node configurations: {seed_err}")
    finally:
        db.close()


def _backfill_legacy_tenant_ownership(db) -> None:
    """
    Idempotently align legacy NULL / mismatched tenant_id records across
    Users, ConnectedRepository, RepositoryOwnership, Repository, PullRequest,
    AnalysisRun, and ReviewFinding so existing repos and PRs remain visible
    under strict multi-tenant filtering.
    """
    from sqlalchemy import func
    from app.db.models import (
        Tenant, TenantMembership, User, ConnectedRepository,
        RepositoryOwnership, Repository, PullRequest, AnalysisRun, ReviewFinding,
    )

    changed = False

    # 1. Ensure default-org tenant exists if there are legacy unowned repos
    default_tenant = db.query(Tenant).filter(Tenant.slug == "default-org").first()
    if not default_tenant:
        has_legacy_unowned = db.query(Repository).filter(Repository.tenant_id.is_(None)).first() is not None
        if has_legacy_unowned:
            default_tenant = Tenant(name="Default Org", slug="default-org", status="ACTIVE", plan="ENTERPRISE")
            db.add(default_tenant)
            db.flush()
            changed = True

    # 2. Provision personal tenants for users who own repos but have tenant_id=None
    users = db.query(User).all()
    users_by_id = {u.id: u for u in users}
    for u in users:
        if u.tenant_id is None:
            owns_repo = db.query(RepositoryOwnership).filter(RepositoryOwnership.user_id == u.id).first() is not None
            owns_named_repo = (
                db.query(Repository)
                .filter(func.lower(Repository.full_name).like(f"{(u.username or '').lower()}/%"))
                .first()
                is not None
                if u.username
                else False
            )
            if owns_repo or owns_named_repo:
                slug = f"personal-{u.id}-{(u.username or 'user').lower()}"
                personal = db.query(Tenant).filter(Tenant.slug == slug).first()
                if not personal:
                    personal = Tenant(
                        name=f"{u.username or 'User'}'s Workspace",
                        slug=slug,
                        status="ACTIVE",
                        plan="PRO",
                    )
                    db.add(personal)
                    db.flush()
                u.tenant_id = personal.id
                if not db.query(TenantMembership).filter(
                    TenantMembership.tenant_id == personal.id,
                    TenantMembership.user_id == u.id,
                ).first():
                    db.add(TenantMembership(tenant_id=personal.id, user_id=u.id, role="ADMIN"))
                changed = True

    # 3. Map RepositoryOwnership -> ConnectedRepository -> Repository
    ownerships = db.query(RepositoryOwnership).all()
    owners_by_cr_id = {}
    for own in ownerships:
        owners_by_cr_id.setdefault(own.repository_id, []).append(own)

    all_repos = db.query(Repository).all()
    repos_by_gh_id = {r.github_repo_id: r for r in all_repos if r.github_repo_id is not None}
    repos_by_name = {r.full_name.lower(): r for r in all_repos if r.full_name}

    connected_repos = db.query(ConnectedRepository).all()
    for cr in connected_repos:
        cr_owners = owners_by_cr_id.get(cr.id, [])
        # Resolve target tenant from sole/primary owner if cr.tenant_id is None
        target_tenant_id = cr.tenant_id
        sole_owner_tenant_id = None
        if len(cr_owners) == 1:
            owner_user = users_by_id.get(cr_owners[0].user_id)
            if owner_user and owner_user.tenant_id is not None:
                sole_owner_tenant_id = owner_user.tenant_id
                if target_tenant_id is None:
                    target_tenant_id = sole_owner_tenant_id
        elif cr_owners and target_tenant_id is None:
            for own in cr_owners:
                owner_user = users_by_id.get(own.user_id)
                if owner_user and owner_user.tenant_id is not None:
                    target_tenant_id = owner_user.tenant_id
                    break

        if cr.tenant_id is None and target_tenant_id is not None:
            cr.tenant_id = target_tenant_id
            changed = True

        for own in cr_owners:
            if own.tenant_id is None and target_tenant_id is not None:
                own.tenant_id = target_tenant_id
                changed = True

        full_name = f"{cr.owner_login}/{cr.name}"
        repo = repos_by_gh_id.get(cr.github_repo_id) or repos_by_name.get(full_name.lower())
        if repo is not None:
            if repo.tenant_id is None and target_tenant_id is not None:
                repo.tenant_id = target_tenant_id
                changed = True
            elif (
                sole_owner_tenant_id is not None
                and str(repo.tenant_id) != str(sole_owner_tenant_id)
                and cr.owner_login
                and users_by_id.get(cr_owners[0].user_id)
                and (users_by_id[cr_owners[0].user_id].username or "").lower() == cr.owner_login.lower()
            ):
                # Re-align personal repos previously stamped with default-org ('2') back to the owner's personal workspace
                repo.tenant_id = sole_owner_tenant_id
                cr.tenant_id = sole_owner_tenant_id
                cr_owners[0].tenant_id = sole_owner_tenant_id
                changed = True

    # 4. Match remaining tenant_id=None Repository rows by owner username prefix or assign to default-org
    users_by_login = {(u.username or "").lower(): u for u in users if u.username}
    for repo in all_repos:
        if repo.tenant_id is None:
            owner_prefix = (repo.full_name.split("/")[0] if repo.full_name and "/" in repo.full_name else "").lower()
            matched_user = users_by_login.get(owner_prefix)
            if matched_user and matched_user.tenant_id is not None:
                repo.tenant_id = matched_user.tenant_id
                changed = True
            elif default_tenant is not None:
                repo.tenant_id = default_tenant.id
                changed = True

    # 5. Backfill PullRequest, AnalysisRun, and ReviewFinding tenant_id from parent Repository
    repo_tenant_map = {r.id: r.tenant_id for r in all_repos if r.tenant_id is not None}
    prs = db.query(PullRequest).all()
    pr_tenant_map = {}
    for pr in prs:
        expected_tid = repo_tenant_map.get(pr.repo_id)
        if expected_tid is not None and (pr.tenant_id is None or str(pr.tenant_id) != str(expected_tid)):
            pr.tenant_id = expected_tid
            changed = True
        pr_tenant_map[pr.id] = expected_tid if expected_tid is not None else pr.tenant_id

    runs = db.query(AnalysisRun).all()
    run_tenant_map = {}
    for run in runs:
        expected_tid = pr_tenant_map.get(run.pr_id)
        if expected_tid is not None and (run.tenant_id is None or str(run.tenant_id) != str(expected_tid)):
            run.tenant_id = expected_tid
            changed = True
        run_tenant_map[run.id] = expected_tid if expected_tid is not None else run.tenant_id

    for finding in db.query(ReviewFinding).filter(ReviewFinding.tenant_id.is_(None)).all():
        expected_tid = run_tenant_map.get(finding.run_id)
        if expected_tid is not None:
            finding.tenant_id = expected_tid
            changed = True

    if changed:
        db.commit()


def get_db():
    """FastAPI dependency that yields a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
