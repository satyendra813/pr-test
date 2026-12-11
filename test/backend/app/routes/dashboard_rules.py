"""
dashboard_rules.py — Dashboard coding standards, quality rules, exclusions, telemetry, repo memory, and playground routes.
"""
import asyncio
import hashlib
import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.auth import get_current_tenant_id, get_current_user
from app.config import settings
from app.db.models import (
    AnalysisRun,
    AuditEvent,
    FindingStatus,
    PullRequest,
    ReviewFinding,
    RuleConfiguration,
    RuleDefinition,
    RuleExclusion,
    StandardsChunk,
    StandardsDocument,
    User,
)
from app.db.session import get_db
from app.routes.dashboard_shared import (
    BatchRuleSaveRequest,
    PlaygroundSimulateRequest,
    RuleConfigUpdate,
    RuleDefinitionCreate,
    RuleExclusionCreate,
    RuleGenerateRequest,
    RuleSimulateRequest,
    _call_with_accepted_kwargs,
    _get_repo_github_client,
    _normalize_chunk_content,
    _resolve_repository,
    _safe_exc_str,
    get_allowed_repo_ids,
)

logger = logging.getLogger("dashboard")

router = APIRouter()


# ── POST /standards/upload ──────────────────────────────────────────────────

@router.post("/standards/upload")
async def upload_coding_standards(
    file: UploadFile = File(...),
    source: str = Form("uploaded_doc"),
    category: str = Form("general"),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
):
    """
    Upload a text or markdown document containing coding guidelines.
    Splits by sections, writes DB rows, and populates ChromaDB vector store.
    """
    try:
        content_bytes = await file.read()
        content_text = content_bytes.decode("utf-8")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to parse uploaded document: {e}")

    paragraphs = [p.strip() for p in content_text.split("\n\n") if p.strip()]
    if not paragraphs:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    from app.agent.rag import rag_store

    doc = StandardsDocument(
        tenant_id=tenant_id,
        title=file.filename or "untitled.md",
        source_type="UPLOAD",
        content_hash=hashlib.sha256(content_bytes).hexdigest(),
        status="READY",
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    added_count = 0
    for i, para in enumerate(paragraphs):
        if len(para) < 20:
            continue
        standard_id = f"uploaded-{uuid.uuid4().hex[:8]}-{i}"
        chunk = StandardsChunk(
            tenant_id=tenant_id,
            document_id=doc.id,
            chunk_index=i,
            chunk_text=para,
            embedding_ref=standard_id,
        )
        db.add(chunk)

        rag_store.add_standard(
            standard_id=standard_id,
            text=para,
            source=source,
            category=category,
            tenant_id=tenant_id,
        )
        added_count += 1

    db.commit()

    return {
        "status": "success",
        "message": f"Successfully parsed and saved {added_count} custom rules in ChromaDB and DB.",
        "filename": file.filename,
        "document_id": doc.id,
    }


# ── GET /repos/{repo_id}/rules ─────────────────────────────────────────────

@router.get("/repos/{repo_id}/rules")
async def get_repo_rules(
    repo_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """List quality profile rules for a repository (global + tenant/repo-specific)."""
    repo = _resolve_repository(db, repo_id, tenant_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")

    db_rules = (
        db.query(RuleDefinition)
        .filter(
            or_(
                RuleDefinition.repo_id.is_(None),
                RuleDefinition.repo_id == repo.id,
            ),
            or_(
                RuleDefinition.tenant_id.is_(None),
                RuleDefinition.tenant_id == tenant_id,
            ),
        )
        .all()
    )
    if not db_rules:
        from app.agent.rules_catalog import RULES_CATALOG
        for rid, rdata in RULES_CATALOG.items():
            db.add(RuleDefinition(
                rule_id=rid,
                repo_id=None,
                title=rdata["title"],
                description=rdata["description"],
                category=rdata["category"],
                severity=rdata["severity"],
                impact=rdata.get("impact"),
                remediation=rdata["remediation"],
                non_compliant=rdata["non_compliant"],
                compliant=rdata["compliant"],
                remediation_minutes=rdata.get("remediation_minutes", 10),
                is_custom=False,
            ))
        db.commit()
        db_rules = (
            db.query(RuleDefinition)
            .filter(
                or_(
                    RuleDefinition.repo_id.is_(None),
                    RuleDefinition.repo_id == repo.id,
                ),
                or_(
                    RuleDefinition.tenant_id.is_(None),
                    RuleDefinition.tenant_id == tenant_id,
                ),
            )
            .all()
        )

    configs = db.query(RuleConfiguration).filter(RuleConfiguration.repo_id == repo.id).all()
    config_map = {c.rule_id: c for c in configs}

    new_configs_needed = False
    for r in db_rules:
        if r.rule_id not in config_map:
            cfg = RuleConfiguration(
                tenant_id=tenant_id,
                repo_id=repo.id,
                rule_id=r.rule_id,
                enabled=True,
                custom_severity=None,
            )
            db.add(cfg)
            config_map[r.rule_id] = cfg
            new_configs_needed = True
    if new_configs_needed:
        db.commit()

    rules = []
    for r in db_rules:
        cfg = config_map.get(r.rule_id)
        rules.append({
            "rule_id": r.rule_id,
            "title": r.title,
            "description": r.description,
            "category": r.category,
            "default_severity": r.severity,
            "impact": r.impact,
            "remediation": r.remediation,
            "non_compliant": r.non_compliant,
            "compliant": r.compliant,
            "remediation_minutes": r.remediation_minutes,
            "is_custom": r.is_custom,
            "repo_id": r.repo_id,
            "enabled": cfg.enabled if cfg else True,
            "severity": cfg.custom_severity if (cfg and cfg.custom_severity) else r.severity,
        })

    return {"rules": rules}


# ── PATCH /repos/{repo_id}/rules/{rule_id} ─────────────────────────────────

@router.patch("/repos/{repo_id}/rules/{rule_id}")
async def update_repo_rule(
    repo_id: int,
    rule_id: str,
    req: RuleConfigUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Toggle a rule on/off or change its custom severity in the repository's profile."""
    repo = _resolve_repository(db, repo_id, tenant_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")

    r_def = (
        db.query(RuleDefinition)
        .filter(
            RuleDefinition.rule_id == rule_id,
            or_(RuleDefinition.tenant_id.is_(None), RuleDefinition.tenant_id == tenant_id),
        )
        .first()
    )
    if not r_def:
        raise HTTPException(status_code=404, detail=f"Rule ID '{rule_id}' not found in definitions")

    cfg = (
        db.query(RuleConfiguration)
        .filter(
            RuleConfiguration.repo_id == repo.id,
            RuleConfiguration.rule_id == rule_id,
        )
        .first()
    )

    if not cfg:
        cfg = RuleConfiguration(
            tenant_id=tenant_id,
            repo_id=repo.id,
            rule_id=rule_id,
            enabled=req.enabled,
            custom_severity=req.custom_severity,
        )
        db.add(cfg)
    else:
        cfg.enabled = req.enabled
        cfg.custom_severity = req.custom_severity

    db.commit()

    return {
        "rule_id": rule_id,
        "enabled": cfg.enabled,
        "severity": cfg.custom_severity or r_def.severity,
    }


# ── Rule Exclusions CRUD ───────────────────────────────────────────────────

@router.get("/repos/{repo_id}/rules/{rule_id}/exclusions")
async def list_rule_exclusions(
    repo_id: int,
    rule_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    repo = _resolve_repository(db, repo_id, tenant_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")

    exclusions = (
        db.query(RuleExclusion)
        .filter(
            RuleExclusion.repo_id == repo.id,
            RuleExclusion.rule_id == rule_id,
        )
        .all()
    )

    return {
        "exclusions": [
            {
                "id": exclusion.id,
                "path_pattern": exclusion.path_pattern,
                "reason": exclusion.reason,
                "created_at": exclusion.created_at.isoformat() if exclusion.created_at else None,
            }
            for exclusion in exclusions
        ]
    }


@router.post("/repos/{repo_id}/rules/{rule_id}/exclusions")
async def create_rule_exclusion(
    repo_id: int,
    rule_id: str,
    req: RuleExclusionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    if not req.path_pattern or not req.path_pattern.strip():
        raise HTTPException(status_code=400, detail="path_pattern cannot be empty.")

    repo = _resolve_repository(db, repo_id, tenant_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")

    rule = (
        db.query(RuleDefinition)
        .filter(
            RuleDefinition.rule_id == rule_id,
            or_(RuleDefinition.tenant_id.is_(None), RuleDefinition.tenant_id == tenant_id),
        )
        .first()
    )
    if not rule:
        raise HTTPException(status_code=404, detail=f"Rule ID '{rule_id}' not found")

    exclusion = RuleExclusion(
        tenant_id=tenant_id,
        repo_id=repo.id,
        rule_id=rule_id,
        path_pattern=req.path_pattern.strip(),
        reason=req.reason,
    )
    db.add(exclusion)
    db.commit()
    db.refresh(exclusion)

    return {
        "id": exclusion.id,
        "path_pattern": exclusion.path_pattern,
        "reason": exclusion.reason,
        "created_at": exclusion.created_at.isoformat() if exclusion.created_at else None,
    }


@router.delete("/repos/{repo_id}/rules/{rule_id}/exclusions/{exclusion_id}")
async def delete_rule_exclusion(
    repo_id: int,
    rule_id: str,
    exclusion_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    repo = _resolve_repository(db, repo_id, tenant_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")

    exclusion = (
        db.query(RuleExclusion)
        .filter(
            RuleExclusion.id == exclusion_id,
            RuleExclusion.repo_id == repo.id,
            RuleExclusion.rule_id == rule_id,
        )
        .first()
    )
    if not exclusion:
        raise HTTPException(status_code=404, detail="Rule exclusion not found")

    db.delete(exclusion)
    db.commit()
    return {"status": "success", "id": exclusion_id}


# ── GET /repos/{repo_id}/rules/{rule_id}/telemetry ─────────────────────────

@router.get("/repos/{repo_id}/rules/{rule_id}/telemetry")
async def get_rule_telemetry(
    repo_id: int,
    rule_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    repo = _resolve_repository(db, repo_id, tenant_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")

    pr_ids_subq = db.query(PullRequest.id).filter(PullRequest.repo_id == repo.id)

    total_detections = (
        db.query(ReviewFinding)
        .join(AnalysisRun, ReviewFinding.run_id == AnalysisRun.id)
        .filter(
            AnalysisRun.pr_id.in_(pr_ids_subq),
            ReviewFinding.rule_id == rule_id,
        )
        .count()
    )

    accepted_detections = (
        db.query(ReviewFinding)
        .join(AnalysisRun, ReviewFinding.run_id == AnalysisRun.id)
        .filter(
            AnalysisRun.pr_id.in_(pr_ids_subq),
            ReviewFinding.rule_id == rule_id,
            ReviewFinding.status.in_(["CONFIRMED", "RESOLVED"]),
        )
        .count()
    )

    fix_acceptance_rate = 100.0
    if total_detections > 0:
        fix_acceptance_rate = round((accepted_detections / total_detections) * 100.0, 1)

    exclusions = (
        db.query(RuleExclusion)
        .filter(
            RuleExclusion.repo_id == repo.id,
            RuleExclusion.rule_id == rule_id,
        )
        .all()
    )

    exclusions_log = [
        {
            "id": e.id,
            "path_pattern": e.path_pattern,
            "reason": e.reason,
            "created_at": e.created_at.isoformat() if e.created_at else None,
        }
        for e in exclusions
    ]

    return {
        "rule_id": rule_id,
        "total_detections": total_detections,
        "fix_acceptance_rate": fix_acceptance_rate,
        "exclusions_log": exclusions_log,
    }


# ── Repository Memory Endpoints ────────────────────────────────────────────

@router.post("/repos/{repo_id}/index-memory")
async def index_repository_memory(
    repo_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """
    Index a repository's codebase and historical PR learnings into Repo Memory (ChromaDB).
    Falls back cleanly to DB PR finding snippets when GitHub is unreachable in offline/dev mode.
    """
    repo = _resolve_repository(db, repo_id, tenant_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")

    installation_id: Optional[str] = None
    token_override: Optional[str] = None
    try:
        _, installation_id = _get_repo_github_client(db, repo, current_user)
    except Exception as e:
        logger.debug(f"Could not resolve GitHub client for memory indexing: {e}")
    if current_user and current_user.access_token and not current_user.access_token.startswith("mock_"):
        token_override = current_user.access_token

    # Collect recent DB finding snippets/context as fallback_diffs for offline/dev mode
    recent_findings = (
        db.query(ReviewFinding)
        .join(AnalysisRun, ReviewFinding.run_id == AnalysisRun.id)
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(PullRequest.repo_id == repo.id)
        .order_by(ReviewFinding.id.desc())
        .limit(50)
        .all()
    )
    fallback_diffs = [
        {
            "filename": f.file_path,
            "patch": f.code_snippet or f.description or "",
        }
        for f in recent_findings
        if (f.code_snippet or f.description)
    ]

    from app.agent.repo_memory import repo_memory_service

    def _run_index() -> Dict[str, Any]:
        return _call_with_accepted_kwargs(
            repo_memory_service.index_repository,
            repo_id=repo.id,
            repo_full_name=repo.full_name,
            tenant_id=tenant_id,
            installation_id=installation_id,
            token=token_override,
            fallback_diffs=fallback_diffs,
        )

    try:
        index_result = await asyncio.to_thread(_run_index)
    except Exception as e:
        err_msg = _safe_exc_str(e)
        logger.error(f"Repository memory indexing failed for repo {repo.id}: {err_msg}")
        raise HTTPException(status_code=502, detail=f"Failed to index repository memory: {err_msg}")

    files_indexed = int(index_result.get("files_indexed", 0)) if isinstance(index_result, dict) else 0
    chunks_count = int(index_result.get("chunks_count", 0)) if isinstance(index_result, dict) else 0
    last_indexed_at = (
        index_result.get("last_indexed_at")
        if isinstance(index_result, dict) and index_result.get("last_indexed_at")
        else datetime.now(timezone.utc).isoformat()
    )
    message = (
        index_result.get("message")
        if isinstance(index_result, dict) and index_result.get("message")
        else f"Indexed {files_indexed} files ({chunks_count} chunks) for {repo.full_name}."
    )

    audit = AuditEvent(
        tenant_id=tenant_id,
        actor_id=current_user.id,
        event_type="REPO_MEMORY_INDEX",
        entity_type="REPOSITORY",
        entity_id=repo.id,
        payload_json=json.dumps({
            "repo_full_name": repo.full_name,
            "files_indexed": files_indexed,
            "chunks_count": chunks_count,
        }),
    )
    db.add(audit)
    db.commit()

    return {
        "status": "indexed",
        "repo_id": repo.id,
        "files_indexed": files_indexed,
        "chunks_count": chunks_count,
        "last_indexed_at": last_indexed_at,
        "message": message,
    }


@router.get("/repos/{repo_id}/memory-status")
async def get_repository_memory_status(
    repo_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Return Repo Memory index status for a repository."""
    repo = _resolve_repository(db, repo_id, tenant_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")

    from app.agent.repo_memory import repo_memory_service

    status_data = repo_memory_service.get_memory_status(repo.id, tenant_id)
    if not isinstance(status_data, dict):
        status_data = {}

    chunks_count = int(status_data.get("chunks_count", 0))
    files_indexed = int(status_data.get("files_indexed", 0))
    indexed = bool(status_data.get("indexed", chunks_count > 0))
    return {
        "repo_id": repo.id,
        "indexed": indexed,
        "chunks_count": chunks_count,
        "files_indexed": files_indexed,
        "last_indexed_at": status_data.get("last_indexed_at"),
        "status": status_data.get("status") or ("indexed" if indexed else "not_indexed"),
    }


# ── POST /playground/simulate ──────────────────────────────────────────────

@router.post("/playground/simulate")
async def simulate_playground(
    req: PlaygroundSimulateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Simulate a full AI code review in the Prompt & Model Playground."""
    resolved_repo_id: Optional[int] = None
    if req.repo_id is not None:
        repo = _resolve_repository(db, req.repo_id, tenant_id)
        if not repo:
            raise HTTPException(status_code=404, detail="Repository not found")
        resolved_repo_id = repo.id

    from app.agent.graph import run_playground_simulation

    try:
        result = await _call_with_accepted_kwargs(
            run_playground_simulation,
            system_prompt=req.system_prompt,
            diff=req.diff,
            provider_type=req.provider_type,
            model=req.model,
            repo_id=resolved_repo_id,
            tenant_id=tenant_id,
        )
        return result
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Playground simulation failed: {e}")
        raise HTTPException(status_code=502, detail=f"Playground simulation failed: {str(e)}")


# ── GET /rules ──────────────────────────────────────────────────────────────

@router.get("/rules")
async def list_global_and_tenant_rules(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """List global catalog rules and tenant-scoped custom rules (used when no repo is selected)."""
    db_rules = (
        db.query(RuleDefinition)
        .filter(
            RuleDefinition.repo_id.is_(None),
            or_(RuleDefinition.tenant_id.is_(None), RuleDefinition.tenant_id == tenant_id),
        )
        .order_by(RuleDefinition.rule_id.asc())
        .all()
    )
    rules_list = [
        {
            "rule_id": r.rule_id,
            "title": r.title,
            "description": r.description,
            "category": r.category,
            "severity": r.severity,
            "default_severity": r.severity,
            "enabled": True,
            "is_custom": bool(r.is_custom),
            "repo_id": r.repo_id,
            "impact": r.impact or "",
            "remediation": r.remediation or "",
            "non_compliant": r.non_compliant or "",
            "compliant": r.compliant or "",
            "remediation_minutes": r.remediation_minutes or 5,
            "detection_count": 0,
        }
        for r in db_rules
    ]
    return {"rules": rules_list}


# ── POST /rules ─────────────────────────────────────────────────────────────

@router.post("/rules")
async def create_custom_rule(
    req: RuleDefinitionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Create a new custom rule definition, optionally scoped to a repo."""
    resolved_repo = None
    if req.repo_id:
        resolved_repo = _resolve_repository(db, req.repo_id, tenant_id)
        if not resolved_repo:
            raise HTTPException(status_code=404, detail="Repository not found")

    query = db.query(RuleDefinition).filter(
        RuleDefinition.rule_id == req.rule_id,
        or_(RuleDefinition.tenant_id.is_(None), RuleDefinition.tenant_id == tenant_id),
    )
    if resolved_repo:
        query = query.filter(or_(RuleDefinition.repo_id == resolved_repo.id, RuleDefinition.repo_id.is_(None)))
    else:
        query = query.filter(RuleDefinition.repo_id.is_(None))
    if query.first():
        raise HTTPException(status_code=400, detail=f"Rule ID '{req.rule_id}' already exists.")

    rule = RuleDefinition(
        tenant_id=tenant_id,
        rule_id=req.rule_id,
        repo_id=resolved_repo.id if resolved_repo else None,
        title=req.title,
        description=req.description,
        category=req.category,
        severity=req.severity,
        impact=req.impact,
        remediation=req.remediation,
        non_compliant=req.non_compliant,
        compliant=req.compliant,
        remediation_minutes=req.remediation_minutes,
        is_custom=True,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)

    if resolved_repo:
        existing_cfg = db.query(RuleConfiguration).filter(
            RuleConfiguration.repo_id == resolved_repo.id,
            RuleConfiguration.rule_id == req.rule_id,
        ).first()
        if not existing_cfg:
            db.add(RuleConfiguration(
                tenant_id=tenant_id,
                repo_id=resolved_repo.id,
                rule_id=req.rule_id,
                enabled=True,
            ))
            db.commit()

    return rule


# ── POST /rules/generate-ai ────────────────────────────────────────────────

@router.post("/rules/generate-ai")
async def generate_ai_rules(
    req: RuleGenerateRequest,
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Generate multiple code review quality rules for given technologies using Gemini."""
    if not settings.GOOGLE_API_KEY:
        raise HTTPException(
            status_code=500,
            detail="Gemini API Key (GOOGLE_API_KEY) is not configured in the environment.",
        )

    prompt = f"""You are an expert software quality analyst and security engineer.

The user's technology stack: {req.technologies}
Additional context/requirements: {req.description if req.description else 'None specified'}

Generate a comprehensive set of code review quality rules tailored to the above technology stack.
Generate between 5 and 15 high-quality rules that would be most impactful for reviewing pull requests in this stack.
Cover a variety of categories: security, bugs, performance, style, best practices, and documentation.

Return a JSON ARRAY of rule objects. Each object must have these keys:
- rule_id: A unique UPPER_CASE string starting with 'RULE-AI-' (e.g. 'RULE-AI-REACT-USEEFFECT-DEPS')
- title: A short title (5-12 words)
- description: Detailed explanation of the coding guideline (2-4 sentences)
- category: One of: 'BUG', 'SECURITY', 'PERFORMANCE', 'STYLE', 'BEST_PRACTICE', 'DOCUMENTATION'
- severity: One of: 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'
- impact: A brief statement of the business/technical impact of violating this rule (1-2 sentences)
- remediation: Step-by-step description of how to resolve the violation
- non_compliant: A clear, valid code snippet showing the violation
- compliant: A clear, valid code snippet showing the corrected/fixed version
- remediation_minutes: Estimated integer minutes needed to apply the fix (e.g. 5, 10, 15, 30)

Provide ONLY the raw JSON array. Do not include markdown formatting or backticks."""

    raw = ""
    try:
        from langchain_google_genai import ChatGoogleGenerativeAI
        from app.agent.diff_utils import strip_code_fences

        llm = ChatGoogleGenerativeAI(
            model=settings.GEMINI_FLASH_MODEL,
            google_api_key=settings.GOOGLE_API_KEY,
            temperature=0.3,
        )
        resp = await llm.ainvoke(prompt)
        raw = strip_code_fences(_normalize_chunk_content(resp.content)).strip()

        data = json.loads(raw)
        if isinstance(data, dict):
            data = [data]

        return {"rules": data}
    except json.JSONDecodeError as je:
        logger.error(f"Failed to parse LLM response: {je}. Raw output was: {raw}")
        raise HTTPException(
            status_code=502,
            detail=f"AI output was not a valid JSON structure. Please retry. Output: {raw[:200]}",
        )
    except Exception as e:
        logger.error(f"Failed to generate AI rules: {e}")
        raise HTTPException(status_code=502, detail=f"Failed to generate AI rules: {str(e)}")


# ── POST /rules/batch-save ─────────────────────────────────────────────────

@router.post("/rules/batch-save")
async def batch_save_rules(
    req: BatchRuleSaveRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Save multiple AI-generated or custom rules scoped to a repository, isolated by tenant."""
    repo = _resolve_repository(db, req.repo_id, tenant_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")

    saved = []
    for rule_data in req.rules:
        existing = (
            db.query(RuleDefinition)
            .filter(
                RuleDefinition.rule_id == rule_data.rule_id,
                RuleDefinition.repo_id == repo.id,
                RuleDefinition.tenant_id == tenant_id,
            )
            .first()
        )
        if existing:
            continue

        rule = RuleDefinition(
            tenant_id=tenant_id,
            rule_id=rule_data.rule_id,
            repo_id=repo.id,
            title=rule_data.title,
            description=rule_data.description,
            category=rule_data.category,
            severity=rule_data.severity,
            impact=rule_data.impact,
            remediation=rule_data.remediation,
            non_compliant=rule_data.non_compliant,
            compliant=rule_data.compliant,
            remediation_minutes=rule_data.remediation_minutes,
            is_custom=True,
        )
        db.add(rule)
        db.flush()

        existing_cfg = (
            db.query(RuleConfiguration)
            .filter(
                RuleConfiguration.repo_id == repo.id,
                RuleConfiguration.rule_id == rule_data.rule_id,
            )
            .first()
        )
        if not existing_cfg:
            db.add(RuleConfiguration(
                tenant_id=tenant_id,
                repo_id=repo.id,
                rule_id=rule_data.rule_id,
                enabled=True,
                custom_severity=None,
            ))
        saved.append(rule_data.rule_id)

    db.commit()
    return {"status": "success", "saved_count": len(saved), "rule_ids": saved}


# ── PUT /rules/{rule_id} ───────────────────────────────────────────────────

@router.put("/rules/{rule_id}")
async def update_custom_rule(
    rule_id: str,
    req: RuleDefinitionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Modify an existing custom rule definition scoped to the active tenant."""
    rule = (
        db.query(RuleDefinition)
        .filter(
            RuleDefinition.rule_id == rule_id,
            RuleDefinition.tenant_id == tenant_id,
        )
        .first()
    )
    if not rule:
        raise HTTPException(status_code=404, detail="Rule definition not found")
    if not rule.is_custom:
        raise HTTPException(status_code=403, detail="Standard/default rules cannot be modified.")

    rule.title = req.title
    rule.description = req.description
    rule.category = req.category
    rule.severity = req.severity
    rule.impact = req.impact
    rule.remediation = req.remediation
    rule.non_compliant = req.non_compliant
    rule.compliant = req.compliant
    rule.remediation_minutes = req.remediation_minutes

    db.commit()
    db.refresh(rule)
    return rule


# ── DELETE /rules/{rule_id} ────────────────────────────────────────────────

@router.delete("/rules/{rule_id}")
async def delete_custom_rule(
    rule_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Delete a custom rule definition and its tenant configurations/exclusions."""
    rule = (
        db.query(RuleDefinition)
        .filter(
            RuleDefinition.rule_id == rule_id,
            RuleDefinition.tenant_id == tenant_id,
        )
        .first()
    )
    if not rule:
        raise HTTPException(status_code=404, detail="Rule definition not found")
    if not rule.is_custom:
        raise HTTPException(status_code=403, detail="Standard/default rules cannot be deleted.")

    tenant_repo_ids = get_allowed_repo_ids(db, current_user, tenant_id)
    if tenant_repo_ids:
        db.query(RuleConfiguration).filter(
            RuleConfiguration.rule_id == rule_id,
            RuleConfiguration.repo_id.in_(tenant_repo_ids),
        ).delete(synchronize_session=False)
        db.query(RuleExclusion).filter(
            RuleExclusion.rule_id == rule_id,
            RuleExclusion.repo_id.in_(tenant_repo_ids),
        ).delete(synchronize_session=False)

    db.delete(rule)
    db.commit()
    return {"status": "success", "message": f"Rule '{rule_id}' deleted successfully."}


# ── GET /rules/{rule_id} ───────────────────────────────────────────────────

@router.get("/rules/{rule_id}")
async def get_rule_definition(
    rule_id: str,
    repo_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Return a single rule definition by rule ID, preferring repo-scoped rules when available."""
    repo = None
    if repo_id is not None:
        repo = _resolve_repository(db, repo_id, tenant_id)
        if not repo:
            raise HTTPException(status_code=404, detail="Repository not found")

    query = db.query(RuleDefinition).filter(
        RuleDefinition.rule_id == rule_id,
        or_(RuleDefinition.tenant_id.is_(None), RuleDefinition.tenant_id == tenant_id),
    )
    if repo is not None:
        query = query.filter(or_(RuleDefinition.repo_id.is_(None), RuleDefinition.repo_id == repo.id))

    rule = query.order_by(RuleDefinition.repo_id.desc().nulls_last()).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Rule not found")

    allowed_repo_ids = get_allowed_repo_ids(db, current_user, tenant_id)
    findings_query = (
        db.query(ReviewFinding)
        .join(AnalysisRun, ReviewFinding.run_id == AnalysisRun.id)
        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
        .filter(ReviewFinding.rule_id == rule_id)
    )
    if repo is not None:
        findings_query = findings_query.filter(PullRequest.repo_id == repo.id)
    elif allowed_repo_ids:
        findings_query = findings_query.filter(PullRequest.repo_id.in_(allowed_repo_ids))
    else:
        findings_query = findings_query.filter(False)

    total_findings = findings_query.count()
    resolved_findings = findings_query.filter(
        ReviewFinding.status == FindingStatus.RESOLVED.value
    ).count()

    fix_acceptance_rate = 0.0
    if total_findings > 0:
        fix_acceptance_rate = round((resolved_findings / total_findings) * 100, 1)

    enabled = None
    if repo is not None:
        cfg = (
            db.query(RuleConfiguration)
            .filter(
                RuleConfiguration.repo_id == repo.id,
                RuleConfiguration.rule_id == rule_id,
            )
            .first()
        )
        enabled = cfg.enabled if cfg is not None else True

    exclusion_rows = []
    if repo is not None:
        exclusion_rows = (
            db.query(RuleExclusion)
            .filter(
                RuleExclusion.repo_id == repo.id,
                RuleExclusion.rule_id == rule_id,
            )
            .all()
        )

    return {
        "rule_id": rule.rule_id,
        "title": rule.title,
        "description": rule.description,
        "category": rule.category,
        "severity": rule.severity,
        "impact": rule.impact,
        "remediation": rule.remediation,
        "non_compliant": rule.non_compliant,
        "compliant": rule.compliant,
        "remediation_minutes": rule.remediation_minutes,
        "repo_id": rule.repo_id,
        "is_custom": rule.is_custom,
        "source": "Repo-specific" if rule.repo_id else "Standard",
        "detection_count": total_findings,
        "fix_acceptance_rate": fix_acceptance_rate,
        "exclusions": [
            {
                "id": exclusion.id,
                "path_pattern": exclusion.path_pattern,
                "reason": exclusion.reason,
                "created_at": exclusion.created_at.isoformat() if exclusion.created_at else None,
            }
            for exclusion in exclusion_rows
        ],
        "enabled": enabled,
        "repo_name": repo.full_name if repo else None,
    }


# ── POST /rules/{rule_id}/simulate ──────────────────────────────────────────

@router.post("/rules/{rule_id}/simulate")
async def simulate_rule(
    rule_id: str,
    req: RuleSimulateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Simulate a custom rule in real-time against a submitted code snippet."""
    rule = (
        db.query(RuleDefinition)
        .filter(
            RuleDefinition.rule_id == rule_id,
            or_(RuleDefinition.repo_id.is_(None), RuleDefinition.tenant_id == tenant_id),
        )
        .first()
    )
    if not rule:
        raise HTTPException(status_code=404, detail="Rule definition not found")

    if not settings.GOOGLE_API_KEY:
        raise HTTPException(status_code=500, detail="Google Gemini API key not configured")

    prompt = f"""You are simulating a code review engine for a single rule check.
Rule definition to apply:
ID: {rule.rule_id}
Title: {rule.title}
Description: {rule.description}
Category: {rule.category}
Severity: {rule.severity}

Code snippet to check:
{req.code_snippet}

Determine if this code snippet violates the rule.
Return a JSON object containing:
1. matches: boolean (true if violation found, false otherwise)
2. line_number: integer (approximate line of violation, or 1)
3. description: string (explanation of the violation)
4. suggestion: string (the exact corrected code block to replace the snippet, copy ONLY code content, no fences, no chat prose)
"""

    from langchain_google_genai import ChatGoogleGenerativeAI
    from app.agent.diff_utils import strip_code_fences

    llm = ChatGoogleGenerativeAI(
        model=settings.GEMINI_FLASH_MODEL,
        google_api_key=settings.GOOGLE_API_KEY,
        temperature=0.1,
    )
    try:
        resp = await llm.ainvoke(prompt)
        raw = strip_code_fences(_normalize_chunk_content(resp.content)).strip()
        data = json.loads(raw)
        return {
            "status": "success",
            "matches": data.get("matches", False),
            "line_number": data.get("line_number", 1),
            "description": data.get("description", ""),
            "suggestion": data.get("suggestion", ""),
        }
    except Exception as e:
        logger.error(f"Failed to simulate rule: {e}")
        raise HTTPException(status_code=502, detail=f"Simulation failed: {str(e)}")
