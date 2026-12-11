"""
conftest.py — Pytest fixtures with strict temp SQLite & ChromaDB isolation.

Guarantees that tests NEVER read or mutate production `backend/ai_review.db`
or `backend/chroma_db`.
"""
import atexit
import os
from pathlib import Path
import shutil
import sys
import tempfile

# Ensure `backend/` is on sys.path before any `app.*` imports
_BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

# Create session-level isolated temp directory BEFORE importing `app`
_SESSION_TMP_DIR = Path(tempfile.mkdtemp(prefix="codeshodhak_pytest_session_"))
_SESSION_DB_PATH = _SESSION_TMP_DIR / "session_test.db"
_SESSION_CHROMA_DIR = _SESSION_TMP_DIR / "session_chroma"
_SESSION_CHROMA_DIR.mkdir(parents=True, exist_ok=True)

os.environ["ENVIRONMENT"] = "test"
os.environ["ENABLE_DEV_LOGIN"] = "true"
os.environ["DATABASE_URL"] = f"sqlite:///{_SESSION_DB_PATH.as_posix()}"
os.environ["CHROMA_PERSIST_DIR"] = str(_SESSION_CHROMA_DIR)
os.environ["GOOGLE_API_KEY"] = ""
os.environ["GITHUB_TOKEN"] = ""
os.environ["GITHUB_WEBHOOK_SECRET"] = ""
os.environ["GITHUB_APP_ID"] = ""
os.environ["GITHUB_APP_PRIVATE_KEY"] = ""


def _cleanup_session_tmp() -> None:
    try:
        shutil.rmtree(_SESSION_TMP_DIR, ignore_errors=True)
    except Exception:
        pass


atexit.register(_cleanup_session_tmp)

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.agent.rag import rag_store
from app.agent.repo_memory import repo_memory_service
from app.config import settings
from app.db import session as db_session
from app.db.models import Base
from app.db.seed import seed_data
from app.main import app
import app.webhook as webhook_mod


def _reset_chroma_singletons(chroma_dir: Path) -> None:
    """Point RAGStore and RepoMemoryService at an isolated temporary directory."""
    chroma_dir.mkdir(parents=True, exist_ok=True)
    settings.CHROMA_PERSIST_DIR = str(chroma_dir)
    rag_store._client = None
    rag_store._collection = None
    repo_memory_service._client = None
    repo_memory_service._code_collection = None
    repo_memory_service._learnings_collection = None
    repo_memory_service._status_cache.clear()


@pytest.fixture()
def isolated_env(tmp_path, monkeypatch):
    """Provide an isolated per-test SQLite engine, SessionLocal, and ChromaDB directory."""
    db_file = tmp_path / "test_review.db"
    chroma_dir = tmp_path / "chroma_db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    test_engine = create_engine(
        db_url,
        connect_args={"check_same_thread": False, "timeout": 30},
        pool_pre_ping=True,
    )

    @event.listens_for(test_engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.execute("PRAGMA busy_timeout=5000;")
        finally:
            cursor.close()

    TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    monkeypatch.setattr(settings, "DATABASE_URL", db_url)
    monkeypatch.setattr(settings, "ENVIRONMENT", "test")
    monkeypatch.setattr(settings, "ENABLE_DEV_LOGIN", True)
    monkeypatch.setattr(settings, "GOOGLE_API_KEY", "")
    monkeypatch.setattr(settings, "PROVIDER_TYPE", "google")
    monkeypatch.setattr(db_session, "engine", test_engine)
    monkeypatch.setattr(db_session, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(webhook_mod, "SessionLocal", TestSessionLocal)

    _reset_chroma_singletons(chroma_dir)
    Base.metadata.create_all(bind=test_engine)

    def _override_get_db():
        db = TestSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[db_session.get_db] = _override_get_db

    try:
        yield {
            "engine": test_engine,
            "SessionLocal": TestSessionLocal,
            "db_path": db_file,
            "chroma_dir": chroma_dir,
        }
    finally:
        app.dependency_overrides.pop(db_session.get_db, None)
        rag_store._client = None
        rag_store._collection = None
        repo_memory_service._client = None
        repo_memory_service._code_collection = None
        repo_memory_service._learnings_collection = None
        test_engine.dispose()


@pytest.fixture()
def seeded_db(isolated_env):
    """Yield an isolated SQLAlchemy session populated via `seed_data`."""
    SessionCls = isolated_env["SessionLocal"]
    db = SessionCls()
    seed_data(db)
    try:
        yield db
    finally:
        db.close()


@pytest.fixture()
def client(isolated_env):
    """FastAPI TestClient backed by isolated temp DB and temp ChromaDB (with lifespan)."""
    with TestClient(app) as tc:
        yield tc
