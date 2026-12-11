"""
ast_parser.py — Multi-language AST & diff signal extractor and code chunker.
"""
import ast
import json
import re
import textwrap
from pathlib import Path
from typing import Any, Dict, List, Optional, Set


LANGUAGE_BY_EXTENSION = {
    ".py": "python",
    ".pyw": "python",
    ".js": "javascript",
    ".jsx": "javascript",
    ".mjs": "javascript",
    ".cjs": "javascript",
    ".ts": "typescript",
    ".tsx": "typescript",
    ".java": "java",
    ".go": "go",
    ".rb": "ruby",
    ".php": "php",
    ".cs": "csharp",
    ".swift": "swift",
    ".kt": "kotlin",
    ".rs": "rust",
    ".sh": "shell",
    ".sql": "sql",
    ".yaml": "yaml",
    ".yml": "yaml",
    ".json": "json",
    ".md": "markdown",
}

RELATED_IMPORT_TAGS = {
    "fastapi": "fastapi",
    "flask": "flask",
    "django": "django",
    "sqlalchemy": "sqlalchemy",
    "requests": "http-client",
    "httpx": "http-client",
    "aiohttp": "http-client",
    "pytest": "testing",
    "unittest": "testing",
    "pydantic": "pydantic",
    "jwt": "jwt",
    "subprocess": "subprocess",
    "boto3": "aws",
    "azure": "azure",
    "google.cloud": "gcp",
    "react": "react",
    "vue": "vue",
    "next": "nextjs",
    "express": "express",
}

AST_NODE_TAGS = {
    "FunctionDef": "function_definition",
    "AsyncFunctionDef": "async_function",
    "ClassDef": "class_definition",
    "With": "with_statement",
    "AsyncWith": "with_statement",
    "If": "if_statement",
    "For": "for_loop",
    "AsyncFor": "for_loop",
    "While": "while_loop",
    "Try": "try_block",
    "Import": "import_statement",
    "ImportFrom": "import_statement",
    "Call": "function_call",
    "Assign": "assignment",
    "AnnAssign": "typed_assignment",
}


def get_language_from_filename(filename: str) -> str:
    ext = Path(filename or "").suffix.lower()
    return LANGUAGE_BY_EXTENSION.get(ext, "unknown")


def extract_added_lines(patch: str) -> List[str]:
    lines: List[str] = []
    if not patch:
        return lines
    for line in patch.splitlines():
        if line.startswith("+") and not line.startswith("+++"):
            content = line[1:]
            if content.strip():
                lines.append(content)
    return lines


def _parse_python_fragment(source: str) -> Optional[ast.AST]:
    """Parse a Python source snippet or indented diff hunk gracefully.

    Tries:
    1. Direct `ast.parse` on `textwrap.dedent(source)`
    2. Wrapping dedented code inside `def _frag():\\n    ...` so indented
       return/yield/await/method-body fragments still parse cleanly.
    """
    if not source or not source.strip():
        return None

    dedented = textwrap.dedent(source)
    try:
        return ast.parse(dedented)
    except SyntaxError:
        pass

    indented = textwrap.indent(dedented, "    ")
    for wrapper in (f"def _frag():\n{indented}\n", f"async def _frag():\n{indented}\n"):
        try:
            return ast.parse(wrapper)
        except SyntaxError:
            continue

    return None


def _extract_call_name(func_node: ast.AST) -> Optional[str]:
    """Extract call name from either `ast.Name` or `ast.Attribute`."""
    if isinstance(func_node, ast.Name):
        return func_node.id
    if isinstance(func_node, ast.Attribute):
        parts = [func_node.attr]
        cur = func_node.value
        depth = 0
        while isinstance(cur, ast.Attribute) and depth < 4:
            parts.append(cur.attr)
            cur = cur.value
            depth += 1
        if isinstance(cur, ast.Name):
            parts.append(cur.id)
        return ".".join(reversed(parts))
    return None


def extract_imported_modules(lines: List[str]) -> Set[str]:
    modules: Set[str] = set()
    py_import = re.compile(r"^\s*(?:from|import)\s+([\w\.]+)")
    js_import = re.compile(r"""^\s*import\s+.*?\s+from\s+['"]([^'"]+)['"]""")
    js_require = re.compile(r"""require\(\s*['"]([^'"]+)['"]\s*\)""")
    for line in lines:
        m = py_import.match(line)
        if m:
            module = m.group(1)
            modules.add(module)
            if "." in module:
                modules.add(module.split(".")[0])
            continue
        m_js = js_import.match(line)
        if m_js:
            pkg = m_js.group(1).split("/")[0]
            if pkg and not pkg.startswith("."):
                modules.add(pkg)
            continue
        m_req = js_require.search(line)
        if m_req:
            pkg = m_req.group(1).split("/")[0]
            if pkg and not pkg.startswith("."):
                modules.add(pkg)
    return modules


