"""
diff_utils.py — Unified diff parser, line-number annotator, snippet locator,
and hunk partitioner for accurate GitHub inline suggestions (zero HTTP 422s).
"""
from dataclasses import dataclass, field
import re
from typing import Dict, List, Optional, Set, Tuple

_HUNK_HEADER_RE = re.compile(r"^@@\s+-(\d+)(?:,(\d+))?\s+\+(\d+)(?:,(\d+))?\s+@@")


@dataclass
class ParsedDiff:
    """Structured representation of the right-hand side of a unified diff."""
    right_lines: Dict[int, str] = field(default_factory=dict)
    added_line_numbers: Set[int] = field(default_factory=set)
    hunk_ranges: List[Tuple[int, int]] = field(default_factory=list)


def parse_unified_diff(patch: str) -> ParsedDiff:
    """Parse a unified diff patch and map exact right-side line numbers.

    Preserves exact leading whitespace on every right-side line.
    """
    parsed = ParsedDiff()
    if not patch:
        return parsed

    right_line = 0
    in_hunk = False
    hunk_start: Optional[int] = None
    hunk_end: Optional[int] = None

    def _flush_hunk() -> None:
        nonlocal hunk_start, hunk_end
        if hunk_start is not None and hunk_end is not None and hunk_end >= hunk_start:
            parsed.hunk_ranges.append((hunk_start, hunk_end))
        hunk_start = None
        hunk_end = None

    for raw_line in patch.splitlines():
        if raw_line.startswith("@@"):
            _flush_hunk()
            m = _HUNK_HEADER_RE.match(raw_line)
            if m:
                right_line = int(m.group(3))
                in_hunk = True
                hunk_start = None
                hunk_end = None
            else:
                in_hunk = False
            continue

        if raw_line.startswith("+++") or raw_line.startswith("---"):
            continue
        if raw_line.startswith("\\ No newline at end of file"):
            continue

        if not in_hunk:
            # Handle synthetic diffs without @@ headers (e.g. test harnesses)
            if raw_line.startswith("+") and not raw_line.startswith("+++"):
                if right_line == 0:
                    right_line = 1
                content = raw_line[1:]
                parsed.right_lines[right_line] = content
                parsed.added_line_numbers.add(right_line)
                if hunk_start is None:
                    hunk_start = right_line
                hunk_end = right_line
                right_line += 1
            elif raw_line.startswith(" "):
                if right_line == 0:
                    right_line = 1
                content = raw_line[1:]
                parsed.right_lines[right_line] = content
                if hunk_start is None:
                    hunk_start = right_line
                hunk_end = right_line
                right_line += 1
            continue

        if raw_line.startswith("+"):
            content = raw_line[1:]
            parsed.right_lines[right_line] = content
            parsed.added_line_numbers.add(right_line)
            if hunk_start is None:
                hunk_start = right_line
            hunk_end = right_line
            right_line += 1
        elif raw_line.startswith("-"):
            # Deleted line does not advance right-side line counter
            continue
        elif raw_line.startswith(" ") or raw_line == "":
            content = raw_line[1:] if raw_line.startswith(" ") else ""
            parsed.right_lines[right_line] = content
            if hunk_start is None:
                hunk_start = right_line
            hunk_end = right_line
            right_line += 1

    _flush_hunk()
    return parsed


def annotate_patch_with_line_numbers(filename: str, patch: str) -> str:
    """Prefix unified diff lines with exact right-side line numbers.

    Format:
      - Added lines:   `[L{line}] + {content}`
      - Context lines: `[L{line}]   {content}`
      - Deleted lines: `[DEL] - {content}`
    """
    if not patch:
        return ""

    out: List[str] = []
    right_line = 0
    in_hunk = False

    for raw_line in patch.splitlines():
        if raw_line.startswith("@@"):
            m = _HUNK_HEADER_RE.match(raw_line)
            if m:
                right_line = int(m.group(3))
                in_hunk = True
            else:
                in_hunk = False
            out.append(raw_line)
            continue

        if raw_line.startswith("+++") or raw_line.startswith("---"):
            out.append(raw_line)
            continue
        if raw_line.startswith("\\ No newline at end of file"):
            out.append(raw_line)
            continue

        if not in_hunk:
            if raw_line.startswith("+"):
                if right_line == 0:
                    right_line = 1
                out.append(f"[L{right_line}] + {raw_line[1:]}")
                right_line += 1
            elif raw_line.startswith("-"):
                out.append(f"[DEL] - {raw_line[1:]}")
            elif raw_line.startswith(" "):
                if right_line == 0:
                    right_line = 1
                out.append(f"[L{right_line}]   {raw_line[1:]}")
                right_line += 1
            else:
                out.append(raw_line)
            continue

        if raw_line.startswith("+"):
            out.append(f"[L{right_line}] + {raw_line[1:]}")
            right_line += 1
        elif raw_line.startswith("-"):
            out.append(f"[DEL] - {raw_line[1:]}")
        elif raw_line.startswith(" ") or raw_line == "":
            content = raw_line[1:] if raw_line.startswith(" ") else ""
            out.append(f"[L{right_line}]   {content}")
            right_line += 1
        else:
            out.append(raw_line)

    return "\n".join(out)


def strip_code_fences(text: str) -> str:
    """Strip outer markdown code fences (```lang ... ```) while preserving indentation."""
    if not text:
        return ""
    stripped = text.strip("\r\n")
    lines = stripped.splitlines()
    if not lines:
        return ""

    if lines[0].lstrip().startswith("```"):
        lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
    return "\n".join(lines)


