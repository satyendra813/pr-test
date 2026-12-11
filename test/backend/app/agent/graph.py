"""
graph.py — LangGraph state graph orchestrator for CodeShodhak AI Code Review.

Pipeline:
  fetch_pr_data → retrieve_standards → consolidated_verifier (unified LLM review + static + walkthrough)
  → adjudicate_findings → aggregate_results → post_review

Public async entry points:
  - `run_review`                  — Full PR review pipeline with DB persistence (non-blocking via asyncio.to_thread)
  - `handle_pr_comment_webhook`   — Interactive `@codeshodhak` PR comment replies & learning capture
  - `run_playground_simulation`   — Safe prompt/diff playground simulation
"""
import asyncio
from datetime import datetime, timezone
import json
import logging
import re
import time
from typing import Any, Dict, List, Optional, TypedDict

import httpx
from langgraph.graph import END, StateGraph
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.agent.diff_utils import annotate_patch_with_line_numbers, strip_code_fences
from app.agent.model_router import build_llm_for_provider, get_model_name
from app.agent.nodes import (
    _enrich_finding_with_context,
    _extract_json_array_from_text,
    _repair_and_parse_json_array,
    _run_deterministic_static_checks,
    adjudicate_findings,
    aggregate_results,
    consolidated_verifier,
    fetch_pr_data,
    post_review,
    retrieve_standards,
    validate_fix,
)
from app.agent.pr_walkthrough import generate_pr_walkthrough
from app.agent.prompts import ANALYSIS_PROMPT, PR_COMMENT_REPLY_PROMPT, safe_format_prompt
from app.agent.rag import rag_store
from app.agent.repo_memory import repo_memory_service
from app.config import settings
from app.db.models import (
    AnalysisRun,
    FindingCategory,
    FindingSeverity,
    FindingStatus,
    FixValidationRun,
    HotspotReviewStatus,
    PRStatus,
    PullRequest,
    Repository,
    ReviewFinding,
    ReviewSession,
    RuleConfiguration,
    RuleDefinition,
    RuleFeedback,
)

logger = logging.getLogger("agent.graph")

_FALSE_POSITIVE_RE = re.compile(
    r"(?i)\b(false\s*positive|not\s+a\s+bug|intentional|ignore\s+this|wont\s*fix|won't\s*fix|by\s+design|suppress)\b"
)
_RULE_ID_RE = re.compile(r"\b(RULE-[A-Z0-9\-]+)\b")


# ── State Schema ─────────────────────────────────────────────────────────────

class ReviewState(TypedDict, total=False):
    """Shared state dictionary for the CodeShodhak LangGraph pipeline."""
    repo_full_name: str
    repo_id: Optional[int]
    pr_number: int
    commit_sha: str
    base_sha: str
    prev_head_sha: str
    review_mode: str
    installation_id: Optional[str]
    tenant_id: Optional[int]

    all_changed_files: List[Dict[str, Any]]
    diff_files: List[Dict[str, Any]]
    skipped_files: List[Dict[str, Any]]
    pr_title: str
    pr_body: str
    files_analyzed: int
    lines_analyzed: int
    is_high_risk: bool
    languages: List[str]
    constructs: List[str]

    retrieved_standards: List[Dict[str, Any]]
    repo_memory_chunks: List[Dict[str, Any]]
    past_learnings: List[Dict[str, Any]]

    static_findings: List[Dict[str, Any]]
    security_findings: List[Dict[str, Any]]
    bug_findings: List[Dict[str, Any]]
    perf_findings: List[Dict[str, Any]]
    standards_findings: List[Dict[str, Any]]
    maintainability_findings: List[Dict[str, Any]]
    quality_findings: List[Dict[str, Any]]
    raw_findings: List[Dict[str, Any]]
    out_of_hunk_findings: List[Dict[str, Any]]

    specialist_summary: List[Dict[str, Any]]
    walkthrough_markdown: str
    executed_model: str
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    estimated_cost_usd: float
    cost_breakdown: List[Dict[str, Any]]

    validation_runs: List[Dict[str, Any]]
    risk_score: float
    conclusion: str
    summary: str
    issues_found: int
    review_posted: bool
    total_debt_minutes: int
    reliability_rating: str
    security_rating: str
    maintainability_rating: str
    debt_ratio: float
    quality_gate_status: str
    quality_gate_details: str


# ── Build the Graph ──────────────────────────────────────────────────────────

