"""
dashboard_findings.py — Dashboard finding lifecycle, feedback, hotspot, assignment, comment, waiver, and user routes.
"""
import json
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import get_current_tenant_id, get_current_user
from app.db.models import (
    AnalysisRun,
    AuditEvent,
    FindingComment,
    FindingStatus,
    HotspotReviewStatus,
    PullRequest,
    RuleFeedback,
    TenantMembership,
    User,
    Waiver,
)
from app.db.session import get_db
from app.routes.dashboard_shared import (
    AssignRequest,
    CommentRequest,
    FindingStatusUpdate,
    HotspotStatusUpdate,
    RuleFeedbackCreate,
    WaiverRequest,
    _call_with_accepted_kwargs,
    _get_tenant_finding,
    _recalculate_quality_gate_safe,
    _serialize_enum_value,
)

logger = logging.getLogger("dashboard")

router = APIRouter()


# ── POST /findings/{finding_id}/feedback ────────────────────────────────────

@router.post("/findings/{finding_id}/feedback")
async def create_finding_feedback(
    finding_id: int,
    req: RuleFeedbackCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """
    Log developer feedback and override decisions for a rule violation finding.
    Recalculates Quality Gate status and records false-positive learnings into Repo Memory.
    """
    finding = _get_tenant_finding(db, finding_id, tenant_id)
    if not finding:
        raise HTTPException(status_code=404, detail="Finding not found")

    feedback = RuleFeedback(
        tenant_id=tenant_id,
        finding_id=finding.id,
        rule_id=finding.rule_id or "RULE-CUSTOM-UNKNOWN",
        developer_id=current_user.id,
        feedback_type=req.feedback_type,
        override_reason=req.override_reason,
    )
    db.add(feedback)

    if req.feedback_type == "APPROVED":
        finding.status = FindingStatus.CONFIRMED.value
    elif req.feedback_type == "FALSE_POSITIVE":
        finding.status = FindingStatus.FALSE_POSITIVE.value
        finding.resolved_at = datetime.now(timezone.utc)
        finding.resolution_comment = f"Dismissed as false positive: {req.override_reason or ''}"
    elif req.feedback_type == "OUT_OF_SCOPE":
        finding.status = FindingStatus.WONT_FIX.value
        finding.resolved_at = datetime.now(timezone.utc)
        finding.resolution_comment = f"Out of scope / won't fix: {req.override_reason or ''}"

    db.commit()

    quality_gate_status = _recalculate_quality_gate_safe(db, finding.run_id)

    # Record FALSE_POSITIVE into repository memory so future reviews avoid repeating it
    if req.feedback_type == "FALSE_POSITIVE":
        try:
            run = db.query(AnalysisRun).filter(AnalysisRun.id == finding.run_id).first()
            pr = db.query(PullRequest).filter(PullRequest.id == run.pr_id).first() if run else None
            if pr:
                from app.agent.repo_memory import repo_memory_service
                learning_text = (
                    f"False positive for rule {finding.rule_id or 'UNKNOWN'} in {finding.file_path}: "
                    f"{finding.title}. Reason: {req.override_reason or 'Dismissed by developer.'}"
                )
                _call_with_accepted_kwargs(
                    repo_memory_service.add_learning,
                    repo_id=pr.repo_id,
                    tenant_id=tenant_id,
                    rule_id=finding.rule_id or "RULE-CUSTOM-UNKNOWN",
                    file_path=finding.file_path,
                    learning=learning_text,
                    learning_text=learning_text,
                    reason=req.override_reason or "",
                )
        except Exception as mem_err:
            logger.debug(f"Could not store false-positive learning in repo memory: {mem_err}")

    return {
        "status": "success",
        "finding_id": finding.id,
        "new_status": finding.status,
        "feedback_type": req.feedback_type,
        "quality_gate_status": quality_gate_status,
    }


# ── PATCH /findings/{finding_id}/status ────────────────────────────────────

@router.patch("/findings/{finding_id}/status")
async def update_finding_status(
    finding_id: int,
    req: FindingStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Update the lifecycle status of a finding and recalculate Quality Gate."""
    finding = _get_tenant_finding(db, finding_id, tenant_id)
    if not finding:
        raise HTTPException(status_code=404, detail="Finding not found")

    valid_statuses = [s.value for s in FindingStatus]
    if req.status not in valid_statuses:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status '{req.status}'. Must be one of: {valid_statuses}",
        )

    finding.status = req.status
    if req.comment:
        finding.resolution_comment = req.comment

    if req.status in ("RESOLVED", "WONT_FIX", "FALSE_POSITIVE", "WAIVED"):
        finding.resolved_at = datetime.now(timezone.utc)
    else:
        finding.resolved_at = None

    db.commit()

    quality_gate_status = _recalculate_quality_gate_safe(db, finding.run_id)

    return {
        "id": finding.id,
        "status": finding.status,
        "resolved_at": finding.resolved_at.isoformat() if finding.resolved_at else None,
        "resolution_comment": finding.resolution_comment,
        "quality_gate_status": quality_gate_status,
    }


# ── PATCH /findings/{finding_id}/hotspot ───────────────────────────────────

@router.patch("/findings/{finding_id}/hotspot")
async def update_hotspot_status(
    finding_id: int,
    req: HotspotStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Update the security hotspot review status (Safe / Not Safe / To Review)."""
    finding = _get_tenant_finding(db, finding_id, tenant_id)
    if not finding:
        raise HTTPException(status_code=404, detail="Finding not found")

    if finding.category and _serialize_enum_value(finding.category, "") != "SECURITY":
        raise HTTPException(
            status_code=400,
            detail="Only SECURITY findings can have hotspot review status",
        )

    valid_statuses = [s.value for s in HotspotReviewStatus]
    if req.status not in valid_statuses:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid hotspot status '{req.status}'. Must be one of: {valid_statuses}",
        )

    finding.hotspot_status = req.status
    db.commit()

    return {
        "id": finding.id,
        "hotspot_status": finding.hotspot_status,
    }


# ── PATCH /findings/{finding_id}/assign ────────────────────────────────────

@router.patch("/findings/{finding_id}/assign")
async def assign_finding(
    finding_id: int,
    req: AssignRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Assign or unassign a finding to a developer within the active tenant."""
    finding = _get_tenant_finding(db, finding_id, tenant_id)
    if not finding:
        raise HTTPException(status_code=404, detail="Finding not found")

    if not req.username:
        finding.assigned_to_id = None
        db.commit()
        return {"id": finding.id, "assigned_to_id": None, "assignee": None}

    user = (
        db.query(User)
        .join(TenantMembership, TenantMembership.user_id == User.id)
        .filter(
            User.username == req.username,
            TenantMembership.tenant_id == tenant_id,
        )
        .first()
    )
    if not user:
        raise HTTPException(status_code=404, detail=f"User '{req.username}' not found in this workspace")

    finding.assigned_to_id = user.id
    db.commit()

    return {
        "id": finding.id,
        "assigned_to_id": user.id,
        "assignee": {
            "username": user.username,
            "avatar_url": user.avatar_url,
        },
    }


# ── POST /findings/{finding_id}/comments ───────────────────────────────────

@router.post("/findings/{finding_id}/comments")
async def add_finding_comment(
    finding_id: int,
    req: CommentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Add a developer comment to an issue finding."""
    finding = _get_tenant_finding(db, finding_id, tenant_id)
    if not finding:
        raise HTTPException(status_code=404, detail="Finding not found")

    comment = FindingComment(
        tenant_id=tenant_id,
        finding_id=finding.id,
        user_id=current_user.id,
        text=req.text,
    )
    db.add(comment)
    db.commit()
    db.refresh(comment)

    return {
        "id": comment.id,
        "finding_id": comment.finding_id,
        "text": comment.text,
        "username": current_user.username,
        "avatar_url": current_user.avatar_url,
        "created_at": comment.created_at.isoformat() if comment.created_at else None,
    }


# ── PATCH /findings/{finding_id}/waive ──────────────────────────────────────

@router.patch("/findings/{finding_id}/waive")
async def waive_finding(
    finding_id: int,
    req: WaiverRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """
    Waive a specific code finding with a custom reason.
    Transitions status to WAIVED, records Waiver + AuditEvent, and recalculates Quality Gate.
    """
    finding = _get_tenant_finding(db, finding_id, tenant_id)
    if not finding:
        raise HTTPException(status_code=404, detail="Finding not found")

    run = db.query(AnalysisRun).filter(AnalysisRun.id == finding.run_id).first()
    pr = db.query(PullRequest).filter(PullRequest.id == run.pr_id).first() if run else None

    finding.status = FindingStatus.WAIVED.value
    finding.resolved_at = datetime.now(timezone.utc)
    finding.resolution_comment = req.reason

    waiver = Waiver(
        tenant_id=tenant_id,
        repo_id=pr.repo_id if pr else None,
        finding_id=finding.id,
        rule_id=finding.rule_id or "RULE-UNSPECIFIED",
        reason_code="MANUAL_WAIVER",
        reason_text=req.reason,
        approver_id=current_user.id,
        expires_at=req.expires_at,
        status="ACTIVE",
    )
    db.add(waiver)

    audit = AuditEvent(
        tenant_id=tenant_id,
        actor_id=current_user.id,
        event_type="WAIVER_CREATE",
        entity_type="FINDING",
        entity_id=finding_id,
        payload_json=json.dumps({
            "reason": req.reason,
            "expires_at": req.expires_at.isoformat() if req.expires_at else None,
            "rule_id": finding.rule_id,
        }),
    )
    db.add(audit)
    db.commit()

    quality_gate_status = _recalculate_quality_gate_safe(db, finding.run_id)

    return {
        "status": "success",
        "message": f"Finding {finding_id} successfully waived.",
        "finding_status": finding.status,
        "quality_gate_status": quality_gate_status,
    }


# ── GET /users ─────────────────────────────────────────────────────────────

@router.get("/users")
async def get_all_users(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """List users belonging to the active tenant for selection in dropdowns."""
    users = (
        db.query(User)
        .join(TenantMembership, TenantMembership.user_id == User.id)
        .filter(TenantMembership.tenant_id == tenant_id)
        .all()
    )
    return {
        "users": [
            {
                "id": u.id,
                "username": u.username,
                "avatar_url": u.avatar_url,
            }
            for u in users
        ]
    }
