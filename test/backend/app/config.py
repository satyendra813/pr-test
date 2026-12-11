"""
config.py — Application configuration loaded from .env
"""
from pathlib import Path
from typing import Optional
from pydantic import model_validator
from pydantic_settings import BaseSettings

# Resolve backend root and .env path relative to workspace root
_BACKEND_DIR = Path(__file__).resolve().parents[1]
_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
_DEFAULT_JWT_SECRET = "super-secret-jwt-key-change-in-prod"


class Settings(BaseSettings):
    # Environment & Auth Flags
    ENVIRONMENT: str = "development"
    ENABLE_DEV_LOGIN: Optional[bool] = None

    # GitHub PAT & Webhook
    GITHUB_TOKEN: str = ""
    GITHUB_WEBHOOK_SECRET: str = ""

    # GitHub App Credentials
    GITHUB_APP_ID: str = ""
    GITHUB_APP_PRIVATE_KEY: str = ""
    GITHUB_APP_NAME: str = ""

    # GitHub OAuth SSO
    GITHUB_CLIENT_ID: str = ""
    GITHUB_CLIENT_SECRET: str = ""
    GITHUB_REDIRECT_URI: str = "http://localhost:8000/api/auth/github/callback"

    # Google Gemini
    GOOGLE_API_KEY: str = ""
    GEMINI_FLASH_MODEL: str = "gemini-2.5-flash"
    GEMINI_PRO_MODEL: str = "gemini-2.5-pro"

    # Offline / Private Cloud Provider (ollama, openai_compatible, google)
    PROVIDER_TYPE: str = "google"
    OFFLINE_MODEL_NAME: str = "llama3"
    OFFLINE_BASE_URL: str = "http://localhost:11434"

    # JWT
    JWT_SECRET: str = _DEFAULT_JWT_SECRET
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 1440  # 24 hours

    # Database
    DATABASE_URL: str = f"sqlite:///{(_BACKEND_DIR / 'ai_review.db').as_posix()}"

    # ChromaDB
    CHROMA_PERSIST_DIR: str = str(_BACKEND_DIR / "chroma_db")

    # Server
    BACKEND_PORT: int = 8000
    FRONTEND_URL: str = "http://localhost:5173"

    @model_validator(mode="after")
    def _normalize_and_validate(self) -> "Settings":
        # Normalize relative SQLite path so it is independent of process CWD
        if self.DATABASE_URL.strip() == "sqlite:///./ai_review.db":
            self.DATABASE_URL = f"sqlite:///{(_BACKEND_DIR / 'ai_review.db').as_posix()}"

        # Normalize relative ChromaDB path so it is independent of process CWD
        if self.CHROMA_PERSIST_DIR.strip() in ("./chroma_db", "chroma_db", ".\\chroma_db"):
            self.CHROMA_PERSIST_DIR = str(_BACKEND_DIR / "chroma_db")

        # Default ENABLE_DEV_LOGIN based on ENVIRONMENT when unset
        if self.ENABLE_DEV_LOGIN is None:
            self.ENABLE_DEV_LOGIN = self.ENVIRONMENT.lower() in (
                "development",
                "dev",
                "local",
                "test",
            )

        # Prevent deploying production with the default JWT secret
        if self.ENVIRONMENT.lower() == "production" and self.JWT_SECRET == _DEFAULT_JWT_SECRET:
            raise ValueError(
                "JWT_SECRET must be changed from the default placeholder in production."
            )

        return self

    model_config = {
        "env_file": str(_ENV_PATH),
        "env_file_encoding": "utf-8",
        "extra": "ignore",
    }


settings = Settings()
