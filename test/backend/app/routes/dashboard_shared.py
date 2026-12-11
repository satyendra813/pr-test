"""
dashboard_shared.py — Shared Pydantic schemas and helper utilities for dashboard routes.
"""
import inspect
import json
import logging
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from github import Github
from pydantic import BaseModel
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.config import settings
from app.db.models import (
    AnalysisRun,
    ConnectedRepository,
    GitHubInstallation,
    PullRequest,
    Repository,
    RepositoryOwnership,
    ReviewFinding,
    User,
)
from app.utils.github_app import get_gh_client_sync

logger = logging.getLogger("dashboard")


# ── Serialization & Helper Utilities ────────────────────────────────────────

def _serialize_enum_value(value: Any, default: str = "INFO") -> str:
    if value is None:
        return default
    if hasattr(value, "value"):
        return value.value
    return str(value)


def _safe_json_loads(raw: Any, default: Any) -> Any:
    if raw is None:
        return default
    if isinstance(raw, (list, dict)):
        return raw
    if not isinstance(raw, str) or not raw.strip():
        return default
    try:
        return json.loads(raw)
    except Exception:
        return default


def _normalize_chunk_content(content: Any) -> str:
    """Normalize LangChain streaming chunk content (str or list of parts) into plain text."""
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict):
                text = item.get("text") or item.get("content") or ""
                if text:
                    parts.append(str(text))
            else:
                parts.append(str(item))
        return "".join(parts)
    return str(content)


def _call_with_accepted_kwargs(fn: Any, **kwargs: Any) -> Any:
    """Invoke a callable with only the keyword arguments it accepts (unless it has **kwargs)."""
    sig = inspect.signature(fn)
    params = sig.parameters
    if any(p.kind == inspect.Parameter.VAR_KEYWORD for p in params.values()):
        return fn(**kwargs)
    filtered = {k: v for k, v in kwargs.items() if k in params}
    return fn(**filtered)


def serialize_review_finding(finding: ReviewFinding) -> Dict[str, Any]:
    """Serialize a review finding into the API payload, including enriched metadata."""
    code_flow_steps = _safe_json_loads(getattr(finding, "code_flow_steps", None), [])
    if not isinstance(code_flow_steps, list):
        code_flow_steps = []

    return {
        "id": finding.id,
        "file_path": finding.file_path,
        "line_number": finding.line_number,
        "end_line_number": getattr(finding, "end_line_number", None),
        "specialist_agent": getattr(finding, "specialist_agent", None),
        "category": _serialize_enum_value(getattr(finding, "category", None), "INFO"),
        "severity": _serialize_enum_value(getattr(finding, "severity", None), "INFO"),
        "title": finding.title,
        "description": finding.description,
        "suggestion": finding.suggestion,
        "code_snippet": finding.code_snippet,
        "exploit_verified": finding.exploit_verified,
        "exploit_log": finding.exploit_log,
        "remediation_minutes": finding.remediation_minutes or 5,
        "status": finding.status or "OPEN",
        "resolved_at": finding.resolved_at.isoformat() if getattr(finding, "resolved_at", None) else None,
        "resolution_comment": finding.resolution_comment,
        "complexity_score": finding.complexity_score or 1,
        "hotspot_status": finding.hotspot_status,
        "rule_id": finding.rule_id,
        "code_flow_steps": code_flow_steps,
        "assigned_to_id": finding.assigned_to_id,
        "assignee": {
            "username": finding.assignee.username,
            "avatar_url": finding.assignee.avatar_url,
        } if getattr(finding, "assignee", None) else None,
        "comments": [
            {
                "id": c.id,
                "text": c.text,
                "username": c.user.username if getattr(c, "user", None) else "unknown",
                "avatar_url": c.user.avatar_url if getattr(c, "user", None) else None,
                "created_at": c.created_at.isoformat() if c.created_at else None,
            }
            for c in getattr(finding, "comments", []) or []
        ],
        "risk_context": getattr(finding, "risk_context", None),
        "remediation_hint": getattr(finding, "remediation_hint", None),
        "validation_status": getattr(finding, "validation_status", None),
        "validation_log": getattr(finding, "validation_log", None),
    }


