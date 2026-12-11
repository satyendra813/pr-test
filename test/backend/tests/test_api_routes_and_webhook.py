"""
test_api_routes_and_webhook.py — End-to-end FastAPI TestClient verification
for auth protection, dashboard REST APIs, dynamic Quality Gate unlock,
ChromaDB-backed standards & repo memory endpoints, playground simulation,
GitHub connected-repos, and webhook HMAC + @codeshodhak loop prevention.
"""
import asyncio
import hashlib
import hmac
import json
from urllib.parse import parse_qs, urlparse

from app.agent import graph as agent_graph
from app.config import settings
from app.db.models import AnalysisRun, PullRequest, ReviewFinding


def _dev_login_headers(client) -> dict:
    resp = client.get("/api/auth/dev-login", follow_redirects=False)
    assert resp.status_code in (302, 307)
    token = parse_qs(urlparse(resp.headers["location"]).query)["token"][0]
    return {"Authorization": f"Bearer {token}"}


def _sign_webhook(secret: str, body: bytes) -> str:
    digest = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


# ── Unauthenticated Protection ───────────────────────────────────────────────

def test_unauthenticated_dashboard_routes_return_401(client):
    assert client.get("/api/dashboard/stats").status_code == 401
    assert client.get("/api/dashboard/users").status_code == 401
    assert client.get("/api/dashboard/rules").status_code == 401
    assert client.post(
        "/api/dashboard/prs/1/chat",
        json={"message": "Summarize findings", "history": []},
    ).status_code == 401


# ── Authenticated Dashboard E2E Flow ─────────────────────────────────────────

def test_authenticated_dashboard_prs_stats_rules_waive_audit_and_quality_gate(client, isolated_env):
    headers = _dev_login_headers(client)
    SessionLocal = isolated_env["SessionLocal"]

    # 1. /api/dashboard/stats
    stats_resp = client.get("/api/dashboard/stats", headers=headers)
    assert stats_resp.status_code == 200
    stats = stats_resp.json()
    assert stats["total_prs"] >= 3
    assert stats["total_findings"] >= 5
    assert "quality_gate_pass_rate" in stats

    # 2. /api/dashboard/prs
    prs_resp = client.get("/api/dashboard/prs", headers=headers)
    assert prs_resp.status_code == 200
    prs = prs_resp.json()["pull_requests"]
    assert len(prs) >= 3

    pr1_summary = next(p for p in prs if p["pr_number"] == 42)
    pr1_id = pr1_summary["id"]
    repo_id = pr1_summary["repo_id"]

    # Populate specialist_summary_json on PR 1's run to verify serialization in detail endpoint
    with SessionLocal() as db:
        run1 = db.query(AnalysisRun).filter(AnalysisRun.pr_id == pr1_id).first()
        assert run1 is not None
        assert run1.quality_gate_status == "FAILED"
        run1.specialist_summary_json = json.dumps([
            {"agent": "Security & Taint", "findings_count": 2, "status": "completed", "duration_ms": 120}
        ])
        db.commit()

    # 3. /api/dashboard/prs/{id}
    detail_resp = client.get(f"/api/dashboard/prs/{pr1_id}", headers=headers)
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["repo_id"] == repo_id
    assert detail["html_url"] == "https://github.com/google/agentic-ai-reviewer/pull/42"
    assert len(detail["analysis_runs"]) >= 1
    run_payload = detail["analysis_runs"][0]
    assert isinstance(run_payload["specialist_summary"], list)
    assert run_payload["specialist_summary"][0]["agent"] == "Security & Taint"

    # 4. /api/dashboard/rules CRUD (GET, POST, PUT, DELETE)
    rules_list_resp = client.get("/api/dashboard/rules", headers=headers)
    assert rules_list_resp.status_code == 200
    assert len(rules_list_resp.json()["rules"]) > 0

    custom_rule_id = "RULE-CUSTOM-QA-TEST"
    create_rule_resp = client.post(
        "/api/dashboard/rules",
        headers=headers,
        json={
            "rule_id": custom_rule_id,
            "title": "Avoid print debugging",
            "description": "Use structured logger instead of print().",
            "category": "BEST_PRACTICE",
            "severity": "MEDIUM",
            "impact": "Clutters stdout",
            "remediation": "Replace print with logger.info",
            "remediation_minutes": 5,
        },
    )
    assert create_rule_resp.status_code == 200
    assert create_rule_resp.json()["rule_id"] == custom_rule_id

    update_rule_resp = client.put(
        f"/api/dashboard/rules/{custom_rule_id}",
        headers=headers,
        json={
            "rule_id": custom_rule_id,
            "title": "Avoid print debugging (Updated)",
            "description": "Use structured logging.",
            "category": "BEST_PRACTICE",
            "severity": "HIGH",
            "impact": "Clutters production stdout",
            "remediation": "Use logging module",
            "remediation_minutes": 10,
        },
    )
    assert update_rule_resp.status_code == 200
    assert update_rule_resp.json()["severity"] == "HIGH"

    del_rule_resp = client.delete(f"/api/dashboard/rules/{custom_rule_id}", headers=headers)
    assert del_rule_resp.status_code == 200
    assert del_rule_resp.json()["status"] == "success"

    # 5. Waive finding #1 + verify /api/dashboard/audit/logs string payload
    findings = run_payload["findings"]
    critical_finding = next(f for f in findings if f["severity"] == "CRITICAL")
    high_finding = next(f for f in findings if f["severity"] == "HIGH")

    waive_resp = client.patch(
        f"/api/dashboard/findings/{critical_finding['id']}/waive",
        headers=headers,
        json={"reason": "Test fixture secret only"},
    )
    assert waive_resp.status_code == 200
    assert waive_resp.json()["finding_status"] == "WAIVED"

    audit_resp = client.get("/api/dashboard/audit/logs", headers=headers)
    assert audit_resp.status_code == 200
    logs = audit_resp.json()["logs"]
    assert len(logs) >= 1
    waiver_log = next(l for l in logs if l["action"] == "WAIVER_CREATE")
    assert isinstance(waiver_log["payload"], str)
    assert "Test fixture secret only" in waiver_log["payload"]

    # 6. Resolve remaining HIGH blocking finding -> dynamic Quality Gate unlock FAILED -> PASSED
    status_resp = client.patch(
        f"/api/dashboard/findings/{high_finding['id']}/status",
        headers=headers,
        json={"status": "RESOLVED", "comment": "Parameterized SQL query"},
    )
    assert status_resp.status_code == 200
    status_body = status_resp.json()
    assert status_body["status"] == "RESOLVED"
    assert status_body["quality_gate_status"] == "PASSED"

    with SessionLocal() as db:
        pr1_db = db.query(PullRequest).filter(PullRequest.id == pr1_id).first()
        assert pr1_db.status.value == "APPROVED"