def build_review_graph():
    """Construct and compile the LangGraph review pipeline."""
    graph = StateGraph(ReviewState)

    graph.add_node("fetch_pr_data", fetch_pr_data)
    graph.add_node("retrieve_standards", retrieve_standards)
    graph.add_node("consolidated_verifier", consolidated_verifier)
    graph.add_node("adjudicate_findings", adjudicate_findings)
    graph.add_node("aggregate_results", aggregate_results)
    graph.add_node("post_review", post_review)

    graph.set_entry_point("fetch_pr_data")
    graph.add_edge("fetch_pr_data", "retrieve_standards")
    graph.add_edge("retrieve_standards", "consolidated_verifier")
    graph.add_edge("consolidated_verifier", "adjudicate_findings")
    graph.add_edge("adjudicate_findings", "aggregate_results")
    graph.add_edge("aggregate_results", "post_review")
    graph.add_edge("post_review", END)

    return graph.compile()


review_graph = build_review_graph()


# ── Public API: Full PR Review ───────────────────────────────────────────────

async def run_review(
    db: Session,
    repo_full_name: str,
    pr_number: int,
    commit_sha: str,
    installation_id: Optional[str] = None,
    trigger_event: str = "MANUAL",
):
    """Execute the full multi-agent review pipeline without blocking FastAPI's event loop."""
    start_time = time.time()
    logger.info(
        "Starting review for %s#%s @ %s (inst: %s)",
        repo_full_name,
        pr_number,
        (commit_sha or "")[:7],
        installation_id,
    )

    pr = (
        db.query(PullRequest)
        .join(Repository)
        .filter(
            Repository.full_name == repo_full_name,
            PullRequest.pr_number == pr_number,
        )
        .first()
    )
    if not pr:
        logger.error("PR %s#%s not found in database", repo_full_name, pr_number)
        return None

    tenant_id = pr.tenant_id

    session = (
        db.query(ReviewSession)
        .filter(
            ReviewSession.repo_id == pr.repo_id,
            ReviewSession.pr_number == pr_number,
            ReviewSession.status == "STARTED",
        )
        .order_by(ReviewSession.started_at.desc())
        .first()
    )
    if not session:
        session = ReviewSession(
            tenant_id=tenant_id,
            repo_id=pr.repo_id,
            pr_number=pr_number,
            status="STARTED",
            base_sha="unknown",
            head_sha=commit_sha,
            trigger_type=trigger_event,
        )
        db.add(session)
        db.commit()
        db.refresh(session)

    initial_state: Dict[str, Any] = {
        "repo_full_name": repo_full_name,
        "repo_id": pr.repo_id,
        "pr_number": pr_number,
        "commit_sha": commit_sha,
        "installation_id": installation_id,
        "tenant_id": tenant_id,
    }

    try:
        # Execute blocking LangGraph pipeline off the asyncio event loop
        final_state = await asyncio.to_thread(review_graph.invoke, initial_state)
    except Exception as exc:
        logger.error("Review pipeline failed for %s#%s: %s", repo_full_name, pr_number, exc)
        session.status = "FAILED"
        session.completed_at = datetime.now(timezone.utc)
        session.latency_ms = int((time.time() - start_time) * 1000)
        db.commit()
        raise

    duration = time.time() - start_time
    conclusion_str = final_state.get("conclusion", "APPROVED")
    conclusion_enum = (
        PRStatus.APPROVED if conclusion_str == "APPROVED" else PRStatus.CHANGES_REQUESTED
    )

    # Update ReviewSession
    session.status = "COMPLETED"
    session.base_sha = final_state.get("base_sha") or session.base_sha
    session.review_mode = final_state.get("review_mode") or "FULL"
    session.completed_at = datetime.now(timezone.utc)
    session.latency_ms = int(duration * 1000)

    specialist_summary = final_state.get("specialist_summary") or []
    try:
        specialist_summary_json = json.dumps(specialist_summary) if specialist_summary else None
    except Exception:
        specialist_summary_json = None

    cost_breakdown = final_state.get("cost_breakdown") or []
    try:
        cost_breakdown_json = json.dumps(cost_breakdown) if cost_breakdown else None
    except Exception:
        cost_breakdown_json = None

    run = AnalysisRun(
        tenant_id=tenant_id,
        pr_id=pr.id,
        commit_sha=commit_sha,
        conclusion=conclusion_enum,
        risk_score=final_state.get("risk_score", 0.0),
        summary=final_state.get("summary", ""),
        specialist_summary_json=specialist_summary_json,
        files_analyzed=final_state.get("files_analyzed", 0),
        issues_found=final_state.get("issues_found", 0),
        started_at=datetime.fromtimestamp(start_time, tz=timezone.utc),
        completed_at=datetime.now(timezone.utc),
        reliability_rating=final_state.get("reliability_rating", "A"),
        security_rating=final_state.get("security_rating", "A"),
        maintainability_rating=final_state.get("maintainability_rating", "A"),
        total_debt_minutes=final_state.get("total_debt_minutes", 0),
        quality_gate_status=final_state.get("quality_gate_status", "PASSED"),
        quality_gate_details=final_state.get("quality_gate_details"),
        debt_ratio=final_state.get("debt_ratio", 0.0),
        lines_analyzed=final_state.get("lines_analyzed", 0),
        trigger_event=trigger_event,
        executed_model=final_state.get("executed_model", settings.GEMINI_FLASH_MODEL),
        execution_duration=duration,
        prompt_tokens=int(final_state.get("prompt_tokens") or 0),
        completion_tokens=int(final_state.get("completion_tokens") or 0),
        total_tokens=int(final_state.get("total_tokens") or 0),
        estimated_cost_usd=float(final_state.get("estimated_cost_usd") or 0.0),
        cost_breakdown_json=cost_breakdown_json,
    )
    db.add(run)
    db.flush()

    db_findings: Dict[tuple, int] = {}
    registered_rule_ids = set()

    for f in final_state.get("raw_findings", []) or []:
        severity = f.get("severity", "INFO")
        category = f.get("category", "INFO")

        try:
            sev_enum = FindingSeverity(severity)
        except ValueError:
            sev_enum = FindingSeverity.INFO
        try:
            cat_enum = FindingCategory(category)
        except ValueError:
            cat_enum = FindingCategory.INFO

        try:
            rem_min = int(f.get("remediation_minutes", 5))
        except (ValueError, TypeError):
            rem_min = 5

        try:
            complexity = max(1, min(20, int(f.get("complexity_score", 1))))
        except (ValueError, TypeError):
            complexity = 1

        hotspot = HotspotReviewStatus.TO_REVIEW.value if cat_enum == FindingCategory.SECURITY else None

        steps = f.get("code_flow_steps") or []
        steps_json = None
        if steps:
            try:
                steps_json = json.dumps(steps)
            except Exception as exc:
                logger.warning("Failed to serialize code flow steps: %s", exc)

        # Register newly discovered custom rules once per rule_id
        rule_id = f.get("rule_id")
        if rule_id and rule_id not in registered_rule_ids:
            registered_rule_ids.add(rule_id)
            repo_id_val = pr.repo_id
            rule_exists = (
                db.query(RuleDefinition)
                .filter(
                    RuleDefinition.rule_id == rule_id,
                    or_(RuleDefinition.repo_id == None, RuleDefinition.repo_id == repo_id_val),
                )
                .first()
            )
            if not rule_exists:
                new_rule = RuleDefinition(
                    tenant_id=tenant_id,
                    rule_id=rule_id,
                    repo_id=repo_id_val,
                    title=str(f.get("title") or f"Custom Rule: {rule_id}")[:255],
                    description=f.get("description", "Dynamically discovered rule."),
                    category=cat_enum.value,
                    severity=sev_enum.value,
                    impact="AI-identified defect during review",
                    remediation=f.get("suggestion", ""),
                    non_compliant=f.get("code_snippet", ""),
                    compliant=f.get("suggestion", ""),
                    remediation_minutes=rem_min,
                    is_custom=True,
                )
                db.add(new_rule)
                db.flush()

                try:
                    rag_store.add_standard(
                        standard_id=new_rule.rule_id,
                        text=(
                            f"Rule ID: {new_rule.rule_id}\nTitle: {new_rule.title}\n"
                            f"Description: {new_rule.description}\nCategory: {new_rule.category}\n"
                            f"Severity: {new_rule.severity}\nRemediation: {new_rule.remediation}"
                        ),
                        source="discovered-rule",
                        category=new_rule.category.lower(),
                        tenant_id=tenant_id,
                        repo_id=repo_id_val,
                    )
                except Exception as rag_err:
                    logger.warning("Failed to upsert dynamic rule %s into RAG: %s", new_rule.rule_id, rag_err)

            if repo_id_val:
                cfg_exists = (
                    db.query(RuleConfiguration)
                    .filter(
                        RuleConfiguration.repo_id == repo_id_val,
                        RuleConfiguration.rule_id == rule_id,
                    )
                    .first()
                )
                if not cfg_exists:
                    db.add(
                        RuleConfiguration(
                            tenant_id=tenant_id,
                            repo_id=repo_id_val,
                            rule_id=rule_id,
                            enabled=True,
                            custom_severity=None,
                        )
                    )
                    db.flush()

        enriched = dict(f)
        if not (enriched.get("risk_context") and enriched.get("remediation_hint")):
            enriched = _enrich_finding_with_context(
                enriched,
                {
                    "exploit_verified": f.get("exploit_verified"),
                    "exploit_log": f.get("exploit_log"),
                },
            )

        line_no = int(enriched.get("line_number") or 0)
        end_line_no = enriched.get("end_line_number")
        if end_line_no is not None:
            try:
                end_line_no = max(line_no, int(end_line_no))
            except (TypeError, ValueError):
                end_line_no = line_no

        finding = ReviewFinding(
            tenant_id=tenant_id,
            run_id=run.id,
            file_path=enriched.get("file_path", "unknown"),
            line_number=line_no,
            end_line_number=end_line_no,
            specialist_agent=enriched.get("specialist_agent"),
            category=cat_enum,
            severity=sev_enum,
            title=str(enriched.get("title") or "Issue")[:300],
            description=enriched.get("description", ""),
            suggestion=enriched.get("suggestion", ""),
            code_snippet=enriched.get("code_snippet", ""),
            exploit_verified=enriched.get("exploit_verified"),
            exploit_log=enriched.get("exploit_log"),
            remediation_minutes=rem_min,
            status=FindingStatus.OPEN.value,
            complexity_score=complexity,
            hotspot_status=hotspot,
            rule_id=enriched.get("rule_id"),
            code_flow_steps=steps_json,
            risk_context=enriched.get("risk_context"),
            remediation_hint=enriched.get("remediation_hint"),
            validation_status=enriched.get("validation_status", "PENDING"),
            validation_log=enriched.get("validation_log"),
        )
        db.add(finding)
        db.flush()

        db_findings[(enriched.get("rule_id"), enriched.get("file_path"), line_no)] = finding.id

    validation_runs = final_state.get("validation_runs") or []
    if validation_runs:
        for vr in validation_runs:
            vr_key = (vr.get("rule_id"), vr.get("file_path"), int(vr.get("line_number") or 0))
            fid = db_findings.get(vr_key)
            if fid:
                db.add(
                    FixValidationRun(
                        tenant_id=tenant_id,
                        session_id=session.id,
                        finding_id=fid,
                        validation_profile=vr.get("validation_profile", "unknown"),
                        commands_json=json.dumps(vr.get("commands", [])),
                        result_status=vr.get("result_status", "UNVERIFIED"),
                        stdout_path=vr.get("stdout", ""),
                        stderr_path=vr.get("stderr", ""),
                        duration_ms=vr.get("duration_ms", 0),
                    )
                )

    if pr.status not in (PRStatus.MERGED, PRStatus.CLOSED):
        pr.status = conclusion_enum
    pr.updated_at = datetime.now(timezone.utc)
    db.commit()

    logger.info(
        "Review completed for %s#%s: %s (risk: %.0f, issues: %d)",
        repo_full_name,
        pr_number,
        conclusion_str,
        final_state.get("risk_score", 0.0),
        final_state.get("issues_found", 0),
    )
    return run


