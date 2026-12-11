"""
github_app.py — Helpers for GitHub App JWT and installation token authentication.
"""
from datetime import datetime
from pathlib import Path
import logging
import threading
import time
from typing import Dict, Optional, Tuple

from github import Auth, Github
import httpx
import jwt

from app.config import settings

logger = logging.getLogger("github_app")

# Thread-safe in-memory cache for installation tokens:
# { str(installation_id): (token, expires_at_timestamp) }
_token_cache: Dict[str, Tuple[str, float]] = {}
_token_cache_lock = threading.Lock()


def _parse_expires_at(expires_at_str: Optional[str], fallback_now: float) -> float:
    """Parse an ISO-8601 UTC timestamp string into a UNIX epoch float."""
    if not expires_at_str:
        return fallback_now + 3600
    try:
        return datetime.fromisoformat(expires_at_str.replace("Z", "+00:00")).timestamp()
    except Exception:
        return fallback_now + 3600


def get_app_jwt() -> str:
    """
    Generate a JSON Web Token (JWT) to authenticate as the GitHub App.
    Uses the private key (PEM format or path to PEM file) and APP ID.
    """
    raw_app_id = (settings.GITHUB_APP_ID or "").strip().strip('"').strip("'")
    raw_key = (settings.GITHUB_APP_PRIVATE_KEY or "").strip()

    if not raw_app_id or not raw_key:
        raise ValueError(
            "GitHub App configuration (GITHUB_APP_ID or GITHUB_APP_PRIVATE_KEY) is missing."
        )

    issuer = int(raw_app_id) if raw_app_id.isdigit() else raw_app_id

    now = int(time.time())
    payload = {
        "iat": now - 60,        # 60 seconds in the past for clock drift
        "exp": now + (9 * 60),  # Expires in 9 minutes (max allowed is 10)
        "iss": issuer,
    }

    # Support inline PEM (including escaped newlines) or path to a PEM file
    key_candidate = raw_key.strip('"').strip("'")
    key_path = Path(key_candidate)
    if "\n" not in key_candidate and "\\n" not in key_candidate and key_path.is_file():
        private_key_pem = key_path.read_text(encoding="utf-8")
    else:
        private_key_pem = key_candidate.replace("\\n", "\n")

    return jwt.encode(payload, private_key_pem, algorithm="RS256")


async def get_installation_token(installation_id: str) -> str:
    """
    Fetch (or return cached) installation access token for the given GitHub App installation.
    """
    cache_key = str(installation_id)
    now = time.time()

    with _token_cache_lock:
        if cache_key in _token_cache:
            token, expires_at = _token_cache[cache_key]
            if expires_at - now > 120:
                return token

    app_jwt = get_app_jwt()
    url = f"https://api.github.com/app/installations/{cache_key}/access_tokens"

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            url,
            headers={
                "Authorization": f"Bearer {app_jwt}",
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
            },
        )
        if resp.status_code != 201:
            logger.error(
                f"Failed to fetch installation token for {cache_key}: {resp.status_code} - {resp.text}"
            )
            raise ValueError(f"GitHub App token exchange failed: {resp.text}")

        data = resp.json()
        token = data["token"]
        expires_at_ts = _parse_expires_at(data.get("expires_at"), now)

        with _token_cache_lock:
            _token_cache[cache_key] = (token, expires_at_ts)
        return token


async def get_github_headers(installation_id: Optional[str] = None) -> dict:
    """
    Get HTTP headers for GitHub API requests.
    If installation_id is provided and App credentials are set, uses installation token.
    Otherwise, falls back to settings.GITHUB_TOKEN (PAT).
    """
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "AI-Code-Review-Agent/1.0.0",
    }

    if installation_id:
        if settings.GITHUB_APP_ID and settings.GITHUB_APP_PRIVATE_KEY:
            try:
                token = await get_installation_token(str(installation_id))
                headers["Authorization"] = f"Bearer {token}"
                return headers
            except Exception as e:
                logger.error(
                    f"Error fetching GitHub App token for installation {installation_id}: {e}"
                )
                raise
        raise ValueError(
            "GitHub App credentials (GITHUB_APP_ID/GITHUB_APP_PRIVATE_KEY) are missing."
        )

    if settings.GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {settings.GITHUB_TOKEN}"
    return headers


def get_installation_token_sync(installation_id: str) -> str:
    """
    Synchronous version of get_installation_token to support synchronous LangGraph nodes.
    """
    cache_key = str(installation_id)
    now = time.time()

    with _token_cache_lock:
        if cache_key in _token_cache:
            token, expires_at = _token_cache[cache_key]
            if expires_at - now > 120:
                return token

    app_jwt = get_app_jwt()
    url = f"https://api.github.com/app/installations/{cache_key}/access_tokens"

    with httpx.Client(timeout=15.0) as client:
        resp = client.post(
            url,
            headers={
                "Authorization": f"Bearer {app_jwt}",
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
            },
        )
        if resp.status_code != 201:
            logger.error(
                f"Failed to fetch installation token for {cache_key}: {resp.status_code} - {resp.text}"
            )
            raise ValueError(f"GitHub App token exchange failed: {resp.text}")

        data = resp.json()
        token = data["token"]
        expires_at_ts = _parse_expires_at(data.get("expires_at"), now)

        with _token_cache_lock:
            _token_cache[cache_key] = (token, expires_at_ts)
        return token


def get_gh_client_sync(
    installation_id: Optional[str] = None,
    token_override: Optional[str] = None,
) -> Github:
    """
    Return a synchronized PyGithub client initialized with the appropriate token.
    Never falls back silently to global settings.GITHUB_TOKEN when an installation fails.
    """
    if installation_id:
        inst_token = get_installation_token_sync(str(installation_id))
        return Github(auth=Auth.Token(inst_token))

    if token_override and not token_override.startswith("mock_"):
        return Github(auth=Auth.Token(token_override))

    if settings.GITHUB_TOKEN:
        return Github(auth=Auth.Token(settings.GITHUB_TOKEN))

    return Github()