def _is_range_in_single_hunk(
    parsed_diff: ParsedDiff, start_line: int, end_line: int
) -> bool:
    """Return True iff `[start_line, end_line]` lies completely inside one diff hunk."""
    if start_line <= 0 or end_line < start_line:
        return False
    if start_line not in parsed_diff.right_lines or end_line not in parsed_diff.right_lines:
        return False
    for h_start, h_end in parsed_diff.hunk_ranges:
        if h_start <= start_line and end_line <= h_end:
            return True
    return False


def locate_snippet_range(
    parsed_diff: ParsedDiff,
    line_number: int,
    code_snippet: str,
    end_line_number: Optional[int] = None,
) -> Tuple[int, int, bool]:
    """Locate the exact `(start_line, end_line, in_single_hunk)` on the right side of a diff.

    Strategy:
    1. If `code_snippet` is provided, search right-side lines for an exact or stripped match
       (multi-line or single-line), preferring the candidate closest to `line_number`
       and prioritizing added lines.
    2. Otherwise validate `(line_number, end_line_number or line_number)` directly against
       the parsed diff hunks.
    """
    try:
        hint_start = int(line_number or 0)
    except (TypeError, ValueError):
        hint_start = 0

    try:
        hint_end = int(end_line_number) if end_line_number is not None else hint_start
    except (TypeError, ValueError):
        hint_end = hint_start

    if hint_end < hint_start:
        hint_end = hint_start

    if not parsed_diff.right_lines:
        return (hint_start, hint_end, False)

    cleaned_snippet = strip_code_fences(code_snippet or "")
    snippet_lines = [ln for ln in cleaned_snippet.splitlines() if ln.strip() != ""]

    if snippet_lines:
        sorted_line_nums = sorted(parsed_diff.right_lines.keys())
        candidates: List[Tuple[int, int, int, int]] = []  # (priority, distance, s, e)
        n_snip = len(snippet_lines)
        norm_snip = [ln.strip() for ln in snippet_lines]

        for idx in range(len(sorted_line_nums) - n_snip + 1):
            window_nums = sorted_line_nums[idx : idx + n_snip]
            # Require contiguous line numbers
            if window_nums[-1] - window_nums[0] != n_snip - 1:
                continue
            window_texts = [parsed_diff.right_lines[ln] for ln in window_nums]
            window_norm = [t.strip() for t in window_texts]

            matched = False
            exact = False
            if window_norm == norm_snip:
                matched = True
                exact = True
            elif n_snip == 1 and norm_snip[0] and norm_snip[0] in window_norm[0]:
                matched = True

            if matched:
                s_ln, e_ln = window_nums[0], window_nums[-1]
                in_hunk = _is_range_in_single_hunk(parsed_diff, s_ln, e_ln)
                touches_added = any(ln in parsed_diff.added_line_numbers for ln in window_nums)
                # Lower priority tuple is better
                prio = (0 if exact else 1) + (0 if in_hunk else 4) + (0 if touches_added else 2)
                dist = abs(s_ln - hint_start) if hint_start > 0 else 0
                candidates.append((prio, dist, s_ln, e_ln))

        if candidates:
            candidates.sort(key=lambda c: (c[0], c[1], c[2]))
            _, _, best_s, best_e = candidates[0]
            return (best_s, best_e, _is_range_in_single_hunk(parsed_diff, best_s, best_e))

    # Fallback: check hint range directly
    if _is_range_in_single_hunk(parsed_diff, hint_start, hint_end):
        return (hint_start, hint_end, True)

    # If hint_start is valid in-hunk but hint_end spilled out, clamp to single line
    if _is_range_in_single_hunk(parsed_diff, hint_start, hint_start):
        return (hint_start, hint_start, True)

    return (hint_start, hint_end, False)


def _norm_rel_path(path: str) -> str:
    return (path or "").replace("\\", "/").lstrip("./")


def partition_findings_by_diff_hunk(
    findings: List[dict], diff_files: List[dict]
) -> Tuple[List[dict], List[dict]]:
    """Partition findings into `(inline_hunk_findings, out_of_hunk_findings)`.

    Every finding in `inline_hunk_findings` is guaranteed to have a valid `(line_number,
    end_line_number)` inside a single right-side diff hunk of its target file, eliminating
    GitHub Pull Request Review HTTP 422 errors.
    """
    parsed_by_file: Dict[str, ParsedDiff] = {}
    for df in diff_files or []:
        fname = _norm_rel_path(df.get("filename", ""))
        patch = df.get("patch", "")
        if fname and patch:
            parsed_by_file[fname] = parse_unified_diff(patch)

    inline_findings: List[dict] = []
    out_of_hunk_findings: List[dict] = []

    for finding in findings or []:
        f_copy = dict(finding)
        fname = _norm_rel_path(f_copy.get("file_path", ""))
        parsed = parsed_by_file.get(fname)
        if not parsed:
            out_of_hunk_findings.append(f_copy)
            continue

        start_ln, end_ln, in_hunk = locate_snippet_range(
            parsed_diff=parsed,
            line_number=f_copy.get("line_number") or 0,
            code_snippet=f_copy.get("code_snippet") or "",
            end_line_number=f_copy.get("end_line_number"),
        )
        if in_hunk and start_ln > 0:
            f_copy["line_number"] = start_ln
            f_copy["end_line_number"] = end_ln
            inline_findings.append(f_copy)
        else:
            out_of_hunk_findings.append(f_copy)

    return inline_findings, out_of_hunk_findings
