"""
test_diff_and_review_engine.py — Unit tests for diff_utils, pr_walkthrough,
model_router, nodes (2-call unified review, no-fallback on [], isolated validate_fix),
graph (no validate_fix edge), quality_gate, and cost_tracker.
"""
import os
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace

from app.agent import graph as agent_graph, model_router, nodes, pr_walkthrough, quality_gate
from app.agent.diff_utils import (
    annotate_patch_with_line_numbers,
    locate_snippet_range,
    parse_unified_diff,
    partition_findings_by_diff_hunk,
    strip_code_fences,
)
from app.agent.prompts import SECURITY_SPECIALIST_PROMPT, UNIFIED_REVIEW_PROMPT
from app.agent.rules_catalog import RULES_CATALOG
from app.config import settings
from app.db.models import (
    AnalysisRun,
    FindingCategory,
    FindingSeverity,
    FindingStatus,
    PRStatus,
    PullRequest,
    Repository,
    ReviewFinding,
    Tenant,
)

SAMPLE_PATCH = (
    "@@ -10,4 +20,6 @@\n"
    " def authenticate(user):\n"
    "-    secret = 'old'\n"
    "+    secret = 'hardcoded_secret_value'\n"
    "+    query = f'SELECT * FROM users WHERE name = {user}'\n"
    "     return query\n"
    "@@ -50,2 +62,3 @@\n"
    " def helper():\n"
    "+    return 42\n"
)


# ── diff_utils ───────────────────────────────────────────────────────────────

def test_parse_unified_diff_and_annotate_line_numbers():
    parsed = parse_unified_diff(SAMPLE_PATCH)
    assert parsed.hunk_ranges == [(20, 23), (62, 63)]
    assert parsed.added_line_numbers == {21, 22, 63}
    assert parsed.right_lines[20] == "def authenticate(user):"
    assert parsed.right_lines[21] == "    secret = 'hardcoded_secret_value'"
    assert parsed.right_lines[22] == "    query = f'SELECT * FROM users WHERE name = {user}'"
    assert parsed.right_lines[63] == "    return 42"

    annotated = annotate_patch_with_line_numbers("auth.py", SAMPLE_PATCH)
    assert "[L20]   def authenticate(user):" in annotated
    assert "[DEL] -     secret = 'old'" in annotated
    assert "[L21] +     secret = 'hardcoded_secret_value'" in annotated
    assert "[L63] +     return 42" in annotated


def test_locate_snippet_range_and_partition_findings_by_diff_hunk():
    parsed = parse_unified_diff(SAMPLE_PATCH)

    # Multi-line snippet inside first hunk
    s, e, in_hunk = locate_snippet_range(
        parsed,
        line_number=999,
        code_snippet="secret = 'hardcoded_secret_value'\nquery = f'SELECT * FROM users WHERE name = {user}'",
    )
    assert (s, e, in_hunk) == (21, 22, True)

    # Out-of-hunk hint with no matching snippet
    s_ooh, e_ooh, in_hunk_ooh = locate_snippet_range(
        parsed,
        line_number=5,
        code_snippet="non_existent_code_line()",
    )
    assert (s_ooh, e_ooh, in_hunk_ooh) == (5, 5, False)

    diff_files = [{"filename": "auth.py", "patch": SAMPLE_PATCH}]
    findings = [
        {
            "file_path": "./auth.py",
            "line_number": 1,  # wrong hint, snippet resolves to line 21
            "code_snippet": "secret = 'hardcoded_secret_value'",
            "title": "Hardcoded secret",
        },
        {
            "file_path": "auth.py",
            "line_number": 5,  # outside hunk
            "code_snippet": "unrelated_line()",
            "title": "Out of hunk issue",
        },
        {
            "file_path": "missing_file.py",
            "line_number": 10,
            "code_snippet": "x = 1",
            "title": "Unknown file issue",
        },
    ]

    inline_list, ooh_list = partition_findings_by_diff_hunk(findings, diff_files)
    assert len(inline_list) == 1
    assert inline_list[0]["line_number"] == 21
    assert inline_list[0]["end_line_number"] == 21
    assert len(ooh_list) == 2


def test_strip_code_fences_preserves_indentation():
    fenced = "```python\n    def foo():\n        return 1\n```"
    assert strip_code_fences(fenced) == "    def foo():\n        return 1"
    assert strip_code_fences("") == ""


# ── pr_walkthrough ───────────────────────────────────────────────────────────

