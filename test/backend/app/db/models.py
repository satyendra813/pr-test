"""
models.py — SQLAlchemy ORM models for the AI Code Review Agent.

Tables:
  - User:           GitHub-authenticated users
  - Repository:     Monitored repositories
  - PullRequest:    Tracked pull requests
  - AnalysisRun:    One AI review session per PR event
  - ReviewFinding:  Individual issues discovered during analysis
"""
from datetime import datetime, timezone
from sqlalchemy import (
    BigInteger, Column, Integer, String, Text, Float, DateTime,
    ForeignKey, Enum as SAEnum, Boolean, UniqueConstraint,
)
from sqlalchemy.orm import declarative_base, relationship
import enum

Base = declarative_base()


# ── Enums ────────────────────────────────────────────────────────────────────

class PRStatus(str, enum.Enum):
    PENDING = "PENDING"
    REVIEWING = "REVIEWING"
    APPROVED = "APPROVED"
    CHANGES_REQUESTED = "CHANGES_REQUESTED"
    MERGED = "MERGED"
    CLOSED = "CLOSED"


class FindingSeverity(str, enum.Enum):
    CRITICAL = "CRITICAL"
    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    LOW = "LOW"
    INFO = "INFO"


class FindingCategory(str, enum.Enum):
    BUG = "BUG"
    SECURITY = "SECURITY"
    PERFORMANCE = "PERFORMANCE"
    STYLE = "STYLE"
    BEST_PRACTICE = "BEST_PRACTICE"
    DOCUMENTATION = "DOCUMENTATION"
    INFO = "INFO"


class FindingStatus(str, enum.Enum):
    """SonarQube-style issue lifecycle statuses."""
    OPEN = "OPEN"
    CONFIRMED = "CONFIRMED"
    RESOLVED = "RESOLVED"
    WONT_FIX = "WONT_FIX"
    FALSE_POSITIVE = "FALSE_POSITIVE"
    WAIVED = "WAIVED"


class HotspotReviewStatus(str, enum.Enum):
    """Security hotspot review workflow statuses."""
    TO_REVIEW = "TO_REVIEW"
    SAFE = "SAFE"
    NOT_SAFE = "NOT_SAFE"


# ── Models ───────────────────────────────────────────────────────────────────

