"""
pr_walkthrough.py — CodeRabbit-grade Pull Request Walkthrough & Mermaid Diagram generator.

Produces:
  - `## 🧭 PR Walkthrough` executive summary
  - `### 📂 Changes Breakdown` file-by-file markdown table
  - Validated Mermaid diagram (`sequenceDiagram` or `flowchart LR`)
  - Deterministic AST-based fallback when LLM is unavailable/offline
"""
import logging
from pathlib import Path
import re
from typing import Any, Dict, List

from app.agent.ast_parser import build_ast_tags, extract_added_lines, get_language_from_filename
from app.agent.prompts import WALKTHROUGH_PROMPT, safe_format_prompt
from app.config import settings

logger = logging.getLogger("agent.pr_walkthrough")

_VALID_MERMAID_HEADERS = (
    "sequenceDiagram",
    "flowchart LR",
    "flowchart TD",
    "graph LR",
    "graph TD",
)

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_NODE_BRACKET_RE = re.compile(r'(\b[A-Za-z0-9_]+)\[([^"\]]+)\]')


def sanitize_mermaid_diagram(mermaid_code: str) -> str:
    """Validate and sanitize a Mermaid diagram so GitHub renders it without syntax errors."""
    if not mermaid_code or not mermaid_code.strip():
        return "flowchart LR\n    PR[\"Pull Request\"] --> Changes[\"Modified Files\"]"

    cleaned = mermaid_code.strip()
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        if lines and lines[0].lstrip().startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()

    lines = [ln.rstrip() for ln in cleaned.splitlines() if ln.strip()]
    if not lines:
        return "flowchart LR\n    PR[\"Pull Request\"] --> Changes[\"Modified Files\"]"

    header = lines[0].strip()
    if not any(header.startswith(valid) for valid in _VALID_MERMAID_HEADERS):
        lines.insert(0, "flowchart LR")
        header = "flowchart LR"

    sanitized_lines: List[str] = [header]
    is_flowchart = header.startswith(("flowchart", "graph"))

    for ln in lines[1:]:
        # Strip HTML tags which break Mermaid rendering
        line_clean = _HTML_TAG_RE.sub("", ln)
        if is_flowchart:
            # Quote unquoted node labels containing parentheses, slashes, brackets, or colons
            def _quote_label(m: re.Match) -> str:
                node_id = m.group(1)
                label = m.group(2).replace('"', "'").strip()
                return f'{node_id}["{label}"]'

            line_clean = _NODE_BRACKET_RE.sub(_quote_label, line_clean)
        sanitized_lines.append(line_clean)

    if len(sanitized_lines) <= 1:
        sanitized_lines.append('    PR["Pull Request"] --> Changes["Modified Files"]')

    return "\n".join(sanitized_lines)


def _extract_and_sanitize_mermaid_blocks(markdown_text: str) -> str:
    """Find any ```mermaid ... ``` block in markdown and sanitize it in place."""
    pattern = re.compile(r"```mermaid\s*\n(.*?)```", re.DOTALL | re.IGNORECASE)

    def _repl(match: re.Match) -> str:
        sanitized = sanitize_mermaid_diagram(match.group(1))
        return f"```mermaid\n{sanitized}\n```"

    return pattern.sub(_repl, markdown_text)