# ── Public API: Interactive PR Comment Webhook (@codeshodhak) ────────────────

async def handle_pr_comment_webhook(payload: dict, event_type: str) -> Dict[str, Any]:
    """Handle `issue_comment` and `pull_request_review_comment` webhooks mentioning `@codeshodhak`.

    - Generates a helpful AI reply using `PR_COMMENT_REPLY_PROMPT` and posts it back to GitHub.
    - Detects false-positive / ignore declarations and automatically records `RuleFeedback` +
      `repo_memory_service.add_learning(...)` so future reviews adapt.
    """
    comment = payload.get("comment") or {}
    body = (comment.get("body") or "").strip()
    author = (comment.get("user") or {}).get("login", "developer")
    author_type = (comment.get("user") or {}).get("type", "")

    # Ignore bot self-comments to avoid infinite reply loops
    if author_type.lower() == "bot" or author.lower().endswith("[bot]") or "codeshodhak" in author.lower():
        return {"status": "ignored", "reason": "bot_author"}

    is_review_thread_reply = (
        event_type == "pull_request_review_comment" and bool(comment.get("in_reply_to_id"))
    )
    if "@codeshodhak" not in body.lower() and not is_review_thread_reply:
        return {"status": "ignored", "reason": "no_mention"}

    repo_obj = payload.get("repository") or {}
    repo_full_name = repo_obj.get("full_name") or ""
    installation_id = str((payload.get("installation") or {}).get("id") or "") or None

    if event_type == "pull_request_review_comment":
        pr_obj = payload.get("pull_request") or {}
        pr_number = pr_obj.get("number")
        pr_title = pr_obj.get("title") or ""
        file_path = comment.get("path") or ""
        diff_hunk = comment.get("diff_hunk") or ""
        comment_id = comment.get("id")
    else:
        issue_obj = payload.get("issue") or {}
        if "pull_request" not in issue_obj:
            return {"status": "ignored", "reason": "not_a_pr"}
        pr_number = issue_obj.get("number")
        pr_title = issue_obj.get("title") or ""
        file_path = ""
        diff_hunk = ""
        comment_id = None

    if not repo_full_name or not pr_number:
        return {"status": "ignored", "reason": "missing_pr_metadata"}

    # Check for false-positive / learning signal and record to DB + RepoMemory
    learning_recorded = False
    is_fp_signal = bool(_FALSE_POSITIVE_RE.search(body))
    matched_rule = _RULE_ID_RE.search(body)
    rule_id_hint = matched_rule.group(1) if matched_rule else ""

    from app.db.session import SessionLocal

    repo_id: Optional[int] = None
    tenant_id: Optional[int] = None
    finding_context = diff_hunk[:1500] if diff_hunk else ""

    try:
        with SessionLocal() as db:
            db_repo = db.query(Repository).filter(Repository.full_name == repo_full_name).first()
            if db_repo:
                repo_id = db_repo.id
                tenant_id = db_repo.tenant_id
                pr_row = (
                    db.query(PullRequest)
                    .filter(PullRequest.repo_id == db_repo.id, PullRequest.pr_number == int(pr_number))
                    .first()
                )
                latest_finding = None
                if pr_row:
                    latest_run = (
                        db.query(AnalysisRun)
                        .filter(AnalysisRun.pr_id == pr_row.id)
                        .order_by(AnalysisRun.started_at.desc())
                        .first()
                    )
                    if latest_run:
                        q = db.query(ReviewFinding).filter(ReviewFinding.run_id == latest_run.id)
                        if file_path:
                            q = q.filter(ReviewFinding.file_path == file_path)
                        if rule_id_hint:
                            q = q.filter(ReviewFinding.rule_id == rule_id_hint)
                        latest_finding = q.first()

                if latest_finding:
                    finding_context = (
                        f"Finding: [{latest_finding.severity.value if hasattr(latest_finding.severity, 'value') else latest_finding.severity}] "
                        f"{latest_finding.title} ({latest_finding.rule_id}) in {latest_finding.file_path}:{latest_finding.line_number}\n"
                        f"Description: {latest_finding.description}\n"
                        f"{finding_context}"
                    )
                    if not rule_id_hint and latest_finding.rule_id:
                        rule_id_hint = latest_finding.rule_id

                if is_fp_signal:
                    if latest_finding:
                        db.add(
                            RuleFeedback(
                                tenant_id=tenant_id,
                                finding_id=latest_finding.id,
                                rule_id=rule_id_hint or latest_finding.rule_id or "GENERAL",
                                feedback_type="FALSE_POSITIVE",
                                override_reason=body[:500],
                            )
                        )
                        latest_finding.status = FindingStatus.FALSE_POSITIVE.value
                        latest_finding.resolution_comment = f"Marked via PR comment by @{author}: {body[:200]}"
                        db.commit()

                    await asyncio.to_thread(
                        repo_memory_service.add_learning,
                        repo_id,
                        tenant_id,
                        rule_id_hint or "GENERAL",
                        file_path or "*",
                        body[:500],
                    )
                    learning_recorded = True
    except Exception as exc:
        logger.warning("Failed to load/record PR comment context: %s", exc)

    # Generate reply text
    reply_text = ""
    provider = (settings.PROVIDER_TYPE or "google").lower()
    has_llm = (provider != "google") or bool((settings.GOOGLE_API_KEY or "").strip())

    if has_llm:
        try:
            prompt = safe_format_prompt(
                PR_COMMENT_REPLY_PROMPT,
                repo_full_name=repo_full_name,
                pr_number=pr_number,
                pr_title=pr_title,
                comment_author=author,
                comment_body=body,
                context=finding_context or "No additional finding context available.",
            )
            model_name = (
                settings.GEMINI_FLASH_MODEL if provider == "google" else settings.OFFLINE_MODEL_NAME
            )
            llm = build_llm_for_provider(provider_type=provider, model_name=model_name, temperature=0.2, max_output_tokens=1024)
            resp = await asyncio.to_thread(llm.invoke, prompt)
            content = getattr(resp, "content", "") or ""
            if isinstance(content, list):
                content = "\n".join(str(p) for p in content)
            reply_text = str(content).strip()
        except Exception as exc:
            logger.warning("Failed to generate LLM comment reply: %s", exc)

    if not reply_text:
        if learning_recorded:
            reply_text = (
                f"Thanks @{author}! I've recorded this as a false-positive learning "
                f"(`{rule_id_hint or 'GENERAL'}`) for **{repo_full_name}** so CodeShodhak won't flag it again."
            )
        else:
            reply_text = (
                f"Hi @{author}, I received your mention on PR #{pr_number}. "
                f"Tip: reply with `@codeshodhak false positive <reason>` on any finding to teach CodeShodhak to suppress it in future reviews."
            )

    if "<!-- codeshodhak-reply -->" not in reply_text:
        reply_text = f"{reply_text}\n\n<!-- codeshodhak-reply -->"

    # Post reply back to GitHub
    posted = False
    try:
        from app.agent.nodes import _resolve_github_token

        token = _resolve_github_token(installation_id)
        if token:
            headers = {
                "Authorization": f"Bearer {token}",
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
                "User-Agent": "CodeShodhak-AI-Reviewer/2.0",
            }
            async with httpx.AsyncClient(timeout=20.0) as client:
                if event_type == "pull_request_review_comment" and comment_id:
                    url = f"https://api.github.com/repos/{repo_full_name}/pulls/{pr_number}/comments/{comment_id}/replies"
                else:
                    url = f"https://api.github.com/repos/{repo_full_name}/issues/{pr_number}/comments"
                resp = await client.post(url, json={"body": reply_text}, headers=headers)
                posted = resp.status_code in (200, 201)
    except Exception as exc:
        logger.warning("Failed to post GitHub comment reply: %s", exc)

    return {
        "status": "replied" if posted else "processed",
        "learning_recorded": learning_recorded,
        "reply": reply_text,
    }


