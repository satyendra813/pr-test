"""
nodes.py — LangGraph node functions for the CodeShodhak multi-agent AI review pipeline.

Nodes:
  1. fetch_pr_data          — Pull changed files, incremental deltas, head contents & annotated diffs
  2. retrieve_standards     — Query ChromaDB standards, repo memory & past developer learnings
  3. consolidated_verifier  — Deterministic static checks + 1 unified LLM review + PR walkthrough (2 parallel tasks)
  4. adjudicate_findings    — Cross-specialist deduplication, exclusion/learning enforcement & hunk anchoring
  5. validate_fix           — Isolated TemporaryDirectory syntax verification (never touches host files)
  6. aggregate_results      — Compute SonarQube ratings, debt, Quality Gate & CodeRabbit summary
  7. post_review            — Post GitHub inline ```suggestion blocks, sticky walkthrough & out-of-hunk details

Zero import-time side effects: no eager LLM, GitHub, or ChromaDB clients at module load time.
"""
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import fnmatch
import json
import logging
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.agent.ast_parser import build_ast_tags, build_rag_query
from app.agent.diff_utils import (
    ParsedDiff,
    annotate_patch_with_line_numbers,
    locate_snippet_range,
    parse_unified_diff,
    partition_findings_by_diff_hunk,
    strip_code_fences,
)
from app.agent.pr_walkthrough import generate_pr_walkthrough
from app.agent.prompts import (
    ANALYSIS_PROMPT,
    BUG_LOGIC_SPECIALIST_PROMPT,
    PERF_ARCH_SPECIALIST_PROMPT,
    SECURITY_SPECIALIST_PROMPT,
    STANDARDS_TESTS_SPECIALIST_PROMPT,
    UNIFIED_REVIEW_PROMPT,
    safe_format_prompt,
)
from app.agent.rag import rag_store
from app.agent.repo_memory import repo_memory_service
from app.config import settings

logger = logging.getLogger("agent.nodes")

_MAX_FILE_CHANGES = 1500
_MAX_HEAD_CONTENT_BYTES = 40 * 1024  # 40 KB
_MAX_HEAD_FETCH_FILES = 25
_WALKTHROUGH_MARKER = "<!-- codeshodhak-walkthrough -->"


# ── Node 1: Fetch PR Data ────────────────────────────────────────────────────

def fetch_pr_data(state: dict) -> dict:
    """Fetch PR metadata, changed files (supporting incremental commit deltas),
    annotated diffs, and head file contents from GitHub.
    """
    repo_name = state["repo_full_name"]
    pr_number = state["pr_number"]
    commit_sha = state.get("commit_sha") or ""
    installation_id = state.get("installation_id")
    repo_id = state.get("repo_id")

    logger.info("Fetching PR data for %s#%s (inst: %s)", repo_name, pr_number, installation_id)

    # Check if a prior COMPLETED ReviewSession exists for incremental diffing
    prev_head_sha: Optional[str] = None
    review_mode = "FULL"
    try:
        from app.db.models import Repository, ReviewSession
        from app.db.session import SessionLocal

        with SessionLocal() as db:
            if not repo_id:
                db_repo = db.query(Repository).filter(Repository.full_name == repo_name).first()
                if db_repo:
                    repo_id = db_repo.id
            if repo_id:
                prev_session = (
                    db.query(ReviewSession)
                    .filter(
                        ReviewSession.repo_id == repo_id,
                        ReviewSession.pr_number == pr_number,
                        ReviewSession.status == "COMPLETED",
                    )
                    .order_by(ReviewSession.completed_at.desc())
                    .first()
                )
                if prev_session and prev_session.head_sha and prev_session.head_sha != commit_sha:
                    prev_head_sha = prev_session.head_sha
    except Exception as exc:
        logger.debug("Prior ReviewSession lookup skipped: %s", exc)

    try:
        from app.utils.github_app import get_gh_client_sync

        gh_client = get_gh_client_sync(installation_id)
        repo = gh_client.get_repo(repo_name)
        pr = repo.get_pull(pr_number)
        base_sha = getattr(pr.base, "sha", "") or ""
        head_sha = commit_sha or getattr(pr.head, "sha", "") or ""
        pr_title = pr.title or ""
        pr_body = pr.body or ""

        gh_files = None
        if prev_head_sha and head_sha:
            try:
                comparison = repo.compare(prev_head_sha, head_sha)
                if comparison and comparison.files:
                    gh_files = list(comparison.files)
                    review_mode = "INCREMENTAL"
                    logger.info(
                        "Using INCREMENTAL delta %s..%s (%d files) for %s#%s",
                        prev_head_sha[:7],
                        head_sha[:7],
                        len(gh_files),
                        repo_name,
                        pr_number,
                    )
            except Exception as cmp_err:
                logger.warning(
                    "Incremental compare %s..%s failed (%r); falling back to FULL PR diff.",
                    prev_head_sha[:7],
                    head_sha[:7],
                    cmp_err,
                )

        if gh_files is None:
            gh_files = list(pr.get_files())
            review_mode = "FULL"

        all_changed_files: List[Dict[str, Any]] = []
        diff_files: List[Dict[str, Any]] = []
        skipped_files: List[Dict[str, Any]] = []
        head_fetched = 0

        for f in gh_files:
            filename = f.filename
            status = f.status or "modified"
            additions = int(f.additions or 0)
            deletions = int(f.deletions or 0)
            changes = int(getattr(f, "changes", additions + deletions) or 0)
            patch = f.patch

            file_summary = {
                "filename": filename,
                "status": status,
                "additions": additions,
                "deletions": deletions,
                "patch": patch or "",
            }
            all_changed_files.append(file_summary)

            # Removed files stay in walkthrough but are excluded from defect scanning
            if status == "removed":
                continue

            if patch is None:
                skipped_files.append({"filename": filename, "reason": "binary_or_no_patch"})
                continue

            if changes > _MAX_FILE_CHANGES:
                skipped_files.append({
                    "filename": filename,
                    "reason": f"diff_too_large ({changes} > {_MAX_FILE_CHANGES})",
                })
                continue

            annotated = annotate_patch_with_line_numbers(filename, patch)

            head_content = ""
            if head_fetched < _MAX_HEAD_FETCH_FILES and head_sha:
                try:
                    c_file = repo.get_contents(filename, ref=head_sha)
                    if not isinstance(c_file, list):
                        size = getattr(c_file, "size", 0) or 0
                        if 0 < size <= _MAX_HEAD_CONTENT_BYTES:
                            head_content = c_file.decoded_content.decode("utf-8", errors="ignore")
                            head_fetched += 1
                except Exception:
                    pass

            diff_files.append({
                "filename": filename,
                "status": status,
                "additions": additions,
                "deletions": deletions,
                "patch": patch,
                "annotated_patch": annotated,
                "head_content": head_content,
            })
    except Exception as e:
        logger.error("GitHub fetch failed: %r", e)
        raise

    total_lines = sum(f.get("additions", 0) for f in diff_files)

    from app.agent.ast_profiler import profile_diff_files
    profile = profile_diff_files(diff_files)

    return {
        "repo_id": repo_id,
        "base_sha": base_sha,
        "prev_head_sha": prev_head_sha or "",
        "review_mode": review_mode,
        "all_changed_files": all_changed_files,
        "diff_files": diff_files,
        "skipped_files": skipped_files,
        "pr_title": pr_title,
        "pr_body": pr_body,
        "files_analyzed": len(diff_files),
        "lines_analyzed": max(total_lines, 1),
        "is_high_risk": profile["is_high_risk"],
        "languages": profile["languages"],
        "constructs": profile["constructs"],
    }


# ── Node 2: Retrieve Standards, Repo Memory & Past Learnings ─────────────────

def retrieve_standards(state: dict) -> dict:
    """Query ChromaDB coding standards, repo memory chunks, and past developer learnings."""
    diff_files = state.get("diff_files", []) or []
    repo_name = state.get("repo_full_name")
    repo_id = state.get("repo_id")
    tenant_id = state.get("tenant_id")

    past_learnings: List[Dict[str, Any]] = []

    if repo_name or repo_id:
        try:
            from app.db.models import AnalysisRun, PullRequest, Repository, ReviewFinding, RuleFeedback
            from app.db.session import SessionLocal

            with SessionLocal() as db:
                if not repo_id and repo_name:
                    db_repo = db.query(Repository).filter(Repository.full_name == repo_name).first()
                    if db_repo:
                        repo_id = db_repo.id
                        if tenant_id is None:
                            tenant_id = db_repo.tenant_id

                # Load recent FALSE_POSITIVE feedback from DB for this repository
                if repo_id:
                    fb_rows = (
                        db.query(RuleFeedback, ReviewFinding)
                        .join(ReviewFinding, RuleFeedback.finding_id == ReviewFinding.id)
                        .join(AnalysisRun, ReviewFinding.run_id == AnalysisRun.id)
                        .join(PullRequest, AnalysisRun.pr_id == PullRequest.id)
                        .filter(
                            PullRequest.repo_id == repo_id,
                            RuleFeedback.feedback_type == "FALSE_POSITIVE",
                        )
                        .order_by(RuleFeedback.created_at.desc())
                        .limit(20)
                        .all()
                    )
                    for fb, finding in fb_rows:
                        past_learnings.append({
                            "rule_id": fb.rule_id or finding.rule_id or "",
                            "file_path": finding.file_path or "",
                            "reason": fb.override_reason or "Marked as false positive by developer",
                            "source": "db_feedback",
                        })
        except Exception as exc:
            logger.warning("Failed to lookup repository / feedback context: %s", exc)

    all_standards: List[Dict[str, Any]] = []
    seen_std = set()
    repo_memory_chunks: List[Dict[str, Any]] = []
    seen_mem = set()
    combined_query_parts: List[str] = []

    for f in diff_files:
        fname = f.get("filename", "")
        patch = f.get("patch", "")
        if not fname:
            continue
        tags = build_ast_tags(fname, patch)
        query = build_rag_query(fname, patch)
        combined_query_parts.append(query[:800])

        results = rag_store.query(
            query, n_results=5, tenant_id=tenant_id, repo_id=repo_id, tags=tags
        )
        for std in results:
            key = (std.get("text", "")[:120], std.get("source", ""), std.get("category", ""))
            if key not in seen_std:
                seen_std.add(key)
                all_standards.append(std)

        if repo_id:
            mem_hits = repo_memory_service.query_repo_context(
                query=query, repo_id=repo_id, tenant_id=tenant_id, n_results=3
            )
            for m in mem_hits:
                m_key = (m.get("file_path", ""), m.get("symbol", ""))
                if m_key not in seen_mem:
                    seen_mem.add(m_key)
                    repo_memory_chunks.append(m)

    if repo_id:
        mem_learnings = repo_memory_service.query_learnings(
            query="\n".join(combined_query_parts)[:2000] or "code review",
            repo_id=repo_id,
            tenant_id=tenant_id,
            n_results=5,
        )
        seen_learn = {(l.get("rule_id"), l.get("file_path"), l.get("reason")) for l in past_learnings}
        for ml in mem_learnings:
            lk = (ml.get("rule_id"), ml.get("file_path"), ml.get("reason"))
            if lk not in seen_learn:
                seen_learn.add(lk)
                past_learnings.append(ml)

    logger.info(
        "Retrieved %d standards, %d repo memory chunks, %d past learnings (repo_id=%s, tenant_id=%s)",
        len(all_standards),
        len(repo_memory_chunks),
        len(past_learnings),
        repo_id,
        tenant_id,
    )
    return {
        "retrieved_standards": all_standards,
        "repo_memory_chunks": repo_memory_chunks[:10],
        "past_learnings": past_learnings[:15],
        "repo_id": repo_id,
        "tenant_id": tenant_id,
    }