def test_standards_upload_memory_index_playground_and_connected_repos(client):
    headers = _dev_login_headers(client)

    # 1. Connected repos
    repos_resp = client.get("/api/github/connected-repos", headers=headers)
    assert repos_resp.status_code == 200
    repos = repos_resp.json()
    assert len(repos) >= 3
    repo_id = repos[0]["id"]
    assert "memory_status" in repos[0]

    # 2. Multipart standards upload
    doc_bytes = (
        b"# Security Policy\n\n"
        b"Never hardcode signing secrets or database passwords inside Python modules or frontend bundles.\n\n"
        b"Always use parameterized queries via SQLAlchemy bind parameters when querying user-supplied data."
    )
    upload_resp = client.post(
        "/api/dashboard/standards/upload",
        headers=headers,
        files={"file": ("security_policy.md", doc_bytes, "text/markdown")},
        data={"source": "qa-policy", "category": "security"},
    )
    assert upload_resp.status_code == 200
    upload_data = upload_resp.json()
    assert upload_data["status"] == "success"
    assert upload_data["filename"] == "security_policy.md"
    assert upload_data["document_id"] > 0

    # 3. Repo memory index & status
    index_resp = client.post(f"/api/dashboard/repos/{repo_id}/index-memory", headers=headers)
    assert index_resp.status_code == 200
    index_data = index_resp.json()
    assert index_data["status"] == "indexed"
    assert index_data["repo_id"] == repo_id
    assert index_data["chunks_count"] >= 1

    mem_status_resp = client.get(f"/api/dashboard/repos/{repo_id}/memory-status", headers=headers)
    assert mem_status_resp.status_code == 200
    mem_status = mem_status_resp.json()
    assert mem_status["repo_id"] == repo_id
    assert mem_status["indexed"] is True
    assert mem_status["chunks_count"] >= 1

    # 4. Playground simulate (offline static_fallback mode)
    sim_resp = client.post(
        "/api/dashboard/playground/simulate",
        headers=headers,
        json={
            "system_prompt": "Review this diff carefully.",
            "diff": (
                "+++ b/app/auth.py\n"
                "@@ -1,1 +1,2 @@\n"
                "+JWT_SECRET = 'super-secret-hardcoded-value-123'\n"
            ),
            "provider_type": "google",
            "repo_id": repo_id,
        },
    )
    assert sim_resp.status_code == 200
    sim_data = sim_resp.json()
    assert "executed_model" in sim_data and sim_data["executed_model"]
    assert "tokens_estimated" in sim_data and sim_data["tokens_estimated"] > 0
    assert "estimated_cost_usd" in sim_data
    assert "walkthrough" in sim_data and "```mermaid" in sim_data["walkthrough"]
    assert "markdown_report" in sim_data and "Findings" in sim_data["markdown_report"]


