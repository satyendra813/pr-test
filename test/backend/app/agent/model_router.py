"""
model_router.py — Intelligent Cost Routing Engine.
Routes PR code changes based on path risk and construct severity to optimal model configurations.
"""
import logging
from typing import Any, List, Optional

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_google_genai import ChatGoogleGenerativeAI

from app.config import settings

logger = logging.getLogger("agent.model_router")

# Model identifiers driven by Settings (replaces retired gemini-1.5-pro)
MODEL_PRO = settings.GEMINI_PRO_MODEL
MODEL_FLASH = settings.GEMINI_FLASH_MODEL

_HIGH_RISK_PATH_KEYWORDS = (
    "auth",
    "security",
    "payment",
    "billing",
    "crypto",
    "encryption",
    "migrations",
    "permission",
    "rbac",
    "oauth",
    "session",
    "db/",
    "/db/",
    "database",
)

_HIGH_RISK_DIFF_KEYWORDS = (
    "secret",
    "password",
    "authorization",
    "jwt",
    "sql",
    "exec(",
    "eval(",
    "subprocess",
    "api_key",
    "apikey",
    "private_key",
    "os.system",
    "dangerouslysetinnerhtml",
)


def get_model_name(llm_obj: Any, default: Optional[str] = None) -> str:
    """Extract the configured model identifier from a LangChain chat model."""
    fallback = default or settings.GEMINI_FLASH_MODEL
    if llm_obj is None:
        return fallback
    name = getattr(llm_obj, "model", None) or getattr(llm_obj, "model_name", None)
    if not name:
        return fallback
    name_str = str(name)
    # ChatGoogleGenerativeAI sometimes prefixes "models/"
    if name_str.startswith("models/"):
        name_str = name_str[len("models/"):]
    return name_str


def select_model_name(
    is_high_risk: bool = False,
    file_paths: Optional[List[str]] = None,
    diff_text: Optional[str] = None,
) -> str:
    """Determine the optimal model name without instantiating a network client."""
    provider = (settings.PROVIDER_TYPE or "google").lower()
    if provider in ("ollama", "openai_compatible"):
        return settings.OFFLINE_MODEL_NAME

    risk_signals: List[str] = []
    if file_paths:
        for path in file_paths:
            path_lower = (path or "").replace("\\", "/").lower()
            if any(kw in path_lower for kw in _HIGH_RISK_PATH_KEYWORDS):
                risk_signals.append(path_lower)
                break

    if diff_text:
        lowered_diff = diff_text.lower()
        if any(kw in lowered_diff for kw in _HIGH_RISK_DIFF_KEYWORDS):
            risk_signals.append("diff-content")

    high_risk_flag = bool(is_high_risk or risk_signals)
    return settings.GEMINI_PRO_MODEL if high_risk_flag else settings.GEMINI_FLASH_MODEL


def build_llm_for_provider(
    provider_type: str,
    model_name: str,
    temperature: float = 0.1,
    max_output_tokens: int = 8192,
) -> BaseChatModel:
    """Instantiate a chat model for the specified provider with guarded optional imports."""
    provider = (provider_type or "google").lower()

    if provider == "ollama":
        logger.info("Ollama local provider selected. Using model: %s", model_name)
        try:
            from langchain_ollama import ChatOllama  # type: ignore
        except ImportError:
            try:
                from langchain_community.chat_models import ChatOllama  # type: ignore
            except ImportError as exc:
                raise RuntimeError(
                    "Ollama provider requested but neither langchain_ollama nor "
                    "langchain_community is installed."
                ) from exc
        return ChatOllama(
            model=model_name,
            base_url=settings.OFFLINE_BASE_URL,
            temperature=temperature,
        )

    if provider == "openai_compatible":
        logger.info(
            "OpenAI-compatible local provider selected at base: %s (model: %s)",
            settings.OFFLINE_BASE_URL,
            model_name,
        )
        try:
            from langchain_openai import ChatOpenAI  # type: ignore
            return ChatOpenAI(
                api_key="none",
                base_url=settings.OFFLINE_BASE_URL,
                model=model_name,
                temperature=temperature,
                max_tokens=max_output_tokens,
            )
        except ImportError:
            try:
                from langchain_community.chat_models import ChatOpenAI  # type: ignore
                return ChatOpenAI(
                    openai_api_key="none",
                    openai_api_base=settings.OFFLINE_BASE_URL,
                    model_name=model_name,
                    temperature=temperature,
                )
            except ImportError as exc:
                raise RuntimeError(
                    "OpenAI-compatible provider requested but neither langchain_openai nor "
                    "langchain_community is installed."
                ) from exc

    return ChatGoogleGenerativeAI(
        model=model_name,
        google_api_key=settings.GOOGLE_API_KEY,
        temperature=temperature,
        max_output_tokens=max_output_tokens,
    )


def get_optimal_llm(
    is_high_risk: bool = False,
    file_paths: Optional[List[str]] = None,
    diff_text: Optional[str] = None,
    temperature: float = 0.1,
    max_output_tokens: int = 8192,
) -> BaseChatModel:
    """Return a configured LLM instance based on PR risk signals and provider config.

    Backward-compatible return value: returns a `BaseChatModel` instance whose
    selected model name can be read via `get_model_name(llm)` or `llm.model`.
    """
    provider = (settings.PROVIDER_TYPE or "google").lower()
    selected_model = select_model_name(
        is_high_risk=is_high_risk,
        file_paths=file_paths,
        diff_text=diff_text,
    )
    logger.info(
        "Model Router selected model: %s (provider=%s, high_risk=%s)",
        selected_model,
        provider,
        bool(is_high_risk),
    )
    return build_llm_for_provider(
        provider_type=provider,
        model_name=selected_model,
        temperature=temperature,
        max_output_tokens=max_output_tokens,
    )
