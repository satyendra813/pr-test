"""Sample review harness: simulate a PR review end-to-end without calling external LLMs.

This script:
- Ensures a default-org Tenant, Repository, ConnectedRepository, and PullRequest row exist
- Links RepositoryOwnership for dev-bypass if present
- Builds a sample `diff_files` payload
- Calls `retrieve_standards` to get tenant-scoped standards
- Runs a deterministic matcher to produce findings (no LLM)
- Calls `aggregate_results` to compute scores
- Persists an `AnalysisRun` and `ReviewFinding` rows to the DB

Run: from workspace root: `python backend/scripts/sample_review_harness.py`
"""
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sys

# Ensure backend/ is on sys.path regardless of process CWD
_BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.db.session import SessionLocal, init_db
from app.db.models import (
    AnalysisRun,
    ConnectedRepository,
    FindingCategory,
    FindingSeverity,
    FindingStatus,
    GitHubInstallation,
    HotspotReviewStatus,
    PRStatus,
    PullRequest,
    Repository,
    RepositoryOwnership,
    ReviewFinding,
    Tenant,
    User,
)
from app.agent.nodes import retrieve_standards, aggregate_results
from app.agent.rules_catalog import RULES_CATALOG


def simple_matcher(diff_files, enabled_rules):
    """Produce deterministic findings from diffs based on simple heuristics.

    Inspects only added (`+`) lines and uses word-boundary matching to avoid
    false positives such as matching `pass` inside `password`.
    """
    findings = []
    for f in diff_files:
        patch = f.get("patch", "")
        added_lines = [
            line[1:]
            for line in patch.splitlines()
            if line.startswith("+") and not line.startswith("+++")
        ]
        added_text = "\n".join(added_lines)
        added_lower = added_text.lower()

        if 'f"select' in added_lower or "select * from" in added_lower or "execute(query)" in added_lower:
            findings.append({
                "file_path": f["filename"],
                "line_number": 1,
                "category": "SECURITY",
                "severity": "CRITICAL",
                "title": "Possible SQL injection via string interpolation",
                "description": "Detected string interpolation used to build SQL query.",
                "suggestion": "Use parameterized queries instead of f-strings or concatenation.",
                "code_snippet": 'query = f"SELECT * FROM users WHERE name = {name}"',
                "remediation_minutes": 30,
                "complexity_score": 10,
                "rule_id": "RULE-SEC-SQLI",
                "code_flow_steps": [],
            })
        if "jwt_secret" in added_lower or "hardcod" in added_lower:
            findings.append({
                "file_path": f["filename"],
                "line_number": 2,
                "category": "SECURITY",
                "severity": "CRITICAL",
                "title": "Hardcoded secret",
                "description": "Secret-like literal detected in source.",
                "suggestion": "Move secret to environment variables or a secret manager.",
                "code_snippet": 'JWT_SECRET = "super-secret"',
                "remediation_minutes": 20,
                "complexity_score": 5,
                "rule_id": "RULE-SEC-SECRET",
                "code_flow_steps": [],
            })
        if re.search(r"except\s*:", added_lower) and re.search(r"\bpass\b", added_lower):
            findings.append({
                "file_path": f["filename"],
                "line_number": 3,
                "category": "BEST_PRACTICE",
                "severity": "MEDIUM",
                "title": "Broad exception caught and ignored",
                "description": "A bare `except:` that swallows exceptions was detected.",
                "suggestion": "Catch specific exceptions and log/re-raise as needed.",
                "code_snippet": "except:\n    pass",
                "remediation_minutes": 10,
                "complexity_score": 3,
                "rule_id": "RULE-BP-CATCH",
                "code_flow_steps": [],
            })

    # Filter to only enabled rules (simulate the DB-configured enabled_rules mapping)
    return [f for f in findings if f.get("rule_id") in enabled_rules]


