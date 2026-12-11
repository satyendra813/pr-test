"""
repo_memory.py — Codebase-wide Semantic Memory & Review Learnings store (ChromaDB).

Lazily initializes ChromaDB on first method call (zero import-time disk/ONNX side effects).
Maintains two strictly tenant+repo-scoped collections:
  - `repo_code_memory`: AST-chunked source files from indexed repositories
  - `review_learnings`: Developer false-positive feedback and repo-specific review learnings
"""
from datetime import datetime, timezone
import hashlib
import logging
from pathlib import Path
import threading
from typing import Any, Dict, List, Optional

from app.agent.ast_parser import chunk_code_for_memory, get_language_from_filename
from app.config import settings

logger = logging.getLogger("agent.repo_memory")

_IGNORED_DIR_SEGMENTS = {
    "node_modules",
    ".venv",
    "venv",
    "__pycache__",
    ".git",
    "dist",
    "build",
    ".next",
    ".nuxt",
    "coverage",
    ".pytest_cache",
    "chroma_db",
    "vendor",
    "target",
}

_IGNORED_FILENAMES = {
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "poetry.lock",
    "cargo.lock",
    "go.sum",
    "composer.lock",
    "gemfile.lock",
}

_INDEXABLE_EXTENSIONS = {
    ".py", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs",
    ".go", ".java", ".rs", ".rb", ".php", ".cs", ".kt", ".swift",
    ".sql", ".yaml", ".yml", ".toml", ".md",
}

_MAX_FILE_BYTES = 100 * 1024  # 100 KB
_MAX_FILES_PER_REPO = 120


def _should_index_path(path_str: str, size_bytes: Optional[int] = None) -> bool:
    if not path_str:
        return False
    norm = path_str.replace("\\", "/").lstrip("/")
    parts = norm.split("/")
    if any(seg in _IGNORED_DIR_SEGMENTS for seg in parts[:-1]):
        return False
    basename = parts[-1].lower()
    if basename in _IGNORED_FILENAMES:
        return False
    if basename.endswith((".min.js", ".min.css", ".map", ".lock", ".pyc", ".db", ".sqlite")):
        return False
    ext = Path(basename).suffix.lower()
    if ext not in _INDEXABLE_EXTENSIONS:
        return False
    if size_bytes is not None and size_bytes > _MAX_FILE_BYTES:
        return False
    return True


def _scope_val(val: Optional[Any]) -> str:
    return str(val) if val is not None and str(val) != "" else "global"