# ── JSON Repair & Parsing ────────────────────────────────────────────────────

def _extract_json_array_from_text(text: str) -> str:
    match = re.search(r"\[.*\]", text, re.DOTALL)
    if not match:
        raise ValueError("No JSON array found in model response")
    return match.group(0)


def _repair_and_parse_json_array(text: str) -> List[Dict[str, Any]]:
    """Best-effort sanitizer for JSON array output from LLMs.

    Handles markdown fences, unescaped quotes/backslashes inside string values,
    trailing commas, and control characters without breaking nested objects
    (such as `code_flow_steps`).
    """
    if not text or not text.strip():
        raise ValueError("Empty model response")

    cleaned = strip_code_fences(text.strip())
    start = cleaned.find("[")
    end = cleaned.rfind("]")
    if start == -1 or end == -1 or end < start:
        raise ValueError("No JSON array boundaries found")
    candidate = cleaned[start : end + 1]

    # Fast path: valid JSON directly
    try:
        parsed = json.loads(candidate, strict=False)
        if isinstance(parsed, list):
            return parsed
    except json.JSONDecodeError:
        pass

    # Strip trailing commas and control chars first
    quick = re.sub(r",\s*(?=[}\]])", "", candidate)
    quick = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", quick)
    try:
        parsed = json.loads(quick, strict=False)
        if isinstance(parsed, list):
            return parsed
    except json.JSONDecodeError:
        pass

    # Character-by-character repair for unescaped quotes & invalid backslashes
    known_keys = {
        "file_path", "line_number", "end_line_number", "category", "severity",
        "title", "description", "suggestion", "code_snippet",
        "remediation_minutes", "complexity_score", "rule_id", "code_flow_steps",
    }
    keys_pattern = re.compile(
        r'^\s*"(?:' + "|".join(sorted(known_keys)) + r')"\s*:'
    )

    result: List[str] = []
    i = 0
    n = len(quick)
    inside_string = False
    in_escape = False
    string_start_idx = -1

    while i < n:
        ch = quick[i]
        if inside_string:
            if in_escape:
                result.append(ch)
                in_escape = False
                i += 1
                continue

            if ch == "\\":
                if i + 1 < n and quick[i + 1] in ("n", "r", "t", '"', "\\", "/", "b", "f", "u"):
                    result.append(ch)
                    in_escape = True
                else:
                    result.append("\\\\")
                i += 1
                continue

            if ch == '"':
                j = i + 1
                while j < n and quick[j].isspace():
                    j += 1
                next_non_ws = quick[j] if j < n else ""

                if next_non_ws == ":":
                    key_candidate = quick[string_start_idx + 1 : i] if string_start_idx >= 0 else ""
                    if key_candidate in known_keys:
                        inside_string = False
                        string_start_idx = -1
                        result.append(ch)
                    else:
                        result.append('\\"')
                elif next_non_ws == ",":
                    post_comma = quick[j + 1 :]
                    if keys_pattern.match(post_comma) or post_comma.lstrip().startswith("{"):
                        inside_string = False
                        string_start_idx = -1
                        result.append(ch)
                    else:
                        result.append('\\"')
                elif next_non_ws in ("}", "]"):
                    inside_string = False
                    string_start_idx = -1
                    result.append(ch)
                else:
                    result.append('\\"')
            else:
                result.append(ch)
        else:
            if ch == '"':
                inside_string = True
                string_start_idx = i
            result.append(ch)
        i += 1

    repaired = "".join(result)
    repaired = re.sub(r",\s*(?=[}\]])", "", repaired)
    parsed = json.loads(repaired, strict=False)
    return parsed if isinstance(parsed, list) else []


# ── Deterministic Static Checks & Fallback ───────────────────────────────────