# ── Public API: Prompt Playground Simulation ─────────────────────────────────

async def run_playground_simulation(
    system_prompt: str,
    diff: str,
    provider_type: str = "google",
    model: Optional[str] = None,
    repo_id: Optional[int] = None,
    tenant_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Run a non-destructive prompt simulation against a raw unified diff."""
    t0 = time.time()
    raw_diff = (diff or "").strip()
    if not raw_diff:
        return {
            "findings": [],
            "walkthrough": "",
            "model": model or settings.GEMINI_FLASH_MODEL,
            "latency_ms": 0,
            "mode": "empty",
        }

    # Parse synthetic filename from diff header if present
    fname_match = re.search(r"^\+\+\+\s+(?:b/)?(.+)$", raw_diff, re.MULTILINE)
    filename = fname_match.group(1).strip() if fname_match else "playground_sample.py"
    annotated = annotate_patch_with_line_numbers(filename, raw_diff)

    diff_files = [{
        "filename": filename,
        "status": "modified",
        "additions": sum(1 for ln in raw_diff.splitlines() if ln.startswith("+") and not ln.startswith("+++")),
        "deletions": sum(1 for ln in raw_diff.splitlines() if ln.startswith("-") and not ln.startswith("---")),
        "patch": raw_diff,
        "annotated_patch": annotated,
    }]

    # Retrieve optional standards / repo memory context
    standards_list = await asyncio.to_thread(
        rag_store.query, raw_diff[:2000], 5, tenant_id, repo_id
    )
    standards_text = "\n".join(
        f"- [{s.get('source', 'std')}] {s.get('text', '')}" for s in standards_list
    ) or "General best practices."

    repo_mem_text = "No repository memory indexed."
    if repo_id:
        mem_hits = await asyncio.to_thread(
            repo_memory_service.query_repo_context, raw_diff[:2000], repo_id, tenant_id, 3
        )
        if mem_hits:
            repo_mem_text = "\n".join(
                f"- `{m.get('file_path', '')}` ({m.get('symbol', '')}): {str(m.get('text', ''))[:300]}"
                for m in mem_hits
            )

    template = (system_prompt or "").strip() or ANALYSIS_PROMPT
    prompt = safe_format_prompt(
        template,
        catalog="Use standard RULE-SEC-*, RULE-BUG-*, RULE-PERF-*, RULE-BP-* or RULE-CUSTOM-* IDs.",
        standards=standards_text,
        exclusions="None",
        repo_memory=repo_mem_text,
        past_learnings="None",
        adaptive_context="Playground simulation mode.",
        pr_title="Playground Simulation",
        pr_body="",
        files=f"### {filename}\n```diff\n{annotated}\n```",
    )

    from app.agent.cost_tracker import calculate_cost_usd, extract_token_usage

    provider = (provider_type or settings.PROVIDER_TYPE or "google").lower()
    selected_model = model or (
        settings.GEMINI_FLASH_MODEL if provider == "google" else settings.OFFLINE_MODEL_NAME
    )

    findings: List[Dict[str, Any]] = []
    mode = "llm"
    raw_output = ""
    sim_tokens = {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0}

    if provider == "google" and not (settings.GOOGLE_API_KEY or "").strip():
        mode = "static_fallback"
        findings = _run_deterministic_static_checks(diff_files)
    else:
        try:
            llm = build_llm_for_provider(
                provider_type=provider,
                model_name=selected_model,
                temperature=0.1,
                max_output_tokens=4096,
            )
            selected_model = get_model_name(llm, default=selected_model)
            resp = await asyncio.to_thread(llm.invoke, prompt)
            content = getattr(resp, "content", "") or ""
            if isinstance(content, list):
                content = "\n".join(str(p) for p in content)
            raw_output = str(content).strip()
            sim_tokens = extract_token_usage(resp, prompt_text=prompt, completion_text=raw_output)
            cleaned = strip_code_fences(raw_output)
            try:
                parsed = json.loads(cleaned, strict=False)
            except json.JSONDecodeError:
                try:
                    parsed = json.loads(_extract_json_array_from_text(cleaned), strict=False)
                except Exception:
                    parsed = _repair_and_parse_json_array(cleaned)
            if isinstance(parsed, list):
                findings = parsed
        except Exception as exc:
            logger.warning("Playground LLM call failed (%s); returning static checks.", exc)
            mode = "static_fallback"
            findings = _run_deterministic_static_checks(diff_files)

    wt = await asyncio.to_thread(
        generate_pr_walkthrough,
        {"pr_title": "Playground Simulation", "diff_files": diff_files, "all_changed_files": diff_files},
    )

    walkthrough_md = wt.get("walkthrough_markdown", "")
    tokens_estimated = sim_tokens["total_tokens"] or max(1, (len(system_prompt) + len(raw_diff)) // 4)
    prompt_tok = sim_tokens["prompt_tokens"] or max(1, (len(system_prompt) + len(raw_diff)) // 4)
    comp_tok = sim_tokens["completion_tokens"]
    sim_cost_usd = (
        calculate_cost_usd(selected_model, prompt_tok, comp_tok, provider_type=provider)
        if mode == "llm"
        else 0.0
    )
    markdown_report = walkthrough_md
    if findings:
        lines = [walkthrough_md, "", f"### Findings ({len(findings)})"]
        for f in findings:
            lines.append(
                f"- **[{f.get('severity', 'INFO')}] {f.get('title', 'Issue')}** "
                f"(`{f.get('file_path', 'unknown')}:{f.get('line_number', 0)}`)"
                f": {f.get('description', '')}"
            )
        markdown_report = "\n".join(lines).strip()

    return {
        "findings": findings,
        "walkthrough": walkthrough_md,
        "markdown_report": markdown_report,
        "model": selected_model,
        "executed_model": selected_model,
        "tokens_estimated": tokens_estimated,
        "estimated_cost_usd": sim_cost_usd,
        "latency_ms": int((time.time() - t0) * 1000),
        "mode": mode,
        "raw_output": raw_output,
    }
