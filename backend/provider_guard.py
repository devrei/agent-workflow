"""Conservative, process-local gates for calls to a hosted model provider."""

import asyncio
import os
import time
from datetime import date, datetime, timezone
from urllib.parse import urlparse

import httpx

from backend import rate_limit
from backend.rate_limit import SharedLimitError


class ProviderBudgetError(Exception):
    """Raised before inference when a configured usage boundary is closed."""


_lock = asyncio.Lock()
_model_call_date: date | None = None
_model_call_count = 0
_balance_checked_at = 0.0
_balance_usd: float | None = None


def _positive_int(name: str, default: int) -> int:
    raw = os.environ.get(name, str(default)).strip()
    try:
        value = int(raw)
    except ValueError as error:
        raise ProviderBudgetError(f"{name} must be an integer.") from error
    if not 1 <= value <= 1000:
        raise ProviderBudgetError(f"{name} must be between 1 and 1000.")
    return value


def _nonnegative_float(name: str, default: float) -> float:
    raw = os.environ.get(name, str(default)).strip()
    try:
        value = float(raw)
    except ValueError as error:
        raise ProviderBudgetError(f"{name} must be a number.") from error
    if not 0 <= value <= 10_000:
        raise ProviderBudgetError(f"{name} must be between 0 and 10000.")
    return value


def _balance_total(body: object) -> float:
    if not isinstance(body, dict):
        raise ProviderBudgetError("The provider returned an invalid balance response.")
    balances = []
    for key in ("included", "purchased"):
        section = body.get(key)
        if isinstance(section, dict) and isinstance(section.get("balance_usd"), (int, float)):
            balances.append(float(section["balance_usd"]))
    if not balances:
        raise ProviderBudgetError("The provider did not return a dollar balance.")
    return sum(balances)


async def _refresh_balance(headers: dict[str, str]) -> float:
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get("https://ollama.com/api/balance", headers=headers)
            response.raise_for_status()
            return _balance_total(response.json())
    except (httpx.HTTPError, ValueError) as error:
        raise ProviderBudgetError("The provider balance could not be verified.") from error


async def reserve_hosted_model_call(host: str, headers: dict[str, str]) -> None:
    """Reserve one real provider call and reject when a configured gate is closed."""
    global _balance_checked_at, _balance_usd, _model_call_count, _model_call_date
    daily_limit = _positive_int("OLLAMA_MAX_MODEL_CALLS_PER_DAY", 25)
    minimum_balance = _nonnegative_float("OLLAMA_MIN_BALANCE_USD", 0)
    estimated_call_cost = _nonnegative_float("OLLAMA_ESTIMATED_MAX_CALL_USD", 0.02)
    provider_host = (urlparse(host).hostname or "").lower()

    async with _lock:
        today = datetime.now(timezone.utc).date()
        if _model_call_date != today:
            _model_call_date = today
            _model_call_count = 0
        if _model_call_count >= daily_limit:
            raise ProviderBudgetError("The hosted model has reached its daily call limit.")

        if rate_limit.configured():
            try:
                await rate_limit.reserve_model_call(daily_limit)
            except SharedLimitError as error:
                raise ProviderBudgetError(str(error)) from error

        if minimum_balance:
            if provider_host != "ollama.com":
                raise ProviderBudgetError("Balance protection requires the Ollama cloud endpoint.")
            now = time.monotonic()
            if _balance_usd is None or now - _balance_checked_at >= 60:
                _balance_usd = await _refresh_balance(headers)
                _balance_checked_at = now
            if _balance_usd - estimated_call_cost < minimum_balance:
                raise ProviderBudgetError("The hosted model balance reserve has been reached.")
            # Reserve a conservative amount until the next provider refresh so
            # concurrent calls cannot all rely on the same cached balance.
            _balance_usd -= estimated_call_cost

        # Count attempts conservatively, including provider calls that later fail.
        _model_call_count += 1


def reset_provider_guard() -> None:
    """Reset process-local state for isolated tests."""
    global _balance_checked_at, _balance_usd, _model_call_count, _model_call_date
    _model_call_date = None
    _model_call_count = 0
    _balance_checked_at = 0.0
    _balance_usd = None