def test_pr_and_dashboard_llm_cost_aggregation(client):
    headers = _dev_login_headers(client)

    # Seeded PRs should include deterministic/metered cost fields on /prs, /prs/{id}, /history, /stats
    stats_resp = client.get("/api/dashboard/stats", headers=headers)
    assert stats_resp.status_code == 200
    stats_data = stats_resp.json()
    assert "total_llm_cost_usd" in stats_data and stats_data["total_llm_cost_usd"] > 0
    assert "avg_cost_per_pr_usd" in stats_data
    assert "total_tokens_used" in stats_data and stats_data["total_tokens_used"] > 0

    prs_resp = client.get("/api/dashboard/prs", headers=headers)
    assert prs_resp.status_code == 200
    pr1 = prs_resp.json()["pull_requests"][0]
    assert pr1["total_cost_usd"] > 0
    assert pr1["total_tokens"] > 0

    # Add a second metered AnalysisRun on PR #1 and verify cumulative sum across runs
    from app.db.session import SessionLocal
    from app.db.models import AnalysisRun, PRStatus
    with SessionLocal() as db:
        metered_run = AnalysisRun(
            tenant_id=2,
            pr_id=pr1["id"],
            commit_sha="deadbeef",
            conclusion=PRStatus.APPROVED,
            risk_score=5.0,
            files_analyzed=2,
            lines_analyzed=25,
            issues_found=0,
            executed_model="gemini-2.5-flash",
            prompt_tokens=4000,
            completion_tokens=1000,
            total_tokens=5000,
            estimated_cost_usd=0.0012,
        )
        db.add(metered_run)
        db.commit()

    detail_resp = client.get(f"/api/dashboard/prs/{pr1['id']}", headers=headers)
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["run_count"] >= 2
    assert detail["total_cost_usd"] >= 0.0012
    metered_runs = [r for r in detail["analysis_runs"] if r.get("commit_sha") == "deadbeef"]
    assert len(metered_runs) == 1
    assert metered_runs[0]["estimated_cost_usd"] == 0.0012
    assert metered_runs[0]["total_tokens"] == 5000
    assert metered_runs[0]["cost_is_estimated"] is False

    hist_resp = client.get(f"/api/dashboard/prs/{pr1['id']}/history", headers=headers)
    assert hist_resp.status_code == 200
    assert any(h.get("estimated_cost_usd") == 0.0012 for h in hist_resp.json()["history"])


# ── Webhook Security & @codeshodhak Reply Loop Prevention ────────────────────

def test_webhook_rejects_empty_secret_and_invalid_signature(client, monkeypatch):
    payload = json.dumps({"zen": "test"}).encode("utf-8")

    # Empty secret -> 401
    monkeypatch.setattr(settings, "GITHUB_WEBHOOK_SECRET", "")
    resp_empty = client.post(
        "/api/webhooks/github",
        content=payload,
        headers={"X-GitHub-Event": "ping", "X-Hub-Signature-256": "sha256=deadbeef"},
    )
    assert resp_empty.status_code == 401

    # Configured secret + invalid signature -> 401
    monkeypatch.setattr(settings, "GITHUB_WEBHOOK_SECRET", "test-webhook-secret")
    resp_bad_sig = client.post(
        "/api/webhooks/github",
        content=payload,
        headers={"X-GitHub-Event": "ping", "X-Hub-Signature-256": "sha256=wrong"},
    )
    assert resp_bad_sig.status_code == 401


