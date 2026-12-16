import asyncio

import httpx
import pytest

from backend import provider_guard


@pytest.fixture(autouse=True)
def reset(monkeypatch):
    provider_guard.reset_provider_guard()
    monkeypatch.delenv("OLLAMA_MAX_MODEL_CALLS_PER_DAY", raising=False)
    monkeypatch.delenv("OLLAMA_MIN_BALANCE_USD", raising=False)
    monkeypatch.delenv("OLLAMA_ESTIMATED_MAX_CALL_USD", raising=False)
    yield
    provider_guard.reset_provider_guard()


def test_counts_actual_model_calls(monkeypatch):
    monkeypatch.setenv("OLLAMA_MAX_MODEL_CALLS_PER_DAY", "2")
    asyncio.run(provider_guard.reserve_hosted_model_call("https://ollama.com", {}))
    asyncio.run(provider_guard.reserve_hosted_model_call("https://ollama.com", {}))
    with pytest.raises(provider_guard.ProviderBudgetError, match="daily call limit"):
        asyncio.run(provider_guard.reserve_hosted_model_call("https://ollama.com", {}))


def test_uses_shared_model_budget_when_upstash_is_configured(monkeypatch):
    limits = []

    async def reserve(daily_limit):
        limits.append(daily_limit)

    monkeypatch.setenv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io")
    monkeypatch.setenv("UPSTASH_REDIS_REST_TOKEN", "token")
    monkeypatch.setattr(provider_guard.rate_limit, "reserve_model_call", reserve)
    asyncio.run(provider_guard.reserve_hosted_model_call("https://ollama.com", {}))
    assert limits == [25]


def test_checks_and_caches_ollama_balance(monkeypatch):
    calls = 0

    async def handler(request):
        nonlocal calls
        calls += 1
        assert request.url == "https://ollama.com/api/balance"
        assert request.headers["authorization"] == "Bearer dedicated-key"
        return httpx.Response(200, json={
            "included": {"balance_usd": 1.5}, "purchased": {"balance_usd": 0.5},
        })

    client = httpx.AsyncClient
    monkeypatch.setattr(provider_guard.httpx, "AsyncClient", lambda **kwargs: client(
        transport=httpx.MockTransport(handler), **kwargs,
    ))
    monkeypatch.setenv("OLLAMA_MIN_BALANCE_USD", "0.25")
    headers = {"Authorization": "Bearer dedicated-key"}
    asyncio.run(provider_guard.reserve_hosted_model_call("https://ollama.com", headers))
    asyncio.run(provider_guard.reserve_hosted_model_call("https://ollama.com", headers))
    assert calls == 1


def test_fails_closed_below_reserve_or_when_balance_is_unavailable(monkeypatch):
    async def low_balance(request):
        return httpx.Response(200, json={
            "included": {"balance_usd": 0.1}, "purchased": {"balance_usd": 0},
        })

    client = httpx.AsyncClient
    monkeypatch.setattr(provider_guard.httpx, "AsyncClient", lambda **kwargs: client(
        transport=httpx.MockTransport(low_balance), **kwargs,
    ))
    monkeypatch.setenv("OLLAMA_MIN_BALANCE_USD", "0.25")
    with pytest.raises(provider_guard.ProviderBudgetError, match="reserve"):
        asyncio.run(provider_guard.reserve_hosted_model_call("https://ollama.com", {}))

    provider_guard.reset_provider_guard()

    async def unavailable(request):
        return httpx.Response(503)

    monkeypatch.setattr(provider_guard.httpx, "AsyncClient", lambda **kwargs: client(
        transport=httpx.MockTransport(unavailable), **kwargs,
    ))
    with pytest.raises(provider_guard.ProviderBudgetError, match="could not be verified"):
        asyncio.run(provider_guard.reserve_hosted_model_call("https://ollama.com", {}))


def test_reserves_estimated_cost_against_cached_balance(monkeypatch):
    async def handler(request):
        return httpx.Response(200, json={
            "included": {"balance_usd": 0.28}, "purchased": {"balance_usd": 0},
        })

    client = httpx.AsyncClient
    monkeypatch.setattr(provider_guard.httpx, "AsyncClient", lambda **kwargs: client(
        transport=httpx.MockTransport(handler), **kwargs,
    ))
    monkeypatch.setenv("OLLAMA_MIN_BALANCE_USD", "0.25")
    monkeypatch.setenv("OLLAMA_ESTIMATED_MAX_CALL_USD", "0.02")
    asyncio.run(provider_guard.reserve_hosted_model_call("https://ollama.com", {}))
    with pytest.raises(provider_guard.ProviderBudgetError, match="reserve"):
        asyncio.run(provider_guard.reserve_hosted_model_call("https://ollama.com", {}))


def test_balance_protection_rejects_unsupported_provider(monkeypatch):
    monkeypatch.setenv("OLLAMA_MIN_BALANCE_USD", "0.25")
    with pytest.raises(provider_guard.ProviderBudgetError, match="requires the Ollama cloud"):
        asyncio.run(provider_guard.reserve_hosted_model_call("https://compatible.example", {}))