def _serialize_run_cost(run: AnalysisRun) -> Dict[str, Any]:
    """Return exact metered token/cost data for an AnalysisRun, or deterministic legacy estimate."""
    from app.agent.cost_tracker import estimate_legacy_run_cost

    prompt_tok = int(getattr(run, "prompt_tokens", None) or 0)
    completion_tok = int(getattr(run, "completion_tokens", None) or 0)
    total_tok = int(getattr(run, "total_tokens", None) or 0)
    cost_usd = float(getattr(run, "estimated_cost_usd", None) or 0.0)
    breakdown = _safe_json_loads(getattr(run, "cost_breakdown_json", None), [])
    if not isinstance(breakdown, list):
        breakdown = []

    if total_tok > 0 or cost_usd > 0.0 or breakdown:
        return {
            "prompt_tokens": prompt_tok,
            "completion_tokens": completion_tok,
            "total_tokens": total_tok or (prompt_tok + completion_tok),
            "estimated_cost_usd": round(cost_usd, 6),
            "cost_breakdown": breakdown,
            "cost_is_estimated": False,
        }

    est = estimate_legacy_run_cost(
        executed_model=getattr(run, "executed_model", None),
        lines_analyzed=int(getattr(run, "lines_analyzed", None) or 0),
        files_analyzed=int(getattr(run, "files_analyzed", None) or 0),
        summary_len=len(getattr(run, "summary", None) or ""),
        issues_found=int(getattr(run, "issues_found", None) or 0),
    )
    return {
        "prompt_tokens": est["prompt_tokens"],
        "completion_tokens": est["completion_tokens"],
        "total_tokens": est["total_tokens"],
        "estimated_cost_usd": est["estimated_cost_usd"],
        "cost_breakdown": [],
        "cost_is_estimated": True,
    }


def _compute_runs_cost_totals(db: Session, repo_ids: List[int]) -> Dict[str, Any]:
    """Compute cumulative LLM spend and token totals across all runs for repo_ids in 1 lightweight query."""
    from app.agent.cost_tracker import estimate_legacy_run_cost

    rows = (
        db.query(
            AnalysisRun.pr_id,
            AnalysisRun.executed_model,
            AnalysisRun.lines_analyzed,
            AnalysisRun.files_analyzed,
            AnalysisRun.issues_found,
            func.length(AnalysisRun.summary),
            AnalysisRun.prompt_tokens,
            AnalysisRun.completion_tokens,
            AnalysisRun.total_tokens,
            AnalysisRun.estimated_cost_usd,
        )
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(PullRequest.repo_id.in_(repo_ids))
        .all()
    )

    total_cost = 0.0
    total_tokens = 0
    pr_totals: Dict[int, Dict[str, Any]] = {}
    for pr_id, model, lines_an, files_an, issues, sum_len, p_tok, c_tok, t_tok, cost in rows:
        t_val = int(t_tok or 0)
        c_val = float(cost or 0.0)
        p_val = int(p_tok or 0)
        comp_val = int(c_tok or 0)
        is_est = False
        if t_val == 0 and c_val == 0.0:
            est = estimate_legacy_run_cost(model, lines_an or 0, files_an or 0, sum_len or 0, issues or 0)
            p_val = est["prompt_tokens"]
            comp_val = est["completion_tokens"]
            t_val = est["total_tokens"]
            c_val = est["estimated_cost_usd"]
            is_est = True

        total_cost += c_val
        total_tokens += t_val
        entry = pr_totals.setdefault(
            pr_id,
            {"cost_usd": 0.0, "total_tokens": 0, "prompt_tokens": 0, "completion_tokens": 0, "run_count": 0, "is_estimated": False},
        )
        entry["cost_usd"] = round(entry["cost_usd"] + c_val, 6)
        entry["total_tokens"] += t_val
        entry["prompt_tokens"] += p_val
        entry["completion_tokens"] += comp_val
        entry["run_count"] += 1
        entry["is_estimated"] = entry["is_estimated"] or is_est

    return {
        "total_llm_cost_usd": round(total_cost, 6),
        "total_tokens_used": total_tokens,
        "pr_totals": pr_totals,
    }


def _safe_exc_str(exc: Exception) -> str:
    """Safely format exceptions including PyGithub GithubException with raw bytes payloads."""
    try:
        return str(exc)
    except Exception:
        status = getattr(exc, "status", None)
        data = getattr(exc, "data", None)
        if isinstance(data, (bytes, bytearray)):
            data = data.decode("utf-8", errors="replace")
        if status is not None or data is not None:
            return f"GitHub API error (status={status}): {data}"
        return repr(exc)