def _summarize_file_deterministically(file_info: Dict[str, Any]) -> str:
    filename = file_info.get("filename", "unknown")
    status = str(file_info.get("status", "modified")).lower()
    patch = file_info.get("patch") or ""

    if status == "removed":
        return "File removed from repository."
    if not patch:
        reason = file_info.get("skip_reason") or "binary or large diff"
        return f"Skipped detailed scan ({reason})."

    tags = build_ast_tags(filename, patch)
    added = extract_added_lines(patch)
    # Detect defined functions/classes
    symbols: List[str] = []
    for ln in added:
        m = re.search(r"\b(?:async\s+def|def|class|function|func)\s+(\w+)", ln)
        if m and m.group(1) not in symbols:
            symbols.append(m.group(1))
        if len(symbols) >= 3:
            break

    parts: List[str] = []
    if symbols:
        parts.append(f"Updates {', '.join(f'`{s}`' for s in symbols)}")
    else:
        lang = get_language_from_filename(filename)
        parts.append(f"{status.capitalize()} {lang if lang != 'unknown' else 'source'} file")

    interesting_tags = [
        t for t in tags
        if t in ("sql", "auth", "jwt", "http_client", "react", "fastapi", "sqlalchemy", "testing", "security")
    ]
    if interesting_tags:
        parts.append(f"touches {', '.join(interesting_tags[:3])}")

    return "; ".join(parts) + "."


def _build_deterministic_mermaid(files: List[Dict[str, Any]]) -> str:
    """Build a deterministic flowchart LR grouping modified files by top-level module."""
    if not files:
        return sanitize_mermaid_diagram('flowchart LR\n    PR["Pull Request"] --> Empty["No File Changes"]')

    groups: Dict[str, List[str]] = {}
    for f in files[:15]:
        fname = (f.get("filename") or "unknown").replace("\\", "/")
        parts = fname.split("/")
        group = "/".join(parts[:2]) if len(parts) > 2 else (parts[0] if len(parts) > 1 else "root")
        groups.setdefault(group, []).append(Path(fname).name)

    lines = ["flowchart LR", '    PR["Pull Request"]']
    for idx, (group_name, file_names) in enumerate(groups.items()):
        gid = f"G{idx}"
        sample = ", ".join(file_names[:3])
        if len(file_names) > 3:
            sample += f" (+{len(file_names) - 3})"
        safe_label = f"{group_name} ({sample})".replace('"', "'")
        lines.append(f'    PR --> {gid}["{safe_label}"]')

    return sanitize_mermaid_diagram("\n".join(lines))


def _build_deterministic_walkthrough(state: Dict[str, Any]) -> str:
    pr_title = state.get("pr_title") or "Pull Request"
    all_files = state.get("all_changed_files") or state.get("diff_files") or []
    skipped = state.get("skipped_files") or []
    languages = state.get("languages") or []
    constructs = state.get("constructs") or []
    review_mode = state.get("review_mode") or "FULL"

    total_add = sum(int(f.get("additions") or 0) for f in all_files)
    total_del = sum(int(f.get("deletions") or 0) for f in all_files)
    lang_str = ", ".join(languages) if languages else "mixed"
    construct_str = ", ".join(constructs) if constructs else "general logic"

    summary_lines = [
        "## 🧭 PR Walkthrough",
        "",
        f"**{pr_title}** modifies **{len(all_files)} file(s)** (`+{total_add}` / `-{total_del}` lines) "
        f"across `{lang_str}` focusing on `{construct_str}` *(review mode: `{review_mode}`)*.",
        "",
        "### 📂 Changes Breakdown",
        "",
        "| File | Status | Changes | Summary |",
        "| :--- | :--- | :--- | :--- |",
    ]

    for f in all_files[:30]:
        fname = f.get("filename", "unknown")
        status = f.get("status", "modified")
        adds = int(f.get("additions") or 0)
        dels = int(f.get("deletions") or 0)
        desc = _summarize_file_deterministically(f).replace("|", "\\|")
        summary_lines.append(f"| `{fname}` | `{status}` | `+{adds} / -{dels}` | {desc} |")

    if skipped:
        summary_lines.append("")
        summary_lines.append(
            f"> **Skipped from deep defect scan ({len(skipped)}):** "
            + ", ".join(f"`{s.get('filename', s)}`" if isinstance(s, dict) else f"`{s}`" for s in skipped[:10])
        )

    mermaid = _build_deterministic_mermaid(all_files)
    summary_lines.extend([
        "",
        "### 🔀 Architecture & Flow",
        "",
        "```mermaid",
        mermaid,
        "```",
    ])

    return "\n".join(summary_lines)


