"""
rag.py — ChromaDB vector store helper for Retrieval-Augmented Generation.

Lazily initializes ChromaDB on first method call (ZERO import-time disk/ONNX
side effects), uses `upsert` with tenant/repo-namespaced IDs, and reranks
retrieved standards using query intent and metadata tags.
"""
import logging
import threading
from typing import Any, List, Optional

from app.config import settings

logger = logging.getLogger("rag")

_SECURITY_SIGNALS = {
    "auth",
    "authentication",
    "authorization",
    "token",
    "secret",
    "security",
    "credential",
    "password",
    "jwt",
    "sql",
    "xss",
    "ssrf",
    "crypto",
    "subprocess",
}

# Default coding standards seeded on first access when collection is empty
DEFAULT_STANDARDS = [
    {
        "id": "pep8-naming",
        "text": "Use snake_case for function and variable names. Use PascalCase for class names. Constants should be UPPER_SNAKE_CASE. Avoid single-letter variable names except in short lambda expressions or loop counters.",
        "metadata": {"source": "PEP-8", "category": "naming", "repository_id": "global", "tenant_id": "global", "tags": "python,naming,style"},
    },
    {
        "id": "pep8-imports",
        "text": "Imports should be on separate lines. Group imports: standard library, third-party, local. Use absolute imports over relative imports. Avoid wildcard imports (from module import *).",
        "metadata": {"source": "PEP-8", "category": "imports", "repository_id": "global", "tenant_id": "global", "tags": "python,imports,style"},
    },
    {
        "id": "pep8-formatting",
        "text": "Limit lines to 100 characters for code. Use 4 spaces per indentation level. Add two blank lines before top-level definitions and one before methods.",
        "metadata": {"source": "PEP-8", "category": "formatting", "repository_id": "global", "tenant_id": "global", "tags": "python,formatting,style"},
    },
    {
        "id": "security-sql-injection",
        "text": "Never use string formatting or concatenation to build SQL queries. Always use parameterized queries or ORM methods. This prevents SQL injection attacks, one of the most critical web vulnerabilities.",
        "metadata": {"source": "OWASP", "category": "security", "repository_id": "global", "tenant_id": "global", "tags": "sql,sqlalchemy,security,database"},
    },
    {
        "id": "security-secrets",
        "text": "Never hardcode API keys, passwords, tokens, or other secrets in source code. Use environment variables or secret management services. Check that .env files are in .gitignore.",
        "metadata": {"source": "OWASP", "category": "security", "repository_id": "global", "tenant_id": "global", "tags": "security,secrets,environment"},
    },
    {
        "id": "security-input-validation",
        "text": "Always validate and sanitize user inputs. Never trust client-side data. Use allowlists over denylists for input validation. Encode output to prevent XSS attacks.",
        "metadata": {"source": "OWASP", "category": "security", "repository_id": "global", "tenant_id": "global", "tags": "security,xss,validation,api"},
    },
    {
        "id": "security-auth",
        "text": "Use strong authentication mechanisms. Implement proper session management. Hash passwords with bcrypt or argon2, never with MD5 or SHA-1. Implement rate limiting for login endpoints.",
        "metadata": {"source": "OWASP", "category": "security", "repository_id": "global", "tenant_id": "global", "tags": "security,auth,authentication,jwt"},
    },
    {
        "id": "best-practice-error-handling",
        "text": "Handle exceptions explicitly. Never use bare except clauses. Log exceptions with stack traces. Return meaningful error messages to users. Use custom exception classes for domain errors.",
        "metadata": {"source": "best-practices", "category": "error-handling", "repository_id": "global", "tenant_id": "global", "tags": "python,error_handling,try_block,best_practice"},
    },
    {
        "id": "best-practice-testing",
        "text": "Write unit tests for all business logic. Aim for at least 80% code coverage. Use descriptive test names. Follow the Arrange-Act-Assert pattern. Mock external dependencies.",
        "metadata": {"source": "best-practices", "category": "testing", "repository_id": "global", "tenant_id": "global", "tags": "testing,pytest,unittest"},
    },
    {
        "id": "best-practice-documentation",
        "text": "Document all public functions and classes with docstrings. Include parameter types, return types, and brief descriptions. Keep comments meaningful and updated — avoid obvious comments.",
        "metadata": {"source": "best-practices", "category": "documentation", "repository_id": "global", "tenant_id": "global", "tags": "documentation,docstring"},
    },
    {
        "id": "performance-db",
        "text": "Avoid N+1 query problems by using eager loading or batch queries. Use database indexes for frequently queried columns. Paginate large result sets.",
        "metadata": {"source": "best-practices", "category": "performance", "repository_id": "global", "tenant_id": "global", "tags": "performance,sql,sqlalchemy,database"},
    },
    {
        "id": "js-react-best-practices",
        "text": "Use functional components with hooks instead of class components. Avoid mutating state directly. Use useCallback and useMemo for expensive computations. Always include key prop in lists.",
        "metadata": {"source": "react-guidelines", "category": "frontend", "repository_id": "global", "tenant_id": "global", "tags": "react,javascript,typescript,frontend"},
    },
    {
        "id": "typescript-safety",
        "text": "Prefer 'const' over 'let'. Avoid 'any' type — use proper type definitions. Use strict null checks. Leverage union types and type guards for runtime safety.",
        "metadata": {"source": "typescript-guidelines", "category": "frontend", "repository_id": "global", "tenant_id": "global", "tags": "typescript,frontend,style"},
    },
    {
        "id": "security-env-secrets",
        "text": "Treat environment variables and secret managers as the primary source of credentials. Never log tokens, authorization headers, or secrets, and avoid falling back to hardcoded defaults for production-sensitive values.",
        "metadata": {"source": "security-guidelines", "category": "security", "repository_id": "global", "tenant_id": "global", "tags": "security,environment,secrets,auth"},
    },
    {
        "id": "api-auth-header-safety",
        "text": "When calling downstream APIs, preserve least-privilege auth semantics. Validate scopes, avoid forwarding raw credentials, and prefer short-lived tokens or signed requests over static secrets.",
        "metadata": {"source": "api-guidelines", "category": "security", "repository_id": "global", "tenant_id": "global", "tags": "security,api,http,http_client,auth"},
    },
]