def _run_deterministic_static_checks(diff_files: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Fast, zero-LLM deterministic checks on added diff lines using exact right-side line numbers."""
    findings: List[Dict[str, Any]] = []

    for df in diff_files or []:
        file_path = df.get("filename", "")
        patch = df.get("patch", "")
        if not file_path or not patch:
            continue

        parsed = parse_unified_diff(patch)
        ext = Path(file_path).suffix.lower()

        for line_no in sorted(parsed.added_line_numbers):
            raw_line = parsed.right_lines.get(line_no, "")
            stripped = raw_line.strip()
            if not stripped or stripped.startswith(("#", "//", "/*", "*")):
                continue

            # 1. Hardcoded secret literal (assignment to quoted non-placeholder literal >= 12 chars)
            if re.search(
                r"""(?i)\b(jwt_secret|api_key|apikey|secret_key|private_key|password|access_token)\s*=\s*['"][^'"]{10,}['"]""",
                stripped,
            ) and not any(tok in stripped.lower() for tok in ("os.getenv", "os.environ", "process.env", "changeme", "example", "placeholder", "your_")):
                findings.append({
                    "file_path": file_path,
                    "line_number": line_no,
                    "end_line_number": line_no,
                    "category": "SECURITY",
                    "severity": "CRITICAL",
                    "title": "Hardcoded secret or credential literal",
                    "description": "A hardcoded credential or signing secret was added in the diff. Secrets committed to source control can be extracted and abused.",
                    "suggestion": (
                        "os.environ.get('SECRET_KEY')"
                        if ext == ".py"
                        else "process.env.SECRET_KEY"
                    ),
                    "code_snippet": raw_line,
                    "remediation_minutes": 20,
                    "complexity_score": 2,
                    "rule_id": "RULE-SEC-SECRET",
                    "code_flow_steps": [],
                    "specialist_agent": "Static Analyzer",
                })
                continue

            # 2. Dynamic SQL string interpolation
            if re.search(r"(?i)\b(SELECT|INSERT|UPDATE|DELETE)\b.*\b(FROM|INTO|SET)\b", stripped) and re.search(
                r"(f['\"]|\.format\(|%\s*\(|\+\s*\w+|\$\{)", stripped
            ):
                findings.append({
                    "file_path": file_path,
                    "line_number": line_no,
                    "end_line_number": line_no,
                    "category": "SECURITY",
                    "severity": "CRITICAL",
                    "title": "Potential SQL injection via string interpolation",
                    "description": "SQL query appears to be built with dynamic string interpolation/concatenation instead of bind parameters.",
                    "suggestion": "cursor.execute(\"SELECT * FROM table WHERE id = :id\", {\"id\": item_id})",
                    "code_snippet": raw_line,
                    "remediation_minutes": 30,
                    "complexity_score": 6,
                    "rule_id": "RULE-SEC-SQLI",
                    "code_flow_steps": [],
                    "specialist_agent": "Static Analyzer",
                })
                continue

            # 3. Command injection via shell=True or os.system
            if re.search(r"\bsubprocess\.\w+\([^)]*shell\s*=\s*True", stripped) or re.search(r"\bos\.system\s*\(", stripped):
                findings.append({
                    "file_path": file_path,
                    "line_number": line_no,
                    "end_line_number": line_no,
                    "category": "SECURITY",
                    "severity": "CRITICAL",
                    "title": "OS Command Injection risk (shell execution)",
                    "description": "Executing shell commands with `shell=True` or `os.system()` risks arbitrary command injection when inputs are untrusted.",
                    "suggestion": "subprocess.run(cmd_args, shell=False, check=True)",
                    "code_snippet": raw_line,
                    "remediation_minutes": 25,
                    "complexity_score": 5,
                    "rule_id": "RULE-SEC-CMDI",
                    "code_flow_steps": [],
                    "specialist_agent": "Static Analyzer",
                })
                continue

            # 4. Unsafe eval / exec
            if re.search(r"\b(eval|exec)\s*\(", stripped):
                findings.append({
                    "file_path": file_path,
                    "line_number": line_no,
                    "end_line_number": line_no,
                    "category": "SECURITY",
                    "severity": "HIGH",
                    "title": "Unsafe dynamic code execution (eval/exec)",
                    "description": "Using `eval()` or `exec()` can allow arbitrary code execution if user-influenced data reaches the call.",
                    "suggestion": "# Replace eval/exec with ast.literal_eval or explicit dispatch",
                    "code_snippet": raw_line,
                    "remediation_minutes": 20,
                    "complexity_score": 4,
                    "rule_id": "RULE-CUSTOM-EXEC",
                    "code_flow_steps": [],
                    "specialist_agent": "Static Analyzer",
                })
                continue

            # 5. React dangerouslySetInnerHTML without DOMPurify
            if "dangerouslySetInnerHTML" in stripped and "DOMPurify" not in stripped:
                findings.append({
                    "file_path": file_path,
                    "line_number": line_no,
                    "end_line_number": line_no,
                    "category": "SECURITY",
                    "severity": "HIGH",
                    "title": "Unsanitized dangerouslySetInnerHTML (XSS risk)",
                    "description": "Rendering raw HTML via `dangerouslySetInnerHTML` without sanitization can introduce Cross-Site Scripting (XSS).",
                    "suggestion": "dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }}",
                    "code_snippet": raw_line,
                    "remediation_minutes": 20,
                    "complexity_score": 4,
                    "rule_id": "RULE-SEC-XSS",
                    "code_flow_steps": [],
                    "specialist_agent": "Static Analyzer",
                })
                continue

            # 6. Python bare `except:`
            if ext == ".py" and re.match(r"^except\s*:\s*$", stripped):
                findings.append({
                    "file_path": file_path,
                    "line_number": line_no,
                    "end_line_number": line_no,
                    "category": "BEST_PRACTICE",
                    "severity": "MEDIUM",
                    "title": "Bare except clause catches BaseException",
                    "description": "A bare `except:` catches `KeyboardInterrupt` and `SystemExit` and hides unexpected runtime bugs.",
                    "suggestion": raw_line.replace("except:", "except Exception as exc:"),
                    "code_snippet": raw_line,
                    "remediation_minutes": 10,
                    "complexity_score": 2,
                    "rule_id": "RULE-BP-CATCH",
                    "code_flow_steps": [],
                    "specialist_agent": "Static Analyzer",
                })

    return findings


def _build_fallback_findings(diff_patch: str, file_path: str) -> List[Dict[str, Any]]:
    """Heuristic fallback invoked ONLY when the LLM errors (never when LLM returns [])."""
    return _run_deterministic_static_checks([{"filename": file_path, "patch": diff_patch}])


# ── Context Enrichment & Validation Helpers ──────────────────────────────────

def _derive_suggestion_for_finding(finding: dict) -> str:
    title = str(finding.get("title", "")).lower()
    description = str(finding.get("description", "")).lower()
    code_snippet = str(finding.get("code_snippet", "")).strip()
    rule_id = str(finding.get("rule_id", "")).upper()

    if "secret" in title or "secret" in description or "SECRET" in rule_id:
        if "process.env" in code_snippet or "os.getenv" in code_snippet:
            return code_snippet
        return "API_TOKEN = os.getenv('API_TOKEN')"
    if "sql" in title or "sql" in description or "SQL" in rule_id:
        return "cursor.execute(\"SELECT * FROM users WHERE username = :username\", {'username': username})"
    if "null" in title or "null" in description or "NPE" in rule_id:
        return "if value is not None:\n    handle(value)"
    return ""


def _enrich_finding_with_context(finding: dict, validation_result: Optional[dict] = None) -> dict:
    enriched = dict(finding)
    title = str(enriched.get("title", "")).strip().lower()
    description = str(enriched.get("description", "")).strip().lower()
    rule_id = str(enriched.get("rule_id", "")).upper()

    if "secret" in title or "secret" in description or "SECRET" in rule_id or "AUTH" in rule_id:
        enriched["risk_context"] = "auth-security"
        enriched["remediation_hint"] = "Move credentials to a secret manager or environment variable and enforce auth checks."
    elif "sql" in title or "sql" in description or "SQL" in rule_id or "N1" in rule_id:
        enriched["risk_context"] = "data-access"
        enriched["remediation_hint"] = "Use parameterized queries or eager-loaded ORM queries to ensure safety and performance."
    elif "null" in title or "null" in description or "NPE" in rule_id or "RACE" in rule_id:
        enriched["risk_context"] = "stability"
        enriched["remediation_hint"] = "Add explicit guard clauses, null checks, or synchronization primitives."
    else:
        enriched["risk_context"] = "general"
        enriched["remediation_hint"] = "Review the suggested change and verify the surrounding code path before merging."

    if enriched.get("suggestion"):
        enriched["suggestion"] = strip_code_fences(str(enriched["suggestion"]))
    else:
        derived = _derive_suggestion_for_finding(enriched)
        if derived:
            enriched["suggestion"] = derived

    if validation_result is not None:
        verified = bool(validation_result.get("exploit_verified"))
        enriched["validation_status"] = "VERIFIED" if verified else "FAILED"
        if validation_result.get("exploit_log"):
            enriched["validation_log"] = validation_result.get("exploit_log")
    elif not enriched.get("validation_status"):
        enriched["validation_status"] = "PENDING"

    return enriched


def _normalize_rule_id(raw_rule_id: Any) -> str:
    if not raw_rule_id:
        return "RULE-CUSTOM-UNKNOWN"
    rule_id = str(raw_rule_id).strip()
    if not rule_id:
        return "RULE-CUSTOM-UNKNOWN"

    try:
        from app.agent.rules_catalog import RULES_CATALOG
        norm_key = rule_id.lower().replace("_", "-")
        for catalog_key in RULES_CATALOG.keys():
            if catalog_key.lower().replace("_", "-") == norm_key:
                return catalog_key
    except Exception:
        pass

    rule_id = rule_id.upper().replace(" ", "-").replace("_", "-")
    if not rule_id.startswith("RULE-"):
        rule_id = f"RULE-CUSTOM-{rule_id}"
    return rule_id


def _validate_finding_schema(item: dict, enabled_rules: dict) -> dict:
    if not isinstance(item, dict):
        raise ValueError("Finding item is not an object")

    file_path = item.get("file_path")
    if not isinstance(file_path, str) or not file_path.strip():
        raise ValueError("file_path must be a non-empty string")

    title = str(item.get("title") or "").strip()
    description = str(item.get("description") or "").strip()
    if not title or not description:
        raise ValueError("title and description are required")

    try:
        line_number = int(item.get("line_number") or 0)
    except Exception:
        line_number = 0

    raw_end = item.get("end_line_number")
    try:
        end_line_number = int(raw_end) if raw_end is not None else line_number
    except Exception:
        end_line_number = line_number
    if end_line_number < line_number:
        end_line_number = line_number

    category = str(item.get("category") or "BUG").upper()
    if category not in ("BUG", "SECURITY", "PERFORMANCE", "STYLE", "BEST_PRACTICE", "DOCUMENTATION", "INFO"):
        category = "BUG"

    severity = str(item.get("severity") or "INFO").upper()
    if severity not in ("CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"):
        severity = "INFO"

    rule_id = _normalize_rule_id(item.get("rule_id"))
    if enabled_rules and rule_id not in enabled_rules and not rule_id.startswith("RULE-CUSTOM-"):
        raise ValueError(f"Rule ID '{rule_id}' is not enabled for this repository")

    try:
        rem_min = max(1, int(item.get("remediation_minutes") or 10))
    except Exception:
        rem_min = 10

    try:
        complexity = max(1, min(20, int(item.get("complexity_score") or 1)))
    except Exception:
        complexity = 1

    steps = item.get("code_flow_steps")
    if not isinstance(steps, list):
        steps = []

    return {
        "file_path": _normalize_path(file_path),
        "line_number": line_number,
        "end_line_number": end_line_number,
        "category": category,
        "severity": severity,
        "title": title[:300],
        "description": description,
        "suggestion": strip_code_fences(str(item.get("suggestion") or "")),
        "code_snippet": strip_code_fences(str(item.get("code_snippet") or "")),
        "remediation_minutes": rem_min,
        "complexity_score": complexity,
        "rule_id": rule_id,
        "code_flow_steps": steps,
        "specialist_agent": item.get("specialist_agent") or "CodeShodhak",
    }


def _normalize_path(path: str) -> str:
    return (path or "").replace("\\", "/").lstrip("./")


def invoke_with_retries(callable_fn, retries: int = 2, base_delay: float = 0.5, backoff_multiplier: float = 2.0):
    last_error = None
    delay = base_delay
    for attempt in range(retries + 1):
        try:
            return callable_fn()
        except Exception as exc:
            last_error = exc
            if attempt >= retries or isinstance(exc, (ValueError, TypeError, AssertionError)):
                raise
            logger.warning("Transient review call failed (attempt %d/%d): %s", attempt + 1, retries + 1, exc)
            if delay > 0:
                time.sleep(delay)
            delay *= backoff_multiplier
    raise last_error


def summarize_review_memory(history_items: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Summarize recent review history into compact patterns (safely unwrapping Enum `.value`)."""
    if not history_items:
        return {
            "common_categories": [],
            "dominant_rule_ids": [],
            "recent_risk": "LOW",
            "summary": "No recent review memory available.",
        }

    categories: List[str] = []
    rule_ids: List[str] = []
    risk_scores: List[float] = []

    for item in history_items:
        for finding in item.get("findings", []) or []:
            cat = finding.get("category")
            if cat is not None:
                cat_str = cat.value if hasattr(cat, "value") else str(cat)
                categories.append(cat_str.upper())
            rid = finding.get("rule_id")
            if rid:
                rule_ids.append(str(rid))
        risk_scores.append(float(item.get("risk_score", 0) or 0))

    common_categories = list(dict.fromkeys(categories))[:5]
    dominant_rule_ids = list(dict.fromkeys(rule_ids))[:5]
    recent_risk = "HIGH" if (risk_scores and max(risk_scores) >= 60) else "LOW"
    summary_bits: List[str] = []
    if "SECURITY" in common_categories:
        summary_bits.append("security issues have appeared repeatedly")
    if "BUG" in common_categories:
        summary_bits.append("bug-risk issues have appeared repeatedly")
    if dominant_rule_ids:
        summary_bits.append(f"dominant rules include {', '.join(dominant_rule_ids)}")
    if not summary_bits:
        summary_bits.append("recent PRs have mostly been low-risk")

    return {
        "common_categories": common_categories,
        "dominant_rule_ids": dominant_rule_ids,
        "recent_risk": recent_risk,
        "summary": "; ".join(summary_bits) + ".",
    }


def build_adaptive_review_context(state: dict, history_summary: Optional[dict] = None) -> str:
    is_high_risk = bool(state.get("is_high_risk", False))
    lines_analyzed = int(state.get("lines_analyzed") or 0)
    constructs = state.get("constructs") or []
    history_summary = history_summary or {}

    common_categories = [str(c).upper() for c in history_summary.get("common_categories", []) if c]
    recent_risk = str(history_summary.get("recent_risk", "LOW")).upper()
    constructs_lower = [str(c).lower() for c in constructs]

    if is_high_risk or (
        lines_analyzed >= 300
        and any(c in {"auth", "database", "crypto", "api"} for c in constructs_lower)
    ):
        posture = "STRICT"
        emphasis = "prioritize security, auth, data-handling, and high-impact correctness issues"
        focus = "security, bug, and data integrity"
    else:
        posture = "BALANCED"
        emphasis = "focus on high-impact correctness, performance, and maintainability while avoiding noise"
        focus = "high-impact correctness and maintainability"

    if common_categories:
        focus = f"{focus}; historically recurring categories: {', '.join(common_categories)}"

    return (
        f"Adaptive review posture: {posture}. "
        f"Emphasize {emphasis}. "
        f"Focus on {focus}. "
        f"Recent risk signal: {recent_risk}."
    )


def _matches_exclusion(path: str, pattern: str) -> bool:
    normalized_path = _normalize_path(path)
    normalized_pattern = _normalize_path(pattern)
    if not normalized_pattern:
        return False
    if fnmatch.fnmatch(normalized_path, normalized_pattern):
        return True
    if normalized_pattern in normalized_path:
        return True
    if normalized_path.endswith(normalized_pattern):
        return True
    return False


def _is_finding_excluded(finding: dict, exclusion_map: dict) -> bool:
    rule_id = finding.get("rule_id", "")
    file_path = finding.get("file_path", "")
    if not rule_id or not file_path:
        return False
    for pattern in exclusion_map.get(rule_id, []) + exclusion_map.get("*", []):
        if _matches_exclusion(file_path, pattern):
            return True
    return False


# ── Node 3: Multi-Specialist Verifiers + Walkthrough ─────────────────────────

_SPECIALIST_SPECS = [
    ("Security & Taint", "security", ["SECURITY"], SECURITY_SPECIALIST_PROMPT),
    ("Bug & Logic", "bug", ["BUG"], BUG_LOGIC_SPECIALIST_PROMPT),
    ("Performance & Architecture", "perf", ["PERFORMANCE", "BEST_PRACTICE"], PERF_ARCH_SPECIALIST_PROMPT),
    ("Standards & Tests", "standards", ["STYLE", "BEST_PRACTICE", "DOCUMENTATION"], STANDARDS_TESTS_SPECIALIST_PROMPT),
]

_SPECIALIST_KEY_BY_NAME = {
    "Security & Taint": "security",
    "Bug & Logic": "bug",
    "Performance & Architecture": "perf",
    "Standards & Tests": "standards",
}

_SPECIALIST_ALIASES = {
    "security": "Security & Taint",
    "security & taint": "Security & Taint",
    "security_taint": "Security & Taint",
    "security_agent": "Security & Taint",
    "taint": "Security & Taint",
    "bug": "Bug & Logic",
    "bug & logic": "Bug & Logic",
    "bug_logic": "Bug & Logic",
    "logic": "Bug & Logic",
    "bug_agent": "Bug & Logic",
    "performance": "Performance & Architecture",
    "performance & architecture": "Performance & Architecture",
    "perf": "Performance & Architecture",
    "perf & architecture": "Performance & Architecture",
    "architecture": "Performance & Architecture",
    "performance_agent": "Performance & Architecture",
    "standards": "Standards & Tests",
    "standards & tests": "Standards & Tests",
    "style": "Standards & Tests",
    "tests": "Standards & Tests",
    "standards_agent": "Standards & Tests",
    "documentation": "Standards & Tests",
}


def _normalize_specialist_agent(raw_agent: Any, category: str) -> str:
    """Map an LLM-returned specialist_agent or category to one of the 4 canonical domains."""
    if raw_agent:
        norm = str(raw_agent).strip().lower()
        if norm in _SPECIALIST_ALIASES:
            return _SPECIALIST_ALIASES[norm]
        for key_alias, canonical in _SPECIALIST_ALIASES.items():
            if key_alias in norm:
                return canonical

    cat_upper = str(category or "").upper()
    if cat_upper == "SECURITY":
        return "Security & Taint"
    if cat_upper == "BUG":
        return "Bug & Logic"
    if cat_upper == "PERFORMANCE":
        return "Performance & Architecture"
    return "Standards & Tests"


def _apportion_usage(usage_tokens: Dict[str, int], cost_usd: float, count: int = 4) -> List[Dict[str, Any]]:
    """Split token counts and USD cost across `count` specialist cards with zero rounding drift."""
    p_total = max(0, int(usage_tokens.get("prompt_tokens") or 0))
    c_total = max(0, int(usage_tokens.get("completion_tokens") or 0))
    cost_total = max(0.0, float(cost_usd or 0.0))

    p_base, p_rem = divmod(p_total, count)
    c_base, c_rem = divmod(c_total, count)
    each_cost = round(cost_total / count, 6) if cost_total > 0 else 0.0

    buckets: List[Dict[str, Any]] = []
    allocated_cost = 0.0
    for idx in range(count):
        p_tok = p_base + (1 if idx < p_rem else 0)
        c_tok = c_base + (1 if idx < c_rem else 0)
        if idx < count - 1:
            slot_cost = each_cost
            allocated_cost += slot_cost
        else:
            slot_cost = round(max(0.0, cost_total - allocated_cost), 6)
        buckets.append({
            "prompt_tokens": p_tok,
            "completion_tokens": c_tok,
            "total_tokens": p_tok + c_tok,
            "cost_usd": slot_cost,
        })
    return buckets


def _format_review_prompt_inputs(
    state: dict,
    enabled_rules: dict,
    exclusion_map: dict,
) -> Dict[str, str]:
    """Format shared prompt inputs (`catalog`, `standards`, `exclusions`, `repo_memory`, `past_learnings`, `files`, `diff_text`)."""
    diff_files = state.get("diff_files", []) or []

    catalog_text = "\n".join(
        f"- {rid}: {rd['title']} (Severity: {rd['severity']}, Category: {rd['category']})\n"
        f"  Description: {rd['description']}\n"
        f"  Remediation: {rd.get('remediation', '')}"
        for rid, rd in enabled_rules.items()
    )

    standards = state.get("retrieved_standards", []) or []
    standards_text = "\n".join(
        f"- [{s.get('source', 'std')}/{s.get('category', 'general')}] {s.get('text', '')}"
        for s in standards
    ) or "Apply standard industry best practices."

    exclusions_lines = [
        f"- {rid}: {pat}" for rid, pats in exclusion_map.items() for pat in pats
    ]
    exclusions_text = "\n".join(exclusions_lines) if exclusions_lines else "No exclusions defined."

    repo_mem = state.get("repo_memory_chunks", []) or []
    repo_memory_text = "\n".join(
        f"- `{m.get('file_path', '')}` ({m.get('symbol', '')}):\n```\n{str(m.get('text', ''))[:500]}\n```"
        for m in repo_mem[:6]
    ) or "No repository memory indexed yet."

    learnings = state.get("past_learnings", []) or []
    past_learnings_text = "\n".join(
        f"- Rule `{l.get('rule_id', '*')}` on `{l.get('file_path', '*')}`: {l.get('reason', '')}"
        for l in learnings[:10]
    ) or "No past developer exclusions recorded."

    files_parts: List[str] = []
    combined_diff_parts: List[str] = []
    for f in diff_files:
        patch_for_prompt = f.get("annotated_patch") or annotate_patch_with_line_numbers(
            f.get("filename", ""), f.get("patch", "")
        )
        combined_diff_parts.append(f.get("patch", ""))
        files_parts.append(
            f"### {f.get('filename', 'unknown')} ({f.get('status', 'modified')}, "
            f"+{f.get('additions', 0)}/-{f.get('deletions', 0)})\n"
            f"```diff\n{patch_for_prompt}\n```"
        )

    return {
        "catalog": catalog_text,
        "standards": standards_text,
        "exclusions": exclusions_text,
        "repo_memory": repo_memory_text,
        "past_learnings": past_learnings_text,
        "files": "\n\n".join(files_parts),
        "diff_text": "\n".join(combined_diff_parts),
    }


def _load_repo_rules_and_context(repo_name: Optional[str], repo_id: Optional[int]) -> Tuple[dict, dict, dict, dict, Optional[int], dict]:
    """Load enabled rules, exclusions, workflow configs, and recent review history in a tight DB block."""
    from sqlalchemy import or_
    from app.agent.rules_catalog import RULES_CATALOG
    from app.db.models import (
        AnalysisRun,
        PullRequest,
        Repository,
        RuleConfiguration,
        RuleDefinition,
        RuleExclusion,
        WorkflowNodeConfig,
    )
    from app.db.session import SessionLocal

    rules_map: Dict[str, dict] = {}
    config_map: Dict[str, Any] = {}
    exclusion_map: Dict[str, List[str]] = {}
    workflow_cfgs: Dict[str, dict] = {}
    history_summary: Dict[str, Any] = {}
    repo_github_id: Optional[int] = None

    try:
        with SessionLocal() as db:
            repo = None
            if repo_id:
                repo = db.query(Repository).filter(Repository.id == repo_id).first()
            elif repo_name:
                repo = db.query(Repository).filter(Repository.full_name == repo_name).first()

            if repo:
                repo_github_id = repo.github_repo_id
                db_rules = (
                    db.query(RuleDefinition)
                    .filter(or_(RuleDefinition.repo_id == None, RuleDefinition.repo_id == repo.id))
                    .all()
                )
            else:
                db_rules = db.query(RuleDefinition).filter(RuleDefinition.repo_id == None).all()

            if not db_rules:
                for r_id, r_info in RULES_CATALOG.items():
                    rules_map[r_id] = {
                        "rule_id": r_id,
                        "title": r_info.get("title", r_id),
                        "description": r_info.get("description", ""),
                        "category": r_info.get("category", "BUG"),
                        "severity": r_info.get("severity", "MEDIUM"),
                        "remediation": r_info.get("remediation", ""),
                    }
            else:
                for r in db_rules:
                    rules_map[r.rule_id] = {
                        "rule_id": r.rule_id,
                        "title": r.title,
                        "description": r.description,
                        "category": r.category,
                        "severity": r.severity,
                        "remediation": r.remediation or "",
                    }

            if repo:
                for ex in db.query(RuleExclusion).filter(RuleExclusion.repo_id == repo.id).all():
                    exclusion_map.setdefault(ex.rule_id, []).append(ex.path_pattern)
                for cfg in db.query(RuleConfiguration).filter(RuleConfiguration.repo_id == repo.id).all():
                    config_map[cfg.rule_id] = {
                        "enabled": bool(cfg.enabled),
                        "custom_severity": cfg.custom_severity,
                    }

                recent_runs = (
                    db.query(AnalysisRun)
                    .join(PullRequest)
                    .filter(PullRequest.repo_id == repo.id)
                    .order_by(AnalysisRun.started_at.desc())
                    .limit(5)
                    .all()
                )
                if recent_runs:
                    history_items = [
                        {
                            "risk_score": getattr(run, "risk_score", 0) or 0,
                            "findings": [
                                {
                                    "category": getattr(fnd, "category", None),
                                    "rule_id": getattr(fnd, "rule_id", None),
                                    "file_path": getattr(fnd, "file_path", None),
                                }
                                for fnd in getattr(run, "findings", []) or []
                            ],
                        }
                        for run in recent_runs
                    ]
                    history_summary = summarize_review_memory(history_items)

            for wc in db.query(WorkflowNodeConfig).filter(WorkflowNodeConfig.is_active == True).all():
                workflow_cfgs[wc.node_id] = {
                    "system_prompt": wc.system_prompt,
                    "model_name": wc.model_name,
                    "temperature": wc.temperature if wc.temperature is not None else 0.1,
                    "max_tokens": wc.max_tokens if wc.max_tokens is not None else 8192,
                }
    except Exception as exc:
        logger.warning("Failed to load repo rules/config from DB (using catalog defaults): %s", exc)
        for r_id, r_info in RULES_CATALOG.items():
            rules_map[r_id] = {
                "rule_id": r_id,
                "title": r_info.get("title", r_id),
                "description": r_info.get("description", ""),
                "category": r_info.get("category", "BUG"),
                "severity": r_info.get("severity", "MEDIUM"),
                "remediation": r_info.get("remediation", ""),
            }

    return rules_map, config_map, exclusion_map, workflow_cfgs, repo_github_id, history_summary


def _run_single_specialist(
    state: dict,
    agent_name: str,
    spec_key: str,
    target_categories: List[str],
    prompt_template: str,
    rules_map: dict,
    config_map: dict,
    exclusion_map: dict,
    workflow_cfgs: dict,
    adaptive_context: str,
) -> Tuple[List[Dict[str, Any]], Dict[str, Any], str]:
    """Execute one specialist verifier agent and return `(findings, summary_row, model_name)`."""
    t0 = time.time()
    diff_files = state.get("diff_files", []) or []
    if not diff_files:
        return [], {"agent": agent_name, "findings_count": 0, "status": "skipped", "duration_ms": 0}, settings.GEMINI_FLASH_MODEL

    # Build enabled rules for this specialist's target categories
    enabled_rules: Dict[str, dict] = {}
    for rid, rdata in rules_map.items():
        if rdata.get("category") not in target_categories:
            continue
        cfg = config_map.get(rid)
        if cfg and not cfg.get("enabled", True):
            continue
        entry = dict(rdata)
        if cfg and cfg.get("custom_severity"):
            entry["severity"] = cfg["custom_severity"]
        enabled_rules[rid] = entry

    if not enabled_rules:
        return [], {"agent": agent_name, "findings_count": 0, "status": "skipped", "duration_ms": 0}, settings.GEMINI_FLASH_MODEL

    prompt_inputs = _format_review_prompt_inputs(state, enabled_rules, exclusion_map)
    diff_text_full = prompt_inputs["diff_text"]

    # Apply custom WorkflowNodeConfig if present
    node_cfg = workflow_cfgs.get(f"verifier_{spec_key}") or workflow_cfgs.get("analyze_code") or {}
    active_template = node_cfg.get("system_prompt") or prompt_template
    custom_model = node_cfg.get("model_name")
    custom_temp = float(node_cfg.get("temperature", 0.1))
    custom_max_tokens = int(node_cfg.get("max_tokens", 8192))

    prompt = safe_format_prompt(
        active_template,
        catalog=prompt_inputs["catalog"],
        standards=prompt_inputs["standards"],
        exclusions=prompt_inputs["exclusions"],
        repo_memory=prompt_inputs["repo_memory"],
        past_learnings=prompt_inputs["past_learnings"],
        adaptive_context=adaptive_context,
        pr_title=state.get("pr_title", ""),
        pr_body=state.get("pr_body", ""),
        files=prompt_inputs["files"],
    )

    from app.agent.model_router import build_llm_for_provider, get_model_name, get_optimal_llm

    provider = (settings.PROVIDER_TYPE or "google").lower()
    file_paths = [f.get("filename", "") for f in diff_files]
    is_high_risk = bool(state.get("is_high_risk", False))

    model_name = custom_model or settings.GEMINI_FLASH_MODEL
    raw_items: List[Dict[str, Any]] = []
    llm_error = False
    status = "completed"
    usage_tokens = {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0}
    cost_usd = 0.0

    if provider == "google" and not (settings.GOOGLE_API_KEY or "").strip():
        logger.warning("Specialist %s skipped: GOOGLE_API_KEY is not configured.", agent_name)
        status = "offline"
        llm_error = True
    else:
        try:
            from app.agent.cost_tracker import calculate_cost_usd, extract_token_usage

            if custom_model:
                llm_model = build_llm_for_provider(
                    provider_type=provider,
                    model_name=custom_model,
                    temperature=custom_temp,
                    max_output_tokens=custom_max_tokens,
                )
            else:
                llm_model = get_optimal_llm(
                    is_high_risk=is_high_risk,
                    file_paths=file_paths,
                    diff_text=diff_text_full,
                    temperature=custom_temp,
                    max_output_tokens=custom_max_tokens,
                )
            model_name = get_model_name(llm_model, default=model_name)

            logger.info("Specialist [%s] invoking %s...", agent_name, model_name)
            response = invoke_with_retries(lambda: llm_model.invoke(prompt), retries=2, base_delay=0.5)
            content = getattr(response, "content", "") or ""
            if isinstance(content, list):
                content = "\n".join(str(part) for part in content)
            content = str(content).strip()

            usage_tokens = extract_token_usage(response, prompt_text=prompt, completion_text=content)
            cost_usd = calculate_cost_usd(
                model_name,
                usage_tokens["prompt_tokens"],
                usage_tokens["completion_tokens"],
                provider_type=provider,
            )

            cleaned = strip_code_fences(content)
            try:
                parsed = json.loads(cleaned, strict=False)
            except json.JSONDecodeError:
                try:
                    parsed = json.loads(_extract_json_array_from_text(cleaned), strict=False)
                except Exception:
                    parsed = _repair_and_parse_json_array(cleaned)

            if isinstance(parsed, list):
                raw_items = parsed
            else:
                raw_items = []
        except Exception as exc:
            logger.error("Specialist [%s] failed: %s", agent_name, exc)
            llm_error = True
            status = "error"

    # IMPORTANT: NEVER run heuristic fallback when LLM succeeded and returned []!
    if llm_error and spec_key == "security":
        fallback: List[Dict[str, Any]] = []
        for df in diff_files:
            if df.get("patch"):
                fallback.extend(_build_fallback_findings(df["patch"], df.get("filename", "")))
        if fallback:
            raw_items = fallback
            status = "fallback"

    validated_findings: List[Dict[str, Any]] = []
    for item in raw_items:
        try:
            item_with_agent = dict(item)
            item_with_agent["specialist_agent"] = agent_name
            validated = _validate_finding_schema(item_with_agent, enabled_rules)
            if _is_finding_excluded(validated, exclusion_map):
                continue
            validated_findings.append(validated)
        except Exception as val_err:
            logger.debug("Specialist [%s] discarded invalid finding: %s", agent_name, val_err)

    duration_ms = int((time.time() - t0) * 1000)
    summary_row = {
        "agent": agent_name,
        "model": model_name,
        "findings_count": len(validated_findings),
        "status": status,
        "duration_ms": duration_ms,
        "prompt_tokens": usage_tokens["prompt_tokens"],
        "completion_tokens": usage_tokens["completion_tokens"],
        "total_tokens": usage_tokens["total_tokens"],
        "cost_usd": cost_usd,
    }
    return validated_findings, summary_row, model_name


def _run_unified_review_and_static(
    state: dict,
    rules_map: dict,
    config_map: dict,
    exclusion_map: dict,
    workflow_cfgs: dict,
    adaptive_context: str,
) -> Tuple[List[Dict[str, Any]], Dict[str, List[Dict[str, Any]]], List[Dict[str, Any]], str, Dict[str, int], float]:
    """Execute deterministic static checks + 1 Unified CodeRabbit Review LLM pass.

    Returns `(static_findings, specialist_results, specialist_summary, model_name, usage_tokens, cost_usd)`.
    """
    diff_files = state.get("diff_files", []) or []

    # 1. Deterministic static checks (fast regex/AST pass)
    t_static = time.time()
    static_findings = _run_deterministic_static_checks(diff_files)
    static_ms = int((time.time() - t_static) * 1000)

    specialist_results: Dict[str, List[Dict[str, Any]]] = {
        "security": [],
        "bug": [],
        "perf": [],
        "standards": [],
    }

    # Build all enabled rules across all categories
    all_enabled_rules: Dict[str, dict] = {}
    for rid, rdata in rules_map.items():
        cfg = config_map.get(rid)
        if cfg and not cfg.get("enabled", True):
            continue
        entry = dict(rdata)
        if cfg and cfg.get("custom_severity"):
            entry["severity"] = cfg["custom_severity"]
        all_enabled_rules[rid] = entry

    model_name = settings.GEMINI_FLASH_MODEL
    usage_tokens = {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0}
    cost_usd = 0.0
    llm_duration_ms = 0
    llm_status = "completed"

    if not diff_files or not all_enabled_rules:
        llm_status = "skipped"
    else:
        t_llm = time.time()
        prompt_inputs = _format_review_prompt_inputs(state, all_enabled_rules, exclusion_map)
        diff_text_full = prompt_inputs["diff_text"]

        node_cfg = workflow_cfgs.get("unified_review") or workflow_cfgs.get("analyze_code") or {}
        active_template = node_cfg.get("system_prompt") or UNIFIED_REVIEW_PROMPT
        custom_model = node_cfg.get("model_name")
        custom_temp = float(node_cfg.get("temperature", 0.1))
        custom_max_tokens = int(node_cfg.get("max_tokens", 8192))

        prompt = safe_format_prompt(
            active_template,
            catalog=prompt_inputs["catalog"],
            standards=prompt_inputs["standards"],
            exclusions=prompt_inputs["exclusions"],
            repo_memory=prompt_inputs["repo_memory"],
            past_learnings=prompt_inputs["past_learnings"],
            adaptive_context=adaptive_context,
            pr_title=state.get("pr_title", ""),
            pr_body=state.get("pr_body", ""),
            files=prompt_inputs["files"],
        )

        from app.agent.model_router import build_llm_for_provider, get_model_name, get_optimal_llm

        provider = (settings.PROVIDER_TYPE or "google").lower()
        file_paths = [f.get("filename", "") for f in diff_files]
        is_high_risk = bool(state.get("is_high_risk", False))
        model_name = custom_model or settings.GEMINI_FLASH_MODEL

        raw_items: List[Dict[str, Any]] = []
        llm_error = False

        if provider == "google" and not (settings.GOOGLE_API_KEY or "").strip():
            logger.warning("Unified review skipped: GOOGLE_API_KEY is not configured.")
            llm_status = "offline"
            llm_error = True
        else:
            try:
                from app.agent.cost_tracker import calculate_cost_usd, extract_token_usage

                if custom_model:
                    llm_model = build_llm_for_provider(
                        provider_type=provider,
                        model_name=custom_model,
                        temperature=custom_temp,
                        max_output_tokens=custom_max_tokens,
                    )
                else:
                    llm_model = get_optimal_llm(
                        is_high_risk=is_high_risk,
                        file_paths=file_paths,
                        diff_text=diff_text_full,
                        temperature=custom_temp,
                        max_output_tokens=custom_max_tokens,
                    )
                model_name = get_model_name(llm_model, default=model_name)

                logger.info("Unified review invoking %s...", model_name)
                response = invoke_with_retries(lambda: llm_model.invoke(prompt), retries=2, base_delay=0.5)
                content = getattr(response, "content", "") or ""
                if isinstance(content, list):
                    content = "\n".join(str(part) for part in content)
                content = str(content).strip()

                usage_tokens = extract_token_usage(response, prompt_text=prompt, completion_text=content)
                cost_usd = calculate_cost_usd(
                    model_name,
                    usage_tokens["prompt_tokens"],
                    usage_tokens["completion_tokens"],
                    provider_type=provider,
                )

                cleaned = strip_code_fences(content)
                try:
                    parsed = json.loads(cleaned, strict=False)
                except json.JSONDecodeError:
                    try:
                        parsed = json.loads(_extract_json_array_from_text(cleaned), strict=False)
                    except Exception:
                        parsed = _repair_and_parse_json_array(cleaned)

                if isinstance(parsed, list):
                    raw_items = parsed
                else:
                    raw_items = []
            except Exception as exc:
                logger.error("Unified review failed: %s", exc)
                llm_error = True
                llm_status = "error"

        # IMPORTANT: NEVER run heuristic fallback when LLM succeeded and returned []!
        if llm_error:
            fallback: List[Dict[str, Any]] = []
            for df in diff_files:
                if df.get("patch"):
                    fallback.extend(_build_fallback_findings(df["patch"], df.get("filename", "")))
            if fallback:
                raw_items = fallback
                llm_status = "fallback"

        for item in raw_items:
            try:
                validated = _validate_finding_schema(dict(item), all_enabled_rules)
                if _is_finding_excluded(validated, exclusion_map):
                    continue
                canonical_agent = _normalize_specialist_agent(
                    item.get("specialist_agent") if isinstance(item, dict) else None,
                    validated.get("category", "BUG"),
                )
                validated["specialist_agent"] = canonical_agent
                bucket_key = _SPECIALIST_KEY_BY_NAME[canonical_agent]
                specialist_results[bucket_key].append(validated)
            except Exception as val_err:
                logger.debug("Unified review discarded invalid finding: %s", val_err)

        llm_duration_ms = int((time.time() - t_llm) * 1000)

    # Build specialist_summary with Static Analyzer + all 4 domain cards
    specialist_summary: List[Dict[str, Any]] = [
        {
            "agent": "Static Analyzer",
            "findings_count": len(static_findings),
            "status": "completed",
            "duration_ms": static_ms,
        }
    ]
    apportioned = _apportion_usage(usage_tokens, cost_usd, count=len(_SPECIALIST_SPECS))
    for idx, (agent_name, spec_key, _, _) in enumerate(_SPECIALIST_SPECS):
        slot_usage = apportioned[idx]
        specialist_summary.append({
            "agent": agent_name,
            "model": model_name,
            "findings_count": len(specialist_results[spec_key]),
            "status": llm_status,
            "duration_ms": llm_duration_ms,
            "prompt_tokens": slot_usage["prompt_tokens"],
            "completion_tokens": slot_usage["completion_tokens"],
            "total_tokens": slot_usage["total_tokens"],
            "cost_usd": slot_usage["cost_usd"],
        })

    return static_findings, specialist_results, specialist_summary, model_name, usage_tokens, cost_usd


def consolidated_verifier(state: dict) -> dict:
    """Unified CodeRabbit Verification Engine + PR Walkthrough.

    Executes 2 parallel tasks via `ThreadPoolExecutor(max_workers=2)`:
      1. Deterministic static checks + 1 Unified LLM review across all 4 specialist domains
      2. Fast Flash `generate_pr_walkthrough`
    """
    repo_name = state.get("repo_full_name")
    repo_id = state.get("repo_id")

    rules_map, config_map, exclusion_map, workflow_cfgs, _, history_summary = _load_repo_rules_and_context(
        repo_name=repo_name, repo_id=repo_id
    )
    adaptive_context = build_adaptive_review_context(state, history_summary)

    static_findings: List[Dict[str, Any]] = []
    specialist_results: Dict[str, List[Dict[str, Any]]] = {
        "security": [],
        "bug": [],
        "perf": [],
        "standards": [],
    }
    specialist_summary: List[Dict[str, Any]] = []
    executed_model = settings.GEMINI_FLASH_MODEL
    walkthrough_markdown = ""
    cost_breakdown: List[Dict[str, Any]] = []

    # Run 1 Unified Review + Static Checks task alongside 1 PR Walkthrough task in parallel
    with ThreadPoolExecutor(max_workers=2) as pool:
        future_map = {
            pool.submit(
                _run_unified_review_and_static,
                state,
                rules_map,
                config_map,
                exclusion_map,
                workflow_cfgs,
                adaptive_context,
            ): "unified",
            pool.submit(generate_pr_walkthrough, state): "walkthrough",
        }

        for fut in as_completed(future_map):
            kind = future_map[fut]
            try:
                res = fut.result()
                if kind == "walkthrough":
                    walkthrough_markdown = (res or {}).get("walkthrough_markdown", "")
                    wt_usage = (res or {}).get("usage")
                    if isinstance(wt_usage, dict):
                        cost_breakdown.append(wt_usage)
                else:
                    (
                        static_findings,
                        specialist_results,
                        specialist_summary,
                        review_model,
                        review_usage,
                        review_cost,
                    ) = res
                    if review_model:
                        executed_model = review_model
                    cost_breakdown.append({
                        "stage": "Unified Code Review",
                        "model": review_model or settings.GEMINI_FLASH_MODEL,
                        "prompt_tokens": int(review_usage.get("prompt_tokens") or 0),
                        "completion_tokens": int(review_usage.get("completion_tokens") or 0),
                        "total_tokens": int(review_usage.get("total_tokens") or 0),
                        "cost_usd": float(review_cost or 0.0),
                    })
            except Exception as exc:
                logger.error("Parallel task %s failed: %s", kind, exc)
                if kind == "unified":
                    specialist_summary = [
                        {
                            "agent": "Static Analyzer",
                            "findings_count": 0,
                            "status": "error",
                            "duration_ms": 0,
                        }
                    ] + [
                        {
                            "agent": agent_name,
                            "findings_count": 0,
                            "status": "error",
                            "duration_ms": 0,
                            "prompt_tokens": 0,
                            "completion_tokens": 0,
                            "total_tokens": 0,
                            "cost_usd": 0.0,
                        }
                        for agent_name, _, _, _ in _SPECIALIST_SPECS
                    ]

    total_prompt_tokens = sum(int(item.get("prompt_tokens") or 0) for item in cost_breakdown)
    total_completion_tokens = sum(int(item.get("completion_tokens") or 0) for item in cost_breakdown)
    total_tokens = sum(int(item.get("total_tokens") or 0) for item in cost_breakdown)
    total_cost_usd = round(sum(float(item.get("cost_usd") or 0.0) for item in cost_breakdown), 6)

    combined = (
        static_findings
        + specialist_results["security"]
        + specialist_results["bug"]
        + specialist_results["perf"]
        + specialist_results["standards"]
    )

    return {
        "static_findings": static_findings,
        "security_findings": specialist_results["security"],
        "bug_findings": specialist_results["bug"],
        "perf_findings": specialist_results["perf"],
        "standards_findings": specialist_results["standards"],
        "maintainability_findings": specialist_results["standards"],
        "quality_findings": specialist_results["bug"] + specialist_results["perf"],
        "raw_findings": combined,
        "specialist_summary": specialist_summary,
        "walkthrough_markdown": walkthrough_markdown,
        "executed_model": executed_model,
        "prompt_tokens": total_prompt_tokens,
        "completion_tokens": total_completion_tokens,
        "total_tokens": total_tokens,
        "estimated_cost_usd": total_cost_usd,
        "cost_breakdown": cost_breakdown,
    }


def security_verifier(state: dict) -> dict:
    """Backward-compatible single specialist wrapper."""
    rules_map, config_map, exclusion_map, workflow_cfgs, _, history_summary = _load_repo_rules_and_context(
        state.get("repo_full_name"), state.get("repo_id")
    )
    fnds, _, _ = _run_single_specialist(
        state, "Security & Taint", "security", ["SECURITY"], SECURITY_SPECIALIST_PROMPT,
        rules_map, config_map, exclusion_map, workflow_cfgs, build_adaptive_review_context(state, history_summary),
    )
    return {"security_findings": fnds}


def maintainability_verifier(state: dict) -> dict:
    rules_map, config_map, exclusion_map, workflow_cfgs, _, history_summary = _load_repo_rules_and_context(
        state.get("repo_full_name"), state.get("repo_id")
    )
    fnds, _, _ = _run_single_specialist(
        state, "Standards & Tests", "standards", ["STYLE", "BEST_PRACTICE", "DOCUMENTATION"],
        STANDARDS_TESTS_SPECIALIST_PROMPT, rules_map, config_map, exclusion_map, workflow_cfgs,
        build_adaptive_review_context(state, history_summary),
    )
    return {"maintainability_findings": fnds, "standards_findings": fnds}


def quality_verifier(state: dict) -> dict:
    rules_map, config_map, exclusion_map, workflow_cfgs, _, history_summary = _load_repo_rules_and_context(
        state.get("repo_full_name"), state.get("repo_id")
    )
    fnds, _, _ = _run_single_specialist(
        state, "Bug & Logic", "bug", ["BUG", "PERFORMANCE"], BUG_LOGIC_SPECIALIST_PROMPT,
        rules_map, config_map, exclusion_map, workflow_cfgs, build_adaptive_review_context(state, history_summary),
    )
    return {"quality_findings": fnds, "bug_findings": fnds}


def analyze_code(state: dict) -> dict:
    return consolidated_verifier(state)


# ── Node 4: Adjudicate Findings (Critic + Deduplicator) ──────────────────────

def _score_finding_confidence(finding: dict) -> float:
    score = 0.0
    severity_weight = {"CRITICAL": 1.0, "HIGH": 0.85, "MEDIUM": 0.65, "LOW": 0.45, "INFO": 0.35}
    score += severity_weight.get(str(finding.get("severity", "INFO")).upper(), 0.35)

    category_bias = {
        "SECURITY": 0.35, "BUG": 0.3, "PERFORMANCE": 0.2,
        "BEST_PRACTICE": 0.15, "STYLE": 0.1, "DOCUMENTATION": 0.1, "INFO": 0.05,
    }
    score += category_bias.get(str(finding.get("category", "INFO")).upper(), 0.05)

    if finding.get("rule_id"):
        score += 0.2
    if finding.get("suggestion"):
        score += 0.2
    if finding.get("code_snippet"):
        score += 0.2
    if finding.get("description") and len(str(finding.get("description", "")).strip()) > 20:
        score += 0.15

    return round(min(2.0, score), 2)


def _build_evidence_summary(finding: dict) -> str:
    reasons = []
    if finding.get("specialist_agent"):
        reasons.append(f"detected by {finding['specialist_agent']}")
    if finding.get("rule_id"):
        reasons.append(f"matched rule {finding['rule_id']}")
    if finding.get("suggestion"):
        reasons.append("included concrete replacement code")
    if finding.get("code_snippet"):
        reasons.append("anchored to diff snippet")
    return "; ".join(reasons) + "." if reasons else "Review signal."


def _matches_past_false_positive(finding: dict, past_learnings: List[Dict[str, Any]]) -> bool:
    if not past_learnings:
        return False
    f_rule = str(finding.get("rule_id") or "").upper()
    f_path = _normalize_path(finding.get("file_path") or "")
    for lrn in past_learnings:
        l_rule = str(lrn.get("rule_id") or "").upper()
        l_path = _normalize_path(lrn.get("file_path") or "")
        if l_rule and l_rule == f_rule:
            if not l_path or l_path == "*" or _matches_exclusion(f_path, l_path):
                return True
    return False


def adjudicate_findings(state: dict) -> dict:
    """Critic + Deduplicator node:
    - Merges findings across static analyzer and all specialist agents
    - Anchors `(line_number, end_line_number)` via `diff_utils.locate_snippet_range`
    - Deduplicates cross-specialist overlaps on `(file_path, overlapping line_range)`
    - Honors `RuleExclusion` glob patterns & past `FALSE_POSITIVE` learnings
    - Preserves valid `LOW`/`INFO` enabled rules
    """
    all_findings: List[Dict[str, Any]] = []
    for key in (
        "static_findings",
        "security_findings",
        "bug_findings",
        "perf_findings",
        "standards_findings",
    ):
        all_findings.extend(state.get(key) or [])

    # Backward compatibility if caller populated legacy keys directly
    if not all_findings:
        for key in ("maintainability_findings", "quality_findings", "raw_findings"):
            all_findings.extend(state.get(key) or [])

    # Load repository exclusions
    exclusion_map: Dict[str, List[str]] = {}
    repo_id = state.get("repo_id")
    if repo_id:
        try:
            from app.db.models import RuleExclusion
            from app.db.session import SessionLocal

            with SessionLocal() as db:
                for ex in db.query(RuleExclusion).filter(RuleExclusion.repo_id == repo_id).all():
                    exclusion_map.setdefault(ex.rule_id, []).append(ex.path_pattern)
        except Exception as exc:
            logger.debug("Could not load exclusions in adjudicator: %s", exc)

    past_learnings = state.get("past_learnings") or []
    diff_files = state.get("diff_files") or []
    parsed_by_file: Dict[str, ParsedDiff] = {
        _normalize_path(df.get("filename", "")): parse_unified_diff(df.get("patch", ""))
        for df in diff_files
        if df.get("filename") and df.get("patch")
    }

    sev_rank = {"CRITICAL": 5, "HIGH": 4, "MEDIUM": 3, "LOW": 2, "INFO": 1}
    deduped: List[Dict[str, Any]] = []

    for raw in all_findings:
        f = dict(raw)
        f["file_path"] = _normalize_path(f.get("file_path", ""))
        if f.get("suggestion"):
            f["suggestion"] = strip_code_fences(str(f["suggestion"]))

        if _is_finding_excluded(f, exclusion_map):
            continue
        if _matches_past_false_positive(f, past_learnings):
            logger.info(
                "Suppressing finding %s on %s due to past FALSE_POSITIVE learning",
                f.get("rule_id"),
                f.get("file_path"),
            )
            continue

        # Anchor line_number & end_line_number against the actual unified diff
        parsed = parsed_by_file.get(f["file_path"])
        if parsed:
            s_ln, e_ln, _ = locate_snippet_range(
                parsed_diff=parsed,
                line_number=f.get("line_number") or 0,
                code_snippet=f.get("code_snippet") or "",
                end_line_number=f.get("end_line_number"),
            )
            f["line_number"] = s_ln
            f["end_line_number"] = e_ln
        else:
            ln = int(f.get("line_number") or 0)
            f["line_number"] = ln
            f["end_line_number"] = max(ln, int(f.get("end_line_number") or ln))

        # Deduplicate overlapping line ranges on the same file
        merged = False
        for idx, existing in enumerate(deduped):
            if existing["file_path"] != f["file_path"]:
                continue
            s1, e1 = existing["line_number"], existing["end_line_number"]
            s2, e2 = f["line_number"], f["end_line_number"]
            ranges_overlap = (s1 <= e2 + 1) and (s2 <= e1 + 1)
            same_rule_or_cat = (
                existing.get("rule_id") == f.get("rule_id")
                or existing.get("category") == f.get("category")
            )
            if ranges_overlap and same_rule_or_cat:
                w_existing = sev_rank.get(str(existing.get("severity", "INFO")).upper(), 1)
                w_new = sev_rank.get(str(f.get("severity", "INFO")).upper(), 1)
                # Prefer higher severity, or LLM specialist over generic static check on tie
                prefer_new = w_new > w_existing or (
                    w_new == w_existing
                    and existing.get("specialist_agent") == "Static Analyzer"
                    and f.get("specialist_agent") != "Static Analyzer"
                )
                if prefer_new:
                    deduped[idx] = f
                merged = True
                break

        if not merged:
            deduped.append(f)

    final_findings: List[Dict[str, Any]] = []
    for finding in deduped:
        conf = _score_finding_confidence(finding)
        finding["confidence_score"] = conf
        finding["evidence_summary"] = _build_evidence_summary(finding)
        # Preserve valid LOW/INFO findings (threshold 0.45 keeps all well-formed findings)
        if conf >= 0.45:
            final_findings.append(finding)

    # Sort deterministically: CRITICAL -> INFO, then file_path, line_number
    final_findings.sort(
        key=lambda x: (
            -sev_rank.get(str(x.get("severity", "INFO")).upper(), 1),
            x.get("file_path", ""),
            int(x.get("line_number") or 0),
        )
    )

    logger.info("Adjudicator merged %d candidate findings into %d unique findings.", len(all_findings), len(final_findings))
    return {"raw_findings": final_findings}


# ── Node 5: Validate Fix (SAFE ISOLATED TEMPDIR) ─────────────────────────────

def validate_fix(state: dict) -> dict:
    """Sandbox proof-of-fix validation engine.

    NEVER writes to `os.getcwd()` or host workspace files!
    All syntax checks run inside an isolated `tempfile.TemporaryDirectory()` using
    the fetched PR head file content (or reconstructed diff lines).
    """
    raw_findings = state.get("raw_findings", []) or []
    diff_files = state.get("diff_files", []) or []

    content_by_file: Dict[str, str] = {}
    for df in diff_files:
        fname = _normalize_path(df.get("filename", ""))
        if not fname:
            continue
        if df.get("head_content"):
            content_by_file[fname] = df["head_content"]
        elif df.get("patch"):
            parsed = parse_unified_diff(df["patch"])
            if parsed.right_lines:
                content_by_file[fname] = "\n".join(
                    parsed.right_lines[ln] for ln in sorted(parsed.right_lines.keys())
                )

    validation_runs: List[Dict[str, Any]] = []
    updated_findings: List[Dict[str, Any]] = []

    with tempfile.TemporaryDirectory(prefix="codeshodhak_val_") as tmpdir:
        tmp_root = Path(tmpdir).resolve()

        for raw_f in raw_findings:
            f = _enrich_finding_with_context(raw_f)
            file_path_rel = _normalize_path(f.get("file_path") or "")
            rule_id = f.get("rule_id")
            line_number = int(f.get("line_number") or 0)
            code_snippet = strip_code_fences(str(f.get("code_snippet") or ""))
            suggestion = strip_code_fences(str(f.get("suggestion") or ""))

            if not code_snippet or not suggestion or not file_path_rel:
                f["exploit_verified"] = False
                f["exploit_log"] = "Verification bypassed: Missing code snippet, suggestion, or file path."
                f["validation_status"] = "UNVERIFIED"
                updated_findings.append(f)
                continue

            original_content = content_by_file.get(file_path_rel)
            if not original_content:
                f["exploit_verified"] = False
                f["exploit_log"] = f"Verification bypassed: Head content unavailable for {file_path_rel}."
                f["validation_status"] = "UNVERIFIED"
                updated_findings.append(f)
                continue

            ext = Path(file_path_rel).suffix.lower()
            if ext == ".py":
                profile = "python_syntax_isolated"
            elif ext in (".js", ".mjs", ".cjs"):
                profile = "js_syntax_isolated"
            else:
                f["exploit_verified"] = False
                f["exploit_log"] = f"Verification bypassed: No isolated syntax checker for extension '{ext}'."
                f["validation_status"] = "UNVERIFIED"
                updated_findings.append(f)
                continue

            # Guard against path traversal inside tempdir
            safe_target = (tmp_root / Path(file_path_rel).name).resolve()
            if not safe_target.is_relative_to(tmp_root):
                f["exploit_verified"] = False
                f["exploit_log"] = "Verification blocked: Invalid file path."
                f["validation_status"] = "FAILED"
                updated_findings.append(f)
                continue

            if code_snippet in original_content:
                modified_content = original_content.replace(code_snippet, suggestion, 1)
            elif code_snippet.strip() and code_snippet.strip() in original_content:
                modified_content = original_content.replace(code_snippet.strip(), suggestion, 1)
            else:
                f["exploit_verified"] = False
                f["exploit_log"] = "Verification skipped: Could not locate exact snippet in fetched file content."
                f["validation_status"] = "UNVERIFIED"
                updated_findings.append(f)
                continue

            safe_target.write_text(modified_content, encoding="utf-8")

            if ext == ".py":
                cmd = [sys.executable, "-m", "py_compile", str(safe_target)]
            else:
                cmd = ["node", "--check", str(safe_target)]

            t0 = time.time()
            result_status = "VERIFIED"
            stdout_text = ""
            stderr_text = ""

            try:
                proc = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    timeout=10,
                    cwd=tmpdir,
                )
                stdout_text = proc.stdout or ""
                stderr_text = proc.stderr or ""
                if proc.returncode != 0:
                    result_status = "FAILED"
            except FileNotFoundError as fnf_err:
                result_status = "UNVERIFIED"
                stderr_text = f"Runtime tool unavailable: {fnf_err}"
            except subprocess.TimeoutExpired:
                result_status = "FAILED"
                stderr_text = "Validation command timed out after 10 seconds."
            except Exception as cmd_err:
                result_status = "FAILED"
                stderr_text = str(cmd_err)

            duration_ms = int((time.time() - t0) * 1000)
            log_summary = f"COMMAND: {' '.join(cmd)}\nSTATUS: {result_status}"
            if stdout_text:
                log_summary += f"\nSTDOUT:\n{stdout_text}"
            if stderr_text:
                log_summary += f"\nSTDERR:\n{stderr_text}"

            f["exploit_verified"] = result_status == "VERIFIED"
            f["exploit_log"] = log_summary
            f = _enrich_finding_with_context(
                f,
                {"exploit_verified": f["exploit_verified"], "exploit_log": log_summary},
            )
            f["validation_status"] = result_status

            validation_runs.append({
                "rule_id": rule_id,
                "file_path": file_path_rel,
                "line_number": line_number,
                "validation_profile": profile,
                "commands": [cmd[0]],
                "result_status": result_status,
                "stdout": stdout_text,
                "stderr": stderr_text,
                "duration_ms": duration_ms,
            })
            updated_findings.append(f)

    return {"raw_findings": updated_findings, "validation_runs": validation_runs}


