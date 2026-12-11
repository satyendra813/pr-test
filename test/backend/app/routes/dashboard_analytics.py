"""
dashboard_analytics.py — Dashboard analytics overview and audit log routes.
"""
import json
import logging

from fastapi import APIRouter, Depends
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.auth import get_current_tenant_id, get_current_user
from app.db.models import (
    AnalysisRun,
    AuditEvent,
    FindingCategory,
    PullRequest,
    ReviewFinding,
    User,
)
from app.db.session import get_db
from app.routes.dashboard_shared import (
    _compute_runs_cost_totals,
    _serialize_enum_value,
    get_allowed_repo_ids,
)

logger = logging.getLogger("dashboard")

router = APIRouter()


# ── GET /analytics/overview ──────────────────────────────────────────────────

@router.get("/analytics/overview")
async def get_analytics_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Retrieve aggregated analytics isolated by the active tenant context."""
    allowed_repo_ids = get_allowed_repo_ids(db, current_user, tenant_id)
    repo_count = len(allowed_repo_ids)

    if not allowed_repo_ids:
        return {
            "total_repositories": 0,
            "total_pull_requests": 0,
            "open_findings": 0,
            "waived_findings": 0,
            "resolved_findings": 0,
            "total_technical_debt_minutes": 0,
            "average_risk_score": 0.0,
            "security_vulnerabilities": {"CRITICAL": 0, "HIGH": 0, "MEDIUM": 0, "LOW": 0, "INFO": 0},
            "activity_over_time": [],
            "trend_summary": {
                "trend_direction": "stable",
                "latest_risk_score": 0.0,
                "average_risk_score": 0.0,
                "runs_analyzed": 0,
            },
            "security_hotspots": [],
            "total_llm_cost_usd": 0.0,
            "avg_cost_per_pr_usd": 0.0,
            "total_tokens_used": 0,
        }

    pr_count = db.query(PullRequest).filter(PullRequest.repo_id.in_(allowed_repo_ids)).count()

    # Finding status counts in 1 GROUP BY query
    status_rows = (
        db.query(ReviewFinding.status, func.count(ReviewFinding.id))
        .join(AnalysisRun, ReviewFinding.run_id == AnalysisRun.id)
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(PullRequest.repo_id.in_(allowed_repo_ids))
        .group_by(ReviewFinding.status)
        .all()
    )
    status_map = {s: c for s, c in status_rows}
    open_count = status_map.get("OPEN", 0) + status_map.get(None, 0)
    waived_count = status_map.get("WAIVED", 0)
    resolved_count = status_map.get("RESOLVED", 0)

    total_debt_min = (
        db.query(func.sum(ReviewFinding.remediation_minutes))
        .join(AnalysisRun, ReviewFinding.run_id == AnalysisRun.id)
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(
            PullRequest.repo_id.in_(allowed_repo_ids),
            or_(ReviewFinding.status == "OPEN", ReviewFinding.status.is_(None)),
        )
        .scalar()
        or 0
    )

    avg_risk = (
        db.query(func.avg(AnalysisRun.risk_score))
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(PullRequest.repo_id.in_(allowed_repo_ids))
        .scalar()
        or 0.0
    )

    vulnerabilities = (
        db.query(ReviewFinding.severity, func.count(ReviewFinding.id))
        .join(AnalysisRun, ReviewFinding.run_id == AnalysisRun.id)
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(
            PullRequest.repo_id.in_(allowed_repo_ids),
            or_(ReviewFinding.status == "OPEN", ReviewFinding.status.is_(None)),
            ReviewFinding.category == FindingCategory.SECURITY,
        )
        .group_by(ReviewFinding.severity)
        .all()
    )
    vuln_dict = {_serialize_enum_value(sev, "INFO"): count for sev, count in vulnerabilities}

    recent_runs = (
        db.query(AnalysisRun)
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(PullRequest.repo_id.in_(allowed_repo_ids))
        .order_by(AnalysisRun.completed_at.desc().nulls_last(), AnalysisRun.started_at.desc())
        .limit(10)
        .all()
    )

    activity = [
        {
            "run_id": r.id,
            "commit_sha": (r.commit_sha or "")[:7],
            "conclusion": _serialize_enum_value(r.conclusion, "PENDING"),
            "issues_found": r.issues_found,
            "risk_score": r.risk_score,
            "completed_at": r.completed_at.isoformat() if r.completed_at else None,
        }
        for r in reversed(recent_runs)
    ]

    if activity:
        recent_scores = [item["risk_score"] for item in activity if item.get("risk_score") is not None]
        trend_direction = "improving" if len(recent_scores) >= 2 and recent_scores[-1] < recent_scores[0] else "stable"
        trend_summary = {
            "trend_direction": trend_direction,
            "latest_risk_score": round(float(recent_scores[-1]), 1) if recent_scores else 0.0,
            "average_risk_score": round(float(sum(recent_scores) / len(recent_scores)), 1) if recent_scores else 0.0,
            "runs_analyzed": len(recent_scores),
        }
    else:
        trend_summary = {
            "trend_direction": "stable",
            "latest_risk_score": 0.0,
            "average_risk_score": 0.0,
            "runs_analyzed": 0,
        }

    # Open security findings (hotspots) in 1 joined query (no N+1)
    hotspot_rows = (
        db.query(ReviewFinding, AnalysisRun, PullRequest)
        .join(AnalysisRun, ReviewFinding.run_id == AnalysisRun.id)
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(
            PullRequest.repo_id.in_(allowed_repo_ids),
            or_(ReviewFinding.status == "OPEN", ReviewFinding.status.is_(None)),
            ReviewFinding.category == FindingCategory.SECURITY,
        )
        .order_by(AnalysisRun.started_at.desc())
        .all()
    )

    hotspots_list = [
        {
            "id": h.id,
            "pr_id": pr_record.id,
            "pr_title": pr_record.title,
            "pr_number": pr_record.pr_number,
            "rule_id": h.rule_id,
            "title": h.title,
            "description": h.description,
            "file_path": h.file_path,
            "line_number": h.line_number,
            "severity": _serialize_enum_value(h.severity, "INFO"),
            "status": h.status,
            "hotspot_status": h.hotspot_status,
            "created_at": run_record.started_at.isoformat() if run_record.started_at else None,
        }
        for h, run_record, pr_record in hotspot_rows
    ]

    cost_totals = _compute_runs_cost_totals(db, allowed_repo_ids)
    total_llm_cost = cost_totals["total_llm_cost_usd"]
    avg_cost_per_pr = round(total_llm_cost / pr_count, 6) if pr_count > 0 else 0.0

    return {
        "total_repositories": repo_count,
        "total_pull_requests": pr_count,
        "open_findings": open_count,
        "waived_findings": waived_count,
        "resolved_findings": resolved_count,
        "total_technical_debt_minutes": int(total_debt_min),
        "average_risk_score": round(float(avg_risk), 1),
        "total_llm_cost_usd": total_llm_cost,
        "avg_cost_per_pr_usd": avg_cost_per_pr,
        "total_tokens_used": cost_totals["total_tokens_used"],
        "security_vulnerabilities": {
            "CRITICAL": vuln_dict.get("CRITICAL", 0),
            "HIGH": vuln_dict.get("HIGH", 0),
            "MEDIUM": vuln_dict.get("MEDIUM", 0),
            "LOW": vuln_dict.get("LOW", 0),
            "INFO": vuln_dict.get("INFO", 0),
        },
        "activity_over_time": activity,
        "trend_summary": trend_summary,
        "security_hotspots": hotspots_list,
    }


# ── GET /audit/logs ──────────────────────────────────────────────────────────

@router.get("/audit/logs")
async def get_audit_logs(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Retrieve system audit logs scoped to the active tenant."""
    logs = (
        db.query(AuditEvent)
        .filter(AuditEvent.tenant_id == tenant_id)
        .order_by(AuditEvent.created_at.desc())
        .limit(100)
        .all()
    )

    return {
        "logs": [
            {
                "id": log.id,
                "created_at": log.created_at.isoformat() if log.created_at else None,
                "user_id": log.actor_id,
                "action": log.event_type,
                "entity_type": log.entity_type,
                "entity_id": log.entity_id,
                "ip_address": None,
                "payload": log.payload_json if isinstance(log.payload_json, str) else json.dumps(log.payload_json or {}),
            }
            for log in logs
        ]
    }