def test_sanitize_mermaid_diagram_and_offline_walkthrough(monkeypatch):
    dirty = "```mermaid\nA[Auth (OAuth2)] --> B[DB<b>Layer</b>]\n```"
    sanitized = pr_walkthrough.sanitize_mermaid_diagram(dirty)
    assert sanitized.startswith("flowchart LR")
    assert "<b>" not in sanitized
    assert 'A["Auth (OAuth2)"]' in sanitized
    assert 'B["DBLayer"]' in sanitized

    monkeypatch.setattr(settings, "PROVIDER_TYPE", "google")
    monkeypatch.setattr(settings, "GOOGLE_API_KEY", "")

    wt = pr_walkthrough.generate_pr_walkthrough({
        "pr_title": "Add auth helper",
        "languages": ["python"],
        "constructs": ["auth"],
        "diff_files": [
            {
                "filename": "backend/app/auth_helper.py",
                "status": "added",
                "additions": 4,
                "deletions": 0,
                "patch": "@@ -0,0 +1,2 @@\n+def verify_token(tok):\n+    return bool(tok)\n",
            }
        ],
    })
    md = wt["walkthrough_markdown"]
    assert "| File | Status | Changes | Summary |" in md
    assert "backend/app/auth_helper.py" in md
    assert "```mermaid" in md
    assert "flowchart LR" in md


# ── model_router ─────────────────────────────────────────────────────────────

def test_model_router_selects_gemini_2_5_models_never_1_5(monkeypatch):
    monkeypatch.setattr(settings, "PROVIDER_TYPE", "google")
    monkeypatch.setattr(settings, "GEMINI_PRO_MODEL", "gemini-2.5-pro")
    monkeypatch.setattr(settings, "GEMINI_FLASH_MODEL", "gemini-2.5-flash")

    pro_model = model_router.select_model_name(is_high_risk=False, file_paths=["backend/app/auth.py"])
    pro_diff_model = model_router.select_model_name(is_high_risk=False, file_paths=["utils.py"], diff_text="JWT_SECRET = 'x'")
    flash_model = model_router.select_model_name(is_high_risk=False, file_paths=["README.md"], diff_text="+ update docs")

    assert pro_model == "gemini-2.5-pro"
    assert pro_diff_model == "gemini-2.5-pro"
    assert flash_model == "gemini-2.5-flash"
    assert "1.5" not in pro_model
    assert "1.5" not in flash_model


# ── nodes.py ─────────────────────────────────────────────────────────────────

def test_clean_llm_empty_array_does_not_trigger_heuristic_fallback(monkeypatch):
    monkeypatch.setattr(settings, "PROVIDER_TYPE", "google")
    monkeypatch.setattr(settings, "GOOGLE_API_KEY", "fake-test-key")

    class FakeLLM:
        model = "gemini-2.5-flash"

        def invoke(self, _prompt):
            return SimpleNamespace(content="[]")

    monkeypatch.setattr(
        "app.agent.model_router.get_optimal_llm",
        lambda **kwargs: FakeLLM(),
    )

    fallback_called = False

    def _forbid_fallback(*args, **kwargs):
        nonlocal fallback_called
        fallback_called = True
        return [{"title": "Should not appear"}]

    monkeypatch.setattr(nodes, "_build_fallback_findings", _forbid_fallback)

    # Even if patch contains suspicious tokens, LLM returning [] must NOT invoke fallback
    state = {
        "diff_files": [
            {
                "filename": "clean_note.py",
                "status": "modified",
                "additions": 1,
                "deletions": 0,
                "patch": "@@ -1,1 +1,2 @@\n+API_KEY = 'demo-only-string'\n",
            }
        ],
        "pr_title": "Clean PR",
        "pr_body": "",
    }
    rules_map = {k: v for k, v in RULES_CATALOG.items()}
    findings, summary_row, _ = nodes._run_single_specialist(
        state=state,
        agent_name="Security & Taint",
        spec_key="security",
        target_categories=["SECURITY"],
        prompt_template=SECURITY_SPECIALIST_PROMPT,
        rules_map=rules_map,
        config_map={},
        exclusion_map={},
        workflow_cfgs={},
        adaptive_context="BALANCED",
    )
    assert fallback_called is False
    assert findings == []
    assert summary_row["status"] == "completed"
    assert summary_row["findings_count"] == 0