def _tenant_match(col, tenant_id: int):
    """Match integer tenant_id safely across both PostgreSQL INT and legacy SQLite VARCHAR(36) columns."""
    if settings.DATABASE_URL.startswith("sqlite"):
        return or_(col == tenant_id, col == str(tenant_id))
    return col == tenant_id


def get_allowed_repo_ids(db: Session, current_user: User, tenant_id: int) -> List[int]:
    """Return Repository IDs scoped strictly to the verified active tenant (plus owned unmigrated repos)."""
    repos = db.query(Repository.id).filter(_tenant_match(Repository.tenant_id, tenant_id)).all()
    repo_ids = {r[0] for r in repos}

    # Include any Repository linked to a ConnectedRepository owned by current_user whose tenant_id is NULL or tenant_id
    if current_user is not None:
        owned_crs = (
            db.query(ConnectedRepository)
            .join(RepositoryOwnership, RepositoryOwnership.repository_id == ConnectedRepository.id)
            .filter(
                RepositoryOwnership.user_id == current_user.id,
                or_(ConnectedRepository.tenant_id.is_(None), _tenant_match(ConnectedRepository.tenant_id, tenant_id)),
            )
            .all()
        )
        if owned_crs:
            gh_ids = [cr.github_repo_id for cr in owned_crs if cr.github_repo_id is not None]
            full_names = [f"{cr.owner_login}/{cr.name}" for cr in owned_crs if cr.owner_login and cr.name]
            filters = []
            if gh_ids:
                filters.append(Repository.github_repo_id.in_(gh_ids))
            if full_names:
                filters.append(Repository.full_name.in_(full_names))
            if filters:
                matched = (
                    db.query(Repository.id)
                    .filter(
                        or_(*filters),
                        or_(Repository.tenant_id.is_(None), _tenant_match(Repository.tenant_id, tenant_id)),
                    )
                    .all()
                )
                repo_ids.update(r[0] for r in matched)

    return sorted(repo_ids)


def _resolve_repository(db: Session, repo_id: int, tenant_id: int) -> Optional[Repository]:
    """Resolve Repository scoped to tenant_id. Checks Repository.id first, then ConnectedRepository.id."""
    repo = db.query(Repository).filter(
        Repository.id == repo_id,
        _tenant_match(Repository.tenant_id, tenant_id),
    ).first()
    if repo:
        return repo

    connected = db.query(ConnectedRepository).filter(
        ConnectedRepository.id == repo_id,
        _tenant_match(ConnectedRepository.tenant_id, tenant_id),
    ).first()
    if not connected:
        return None

    full_name = f"{connected.owner_login}/{connected.name}"
    repo = db.query(Repository).filter(
        _tenant_match(Repository.tenant_id, tenant_id),
        or_(
            Repository.github_repo_id == connected.github_repo_id,
            Repository.full_name == full_name,
        ),
    ).first()
    if not repo:
        repo = Repository(
            github_repo_id=connected.github_repo_id,
            full_name=full_name,
            default_branch="main",
            webhook_active=connected.is_active,
            tenant_id=tenant_id,
        )
        db.add(repo)
        db.commit()
        db.refresh(repo)
    return repo


def _get_tenant_pr(db: Session, pr_id: int, tenant_id: int) -> Optional[PullRequest]:
    """Fetch a PullRequest verified to belong to tenant_id."""
    return (
        db.query(PullRequest)
        .join(Repository, PullRequest.repo_id == Repository.id)
        .filter(
            PullRequest.id == pr_id,
            _tenant_match(Repository.tenant_id, tenant_id),
        )
        .first()
    )


def _get_tenant_finding(db: Session, finding_id: int, tenant_id: int) -> Optional[ReviewFinding]:
    """Fetch a ReviewFinding verified to belong to tenant_id."""
    return (
        db.query(ReviewFinding)
        .join(AnalysisRun, ReviewFinding.run_id == AnalysisRun.id)
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .join(Repository, PullRequest.repo_id == Repository.id)
        .filter(
            ReviewFinding.id == finding_id,
            _tenant_match(Repository.tenant_id, tenant_id),
        )
        .first()
    )