def infer_tags_from_python_code(lines: List[str]) -> Set[str]:
    tags: Set[str] = set()
    source = "\n".join(lines)
    tree = _parse_python_fragment(source)
    if tree is not None:
        for node in ast.walk(tree):
            node_name = type(node).__name__
            if node_name in AST_NODE_TAGS:
                tags.add(AST_NODE_TAGS[node_name])
            if isinstance(node, ast.Call):
                call_name = _extract_call_name(node.func)
                if isinstance(node.func, ast.Attribute):
                    tags.add("method_call")
                    if call_name:
                        tags.add(call_name.lower())
                        tags.add(node.func.attr.lower())
                elif isinstance(node.func, ast.Name) and call_name:
                    tags.add(call_name.lower())

    lowered_lines = [line.lower() for line in lines]
    if any("sql" in line or "execute(" in line for line in lowered_lines):
        tags.add("sql")
    if any("jwt" in line for line in lowered_lines):
        tags.add("jwt")
    if any("os.path" in line or "pathlib" in line for line in lowered_lines):
        tags.add("filesystem")
    if any("open(" in line for line in lowered_lines):
        tags.add("file_io")
    if any("requests" in line or "httpx" in line or "aiohttp" in line for line in lowered_lines):
        tags.add("http")
        tags.add("http_client")
    if any("subprocess" in line or "os.system" in line for line in lowered_lines):
        tags.add("subprocess")
        tags.add("security")
    if any("async def" in line for line in lowered_lines):
        tags.add("asynchronous")
    if any("def " in line for line in lowered_lines):
        tags.add("function")
    if any("auth" in line or "authorization" in line for line in lowered_lines):
        tags.add("authentication")
        tags.add("auth")
    if any(
        kw in line
        for line in lowered_lines
        for kw in ("password", "secret", "token", "api_key", "apikey")
    ):
        tags.add("security")
    if any("os.environ" in line or "os.getenv" in line or "environment" in line for line in lowered_lines):
        tags.add("environment")
    return tags


def build_ast_tags(filename: str, patch: str) -> List[str]:
    tags: Set[str] = set()
    language = get_language_from_filename(filename)
    if language != "unknown":
        tags.add(language)

    added_lines = extract_added_lines(patch)
    imported_modules = extract_imported_modules(added_lines)
    for module in imported_modules:
        if module in RELATED_IMPORT_TAGS:
            tags.add(RELATED_IMPORT_TAGS[module])
        else:
            tags.add(module.lower())

    if language == "python":
        tags.update(infer_tags_from_python_code(added_lines))
    else:
        lowered_lines = [line.lower() for line in added_lines]
        if any("sql" in line or "select " in line and "from " in line for line in lowered_lines):
            tags.add("sql")
        if any("auth" in line or "authorization" in line for line in lowered_lines):
            tags.add("authentication")
            tags.add("auth")
        if any(
            kw in line
            for line in lowered_lines
            for kw in ("password", "secret", "token", "api_key", "apikey")
        ):
            tags.add("security")
        if any("fetch(" in line or "axios" in line or "http" in line for line in lowered_lines):
            tags.add("http")
            tags.add("http_client")
        if any("process.env" in line or "env." in line or "environment" in line for line in lowered_lines):
            tags.add("environment")
        if any("jwt" in line for line in lowered_lines):
            tags.add("jwt")
        if any("dangerouslysetinnerhtml" in line or "innerhtml" in line for line in lowered_lines):
            tags.add("xss")
            tags.add("security")
        if any("useeffect" in line or "usestate" in line or "usememo" in line for line in lowered_lines):
            tags.add("react")

    normalized = {tag.strip().lower().replace(" ", "_") for tag in tags if tag}
    return sorted(normalized)


def build_rag_query(filename: str, patch: str) -> str:
    """Build a rich RAG query from the full patch (never truncating AST/tag analysis)."""
    tags = build_ast_tags(filename, patch)
    query_parts = [f"File: {filename}"]
    if tags:
        query_parts.append(f"Tags: {', '.join(tags)}")
    query_parts.append("Changes:")
    # Scan full patch for added lines; include generous excerpt for embedding model
    added = "\n".join(extract_added_lines(patch))
    excerpt = added if added else (patch or "")
    query_parts.append(excerpt[:4000])
    return "\n".join(query_parts)