# ── Node 6: Aggregate Results ────────────────────────────────────────────────

SEVERITY_WEIGHTS = {
    "CRITICAL": 25,
    "HIGH": 15,
    "MEDIUM": 8,
    "LOW": 3,
    "INFO": 1,
}

_SEVERITY_TO_RATING = {
    "CRITICAL": "E",
    "HIGH": "D",
    "MEDIUM": "C",
    "LOW": "B",
    "INFO": "A",
}
_RATING_PRIORITY = {"E": 5, "D": 4, "C": 3, "B": 2, "A": 1}
_DEV_COST_PER_LINE = 30


def _worst_severity_rating(category_findings: list) -> str:
    if not category_findings:
        return "A"
    worst_rating = "A"
    for f in category_findings:
        sev = str(f.get("severity", "INFO")).upper()
        candidate = _SEVERITY_TO_RATING.get(sev, "A")
        if _RATING_PRIORITY.get(candidate, 1) > _RATING_PRIORITY.get(worst_rating, 1):
            worst_rating = candidate
    return worst_rating


def _debt_ratio_rating(total_debt_minutes: int, lines_analyzed: int) -> Tuple[str, float]:
    dev_cost = max(lines_analyzed, 1) * _DEV_COST_PER_LINE
    ratio = (total_debt_minutes / dev_cost) * 100.0
    if ratio <= 5.0:
        return "A", round(ratio, 2)
    if ratio <= 10.0:
        return "B", round(ratio, 2)
    if ratio <= 20.0:
        return "C", round(ratio, 2)
    if ratio <= 50.0:
        return "D", round(ratio, 2)
    return "E", round(ratio, 2)