class RAGStore:
    """Lazily-initialized ChromaDB collection for coding standards retrieval."""

    def __init__(self):
        self._client = None
        self._collection = None
        self._init_lock = threading.Lock()

    def _ensure_initialized(self):
        if self._collection is not None:
            return
        with self._init_lock:
            if self._collection is not None:
                return
            import chromadb
            from chromadb.config import Settings as ChromaSettings

            self._client = chromadb.PersistentClient(
                path=settings.CHROMA_PERSIST_DIR,
                settings=ChromaSettings(anonymized_telemetry=False),
            )
            self._collection = self._client.get_or_create_collection(
                name="coding_standards",
                metadata={"hnsw:space": "cosine"},
            )
            self._seed_if_empty()

    @staticmethod
    def _namespaced_id(
        standard_id: str,
        tenant_id: Optional[Any] = None,
        repo_id: Optional[Any] = None,
    ) -> str:
        t_part = str(tenant_id) if tenant_id is not None and str(tenant_id) != "" else "global"
        r_part = str(repo_id) if repo_id is not None and str(repo_id) != "" else "global"
        return f"{t_part}:{r_part}:{standard_id}"

    def _seed_if_empty(self):
        """Seed or update default global standards cleanly using upsert."""
        try:
            count = self._collection.count()
            need_seed = count == 0
            if not need_seed:
                first = self._collection.peek(limit=1)
                if first and first.get("metadatas"):
                    meta0 = first["metadatas"][0] or {}
                    if "tenant_id" not in meta0 or "tags" not in meta0:
                        need_seed = True
            if need_seed:
                logger.info("Seeding ChromaDB with default coding standards...")
                self._collection.upsert(
                    ids=[self._namespaced_id(s["id"]) for s in DEFAULT_STANDARDS],
                    documents=[s["text"] for s in DEFAULT_STANDARDS],
                    metadatas=[s["metadata"] for s in DEFAULT_STANDARDS],
                )
                logger.info("Seeded %d global standards.", len(DEFAULT_STANDARDS))
        except Exception as e:
            logger.error("Error seeding ChromaDB: %s", e)

    def _rerank_results(
        self,
        documents: List[str],
        metadatas: List[dict],
        query_text: str,
        tags: Optional[list] = None,
    ) -> List[tuple[str, dict]]:
        """Boost standards that match supplied tags and query intent."""
        lowered_query = (query_text or "").lower()
        tag_set = {str(tag).lower() for tag in (tags or []) if tag}

        has_security_signal = bool(tag_set & _SECURITY_SIGNALS) or any(
            kw in lowered_query for kw in _SECURITY_SIGNALS
        )

        ranked: List[tuple[int, int, str, dict]] = []
        for idx, (doc, meta) in enumerate(zip(documents, metadatas)):
            text = (doc or "").lower()
            metadata = dict(meta or {})
            meta_tags = {
                t.strip().lower()
                for t in str(metadata.get("tags", "")).split(",")
                if t.strip()
            }
            category = str(metadata.get("category", "")).lower()
            source = str(metadata.get("source", "")).lower()
            score = 0

            if tag_set:
                # Direct metadata tag overlap gets strongest boost
                overlap = tag_set & meta_tags
                score += len(overlap) * 3
                for tag in tag_set:
                    if tag in text:
                        score += 1
                    if tag in category:
                        score += 2
                    if tag in source:
                        score += 1

            # Only boost security standards when the query/tags carry security signals
            if has_security_signal:
                if "security" in category or "security" in meta_tags:
                    score += 2
                if any(kw in text for kw in ("secret", "token", "authorization", "injection")):
                    score += 1

            # Preserve original vector similarity order on ties via -idx
            ranked.append((score, -idx, doc, metadata))

        ranked.sort(key=lambda item: (item[0], item[1]), reverse=True)
        return [(doc, metadata) for _, _, doc, metadata in ranked]

    def query(
        self,
        text: str,
        n_results: int = 5,
        tenant_id: Optional[Any] = None,
        repo_id: Optional[Any] = None,
        tags: Optional[list] = None,
    ) -> List[dict]:
        """Query the vector store for relevant coding standards, filtered by tenant and repo."""
        try:
            self._ensure_initialized()
        except Exception as exc:
            logger.warning("RAGStore initialization failed; returning empty standards: %s", exc)
            return []

        where_conditions = []
        if tenant_id is not None and str(tenant_id) != "":
            where_conditions.append({
                "$or": [{"tenant_id": "global"}, {"tenant_id": str(tenant_id)}]
            })
        else:
            where_conditions.append({"tenant_id": "global"})

        if repo_id is not None and str(repo_id) != "":
            where_conditions.append({
                "$or": [{"repository_id": "global"}, {"repository_id": str(repo_id)}]
            })
        else:
            where_conditions.append({"repository_id": "global"})

        where_clause = (
            {"$and": where_conditions} if len(where_conditions) > 1 else where_conditions[0]
        )

        query_text = text or ""
        if tags:
            try:
                tag_str = ", ".join(str(t) for t in tags if t)
                if tag_str:
                    query_text = f"TAGS: {tag_str}\n\n{query_text}"
            except Exception:
                pass

        try:
            total = self._collection.count()
            if total == 0:
                return []
            fetch_n = min(total, max(n_results * 3, n_results))
            results = self._collection.query(
                query_texts=[query_text],
                n_results=fetch_n,
                where=where_clause,
            )
        except Exception as exc:
            logger.warning("RAGStore query failed: %s", exc)
            return []

        standards: List[dict] = []
        if results and results.get("documents") and len(results["documents"]) > 0:
            ranked_pairs = self._rerank_results(
                documents=list(results["documents"][0]),
                metadatas=list(results["metadatas"][0]),
                query_text=query_text,
                tags=tags,
            )
            for doc, meta in ranked_pairs[:n_results]:
                standards.append({
                    "text": doc,
                    "source": meta.get("source", ""),
                    "category": meta.get("category", ""),
                })
        return standards

    def add_standard(
        self,
        standard_id: str,
        text: str,
        source: str = "custom",
        category: str = "custom",
        tenant_id: Optional[Any] = None,
        repo_id: Optional[Any] = None,
        tags: Optional[list] = None,
    ):
        """Upsert a coding standard into ChromaDB with tenant/repo-namespaced ID."""
        self._ensure_initialized()
        namespaced_id = self._namespaced_id(standard_id, tenant_id=tenant_id, repo_id=repo_id)
        metadata = {
            "source": source,
            "category": category,
            "tenant_id": str(tenant_id) if tenant_id is not None and str(tenant_id) != "" else "global",
            "repository_id": str(repo_id) if repo_id is not None and str(repo_id) != "" else "global",
            "tags": ",".join(str(t) for t in tags) if tags else "",
        }
        self._collection.upsert(
            ids=[namespaced_id],
            documents=[text],
            metadatas=[metadata],
        )


# Lazy singleton instance — zero import-time disk/ONNX side effects
rag_store = RAGStore()