def test_validate_fix_runs_strictly_in_tempdir_and_never_modifies_cwd(tmp_path, monkeypatch):
    # Create a file with the same basename in a fake CWD and ensure it is NEVER touched
    fake_cwd = tmp_path / "host_workspace"
    fake_cwd.mkdir()
    host_file = fake_cwd / "app_mod.py"
    original_host_text = "HOST_UNTOUCHED = True\n"
    host_file.write_text(original_host_text, encoding="utf-8")
    monkeypatch.chdir(fake_cwd)

    observed_cwds = []
    real_run = subprocess.run

    def _spy_run(cmd, *args, **kwargs):
        observed_cwds.append(kwargs.get("cwd"))
        return real_run(cmd, *args, **kwargs)

    monkeypatch.setattr(nodes.subprocess, "run", _spy_run)

    state = {
        "diff_files": [
            {
                "filename": "pkg/app_mod.py",
                "head_content": "def greet(name):\n    eval(name)\n",
            }
        ],
        "raw_findings": [
            {
                "file_path": "pkg/app_mod.py",
                "line_number": 2,
                "rule_id": "RULE-CUSTOM-EXEC",
                "title": "Unsafe eval",
                "description": "Avoid eval",
                "code_snippet": "eval(name)",
                "suggestion": "print(name)",
            }
        ],
    }

    res = nodes.validate_fix(state)

    # Host CWD file remained untouched
    assert host_file.read_text(encoding="utf-8") == original_host_text

    # Subprocess executed strictly inside system temp directory, never os.getcwd()
    assert len(observed_cwds) == 1
    run_cwd = Path(observed_cwds[0]).resolve()
    temp_root = Path(tempfile.gettempdir()).resolve()
    assert run_cwd != fake_cwd.resolve()
    assert run_cwd.is_relative_to(temp_root)

    assert res["raw_findings"][0]["exploit_verified"] is True
    assert res["raw_findings"][0]["validation_status"] == "VERIFIED"
    assert res["validation_runs"][0]["result_status"] == "VERIFIED"


# ── quality_gate ─────────────────────────────────────────────────────────────

def test_quality_gate_excludes_waived_and_flips_status_on_recalculate(isolated_env):
    SessionLocal = isolated_env["SessionLocal"]

    # Direct evaluate() check with WAIVED critical finding
    gate = quality_gate.evaluate(
        findings=[{"severity": "CRITICAL", "status": "WAIVED"}],
        reliability_rating="A",
        security_rating="A",
        maintainability_rating="A",
        total_debt_minutes=0,
    )
    assert gate.status == "PASSED"

    # DB recalculate_run_quality_gate() check
    with SessionLocal() as db:
        tenant = Tenant(name="QG Org", slug="qg-org", status="ACTIVE", plan="FREE")
        db.add(tenant)
        db.flush()
        repo = Repository(tenant_id=tenant.id, github_repo_id=505, full_name="qg/repo")
        db.add(repo)
        db.flush()
        pr = PullRequest(
            tenant_id=tenant.id,
            repo_id=repo.id,
            pr_number=7,
            title="Test QG",
            author="tester",
            status=PRStatus.CHANGES_REQUESTED,
        )
        db.add(pr)
        db.flush()
        run = AnalysisRun(
            tenant_id=tenant.id,
            pr_id=pr.id,
            commit_sha="abc123",
            conclusion=PRStatus.CHANGES_REQUESTED,
            quality_gate_status="FAILED",
            lines_analyzed=100,
        )
        db.add(run)
        db.flush()
        finding = ReviewFinding(
            tenant_id=tenant.id,
            run_id=run.id,
            file_path="app.py",
            line_number=10,
            category=FindingCategory.SECURITY,
            severity=FindingSeverity.CRITICAL,
            title="Critical issue",
            description="Must fix or waive",
            remediation_minutes=20,
            status=FindingStatus.OPEN.value,
        )
        db.add(finding)
        db.commit()

        # Initially FAILED
        updated_run = quality_gate.recalculate_run_quality_gate(db, run.id)
        assert updated_run.quality_gate_status == "FAILED"
        assert updated_run.conclusion == PRStatus.CHANGES_REQUESTED

        # Waive the finding -> gate flips FAILED -> PASSED and PR -> APPROVED
        finding.status = FindingStatus.WAIVED.value
        db.commit()

        recalc = quality_gate.recalculate_run_quality_gate(db, run.id)
        db.refresh(pr)
        assert recalc.quality_gate_status == "PASSED"
        assert recalc.conclusion == PRStatus.APPROVED
        assert pr.status == PRStatus.APPROVED


# ── Streamlined 2-call Graph & Unified Review ────────────────────────────────