def aggregate_results(state: dict) -> dict:
    """Compute risk score, SonarQube A-E ratings, Quality Gate, and CodeRabbit-grade summary."""
    from app.agent.quality_gate import evaluate as evaluate_gate

    findings = state.get("raw_findings", []) or []
    lines_analyzed = max(int(state.get("lines_analyzed") or 1), 1)
    files_analyzed = int(state.get("files_analyzed") or 0)

    raw_score = sum(
        SEVERITY_WEIGHTS.get(str(f.get("severity", "INFO")).upper(), 1)
        for f in findings
    )
    risk_score = min(100.0, float(raw_score))

    total_debt = 0
    bug_findings = []
    sec_findings = []

    for f in findings:
        try:
            total_debt += int(f.get("remediation_minutes", 5))
        except (ValueError, TypeError):
            total_debt += 5

        cat = str(f.get("category", "INFO")).upper()
        if cat == "BUG":
            bug_findings.append(f)
        elif cat == "SECURITY":
            sec_findings.append(f)

    reliability_rating = _worst_severity_rating(bug_findings)
    security_rating = _worst_severity_rating(sec_findings)
    maintainability_rating, debt_ratio = _debt_ratio_rating(total_debt, lines_analyzed)

    gate_result = evaluate_gate(
        findings=findings,
        reliability_rating=reliability_rating,
        security_rating=security_rating,
        maintainability_rating=maintainability_rating,
        total_debt_minutes=total_debt,
    )

    if gate_result.status == "FAILED" or risk_score > 20:
        conclusion = "CHANGES_REQUESTED"
    else:
        conclusion = "APPROVED"

    category_counts: Dict[str, int] = {}
    for f in findings:
        cat = str(f.get("category", "INFO")).upper()
        category_counts[cat] = category_counts.get(cat, 0) + 1

    summary_sections: List[str] = []
    walkthrough_md = (state.get("walkthrough_markdown") or "").strip()
    if walkthrough_md:
        summary_sections.append(walkthrough_md)

    gate_icon = "✅" if gate_result.status == "PASSED" else "❌"
    metrics_lines = [
        f"### {gate_icon} Quality Gate: **{gate_result.status}**",
        f"Analyzed **{files_analyzed}** file(s) (`{lines_analyzed}` added lines) • "
        f"Risk Score: **{risk_score:.0f}/100** • "
        f"Ratings: Reliability **{reliability_rating}** | Security **{security_rating}** | Maintainability **{maintainability_rating}**",
    ]
    if findings:
        metrics_lines.append(
            f"Found **{len(findings)}** issue(s) • Technical Debt: **{total_debt} min** (Debt Ratio: `{debt_ratio}%`)"
        )
        for cat, count in sorted(category_counts.items()):
            metrics_lines.append(f"- `{cat}`: {count}")
    else:
        metrics_lines.append("No issues found. Code looks good! ✅")
    summary_sections.append("\n".join(metrics_lines))

    specialist_summary = state.get("specialist_summary") or []
    if specialist_summary:
        sp_lines = [
            "### 🤖 Multi-Agent Specialist Breakdown",
            "",
            "| Specialist Agent | Status | Findings | Latency |",
            "| :--- | :---: | :---: | :---: |",
        ]
        for row in specialist_summary:
            sp_lines.append(
                f"| {row.get('agent', 'Agent')} | `{row.get('status', 'ok')}` | "
                f"{row.get('findings_count', 0)} | {row.get('duration_ms', 0)} ms |"
            )
        summary_sections.append("\n".join(sp_lines))

    summary = "\n\n".join(summary_sections)

    return {
        "risk_score": risk_score,
        "conclusion": conclusion,
        "summary": summary,
        "issues_found": len(findings),
        "total_debt_minutes": total_debt,
        "reliability_rating": reliability_rating,
        "security_rating": security_rating,
        "maintainability_rating": maintainability_rating,
        "debt_ratio": debt_ratio,
        "lines_analyzed": lines_analyzed,
        "quality_gate_status": gate_result.status,
        "quality_gate_details": gate_result.to_json(),
    }