def generate_pr_walkthrough(state: Dict[str, Any]) -> Dict[str, Any]:
    """Generate a CodeRabbit-grade PR Walkthrough with a validated Mermaid diagram.

    Uses the configured LLM when available, and gracefully falls back to a
    deterministic AST-based walkthrough when offline or on any LLM error.
    """
    all_files = state.get("all_changed_files") or state.get("diff_files") or []
    provider = (settings.PROVIDER_TYPE or "google").lower()
    can_call_llm = bool(
        all_files
        and (
            (provider == "google" and bool(settings.GOOGLE_API_KEY))
            or provider in ("ollama", "openai_compatible")
        )
    )

    if not can_call_llm:
        return {
            "walkthrough_markdown": _build_deterministic_walkthrough(state),
            "usage": {
                "stage": "PR Walkthrough",
                "model": "deterministic",
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "total_tokens": 0,
                "cost_usd": 0.0,
            },
        }

    try:
        from app.agent.cost_tracker import calculate_cost_usd, extract_token_usage
        from app.agent.model_router import build_llm_for_provider

        files_summary_lines = []
        for f in all_files[:25]:
            fname = f.get("filename", "unknown")
            status = f.get("status", "modified")
            adds = int(f.get("additions") or 0)
            dels = int(f.get("deletions") or 0)
            patch_preview = (f.get("patch") or "")[:600]
            files_summary_lines.append(
                f"### {fname} ({status}, +{adds}/-{dels})\n```diff\n{patch_preview}\n```"
            )

        prompt = safe_format_prompt(
            WALKTHROUGH_PROMPT,
            pr_title=state.get("pr_title") or "",
            pr_body=(state.get("pr_body") or "")[:1500],
            languages=", ".join(state.get("languages") or []) or "unknown",
            constructs=", ".join(state.get("constructs") or []) or "general",
            files_summary="\n\n".join(files_summary_lines),
        )

        # Always use the fast flash model for walkthrough synthesis
        model_name = (
            settings.OFFLINE_MODEL_NAME
            if provider in ("ollama", "openai_compatible")
            else settings.GEMINI_FLASH_MODEL
        )
        llm = build_llm_for_provider(
            provider_type=provider,
            model_name=model_name,
            temperature=0.2,
            max_output_tokens=2048,
        )
        response = llm.invoke(prompt)
        content = getattr(response, "content", "")
        if isinstance(content, list):
            content = "\n".join(str(part) for part in content)
        content = str(content or "").strip()

        tokens = extract_token_usage(response, prompt_text=prompt, completion_text=content)
        cost_usd = calculate_cost_usd(
            model_name,
            tokens["prompt_tokens"],
            tokens["completion_tokens"],
            provider_type=provider,
        )
        usage_entry = {
            "stage": "PR Walkthrough",
            "model": model_name,
            "prompt_tokens": tokens["prompt_tokens"],
            "completion_tokens": tokens["completion_tokens"],
            "total_tokens": tokens["total_tokens"],
            "cost_usd": cost_usd,
        }

        if "## " not in content or "### " not in content:
            return {
                "walkthrough_markdown": _build_deterministic_walkthrough(state),
                "usage": usage_entry,
            }

        # Ensure required headings and sanitize Mermaid block
        if "```mermaid" in content.lower():
            content = _extract_and_sanitize_mermaid_blocks(content)
        else:
            mermaid = _build_deterministic_mermaid(all_files)
            content += f"\n\n### 🔀 Architecture & Flow\n\n```mermaid\n{mermaid}\n```"

        return {"walkthrough_markdown": content, "usage": usage_entry}
    except Exception as exc:
        logger.warning("LLM walkthrough generation failed; using deterministic fallback: %s", exc)
        return {
            "walkthrough_markdown": _build_deterministic_walkthrough(state),
            "usage": {
                "stage": "PR Walkthrough",
                "model": "deterministic",
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "total_tokens": 0,
                "cost_usd": 0.0,
            },
        }
