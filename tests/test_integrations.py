import asyncio

import httpx
import pytest

from backend import rate_limit
from backend import feature_flags
from backend.feature_flags import FeatureFlags, evaluate_flags, visitor_key


def test_feature_flags_default_on_without_cloud_configuration(monkeypatch):
    monkeypatch.delenv("LAUNCHDARKLY_SDK_KEY", raising=False)
    assert evaluate_flags("anonymous-1") == FeatureFlags()
    assert visitor_key("anonymous-1") == "anonymous-1"
    assert visitor_key("person@example.com") == "anonymous-demo"


def test_feature_flags_fail_paid_inference_closed_when_sdk_is_unavailable(monkeypatch):
    class UnavailableClient:
        def is_initialized(self):
            return False

    monkeypatch.setattr(feature_flags, "_get_client", lambda: UnavailableClient())
    assert evaluate_flags("anonymous-1") == FeatureFlags(
        hosted_ai=False, translator=True, voice=True,
    )


def test_upstash_reservation_uses_one_atomic_script(monkeypatch):
    requests = []

    async def handler(request):
        requests.append(request)
        command = request.read()
        assert b'"EVAL"' in command
        assert b'agent-toolbench:active' in command
        return httpx.Response(200, json={"result": 1})

    real_client = httpx.AsyncClient
    monkeypatch.setattr(rate_limit.httpx, "AsyncClient", lambda **kwargs: real_client(
        transport=httpx.MockTransport(handler), **kwargs,
    ))
    monkeypatch.setenv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io")
    monkeypatch.setenv("UPSTASH_REDIS_REST_TOKEN", "token")
    asyncio.run(rate_limit.reserve(per_minute=10, per_day=25, max_active=2))
    assert len(requests) == 1
    assert requests[0].headers["authorization"] == "Bearer token"


@pytest.mark.parametrize(("result", "message"), [
    (-1, "busy"), (-2, "daily request limit"), (-3, "busy"),
])
def test_upstash_limit_results_are_user_safe(monkeypatch, result, message):
    async def fake(command):
        return result

    monkeypatch.setattr(rate_limit, "_command", fake)
    with pytest.raises(rate_limit.SharedLimitError, match=message):
        asyncio.run(rate_limit.reserve(per_minute=10, per_day=25, max_active=2))


def test_upstash_model_budget_rejects_after_daily_limit(monkeypatch):
    async def fake(command):
        return -1

    monkeypatch.setattr(rate_limit, "_command", fake)
    with pytest.raises(rate_limit.SharedLimitError, match="hosted model"):
        asyncio.run(rate_limit.reserve_model_call(25))