# ── Node 7: Post Review Comments (httpx, ```suggestion blocks, zero 422s) ───

def _resolve_github_token(installation_id: Optional[str]) -> str:
    if installation_id and settings.GITHUB_APP_ID and settings.GITHUB_APP_PRIVATE_KEY:
        from app.utils.github_app import get_installation_token_sync
        return get_installation_token_sync(str(installation_id))
    return settings.GITHUB_TOKEN or ""


def _upsert_sticky_walkthrough_comment(
    client: httpx.Client,
    repo_name: str,
    pr_number: int,
    headers: dict,
    walkthrough_md: str,
) -> None:
    if not walkthrough_md:
        return
    body = f"{_WALKTHROUGH_MARKER}\n{walkthrough_md}\n\n---\n*Updated by CodeShodhak AI Code Review*"
    issue_comments_url = f"https://api.github.com/repos/{repo_name}/issues/{pr_number}/comments"
    try:
        resp = client.get(issue_comments_url, headers=headers, params={"per_page": 100})
        existing_id = None
        if resp.status_code == 200:
            for c in resp.json():
                if _WALKTHROUGH_MARKER in (c.get("body") or ""):
                    existing_id = c.get("id")
                    break
        if existing_id:
            patch_url = f"https://api.github.com/repos/{repo_name}/issues/comments/{existing_id}"
            client.patch(patch_url, json={"body": body}, headers=headers)
        else:
            client.post(issue_comments_url, json={"body": body}, headers=headers)
    except Exception as exc:
        logger.warning("Failed to upsert sticky walkthrough comment: %s", exc)