if __name__ == "__main__":
    # Ensure DB schema exists (create tables / apply lightweight migrations)
    init_db()
    db = SessionLocal()
    try:
        # Ensure default-org tenant exists
        tenant = db.query(Tenant).filter(Tenant.slug == "default-org").first()
        if not tenant:
            tenant = Tenant(
                name="Default Org",
                slug="default-org",
                status="ACTIVE",
                plan="ENTERPRISE",
            )
            db.add(tenant)
            db.commit()
            db.refresh(tenant)

        # Ensure sample repo + PR exist under default-org
        repo_full = "demo-owner/demo-repo"
        demo_gh_repo_id = 999001
        repo = db.query(Repository).filter(Repository.full_name == repo_full).first()
        if not repo:
            repo = Repository(
                tenant_id=tenant.id,
                github_repo_id=demo_gh_repo_id,
                full_name=repo_full,
                default_branch="main",
                webhook_active=True,
            )
            db.add(repo)
            db.commit()
            db.refresh(repo)
        else:
            changed = False
            if repo.tenant_id is None:
                repo.tenant_id = tenant.id
                changed = True
            if repo.github_repo_id is None:
                repo.github_repo_id = demo_gh_repo_id
                changed = True
            if changed:
                db.commit()

        # Link ConnectedRepository and RepositoryOwnership for dev-bypass if present
        dev_user = db.query(User).filter(User.username == "dev-bypass").first()
        if dev_user:
            inst = db.query(GitHubInstallation).filter(
                GitHubInstallation.installation_id == "demo-harness-inst"
            ).first()
            if not inst:
                inst = GitHubInstallation(
                    tenant_id=tenant.id,
                    installation_id="demo-harness-inst",
                    account_name="demo-owner",
                    account_id=999001,
                    avatar_url="",
                )
                db.add(inst)
                db.commit()
                db.refresh(inst)

            cr = db.query(ConnectedRepository).filter(
                ConnectedRepository.github_repo_id == repo.github_repo_id
            ).first()
            if not cr:
                cr = ConnectedRepository(
                    tenant_id=tenant.id,
                    installation_id=inst.id,
                    github_repo_id=repo.github_repo_id,
                    name="demo-repo",
                    owner_login="demo-owner",
                    is_active=True,
                )
                db.add(cr)
                db.commit()
                db.refresh(cr)

            ownership = db.query(RepositoryOwnership).filter(
                RepositoryOwnership.user_id == dev_user.id,
                RepositoryOwnership.repository_id == cr.id,
            ).first()
            if not ownership:
                db.add(RepositoryOwnership(
                    tenant_id=tenant.id,
                    user_id=dev_user.id,
                    repository_id=cr.id,
                ))
                db.commit()

        pr = db.query(PullRequest).filter(
            PullRequest.pr_number == 1,
            PullRequest.repo_id == repo.id,
        ).first()
        if not pr:
            pr = PullRequest(
                tenant_id=tenant.id,
                repo_id=repo.id,
                pr_number=1,
                title="Demo PR",
                author="demo-user",
                status=PRStatus.PENDING,
            )
            db.add(pr)
            db.commit()
            db.refresh(pr)
        elif pr.tenant_id is None:
            pr.tenant_id = tenant.id
            db.commit()

        # Build a simple diff payload
        diff_files = [
            {
                "filename": "backend/app/db/session.py",
                "status": "modified",
                "additions": 5,
                "deletions": 0,
                "patch": '+query = f"SELECT * FROM users WHERE name = {name}"\n+JWT_SECRET = "hardcoded"\n+except:\n+    pass\n',
            }
        ]

        state = {
            "repo_full_name": repo_full,
            "pr_number": 1,
            "tenant_id": tenant.id,
            "diff_files": diff_files,
            "pr_title": pr.title,
            "pr_body": pr.html_url or "",
            "files_analyzed": len(diff_files),
            "lines_analyzed": 10,
        }

        print("Retrieving standards (tenant-scoped)...")
        s = retrieve_standards(state)
        state.update(s)

        # Build enabled_rules mapping from RULES_CATALOG (simulate DB-configured)
        enabled_rules = {rid: RULES_CATALOG[rid] for rid in RULES_CATALOG}

        print("Running deterministic matcher to generate findings (no LLM)...")
        raw_findings = simple_matcher(diff_files, enabled_rules)
        state["raw_findings"] = raw_findings

        print(f"Generated {len(raw_findings)} findings")

        print("Aggregating results...")
        agg = aggregate_results(state)
        state.update(agg)

        conclusion_enum = (
            PRStatus.CHANGES_REQUESTED
            if state.get("issues_found", 0) > 0
            else PRStatus.APPROVED
        )

        # Persist an AnalysisRun and findings
        run = AnalysisRun(
            tenant_id=tenant.id,
            pr_id=pr.id,
            commit_sha="deadbeef",
            conclusion=conclusion_enum,
            risk_score=state.get("risk_score", 0),
            summary=state.get("summary", ""),
            files_analyzed=state.get("files_analyzed", 0),
            issues_found=state.get("issues_found", 0),
            completed_at=datetime.now(timezone.utc),
            reliability_rating=state.get("reliability_rating", "A"),
            security_rating=state.get("security_rating", "A"),
            maintainability_rating=state.get("maintainability_rating", "A"),
            total_debt_minutes=state.get("total_debt_minutes", 0),
            quality_gate_status=state.get("quality_gate_status", "PASSED"),
            quality_gate_details=state.get("quality_gate_details"),
            debt_ratio=state.get("debt_ratio", 0.0),
            lines_analyzed=state.get("lines_analyzed", 0),
        )
        db.add(run)
        db.flush()

        for f in state.get("raw_findings", []):
            try:
                sev_enum = FindingSeverity(f.get("severity", "INFO"))
            except Exception:
                sev_enum = FindingSeverity.INFO
            try:
                cat_enum = FindingCategory(f.get("category", "BUG"))
            except Exception:
                cat_enum = FindingCategory.BUG

            rem_min = int(f.get("remediation_minutes", 5))
            complexity = int(f.get("complexity_score", 1))

            hotspot = None
            if cat_enum == FindingCategory.SECURITY:
                hotspot = HotspotReviewStatus.TO_REVIEW.value

            finding = ReviewFinding(
                tenant_id=tenant.id,
                run_id=run.id,
                file_path=f.get("file_path", "unknown"),
                line_number=f.get("line_number", 0),
                category=cat_enum,
                severity=sev_enum,
                title=f.get("title", "Issue"),
                description=f.get("description", ""),
                suggestion=f.get("suggestion", ""),
                code_snippet=f.get("code_snippet", ""),
                remediation_minutes=rem_min,
                status=FindingStatus.OPEN.value,
                complexity_score=complexity,
                hotspot_status=hotspot,
                rule_id=f.get("rule_id"),
                code_flow_steps=json.dumps(f.get("code_flow_steps", [])) if f.get("code_flow_steps") else None,
            )
            db.add(finding)

        pr.status = conclusion_enum
        pr.updated_at = datetime.now(timezone.utc)
        db.commit()

        print(f"Persisted run {run.id} with {len(state.get('raw_findings', []))} findings")

    finally:
        db.close()
