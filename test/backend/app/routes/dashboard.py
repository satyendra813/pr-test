"""
dashboard.py — REST API router aggregator for the review dashboard.

All endpoints enforce JWT authentication (`get_current_user`) and
tenant isolation (`get_current_tenant_id`).
"""
from fastapi import APIRouter

from app.routes.dashboard_analytics import router as analytics_router
from app.routes.dashboard_findings import router as findings_router
from app.routes.dashboard_prs import router as prs_router
from app.routes.dashboard_rules import router as rules_router
from app.routes.dashboard_shared import (  # noqa: F401
    AssignRequest,
    BatchRuleSaveRequest,
    ChatRequest,
    CommentRequest,
    CommitFixRequest,
    FindingStatusUpdate,
    HotspotStatusUpdate,
    PlaygroundSimulateRequest,
    RuleConfigUpdate,
    RuleDefinitionCreate,
    RuleExclusionCreate,
    RuleFeedbackCreate,
    RuleGenerateRequest,
    RuleSimulateRequest,
    WaiverRequest,
    _call_with_accepted_kwargs,
    _compute_runs_cost_totals,
    _get_repo_github_client,
    _get_tenant_finding,
    _get_tenant_pr,
    _normalize_chunk_content,
    _recalculate_quality_gate_safe,
    _resolve_repository,
    _safe_exc_str,
    _safe_json_loads,
    _serialize_enum_value,
    _serialize_run_cost,
    _tenant_match,
    get_allowed_repo_ids,
    logger,
    serialize_review_finding,
)

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])
router.include_router(prs_router)
router.include_router(findings_router)
router.include_router(rules_router)
router.include_router(analytics_router)