def test_compiled_graph_skips_validate_fix_and_consolidated_verifier_runs_2_calls(monkeypatch):
    compiled = agent_graph.build_review_graph()
    graph_repr = compiled.get_graph()
    assert "validate_fix" not in graph_repr.nodes
    edge_pairs = {(e.source, e.target) for e in graph_repr.edges}
    assert ("adjudicate_findings", "aggregate_results") in edge_pairs

    calls = []

    class _MockLLM:
        model = "gemini-2.5-flash"

        def invoke(self, prompt):
            calls.append(len(prompt))
            if "WALKTHROUGH" in prompt or "Mermaid" in prompt:
                return SimpleNamespace(
                    content="## Walkthrough\n\n### Changes\n- Updated helper\n\n```mermaid\nflowchart LR\nA-->B\n```",
                    usage_metadata={"input_tokens": 500, "output_tokens": 200, "total_tokens": 700},
                )
            return SimpleNamespace(
                content='[{"file_path": "app.py", "line_number": 12, "category": "BUG", "severity": "HIGH", "specialist_agent": "Bug & Logic", "rule_id": "RULE-CUSTOM-NULL-CHECK", "title": "Null deref", "description": "Check None", "suggestion": "if x is not None:", "code_snippet": "x.strip()"}]',
                usage_metadata={"input_tokens": 1200, "output_tokens": 300, "total_tokens": 1500},
            )

    monkeypatch.setattr(settings, "PROVIDER_TYPE", "google")
    monkeypatch.setattr(settings, "GOOGLE_API_KEY", "test-key")
    monkeypatch.setattr(model_router, "get_optimal_llm", lambda **kwargs: _MockLLM())
    monkeypatch.setattr(model_router, "build_llm_for_provider", lambda **kwargs: _MockLLM())

    state = {
        "repo_full_name": "org/repo",
        "pr_title": "Fix helper",
        "pr_body": "Updates helper",
        "diff_files": [{"filename": "app.py", "status": "modified", "additions": 1, "deletions": 0, "patch": "@@ -10,1 +12,1 @@\n+x.strip()\n", "annotated_patch": "[L12] +x.strip()"}],
        "all_changed_files": [{"filename": "app.py", "status": "modified", "additions": 1, "deletions": 0, "patch": "@@ -10,1 +12,1 @@\n+x.strip()\n"}],
        "retrieved_standards": [],
        "repo_memory_chunks": [],
        "past_learnings": [],
        "languages": ["python"],
        "constructs": [],
        "is_high_risk": False,
    }

    out = nodes.consolidated_verifier(state)
    assert len(calls) == 2
    assert len(out["raw_findings"]) >= 1
    agent_names = {s["agent"] for s in out["specialist_summary"]}
    assert {"Static Analyzer", "Security & Taint", "Bug & Logic", "Performance & Architecture", "Standards & Tests"} <= agent_names
    assert out["total_tokens"] == 2200
    assert out["estimated_cost_usd"] > 0.0


# ── cost_tracker ─────────────────────────────────────────────────────────────

def test_cost_tracker_usage_extraction_pricing_and_legacy_estimate():
    from types import SimpleNamespace
    from app.agent.cost_tracker import (
        calculate_cost_usd,
        estimate_legacy_run_cost,
        extract_token_usage,
    )

    resp_meta = SimpleNamespace(usage_metadata={"input_tokens": 10000, "output_tokens": 2000, "total_tokens": 12000})
    usage = extract_token_usage(resp_meta)
    assert usage == {"prompt_tokens": 10000, "completion_tokens": 2000, "total_tokens": 12000}

    # Gemini 2.5 Flash: $0.15/1M in, $0.60/1M out -> 0.0015 + 0.0012 = 0.0027
    assert calculate_cost_usd("gemini-2.5-flash", 10000, 2000) == 0.0027
    # Local Ollama model should always be $0.00
    assert calculate_cost_usd("llama3", 10000, 2000, provider_type="ollama") == 0.0

    # Fallback heuristic when response lacks usage_metadata
    fallback_usage = extract_token_usage(SimpleNamespace(), prompt_text="x" * 400, completion_text="y" * 100)
    assert fallback_usage == {"prompt_tokens": 100, "completion_tokens": 25, "total_tokens": 125}

    legacy = estimate_legacy_run_cost("gemini-2.5-pro", lines_analyzed=120, files_analyzed=4, summary_len=1600, issues_found=3)
    assert legacy["is_estimated"] is True
    assert legacy["total_tokens"] > 0
    assert legacy["estimated_cost_usd"] > 0.0