class RepoMemoryService:
    """Lazy ChromaDB-backed repository code memory and review learnings service."""

    def __init__(self):
        self._client = None
        self._code_collection = None
        self._learnings_collection = None
        self._init_lock = threading.Lock()
        # Lightweight in-memory status cache: {(tenant_scope, repo_scope): status_dict}
        self._status_cache: Dict[tuple[str, str], Dict[str, Any]] = {}

    def _ensure_initialized(self):
        if self._code_collection is not None and self._learnings_collection is not None:
            return
        with self._init_lock:
            if self._code_collection is not None and self._learnings_collection is not None:
                return
            import chromadb
            from chromadb.config import Settings as ChromaSettings

            self._client = chromadb.PersistentClient(
                path=settings.CHROMA_PERSIST_DIR,
                settings=ChromaSettings(anonymized_telemetry=False),
            )
            self._code_collection = self._client.get_or_create_collection(
                name="repo_code_memory",
                metadata={"hnsw:space": "cosine"},
            )
            self._learnings_collection = self._client.get_or_create_collection(
                name="review_learnings",
                metadata={"hnsw:space": "cosine"},
            )

    @staticmethod
    def _build_scope_where(repo_id: int, tenant_id: Optional[int] = None) -> Dict[str, Any]:
        r_scope = _scope_val(repo_id)
        if tenant_id is not None and str(tenant_id) != "":
            return {
                "$and": [
                    {"repo_id": r_scope},
                    {"tenant_id": _scope_val(tenant_id)},
                ]
            }
        return {"repo_id": r_scope}

    def index_repository(
        self,
        repo_id: int,
        repo_full_name: str,
        tenant_id: Optional[int] = None,
        installation_id: Optional[str] = None,
        token: Optional[str] = None,
        branch: Optional[str] = None,
        fallback_diffs: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """Fetch repository source files from GitHub, chunk via AST, and upsert into ChromaDB.

        Falls back cleanly to `fallback_diffs` when GitHub is unreachable in dev/mock mode.
        """
        self._ensure_initialized()
        t_scope = _scope_val(tenant_id)
        r_scope = _scope_val(repo_id)
        now_iso = datetime.now(timezone.utc).isoformat()

        ids: List[str] = []
        documents: List[str] = []
        metadatas: List[Dict[str, Any]] = []
        files_indexed = 0
        source_mode = "github"

        def _add_file_chunks(file_path: str, content: str):
            nonlocal files_indexed
            chunks = chunk_code_for_memory(file_path, content)
            if not chunks:
                return
            files_indexed += 1
            for idx, ch in enumerate(chunks):
                chunk_key = hashlib.sha1(
                    f"{t_scope}:{r_scope}:{file_path}:{ch['symbol']}:{idx}".encode("utf-8")
                ).hexdigest()[:20]
                doc_id = f"code:{t_scope}:{r_scope}:{chunk_key}"
                doc_text = (
                    f"File: {file_path}\n"
                    f"Symbol: {ch['symbol']} ({ch['kind']}, L{ch['start_line']}-L{ch['end_line']})\n"
                    f"{ch['text']}"
                )
                ids.append(doc_id)
                documents.append(doc_text)
                metadatas.append({
                    "tenant_id": t_scope,
                    "repo_id": r_scope,
                    "repo_full_name": repo_full_name,
                    "file_path": file_path,
                    "symbol": str(ch["symbol"]),
                    "language": str(ch.get("language") or get_language_from_filename(file_path)),
                    "start_line": int(ch.get("start_line") or 1),
                    "end_line": int(ch.get("end_line") or 1),
                    "indexed_at": now_iso,
                })

        gh_error: Optional[str] = None
        try:
            from app.utils.github_app import get_gh_client_sync

            gh_client = get_gh_client_sync(
                installation_id=installation_id,
                token_override=token,
            )
            repo = gh_client.get_repo(repo_full_name)
            target_branch = branch or getattr(repo, "default_branch", None) or "main"
            tree = repo.get_git_tree(target_branch, recursive=True)

            candidate_blobs = [
                item for item in (tree.tree or [])
                if getattr(item, "type", "") == "blob"
                and _should_index_path(getattr(item, "path", ""), getattr(item, "size", None))
            ][:_MAX_FILES_PER_REPO]

            for blob in candidate_blobs:
                try:
                    content_file = repo.get_contents(blob.path, ref=target_branch)
                    if isinstance(content_file, list):
                        continue
                    raw_bytes = content_file.decoded_content
                    if len(raw_bytes) > _MAX_FILE_BYTES:
                        continue
                    text = raw_bytes.decode("utf-8", errors="ignore")
                    _add_file_chunks(blob.path, text)
                except Exception as file_err:
                    logger.debug("Skipping file %s during repo indexing: %r", blob.path, file_err)
                    continue
        except Exception as exc:
            try:
                gh_error = str(exc)
            except Exception:
                data = getattr(exc, "data", None)
                if isinstance(data, (bytes, bytearray)):
                    data = data.decode("utf-8", errors="replace")
                gh_error = f"GitHub API error (status={getattr(exc, 'status', None)}): {data or repr(exc)}"
            logger.warning(
                "GitHub indexing unavailable for %s (repo_id=%s): %s",
                repo_full_name,
                repo_id,
                gh_error,
            )

        # Fallback to PR diff patches if GitHub tree fetch failed or returned nothing
        if not ids and fallback_diffs:
            source_mode = "fallback_diffs"
            for df in fallback_diffs:
                fname = df.get("filename") or ""
                content = df.get("head_content") or df.get("patch") or ""
                if fname and content and _should_index_path(fname, len(content.encode("utf-8", errors="ignore"))):
                    _add_file_chunks(fname, content)

        if ids:
            # Upsert in batches to stay well within Chroma limits
            batch_size = 64
            for i in range(0, len(ids), batch_size):
                self._code_collection.upsert(
                    ids=ids[i : i + batch_size],
                    documents=documents[i : i + batch_size],
                    metadatas=metadatas[i : i + batch_size],
                )

        chunks_count = len(ids)
        if chunks_count > 0:
            msg = f"Indexed {files_indexed} file(s) ({chunks_count} chunks) via {source_mode}."
        elif gh_error:
            msg = f"Repository unreachable ({gh_error}); 0 chunks indexed."
        else:
            msg = "No indexable source files found."

        result = {
            "status": "indexed",
            "repo_id": repo_id,
            "files_indexed": files_indexed,
            "chunks_count": chunks_count,
            "last_indexed_at": now_iso,
            "message": msg,
        }
        self._status_cache[(t_scope, r_scope)] = {
            "indexed": chunks_count > 0,
            "chunks_count": chunks_count,
            "files_indexed": files_indexed,
            "last_indexed_at": now_iso,
            "status": "indexed" if chunks_count > 0 else "empty",
        }
        return result

    def query_repo_context(
        self,
        query: str,
        repo_id: int,
        tenant_id: Optional[int] = None,
        n_results: int = 4,
    ) -> List[Dict[str, Any]]:
        """Retrieve relevant codebase chunks for a repository."""
        if not query or repo_id is None:
            return []
        try:
            self._ensure_initialized()
            total = self._code_collection.count()
            if total == 0:
                return []
            where_clause = self._build_scope_where(repo_id=repo_id, tenant_id=tenant_id)
            results = self._code_collection.query(
                query_texts=[query],
                n_results=min(n_results, total),
                where=where_clause,
            )
            chunks: List[Dict[str, Any]] = []
            docs = (results or {}).get("documents") or []
            metas = (results or {}).get("metadatas") or []
            if docs and docs[0]:
                for doc, meta in zip(docs[0], metas[0] if metas else [{}] * len(docs[0])):
                    meta = meta or {}
                    chunks.append({
                        "file_path": meta.get("file_path", ""),
                        "symbol": meta.get("symbol", ""),
                        "language": meta.get("language", ""),
                        "text": doc,
                    })
            return chunks
        except Exception as exc:
            logger.debug("query_repo_context failed for repo_id=%s: %s", repo_id, exc)
            return []

    def add_learning(
        self,
        repo_id: int,
        tenant_id: Optional[int],
        rule_id: str,
        file_path: str,
        reason: str,
    ) -> None:
        """Persist a developer false-positive or repo-specific learning."""
        if repo_id is None:
            return
        try:
            self._ensure_initialized()
            t_scope = _scope_val(tenant_id)
            r_scope = _scope_val(repo_id)
            key = hashlib.sha1(
                f"{t_scope}:{r_scope}:{rule_id}:{file_path}:{reason}".encode("utf-8")
            ).hexdigest()[:20]
            doc_id = f"learning:{t_scope}:{r_scope}:{key}"
            doc_text = (
                f"Rule: {rule_id}\n"
                f"File: {file_path}\n"
                f"Developer Feedback / Reason: {reason}"
            )
            self._learnings_collection.upsert(
                ids=[doc_id],
                documents=[doc_text],
                metadatas=[{
                    "tenant_id": t_scope,
                    "repo_id": r_scope,
                    "rule_id": str(rule_id or ""),
                    "file_path": str(file_path or ""),
                    "reason": str(reason or ""),
                    "created_at": datetime.now(timezone.utc).isoformat(),
                }],
            )
        except Exception as exc:
            logger.warning("Failed to add learning for repo_id=%s: %s", repo_id, exc)

    def query_learnings(
        self,
        query: str,
        repo_id: int,
        tenant_id: Optional[int],
        n_results: int = 5,
    ) -> List[Dict[str, Any]]:
        """Retrieve past developer learnings / false-positive rejections for a repository."""
        if not query or repo_id is None:
            return []
        try:
            self._ensure_initialized()
            total = self._learnings_collection.count()
            if total == 0:
                return []
            where_clause = self._build_scope_where(repo_id=repo_id, tenant_id=tenant_id)
            results = self._learnings_collection.query(
                query_texts=[query],
                n_results=min(n_results, total),
                where=where_clause,
            )
            learnings: List[Dict[str, Any]] = []
            docs = (results or {}).get("documents") or []
            metas = (results or {}).get("metadatas") or []
            if docs and docs[0]:
                for doc, meta in zip(docs[0], metas[0] if metas else [{}] * len(docs[0])):
                    meta = meta or {}
                    learnings.append({
                        "rule_id": meta.get("rule_id", ""),
                        "file_path": meta.get("file_path", ""),
                        "reason": meta.get("reason", ""),
                        "text": doc,
                    })
            return learnings
        except Exception as exc:
            logger.debug("query_learnings failed for repo_id=%s: %s", repo_id, exc)
            return []

    def get_memory_status(
        self,
        repo_id: int,
        tenant_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Return indexing status and statistics for a repository."""
        t_scope = _scope_val(tenant_id)
        r_scope = _scope_val(repo_id)
        try:
            self._ensure_initialized()
            where_clause = self._build_scope_where(repo_id=repo_id, tenant_id=tenant_id)
            got = self._code_collection.get(where=where_clause, include=["metadatas"])
            metas = (got or {}).get("metadatas") or []
            chunks_count = len(metas)
            unique_files = {m.get("file_path") for m in metas if isinstance(m, dict) and m.get("file_path")}
            timestamps = [m.get("indexed_at") for m in metas if isinstance(m, dict) and m.get("indexed_at")]
            last_indexed_at = max(timestamps) if timestamps else None
            return {
                "indexed": chunks_count > 0,
                "chunks_count": chunks_count,
                "files_indexed": len(unique_files),
                "last_indexed_at": last_indexed_at,
                "status": "indexed" if chunks_count > 0 else "not_indexed",
            }
        except Exception as exc:
            logger.warning("get_memory_status failed for repo_id=%s: %s", repo_id, exc)
            cached = self._status_cache.get((t_scope, r_scope))
            if cached:
                return dict(cached)
            return {
                "indexed": False,
                "chunks_count": 0,
                "files_indexed": 0,
                "last_indexed_at": None,
                "status": "not_indexed",
            }


# Lazy singleton instance — zero import-time disk/ONNX side effects
repo_memory_service = RepoMemoryService()