def _get_repo_github_client(
    db: Session,
    repo: Repository,
    current_user: User,
) -> Tuple[Github, Optional[str]]:
    """
    Resolve GitHub App installation_id (if any) for `repo` and build a PyGithub client
    via `get_gh_client_sync`, ignoring mock_ user tokens.
    """
    installation_id: Optional[str] = None
    connected_repo = None
    if repo.github_repo_id is not None:
        connected_repo = db.query(ConnectedRepository).filter(
            ConnectedRepository.github_repo_id == repo.github_repo_id
        ).first()
    if not connected_repo and "/" in (repo.full_name or ""):
        owner_login, name = repo.full_name.split("/", 1)
        connected_repo = db.query(ConnectedRepository).filter(
            ConnectedRepository.owner_login == owner_login,
            ConnectedRepository.name == name,
        ).first()

    if connected_repo and connected_repo.installation_id:
        inst = db.query(GitHubInstallation).filter(
            GitHubInstallation.id == connected_repo.installation_id
        ).first()
        if inst and inst.installation_id and inst.installation_id != "oauth":
            if settings.GITHUB_APP_ID and settings.GITHUB_APP_PRIVATE_KEY:
                installation_id = str(inst.installation_id)

    token_override: Optional[str] = None
    if current_user and current_user.access_token and not current_user.access_token.startswith("mock_"):
        token_override = current_user.access_token

    gh_client = get_gh_client_sync(
        installation_id=installation_id,
        token_override=token_override,
    )
    return gh_client, installation_id


def _recalculate_quality_gate_safe(db: Session, run_id: int) -> Optional[str]:
    """Recalculate quality gate status for an AnalysisRun after a finding state change."""
    try:
        from app.agent.quality_gate import recalculate_run_quality_gate
        res = recalculate_run_quality_gate(db, run_id)
        if isinstance(res, str):
            return res
        if isinstance(res, dict):
            return res.get("status") or res.get("quality_gate_status")
        if hasattr(res, "status"):
            return res.status
    except Exception as e:
        logger.warning(f"Quality gate recalculation failed for run {run_id}: {e}")

    run = db.query(AnalysisRun).filter(AnalysisRun.id == run_id).first()
    return (run.quality_gate_status or "PASSED") if run else None


# ── Pydantic Schemas ────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    message: str
    history: List[Dict[str, Any]] = []


class CommitFixRequest(BaseModel):
    file_path: str
    original_content: str
    fixed_content: str
    commit_message: str = "fix: apply AI-suggested code improvement"


class FindingStatusUpdate(BaseModel):
    status: str  # OPEN, CONFIRMED, RESOLVED, WONT_FIX, FALSE_POSITIVE, WAIVED
    comment: str = ""


class HotspotStatusUpdate(BaseModel):
    status: str  # SAFE, NOT_SAFE, TO_REVIEW


class RuleFeedbackCreate(BaseModel):
    feedback_type: str  # APPROVED, FALSE_POSITIVE, OUT_OF_SCOPE
    override_reason: Optional[str] = None


class RuleConfigUpdate(BaseModel):
    enabled: bool
    custom_severity: Optional[str] = None


class RuleDefinitionCreate(BaseModel):
    rule_id: str
    title: str
    description: str
    category: str
    severity: str
    impact: Optional[str] = None
    remediation: Optional[str] = None
    non_compliant: Optional[str] = None
    compliant: Optional[str] = None
    remediation_minutes: int = 10
    repo_id: Optional[int] = None


class RuleExclusionCreate(BaseModel):
    path_pattern: str
    reason: Optional[str] = None


class RuleGenerateRequest(BaseModel):
    technologies: str  # comma-separated list of technologies
    description: str = ""
    repo_id: Optional[int] = None


class BatchRuleSaveRequest(BaseModel):
    repo_id: int
    rules: List[RuleDefinitionCreate]


class AssignRequest(BaseModel):
    username: Optional[str] = None


class CommentRequest(BaseModel):
    text: str


class WaiverRequest(BaseModel):
    reason: str
    expires_at: Optional[datetime] = None


class RuleSimulateRequest(BaseModel):
    code_snippet: str


class PlaygroundSimulateRequest(BaseModel):
    system_prompt: str
    diff: str
    provider_type: str = "google"
    model: Optional[str] = None
    repo_id: Optional[int] = None