def test_webhook_accepts_valid_hmac_comment_events_with_codeshodhak(client, monkeypatch):
    secret = "test-webhook-secret"
    monkeypatch.setattr(settings, "GITHUB_WEBHOOK_SECRET", secret)

    dispatched = []

    async def _fake_comment_handler(payload: dict, event_type: str):
        dispatched.append((event_type, payload.get("comment", {}).get("body")))

    import app.webhook as webhook_mod
    monkeypatch.setattr(webhook_mod, "_run_pr_comment_handler", _fake_comment_handler)

    # 1. pull_request_review_comment mentioning @codeshodhak
    review_comment_payload = json.dumps({
        "action": "created",
        "sender": {"login": "alice", "type": "User"},
        "repository": {"full_name": "org/repo"},
        "pull_request": {"number": 12, "title": "Fix bug"},
        "comment": {
            "id": 501,
            "body": "@codeshodhak why is this flagged?",
            "path": "app.py",
            "diff_hunk": "@@ -1,1 +1,2 @@\n+x = 1",
            "user": {"login": "alice", "type": "User"},
        },
    }).encode("utf-8")

    resp1 = client.post(
        "/api/webhooks/github",
        content=review_comment_payload,
        headers={
            "X-GitHub-Event": "pull_request_review_comment",
            "X-Hub-Signature-256": _sign_webhook(secret, review_comment_payload),
            "Content-Type": "application/json",
        },
    )
    assert resp1.status_code == 200
    assert resp1.json() == {"status": "comment_triggered", "event": "pull_request_review_comment"}

    # 2. issue_comment on a PR mentioning @codeshodhak
    issue_comment_payload = json.dumps({
        "action": "created",
        "sender": {"login": "bob", "type": "User"},
        "repository": {"full_name": "org/repo"},
        "issue": {"number": 12, "title": "Fix bug", "pull_request": {"url": "https://api.github.com/..."}},
        "comment": {
            "id": 502,
            "body": "@codeshodhak false positive RULE-SEC-SECRET",
            "user": {"login": "bob", "type": "User"},
        },
    }).encode("utf-8")

    resp2 = client.post(
        "/api/webhooks/github",
        content=issue_comment_payload,
        headers={
            "X-GitHub-Event": "issue_comment",
            "X-Hub-Signature-256": _sign_webhook(secret, issue_comment_payload),
            "Content-Type": "application/json",
        },
    )
    assert resp2.status_code == 200
    assert resp2.json() == {"status": "comment_triggered", "event": "issue_comment"}
    assert len(dispatched) == 2

    # 3. Self-comment with <!-- codeshodhak-reply --> marker must be ignored
    self_comment_payload = json.dumps({
        "action": "created",
        "sender": {"login": "alice", "type": "User"},
        "repository": {"full_name": "org/repo"},
        "issue": {"number": 12, "pull_request": {"url": "https://api.github.com/..."}},
        "comment": {
            "id": 503,
            "body": "Here is my @codeshodhak reply\n\n<!-- codeshodhak-reply -->",
            "user": {"login": "alice", "type": "User"},
        },
    }).encode("utf-8")
    resp3 = client.post(
        "/api/webhooks/github",
        content=self_comment_payload,
        headers={
            "X-GitHub-Event": "issue_comment",
            "X-Hub-Signature-256": _sign_webhook(secret, self_comment_payload),
            "Content-Type": "application/json",
        },
    )
    assert resp3.status_code == 200
    assert resp3.json()["status"] == "ignored"


def test_handle_pr_comment_webhook_always_appends_reply_marker(isolated_env, monkeypatch):
    monkeypatch.setattr(settings, "PROVIDER_TYPE", "google")
    monkeypatch.setattr(settings, "GOOGLE_API_KEY", "")
    monkeypatch.setattr(settings, "GITHUB_TOKEN", "")

    payload = {
        "repository": {"full_name": "google/agentic-ai-reviewer"},
        "issue": {"number": 42, "title": "OAuth2 PR", "pull_request": {"url": "https://api.github.com/..."}},
        "comment": {
            "id": 900,
            "body": "@codeshodhak please explain this rule",
            "user": {"login": "alice", "type": "User"},
        },
    }

    result = asyncio.run(agent_graph.handle_pr_comment_webhook(payload, "issue_comment"))
    assert "<!-- codeshodhak-reply -->" in result["reply"]

    # Also verify bot self-comments are ignored cleanly
    bot_payload = {
        "repository": {"full_name": "google/agentic-ai-reviewer"},
        "issue": {"number": 42, "pull_request": {}},
        "comment": {
            "id": 901,
            "body": "@codeshodhak loop",
            "user": {"login": "codeshodhak[bot]", "type": "Bot"},
        },
    }
    bot_res = asyncio.run(agent_graph.handle_pr_comment_webhook(bot_payload, "issue_comment"))
    assert bot_res == {"status": "ignored", "reason": "bot_author"}
