"""
main.py — FastAPI application entrypoint.

Initializes the database, registers routers, and configures CORS
to allow the React frontend to communicate with the backend.
"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.db.session import init_db
from app.auth import router as auth_router
from app.webhook import router as webhook_router
from app.routes.dashboard import router as dashboard_router
from app.routes.github import router as github_router

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s │ %(name)-18s │ %(levelname)-7s │ %(message)s",
    datefmt="%H:%M:%S",
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize resources on startup and clean up on shutdown."""
    logging.info(
        "Starting AI Code Review Agent (env=%s, provider=%s)...",
        settings.ENVIRONMENT,
        settings.PROVIDER_TYPE,
    )
    init_db()
    logging.info("Database initialized")

    # Seed mock data if database is empty
    from app.db.session import SessionLocal
    from app.db.seed import seed_data
    db = SessionLocal()
    try:
        seed_data(db)
    except Exception as e:
        logging.error(f"Failed to seed database: {e}")
    finally:
        db.close()

    yield
    logging.info("Shutting down AI Code Review Agent")


app = FastAPI(
    title="AI Code Review Agent",
    description="AI-powered automated code review with LangGraph, Gemini, and RAG",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS — allow the React frontend
_cors_origins = list(dict.fromkeys([
    settings.FRONTEND_URL,
    "http://localhost:5173",
    "http://localhost:3000",
]))
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(auth_router)
app.include_router(webhook_router)
app.include_router(dashboard_router)
app.include_router(github_router)


@app.get("/")
async def root():
    return {
        "name": "AI Code Review Agent",
        "version": "1.0.0",
        "status": "running",
        "docs": "/docs",
    }


@app.get("/health")
async def health():
    return {"status": "healthy"}
