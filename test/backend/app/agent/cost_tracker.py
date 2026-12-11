"""
cost_tracker.py — Token extraction and USD cost estimation for AI/LLM PR reviews.

Zero import-time side effects. Supports Gemini, OpenAI, and local/Ollama models,
plus deterministic estimation for legacy AnalysisRun rows recorded prior to
token metering.
"""
from typing import Any, Dict, Optional, Tuple


# Per-1M token pricing in USD: (input_cost_usd, output_cost_usd)
MODEL_PRICING_PER_1M: Dict[str, Tuple[float, float]] = {
    "gemini-2.5-flash": (0.15, 0.60),
    "gemini-2.5-pro": (1.25, 10.00),
    "gemini-2.0-flash": (0.10, 0.40),
    "gemini-1.5-flash": (0.075, 0.30),
    "gemini-1.5-pro": (1.25, 5.00),
    "gpt-4o": (2.50, 10.00),
    "gpt-4o-mini": (0.15, 0.60),
    "gpt-4.1": (2.00, 8.00),
    "gpt-4.1-mini": (0.40, 1.60),
}

_LOCAL_MODEL_PREFIXES = (
    "llama",
    "qwen",
    "mistral",
    "deepseek",
    "codellama",
    "phi",
    "gemma",
    "starcoder",
)

_DEFAULT_PRICING: Tuple[float, float] = (0.15, 0.60)


def get_model_pricing(model_name: Optional[str], provider_type: Optional[str] = None) -> Tuple[float, float]:
    """Return (input_usd_per_1m, output_usd_per_1m) for a model/provider."""
    if (provider_type or "").lower() == "ollama":
        return (0.0, 0.0)

    normalized = (model_name or "").strip().lower()
    if normalized.startswith("models/"):
        normalized = normalized[len("models/"):]

    if any(normalized.startswith(prefix) for prefix in _LOCAL_MODEL_PREFIXES):
        return (0.0, 0.0)

    if normalized in MODEL_PRICING_PER_1M:
        return MODEL_PRICING_PER_1M[normalized]

    # Longest prefix/substring match (e.g., gemini-2.5-pro-preview-*)
    for key in sorted(MODEL_PRICING_PER_1M.keys(), key=len, reverse=True):
        if key in normalized:
            return MODEL_PRICING_PER_1M[key]

    return _DEFAULT_PRICING


def extract_token_usage(
    response: Any,
    prompt_text: str = "",
    completion_text: str = "",
) -> Dict[str, int]:
    """Extract prompt/completion/total token counts from a LangChain LLM response.

    Falls back to a ~4 chars/token heuristic when provider metadata is missing.
    """
    prompt_tokens = 0
    completion_tokens = 0
    total_tokens = 0

    usage_meta = getattr(response, "usage_metadata", None)
    if isinstance(usage_meta, dict):
        prompt_tokens = int(
            usage_meta.get("input_tokens")
            or usage_meta.get("prompt_tokens")
            or usage_meta.get("prompt_token_count")
            or 0
        )
        completion_tokens = int(
            usage_meta.get("output_tokens")
            or usage_meta.get("completion_tokens")
            or usage_meta.get("candidates_token_count")
            or 0
        )
        total_tokens = int(usage_meta.get("total_tokens") or 0)

    if prompt_tokens == 0 and completion_tokens == 0:
        resp_meta = getattr(response, "response_metadata", None)
        if isinstance(resp_meta, dict):
            token_usage = (
                resp_meta.get("token_usage")
                or resp_meta.get("usage_metadata")
                or resp_meta.get("usage")
                or {}
            )
            if isinstance(token_usage, dict):
                prompt_tokens = int(
                    token_usage.get("prompt_tokens")
                    or token_usage.get("input_tokens")
                    or token_usage.get("prompt_token_count")
                    or 0
                )
                completion_tokens = int(
                    token_usage.get("completion_tokens")
                    or token_usage.get("output_tokens")
                    or token_usage.get("candidates_token_count")
                    or 0
                )
                total_tokens = int(
                    token_usage.get("total_tokens")
                    or token_usage.get("total_token_count")
                    or total_tokens
                )

    if prompt_tokens == 0 and prompt_text:
        prompt_tokens = max(1, len(prompt_text) // 4)
    if completion_tokens == 0 and completion_text:
        completion_tokens = max(1, len(completion_text) // 4)
    if total_tokens <= 0:
        total_tokens = prompt_tokens + completion_tokens

    return {
        "prompt_tokens": max(0, int(prompt_tokens)),
        "completion_tokens": max(0, int(completion_tokens)),
        "total_tokens": max(0, int(total_tokens)),
    }


def calculate_cost_usd(
    model_name: Optional[str],
    prompt_tokens: int,
    completion_tokens: int,
    provider_type: Optional[str] = None,
) -> float:
    """Compute exact estimated cost in USD rounded to 6 decimal places."""
    in_rate, out_rate = get_model_pricing(model_name, provider_type=provider_type)
    cost = (max(0, int(prompt_tokens)) / 1_000_000.0) * in_rate + (
        max(0, int(completion_tokens)) / 1_000_000.0
    ) * out_rate
    return round(cost, 6)


def estimate_legacy_run_cost(
    executed_model: Optional[str],
    lines_analyzed: int = 0,
    files_analyzed: int = 0,
    summary_len: int = 0,
    issues_found: int = 0,
) -> Dict[str, Any]:
    """Deterministic fallback token/cost estimate for historical AnalysisRun rows."""
    lines = max(0, int(lines_analyzed or 0))
    files = max(0, int(files_analyzed or 0))
    s_len = max(0, int(summary_len or 0))
    issues = max(0, int(issues_found or 0))

    if lines == 0 and files == 0 and s_len == 0 and issues == 0:
        return {
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "total_tokens": 0,
            "estimated_cost_usd": 0.0,
            "is_estimated": True,
        }

    # Typical multi-specialist + walkthrough prompt overhead (~900 tok/specialist) + diff lines (~12 tok/line)
    prompt_tokens = max(400, (files * 450) + (lines * 14) + 1200)
    completion_tokens = max(180, (s_len // 4) + (issues * 160))
    total_tokens = prompt_tokens + completion_tokens
    cost = calculate_cost_usd(executed_model or "gemini-2.5-flash", prompt_tokens, completion_tokens)

    return {
        "prompt_tokens": prompt_tokens,
        "completion_tokens": completion_tokens,
        "total_tokens": total_tokens,
        "estimated_cost_usd": cost,
        "is_estimated": True,
    }
