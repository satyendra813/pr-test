"""
quality_gate.py — SonarQube-style Quality Gate evaluation engine.

Defines a set of conditions (thresholds) and evaluates analysis results
against them to produce a PASSED/FAILED verdict with per-condition details.

Default profile mirrors SonarQube's "Sonar Way" gate:
  - No new Critical issues
  - No new High issues
  - Reliability rating ≤ C (numeric 1..5 where A=1 is best)
  - Security rating ≤ C
  - Maintainability rating ≤ C
  - Technical debt ≤ 120 minutes
"""
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
import json
import logging
from typing import List, Optional

from sqlalchemy.orm import Session

logger = logging.getLogger("quality_gate")

# Numeric mapping: A=1, B=2, C=3, D=4, E=5 (lower is better)
RATING_VALUES = {"A": 1, "B": 2, "C": 3, "D": 4, "E": 5}
RATING_LABELS = {1: "A", 2: "B", 3: "C", 4: "D", 5: "E"}

INACTIVE_FINDING_STATUSES = ("FALSE_POSITIVE", "WONT_FIX", "RESOLVED", "WAIVED")

_SEVERITY_WEIGHTS = {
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
_DEV_COST_PER_LINE = 30  # minutes


@dataclass
class QualityGateCondition:
    """A single pass/fail condition within the Quality Gate."""
    metric_name: str
    operator: str             # "==", "<=", ">="
    threshold: float
    actual_value: float
    passed: bool
    description: str = ""


@dataclass
class QualityGateResult:
    """Overall Quality Gate evaluation result."""
    status: str
    conditions: List[QualityGateCondition] = field(default_factory=list)

    def to_json(self) -> str:
        return json.dumps({
            "status": self.status,
            "conditions": [asdict(c) for c in self.conditions],
        })

    @classmethod
    def from_json(cls, json_str: str) -> "QualityGateResult":
        try:
            data = json.loads(json_str)
            conditions = [
                QualityGateCondition(**c) for c in data.get("conditions", [])
            ]
            return cls(status=data.get("status", "PASSED"), conditions=conditions)
        except Exception:
            return cls(status="PASSED", conditions=[])


def evaluate(
    findings: list,
    reliability_rating: str,
    security_rating: str,
    maintainability_rating: str,
    total_debt_minutes: int,
) -> QualityGateResult:
    """Evaluate active findings and ratings against the Quality Gate conditions."""
    conditions: List[QualityGateCondition] = []

    # Exclude resolved / dismissed / waived findings
    active_findings = [
        f for f in (findings or [])
        if str(f.get("status", "OPEN")).upper() not in INACTIVE_FINDING_STATUSES
    ]

    # Condition 1: No new Critical issues
    critical_count = sum(
        1 for f in active_findings if str(f.get("severity", "")).upper() == "CRITICAL"
    )
    conditions.append(QualityGateCondition(
        metric_name="New Critical Issues",
        operator="==",
        threshold=0,
        actual_value=critical_count,
        passed=critical_count == 0,
        description=f"{critical_count} critical issue(s) found" if critical_count > 0 else "No critical issues",
    ))

    # Condition 2: No new High issues
    high_count = sum(
        1 for f in active_findings if str(f.get("severity", "")).upper() == "HIGH"
    )
    conditions.append(QualityGateCondition(
        metric_name="New High Issues",
        operator="==",
        threshold=0,
        actual_value=high_count,
        passed=high_count == 0,
        description=f"{high_count} high issue(s) found" if high_count > 0 else "No high issues",
    ))

    # Condition 3: Reliability rating <= C (1=A .. 5=E, lower numeric is better)
    rel_val = RATING_VALUES.get(reliability_rating, 5)
    rel_threshold = RATING_VALUES["C"]  # 3
    conditions.append(QualityGateCondition(
        metric_name="Reliability Rating",
        operator="<=",
        threshold=rel_threshold,
        actual_value=rel_val,
        passed=rel_val <= rel_threshold,
        description=f"Rating is {reliability_rating} (required: C or better)",
    ))

    # Condition 4: Security rating <= C
    sec_val = RATING_VALUES.get(security_rating, 5)
    sec_threshold = RATING_VALUES["C"]
    conditions.append(QualityGateCondition(
        metric_name="Security Rating",
        operator="<=",
        threshold=sec_threshold,
        actual_value=sec_val,
        passed=sec_val <= sec_threshold,
        description=f"Rating is {security_rating} (required: C or better)",
    ))

    # Condition 5: Maintainability rating <= C
    maint_val = RATING_VALUES.get(maintainability_rating, 5)
    maint_threshold = RATING_VALUES["C"]
    conditions.append(QualityGateCondition(
        metric_name="Maintainability Rating",
        operator="<=",
        threshold=maint_threshold,
        actual_value=maint_val,
        passed=maint_val <= maint_threshold,
        description=f"Rating is {maintainability_rating} (required: C or better)",
    ))

    # Condition 6: Technical debt <= 120 minutes
    debt_threshold = 120
    conditions.append(QualityGateCondition(
        metric_name="Technical Debt",
        operator="<=",
        threshold=debt_threshold,
        actual_value=total_debt_minutes,
        passed=total_debt_minutes <= debt_threshold,
        description=f"{total_debt_minutes} min (max: {debt_threshold} min)",
    ))

    all_passed = all(c.passed for c in conditions)
    status = "PASSED" if all_passed else "FAILED"

    failed_names = [c.metric_name for c in conditions if not c.passed]
    if failed_names:
        logger.info("Quality Gate FAILED: %s", ", ".join(failed_names))
    else:
        logger.info("Quality Gate PASSED")

    return QualityGateResult(status=status, conditions=conditions)


def _worst_rating(items: list) -> str:
    worst = "A"
    for f in items:
        sev = str(f.get("severity", "INFO")).upper()
        cand = _SEVERITY_TO_RATING.get(sev, "A")
        if _RATING_PRIORITY.get(cand, 1) > _RATING_PRIORITY.get(worst, 1):
            worst = cand
    return worst


def _debt_rating(total_debt_minutes: int, lines_analyzed: int) -> tuple[str, float]:
    dev_cost = max(lines_analyzed or 1, 1) * _DEV_COST_PER_LINE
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


def recalculate_run_quality_gate(db: Session, run_id: int) -> Optional["AnalysisRun"]:
    """Reload findings for `run_id`, recalculate ratings/debt/quality gate, and update PR status.

    Preserves terminal PR statuses (`MERGED`, `CLOSED`). Commits and returns the updated `AnalysisRun`.
    """
    from app.db.models import AnalysisRun, PRStatus, PullRequest, ReviewFinding

    run = db.query(AnalysisRun).filter(AnalysisRun.id == run_id).first()
    if not run:
        return None

    db_findings = db.query(ReviewFinding).filter(ReviewFinding.run_id == run_id).all()

    finding_dicts = []
    for f in db_findings:
        sev = f.severity.value if hasattr(f.severity, "value") else str(f.severity or "INFO")
        cat = f.category.value if hasattr(f.category, "value") else str(f.category or "INFO")
        status_val = f.status.value if hasattr(f.status, "value") else str(f.status or "OPEN")
        finding_dicts.append({
            "severity": sev.upper(),
            "category": cat.upper(),
            "status": status_val.upper(),
            "remediation_minutes": int(f.remediation_minutes or 5),
        })

    active_findings = [
        f for f in finding_dicts if f["status"] not in INACTIVE_FINDING_STATUSES
    ]

    bug_findings = [f for f in active_findings if f["category"] == "BUG"]
    sec_findings = [f for f in active_findings if f["category"] == "SECURITY"]
    total_debt = sum(f["remediation_minutes"] for f in active_findings)
    lines_analyzed = max(int(run.lines_analyzed or 1), 1)

    reliability_rating = _worst_rating(bug_findings)
    security_rating = _worst_rating(sec_findings)
    maintainability_rating, debt_ratio = _debt_rating(total_debt, lines_analyzed)

    gate_result = evaluate(
        findings=finding_dicts,
        reliability_rating=reliability_rating,
        security_rating=security_rating,
        maintainability_rating=maintainability_rating,
        total_debt_minutes=total_debt,
    )

    raw_score = sum(_SEVERITY_WEIGHTS.get(f["severity"], 1) for f in active_findings)
    risk_score = min(100.0, float(raw_score))

    run.issues_found = len(active_findings)
    run.risk_score = risk_score
    run.reliability_rating = reliability_rating
    run.security_rating = security_rating
    run.maintainability_rating = maintainability_rating
    run.total_debt_minutes = total_debt
    run.debt_ratio = debt_ratio
    run.quality_gate_status = gate_result.status
    run.quality_gate_details = gate_result.to_json()
    run.conclusion = (
        PRStatus.APPROVED if gate_result.status == "PASSED" else PRStatus.CHANGES_REQUESTED
    )

    pr = db.query(PullRequest).filter(PullRequest.id == run.pr_id).first()
    if pr and pr.status not in (PRStatus.MERGED, PRStatus.CLOSED):
        pr.status = run.conclusion
        pr.updated_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(run)
    return run