def _fetch_existing_inline_keys(
    client: httpx.Client,
    repo_name: str,
    pr_number: int,
    headers: dict,
) -> set:
    """Return a set of `(path, line, rule_id_marker)` already posted on this PR to prevent duplicates."""
    keys = set()
    url = f"https://api.github.com/repos/{repo_name}/pulls/{pr_number}/comments"
    try:
        resp = client.get(url, headers=headers, params={"per_page": 100})
        if resp.status_code == 200:
            for c in resp.json():
                path = _normalize_path(c.get("path") or "")
                line = c.get("line") or c.get("original_line") or 0
                body = c.get("body") or ""
                m = re.search(r"\*\*Rule:\*\*\s*`?([A-Za-z0-9_\-]+)`?", body)
                rid = m.group(1) if m else ""
                if path and line:
                    keys.add((path, int(line), rid))
    except Exception as exc:
        logger.debug("Could not fetch existing PR inline comments: %s", exc)
    return keys


def post_review(state: dict) -> dict:
    """Publish GitHub PR review with valid in-hunk ```suggestion blocks,
    sticky walkthrough comment, and out-of-hunk `<details>` fallback (zero 422s).
    """
    repo_name = state["repo_full_name"]
    pr_number = state["pr_number"]
    commit_sha = state.get("commit_sha") or ""
    installation_id = state.get("installation_id")
    findings = state.get("raw_findings", []) or []
    diff_files = state.get("diff_files", []) or []
    conclusion = state.get("conclusion", "APPROVED")
    summary = state.get("summary", "")
    risk_score = float(state.get("risk_score", 0) or 0)
    walkthrough_md = state.get("walkthrough_markdown", "")

    token = _resolve_github_token(installation_id)
    if not token:
        logger.warning("No GitHub token available; skipping GitHub PR review post.")
        return {"review_posted": False, "out_of_hunk_findings": []}

    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "CodeShodhak-AI-Reviewer/2.0",
    }

    inline_findings, out_of_hunk_findings = partition_findings_by_diff_hunk(findings, diff_files)

    verdict_emoji = "✅" if conclusion == "APPROVED" else "⚠️"
    body_parts = [
        f"## {verdict_emoji} CodeShodhak AI Code Review Report",
        "",
        f"**Risk Score:** {risk_score:.0f}/100 | **Verdict:** {conclusion.replace('_', ' ').title()} | "
        f"**Model:** `{state.get('executed_model', settings.GEMINI_FLASH_MODEL)}`",
        "",
        summary,
    ]

    if out_of_hunk_findings:
        ooh_lines = [
            f"<details><summary>⚠️ Outside Diff Range Findings ({len(out_of_hunk_findings)})</summary>",
            "",
        ]
        for f in out_of_hunk_findings:
            ln = f.get("line_number") or 0
            ooh_lines.append(
                f"- **[{f.get('severity', 'INFO')}]** `{f.get('category', 'INFO')}` "
                f"`{f.get('file_path', 'unknown')}:{ln}` — **{f.get('title', 'Issue')}** "
                f"(`{f.get('rule_id', '')}`): {f.get('description', '')}"
            )
        ooh_lines.extend(["", "</details>"])
        body_parts.extend(["", "\n".join(ooh_lines)])

    body_parts.extend([
        "",
        "---",
        f"**AI Review Cost:** ${float(state.get('estimated_cost_usd') or 0.0):.4f} "
        f"({int(state.get('total_tokens') or 0):,} tokens via `{state.get('executed_model') or settings.GEMINI_FLASH_MODEL}`)",
        "*Reviewed by CodeShodhak Multi-Agent Review Engine*",
    ])
    review_body = "\n".join(body_parts)

    with httpx.Client(timeout=20.0) as client:
        # 1. Upsert sticky walkthrough comment
        if walkthrough_md:
            _upsert_sticky_walkthrough_comment(client, repo_name, pr_number, headers, walkthrough_md)

        # 2. Deduplicate against existing inline comments on this PR
        existing_keys = _fetch_existing_inline_keys(client, repo_name, pr_number, headers)

        comments_payload: List[Dict[str, Any]] = []
        for f in inline_findings:
            start_ln = int(f.get("line_number") or 0)
            end_ln = int(f.get("end_line_number") or start_ln)
            path = _normalize_path(f.get("file_path") or "")
            rid = str(f.get("rule_id") or "")
            if start_ln <= 0 or not path:
                continue
            if (path, end_ln, rid) in existing_keys or (path, start_ln, rid) in existing_keys:
                continue

            agent_tag = f" • _{f['specialist_agent']}_" if f.get("specialist_agent") else ""
            c_body = (
                f"**[{f.get('severity', 'INFO')}]** `{f.get('category', 'INFO')}` **{f.get('title', 'Issue')}**{agent_tag}\n\n"
                f"{f.get('description', '')}\n\n"
            )
            if rid:
                c_body += f"**Rule:** `{rid}`"
                if settings.FRONTEND_URL:
                    fe = settings.FRONTEND_URL.rstrip("/")
                    rule_link = f"{fe}/rules/{rid}"
                    if state.get("repo_id"):
                        rule_link += f"?repo_id={state['repo_id']}"
                    c_body += f" ([view rule]({rule_link}))"
                c_body += "\n\n"

            suggestion_code = strip_code_fences(str(f.get("suggestion") or ""))
            if suggestion_code:
                c_body += f"```suggestion\n{suggestion_code}\n```\n"

            comment_obj: Dict[str, Any] = {
                "path": path,
                "line": end_ln,
                "side": "RIGHT",
                "body": c_body,
            }
            if end_ln > start_ln:
                comment_obj["start_line"] = start_ln
                comment_obj["start_side"] = "RIGHT"
            comments_payload.append(comment_obj)

        # 3. Submit review via GitHub REST API (with safe self-review 422 fallback to COMMENT)
        reviews_url = f"https://api.github.com/repos/{repo_name}/pulls/{pr_number}/reviews"
        preferred_event = "APPROVE" if conclusion == "APPROVED" else "REQUEST_CHANGES"
        payload: Dict[str, Any] = {
            "body": review_body,
            "event": preferred_event,
        }
        if commit_sha:
            payload["commit_id"] = commit_sha
        if comments_payload:
            payload["comments"] = comments_payload

        resp = client.post(reviews_url, json=payload, headers=headers)
        if resp.status_code in (200, 201):
            logger.info("Posted review on %s#%s (%s, %d inline comments)", repo_name, pr_number, preferred_event, len(comments_payload))
            return {"review_posted": True, "out_of_hunk_findings": out_of_hunk_findings}

        if resp.status_code == 422:
            logger.warning(
                "GitHub returned 422 for %s on %s#%s; retrying with event=COMMENT.",
                preferred_event,
                repo_name,
                pr_number,
            )
            payload["event"] = "COMMENT"
            resp2 = client.post(reviews_url, json=payload, headers=headers)
            if resp2.status_code in (200, 201):
                logger.info("Posted COMMENT review on %s#%s", repo_name, pr_number)
                return {"review_posted": True, "out_of_hunk_findings": out_of_hunk_findings}

            # Last resort: post review body without inline comments
            payload_body_only = {"body": review_body, "event": "COMMENT"}
            if commit_sha:
                payload_body_only["commit_id"] = commit_sha
            resp3 = client.post(reviews_url, json=payload_body_only, headers=headers)
            if resp3.status_code in (200, 201):
                logger.info("Posted body-only COMMENT review on %s#%s", repo_name, pr_number)
                return {"review_posted": True, "out_of_hunk_findings": out_of_hunk_findings}
            raise RuntimeError(f"GitHub review post failed ({resp3.status_code}): {resp3.text}")

        raise RuntimeError(f"GitHub review post failed ({resp.status_code}): {resp.text}")