def build_rule_tags_text(rule_tags: Any) -> str:
    if isinstance(rule_tags, str):
        try:
            decoded = json.loads(rule_tags)
            if isinstance(decoded, list):
                return ", ".join(str(t) for t in decoded)
        except Exception:
            return rule_tags
    if isinstance(rule_tags, list):
        return ", ".join(str(t) for t in rule_tags)
    return ""


def chunk_code_for_memory(
    filename: str,
    content: str,
    max_chunk_chars: int = 2000,
) -> List[Dict[str, Any]]:
    """Split a source file into semantic function/class chunks for repository memory indexing."""
    if not content or not content.strip():
        return []

    language = get_language_from_filename(filename)
    lines = content.splitlines()
    chunks: List[Dict[str, Any]] = []

    if language == "python":
        tree = _parse_python_fragment(content)
        if tree is not None:
            for node in ast.walk(tree):
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    if node.name == "_frag":
                        continue
                    start = max(1, getattr(node, "lineno", 1))
                    end = getattr(node, "end_lineno", start) or start
                    snippet = "\n".join(lines[start - 1 : end])
                    if snippet.strip():
                        chunks.append({
                            "symbol": node.name,
                            "kind": type(node).__name__,
                            "start_line": start,
                            "end_line": end,
                            "language": language,
                            "text": snippet[:max_chunk_chars],
                        })

    if not chunks:
        # Fallback: split by top-level function/class boundaries or fixed line windows
        window = 80
        for i in range(0, len(lines), window):
            part = "\n".join(lines[i : i + window]).strip()
            if part:
                chunks.append({
                    "symbol": f"lines_{i + 1}_{min(len(lines), i + window)}",
                    "kind": "block",
                    "start_line": i + 1,
                    "end_line": min(len(lines), i + window),
                    "language": language,
                    "text": part[:max_chunk_chars],
                })

    return chunks


def extract_and_store_signals(
    db,
    session_id: int,
    changed_file_id: int,
    filename: str,
    patch: str,
    tenant_id: Optional[int] = None,
):
    """Extract coding signals (imports, constructs, API calls) and persist them."""
    from app.db.models import ExtractedSignal

    language = get_language_from_filename(filename)
    added_lines = extract_added_lines(patch)

    signals: List[Dict[str, Any]] = []

    # 1. Import signals
    imported_modules = extract_imported_modules(added_lines)
    for module in imported_modules:
        signals.append({"type": "IMPORT", "name": module, "value": None})

    # 2. Construct & call signals (full patch, with dedent/_frag fallback)
    if language == "python":
        source = "\n".join(added_lines)
        tree = _parse_python_fragment(source)
        if tree is not None:
            for node in ast.walk(tree):
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    if node.name != "_frag":
                        signals.append({
                            "type": "CONSTRUCT",
                            "name": "FUNCTION_DEFINITION",
                            "value": node.name,
                        })
                elif isinstance(node, ast.ClassDef):
                    signals.append({
                        "type": "CONSTRUCT",
                        "name": "CLASS_DEFINITION",
                        "value": node.name,
                    })
                elif isinstance(node, ast.Call):
                    call_name = _extract_call_name(node.func)
                    if call_name:
                        signals.append({
                            "type": "SYMBOL",
                            "name": "METHOD_CALL" if isinstance(node.func, ast.Attribute) else "FUNCTION_CALL",
                            "value": call_name,
                        })
    else:
        for line in added_lines:
            class_match = re.search(r"\bclass\s+(\w+)", line)
            if class_match:
                signals.append({
                    "type": "CONSTRUCT",
                    "name": "CLASS_DEFINITION",
                    "value": class_match.group(1),
                })
            func_match = re.search(
                r"\b(?:function|func|fn|def)\s+(\w+)|\b(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[^=]+)=>",
                line,
            )
            if func_match:
                name = func_match.group(1) or func_match.group(2)
                if name:
                    signals.append({
                        "type": "CONSTRUCT",
                        "name": "FUNCTION_DEFINITION",
                        "value": name,
                    })

    for s in signals:
        db.add(
            ExtractedSignal(
                tenant_id=tenant_id,
                session_id=session_id,
                changed_file_id=changed_file_id,
                signal_type=s["type"],
                signal_name=s["name"],
                signal_value=s["value"],
                confidence=1.0,
            )
        )
