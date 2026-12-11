"""
ast_profiler.py — Contextual AST & Path Profiling Engine.
Extracts programming languages, framework references, construct types, and high-risk flags
from PR changes without false-positiving on build configs or UI terminology.
"""
import logging
from pathlib import Path
import re
from typing import Any, Dict, List

logger = logging.getLogger("analysis.ast_profiler")

# Supported languages by file extension
_EXTENSION_LANGUAGES = {
    "py": "python",
    "pyw": "python",
    "js": "javascript",
    "jsx": "javascript",
    "mjs": "javascript",
    "cjs": "javascript",
    "ts": "typescript",
    "tsx": "typescript",
    "go": "go",
    "java": "java",
    "rs": "rust",
    "rb": "ruby",
    "php": "php",
    "cs": "csharp",
    "kt": "kotlin",
    "kts": "kotlin",
    "swift": "swift",
    "sql": "sql",
    "json": "config",
    "yaml": "config",
    "yml": "config",
    "toml": "config",
    "env": "config",
}

# Non-sensitive build/tooling config files that must NOT trigger high-risk flags
_SAFE_CONFIG_BASENAMES = {
    "vite.config.js",
    "vite.config.ts",
    "tsconfig.json",
    "tsconfig.app.json",
    "tsconfig.node.json",
    "jsconfig.json",
    "tailwind.config.js",
    "tailwind.config.ts",
    "postcss.config.js",
    "postcss.config.cjs",
    "eslint.config.js",
    "eslint.config.mjs",
    ".eslintrc.json",
    ".eslintrc.js",
    "prettier.config.js",
    ".prettierrc",
    "package.json",
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "vitest.config.ts",
    "jest.config.js",
    "jest.config.ts",
    "next.config.js",
    "next.config.mjs",
    "babel.config.js",
    "webpack.config.js",
    "pyproject.toml",
    "setup.cfg",
    "pytest.ini",
}

# High-risk directory/file path segments
_HIGH_RISK_PATH_PATTERNS = (
    r"(^|/)(auth|authentication|authorization|oauth|login|jwt|rbac|permissions?)(/|_|\.|$)",
    r"(^|/)(security|crypto|encryption|secrets?|vault|kms)(/|_|\.|$)",
    r"(^|/)(payment|payments|billing|checkout|stripe|webhook)(/|_|\.|$)",
    r"(^|/)(db|database|migrations?|models|repositories)(/|$)",
)

# High-precision construct patterns (aligned tags: AUTH, DATABASE, API, CRYPTO, CONFIG)
CONSTRUCT_PATTERNS = {
    "AUTH": [
        r"(?i)\b(jwt|bcrypt|argon2|oauth2?|rbac|get_current_user|verify_token|create_access_token|check_password|authenticate)\b",
        r"@\w*login_required",
        r"(?i)depends\s*\(\s*\w*get_current_user\w*\)",
        r"(?i)\bauthorization\s*[:=]",
    ],
    "DATABASE": [
        r"(?i)\bSELECT\s+.+\s+FROM\b",
        r"(?i)\bINSERT\s+INTO\b",
        r"(?i)\bUPDATE\s+[`\"'\w\.]+\s+SET\b",
        r"(?i)\bDELETE\s+FROM\b",
        r"(?i)\b(db\.query|db\.add|db\.commit|db\.rollback|db\.execute|cursor\.execute|create_engine|sessionmaker)\b",
        r"(?i)\b(from\s+sqlalchemy|import\s+sqlalchemy|prisma\.|mongoose\.|sequelize\.)\b",
    ],
    "API": [
        r"(?i)\b(fastapi|apirouter|express\(\)|axios\.|fetch\(|httpx\.|requests\.(get|post|put|delete|patch))\b",
        r"(?i)\b(app|router)\.(get|post|put|delete|patch)\s*\(",
    ],
    "CRYPTO": [
        r"(?i)\b(hashlib|hmac|cryptography|fernet|cipher|aes|rsa|private_key|public_key|md5|sha1|sha256|pbkdf2)\b",
    ],
    "CONFIG": [
        r"(?i)\b(process\.env|os\.environ|os\.getenv|load_dotenv|settings\.\w+)\b",
    ],
}


def _is_high_risk_path(filename: str) -> bool:
    norm = (filename or "").replace("\\", "/").lower()
    basename = Path(norm).name
    if basename in _SAFE_CONFIG_BASENAMES:
        return False
    return any(re.search(pat, norm) for pat in _HIGH_RISK_PATH_PATTERNS)


def profile_diff_files(diff_files: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Analyze modified files and diff patches to profile the PR.

    Returns extracted languages, imports, constructs, high_risk_files, and is_high_risk.
    """
    languages = set()
    imports = set()
    constructs = set()
    high_risk_files: List[str] = []

    for f in diff_files or []:
        filename = f.get("filename", "")
        patch = f.get("patch", "")
        if not filename:
            continue

        ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
        if ext in _EXTENSION_LANGUAGES:
            languages.add(_EXTENSION_LANGUAGES[ext])

        if _is_high_risk_path(filename):
            high_risk_files.append(filename)

        if not patch:
            continue

        for line in patch.splitlines():
            if not line.startswith("+") or line.startswith("+++"):
                continue
            code_line = line[1:].strip()
            if not code_line:
                continue

            py_import_match = re.search(r"^\s*(?:import|from)\s+(\w+)", code_line)
            js_import_match = re.search(r"""^\s*import\s+.*\s+from\s+['"]([^'"]+)['"]""", code_line)
            js_require_match = re.search(r"""require\s*\(\s*['"]([^'"]+)['"]\s*\)""", code_line)

            if py_import_match:
                imports.add(py_import_match.group(1))
            if js_import_match:
                imports.add(js_import_match.group(1).split("/")[-1])
            if js_require_match:
                imports.add(js_require_match.group(1).split("/")[-1])

            for construct, patterns in CONSTRUCT_PATTERNS.items():
                for pat in patterns:
                    if re.search(pat, code_line):
                        constructs.add(construct)
                        break

    is_high_risk = len(high_risk_files) > 0 or any(
        c in constructs for c in ("AUTH", "CRYPTO", "DATABASE")
    )

    profile = {
        "languages": sorted(languages),
        "imports": sorted(imports),
        "constructs": sorted(constructs),
        "high_risk_files": high_risk_files,
        "is_high_risk": is_high_risk,
    }

    logger.info(
        "Contextual profile computed: Languages=%s, Constructs=%s, High Risk=%s",
        profile["languages"],
        profile["constructs"],
        profile["is_high_risk"],
    )
    return profile