class Tenant(Base):
    __tablename__ = "tenants"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(255), nullable=False)
    slug = Column(String(255), unique=True, nullable=False, index=True)
    status = Column(String(50), default="ACTIVE")
    plan = Column(String(50), default="FREE")
    settings_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class TenantMembership(Base):
    __tablename__ = "tenant_memberships"
    __table_args__ = (
        UniqueConstraint("tenant_id", "user_id", name="uq_membership_tenant_user"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    role = Column(String(50), default="DEVELOPER")  # ADMIN, GOVERNANCE_LEAD, DEVELOPER, AUDITOR
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    github_id = Column(BigInteger, unique=True, nullable=False, index=True)
    username = Column(String(255), nullable=False)
    email = Column(String(255), nullable=True)
    avatar_url = Column(String(512), nullable=True)
    access_token = Column(String(512), nullable=True)  # encrypted in prod
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    last_login = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class Repository(Base):
    __tablename__ = "repositories"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    github_repo_id = Column(BigInteger, unique=True, nullable=True)
    full_name = Column(String(255), nullable=False, unique=True)  # e.g. "owner/repo"
    default_branch = Column(String(100), default="main")
    webhook_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    pull_requests = relationship("PullRequest", back_populates="repository")


class PullRequest(Base):
    __tablename__ = "pull_requests"
    __table_args__ = (
        UniqueConstraint("repo_id", "pr_number", name="uq_pr_repo_number"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    repo_id = Column(Integer, ForeignKey("repositories.id"), nullable=False, index=True)
    pr_number = Column(Integer, nullable=False)
    title = Column(String(500), nullable=False)
    author = Column(String(255), nullable=False)
    author_avatar = Column(String(512), nullable=True)
    source_branch = Column(String(255), nullable=True)
    target_branch = Column(String(255), nullable=True)
    status = Column(SAEnum(PRStatus), default=PRStatus.PENDING)
    html_url = Column(String(512), nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    repository = relationship("Repository", back_populates="pull_requests")
    analysis_runs = relationship("AnalysisRun", back_populates="pull_request")


class AnalysisRun(Base):
    __tablename__ = "analysis_runs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    pr_id = Column(Integer, ForeignKey("pull_requests.id"), nullable=False, index=True)
    commit_sha = Column(String(40), nullable=True)
    conclusion = Column(SAEnum(PRStatus), default=PRStatus.PENDING)
    risk_score = Column(Float, default=0.0)  # 0-100
    summary = Column(Text, nullable=True)
    specialist_summary_json = Column(Text, nullable=True)
    files_analyzed = Column(Integer, default=0)
    issues_found = Column(Integer, default=0)
    started_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    completed_at = Column(DateTime(timezone=True), nullable=True)
    reliability_rating = Column(String(5), nullable=True, default="A")
    security_rating = Column(String(5), nullable=True, default="A")
    maintainability_rating = Column(String(5), nullable=True, default="A")
    total_debt_minutes = Column(Integer, nullable=True, default=0)
    quality_gate_status = Column(String(10), nullable=True, default="PASSED")  # PASSED / FAILED
    quality_gate_details = Column(Text, nullable=True)  # JSON-serialized condition results
    debt_ratio = Column(Float, nullable=True, default=0.0)  # percentage
    lines_analyzed = Column(Integer, nullable=True, default=0)
    trigger_event = Column(String(50), nullable=True)  # PR_OPENED, PR_UPDATED, MANUAL
    executed_model = Column(String(100), nullable=True)  # gemini-2.5-pro / gemini-2.5-flash
    execution_duration = Column(Float, nullable=True)  # execution duration in seconds
    prompt_tokens = Column(Integer, nullable=True, default=0)
    completion_tokens = Column(Integer, nullable=True, default=0)
    total_tokens = Column(Integer, nullable=True, default=0)
    estimated_cost_usd = Column(Float, nullable=True, default=0.0)
    cost_breakdown_json = Column(Text, nullable=True)

    pull_request = relationship("PullRequest", back_populates="analysis_runs")
    findings = relationship("ReviewFinding", back_populates="analysis_run")


class ReviewFinding(Base):
    __tablename__ = "review_findings"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    run_id = Column(Integer, ForeignKey("analysis_runs.id"), nullable=False, index=True)
    file_path = Column(String(500), nullable=False)
    line_number = Column(Integer, nullable=True)
    end_line_number = Column(Integer, nullable=True)
    specialist_agent = Column(String(64), nullable=True)
    category = Column(SAEnum(FindingCategory), default=FindingCategory.INFO)
    severity = Column(SAEnum(FindingSeverity), default=FindingSeverity.INFO)
    title = Column(String(300), nullable=False)
    description = Column(Text, nullable=False)
    suggestion = Column(Text, nullable=True)  # AI-proposed fix
    code_snippet = Column(Text, nullable=True)
    exploit_verified = Column(Boolean, nullable=True, default=None)
    exploit_log = Column(Text, nullable=True)
    remediation_minutes = Column(Integer, nullable=True, default=5)
    status = Column(String(20), nullable=True, default="OPEN")  # FindingStatus values
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    resolution_comment = Column(Text, nullable=True)
    complexity_score = Column(Integer, nullable=True, default=1)  # 1-20 cognitive complexity
    hotspot_status = Column(String(20), nullable=True)  # HotspotReviewStatus values, NULL for non-security
    rule_id = Column(String(120), nullable=True)  # Standard Rule ID mapping
    assigned_to_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    code_flow_steps = Column(Text, nullable=True)  # JSON-serialized steps for code flow trace
    risk_context = Column(String(50), nullable=True)  # auth-security / data-access / stability / general
    remediation_hint = Column(Text, nullable=True)
    validation_status = Column(String(20), nullable=True, default="PENDING")
    validation_log = Column(Text, nullable=True)

    analysis_run = relationship("AnalysisRun", back_populates="findings")
    assignee = relationship("User", foreign_keys=[assigned_to_id])
    comments = relationship("FindingComment", back_populates="finding", cascade="all, delete-orphan")


class FindingComment(Base):
    __tablename__ = "finding_comments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    finding_id = Column(Integer, ForeignKey("review_findings.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    text = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    finding = relationship("ReviewFinding", back_populates="comments")
    user = relationship("User")


class RuleConfiguration(Base):
    __tablename__ = "rule_configurations"
    __table_args__ = (
        UniqueConstraint("repo_id", "rule_id", name="uq_rule_config_repo_rule"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    repo_id = Column(Integer, ForeignKey("repositories.id"), nullable=False, index=True)
    rule_id = Column(String(120), nullable=False)
    enabled = Column(Boolean, default=True, nullable=False)
    custom_severity = Column(String(20), nullable=True)  # CRITICAL, HIGH, MEDIUM, etc.
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class RuleExclusion(Base):
    __tablename__ = "rule_exclusions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    repo_id = Column(Integer, ForeignKey("repositories.id"), nullable=False, index=True)
    rule_id = Column(String(120), nullable=False)
    path_pattern = Column(String(500), nullable=False)
    reason = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class RuleDefinition(Base):
    __tablename__ = "rule_definitions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    rule_id = Column(String(120), nullable=False, index=True)
    repo_id = Column(Integer, ForeignKey("repositories.id"), nullable=True, index=True)  # NULL = global/default rule
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    category = Column(String(20), nullable=False)  # BUG, SECURITY, etc.
    severity = Column(String(20), nullable=False)  # CRITICAL, HIGH, etc.
    impact = Column(Text, nullable=True)
    remediation = Column(Text, nullable=True)
    non_compliant = Column(Text, nullable=True)
    compliant = Column(Text, nullable=True)
    remediation_minutes = Column(Integer, default=10)
    is_custom = Column(Boolean, default=False)
    ast_tags = Column(String(200), nullable=True)  # Comma-separated list of AST construct keywords
    exclusions_json = Column(Text, nullable=True)  # JSON-serialized path exclusion list
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class RuleFeedback(Base):
    __tablename__ = "rule_feedbacks"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    finding_id = Column(Integer, ForeignKey("review_findings.id"), nullable=False, index=True)
    rule_id = Column(String(120), nullable=False)
    developer_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    feedback_type = Column(String(50), nullable=False)  # APPROVED, FALSE_POSITIVE, OUT_OF_SCOPE
    override_reason = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    finding = relationship("ReviewFinding")
    developer = relationship("User")


class GitHubInstallation(Base):
    __tablename__ = "github_installations"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    installation_id = Column(String(50), unique=True, nullable=False, index=True)
    account_name = Column(String(100), nullable=False)
    account_id = Column(BigInteger, nullable=False)
    avatar_url = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class ConnectedRepository(Base):
    __tablename__ = "connected_repositories"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    installation_id = Column(Integer, ForeignKey("github_installations.id"), nullable=False)
    github_repo_id = Column(BigInteger, unique=True, nullable=False, index=True)
    name = Column(String(150), nullable=False)
    owner_login = Column(String(100), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    token_cap_monthly = Column(Integer, nullable=True, default=1000000)  # default 1M tokens/month
    token_cap_per_pr = Column(Integer, nullable=True, default=100000)   # default 100K tokens/PR
    token_usage_monthly = Column(Integer, nullable=True, default=0)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class RepositoryOwnership(Base):
    __tablename__ = "repository_ownership"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    repository_id = Column(Integer, ForeignKey("connected_repositories.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class WorkflowNodeConfig(Base):
    __tablename__ = "workflow_node_configs"
    __table_args__ = (
        UniqueConstraint("tenant_id", "node_id", name="uq_workflow_tenant_node"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    node_id = Column(String(50), nullable=False, index=True)
    system_prompt = Column(Text, nullable=True)
    model_name = Column(String(100), nullable=True)
    temperature = Column(Float, default=0.1)
    max_tokens = Column(Integer, default=4096)
    is_active = Column(Boolean, default=True)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


# ── V3 Platform Upgrade New Models ──────────────────────────────────────────

class RuleExample(Base):
    __tablename__ = "rule_examples"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    rule_id = Column(String(120), nullable=False)
    example_type = Column(String(50), default="COMPLIANT")  # COMPLIANT, NON_COMPLIANT, EDGE_CASE
    language = Column(String(50), nullable=True)
    code_block = Column(Text, nullable=False)
    explanation = Column(Text, nullable=True)


class RuleVersion(Base):
    __tablename__ = "rule_versions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    rule_id = Column(String(120), nullable=False)
    version = Column(Integer, default=1)
    snapshot_json = Column(Text, nullable=False)
    approved_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    approved_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class ReviewSession(Base):
    __tablename__ = "review_sessions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    repo_id = Column(Integer, ForeignKey("repositories.id"), nullable=True, index=True)
    provider_pr_id = Column(String(255), nullable=True)
    pr_number = Column(Integer, nullable=False)
    base_sha = Column(String(40), nullable=True)
    head_sha = Column(String(40), nullable=True)
    trigger_type = Column(String(50), default="PR_OPENED")  # PR_OPENED, PR_UPDATED, MANUAL
    review_mode = Column(String(50), default="FULL")  # FULL, INCREMENTAL, SILENT
    review_intent = Column(String(50), nullable=True)  # FEATURE, BUGFIX, REFACTOR
    rule_snapshot_hash = Column(String(64), nullable=True)
    model_plan_json = Column(Text, nullable=True)
    status = Column(String(50), default="STARTED")  # STARTED, COMPLETED, FAILED
    started_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    completed_at = Column(DateTime(timezone=True), nullable=True)
    latency_ms = Column(Integer, default=0)


class ChangedFile(Base):
    __tablename__ = "changed_files"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    session_id = Column(Integer, ForeignKey("review_sessions.id"), nullable=False)
    file_path = Column(String(500), nullable=False)
    change_type = Column(String(50), default="MODIFIED")  # ADDED, MODIFIED, DELETED
    language = Column(String(50), nullable=True)
    risk_level = Column(String(50), default="LOW")
    stats_json = Column(Text, nullable=True)


class DiffHunk(Base):
    __tablename__ = "diff_hunks"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    session_id = Column(Integer, ForeignKey("review_sessions.id"), nullable=False)
    changed_file_id = Column(Integer, ForeignKey("changed_files.id"), nullable=False)
    hunk_header = Column(String(255), nullable=True)
    old_start = Column(Integer, nullable=True)
    new_start = Column(Integer, nullable=True)
    raw_diff = Column(Text, nullable=False)
    normalized_diff = Column(Text, nullable=True)


class ExtractedSignal(Base):
    __tablename__ = "extracted_signals"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    session_id = Column(Integer, ForeignKey("review_sessions.id"), nullable=False)
    changed_file_id = Column(Integer, ForeignKey("changed_files.id"), nullable=False)
    signal_type = Column(String(50), nullable=False)  # CONSTRUCT, IMPORT, SYMBOL
    signal_name = Column(String(255), nullable=False)
    signal_value = Column(String(500), nullable=True)
    confidence = Column(Float, default=1.0)


class StaticFindingRaw(Base):
    __tablename__ = "static_findings_raw"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    session_id = Column(Integer, ForeignKey("review_sessions.id"), nullable=False)
    source_tool = Column(String(100), nullable=False)  # ESLINT, SEMGREP, SONARQUBE
    source_rule_key = Column(String(255), nullable=True)
    raw_payload_json = Column(Text, nullable=False)


class FixValidationRun(Base):
    __tablename__ = "fix_validation_runs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    session_id = Column(Integer, ForeignKey("review_sessions.id"), nullable=False)
    finding_id = Column(Integer, ForeignKey("review_findings.id"), nullable=False, index=True)
    validation_profile = Column(String(100), nullable=False)
    commands_json = Column(Text, nullable=True)
    result_status = Column(String(50), default="UNVERIFIED")  # VERIFIED, PARTIALLY_VERIFIED, UNVERIFIED, FAILED
    stdout_path = Column(Text, nullable=True)
    stderr_path = Column(Text, nullable=True)
    artifact_manifest_json = Column(Text, nullable=True)
    duration_ms = Column(Integer, default=0)


class Waiver(Base):
    __tablename__ = "waivers"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    finding_id = Column(Integer, ForeignKey("review_findings.id"), nullable=True, index=True)
    rule_id = Column(String(120), nullable=False)
    repo_id = Column(Integer, ForeignKey("repositories.id"), nullable=True, index=True)
    reason_code = Column(String(100), nullable=False)
    reason_text = Column(Text, nullable=True)
    approver_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    status = Column(String(50), default="ACTIVE")  # ACTIVE, EXPIRED, REVOKED
    expires_at = Column(DateTime(timezone=True), nullable=True)
    ticket_link = Column(String(512), nullable=True)


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    actor_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    event_type = Column(String(100), nullable=False)
    entity_type = Column(String(100), nullable=True)
    entity_id = Column(Integer, nullable=True)
    payload_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class StandardsDocument(Base):
    __tablename__ = "standards_documents"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    title = Column(String(255), nullable=False)
    source_type = Column(String(100), default="UPLOAD")
    file_path = Column(String(512), nullable=True)
    content_hash = Column(String(64), nullable=True)
    status = Column(String(50), default="PROCESSING")
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class StandardsChunk(Base):
    __tablename__ = "standards_chunks"

    id = Column(Integer, primary_key=True, autoincrement=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    document_id = Column(Integer, ForeignKey("standards_documents.id"), nullable=False)
    chunk_index = Column(Integer, nullable=False)
    chunk_text = Column(Text, nullable=False)
    embedding_ref = Column(String(255), nullable=True)
    tags_json = Column(Text, nullable=True)




