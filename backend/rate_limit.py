"""Optional Upstash-backed request leases with an in-process fallback elsewhere."""

import os
from datetime import datetime, timezone

import httpx


class SharedLimitError(Exception):
    """Raised when the shared limiter rejects a request or is unavailable."""


RESERVE_SCRIPT = """
local minute = tonumber(redis.call('GET', KEYS[1]) or '0')
local daily = tonumber(redis.call('GET', KEYS[2]) or '0')
local active = tonumber(redis.call('GET', KEYS[3]) or '0')
if minute >= tonumber(ARGV[1]) then return -1 end
if daily >= tonumber(ARGV[2]) then return -2 end
if active >= tonumber(ARGV[3]) then return -3 end
redis.call('INCR', KEYS[1]); redis.call('EXPIRE', KEYS[1], 120)
redis.call('INCR', KEYS[2]); redis.call('EXPIRE', KEYS[2], 172800)
redis.call('INCR', KEYS[3]); redis.call('EXPIRE', KEYS[3], 180)
return 1
""".strip()

RELEASE_SCRIPT = """
local active = tonumber(redis.call('GET', KEYS[1]) or '0')
if active > 0 then return redis.call('DECR', KEYS[1]) end
return 0
""".strip()

MODEL_CALL_SCRIPT = """
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
if current >= tonumber(ARGV[1]) then return -1 end
current = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], 172800)
return current
""".strip()


def configured() -> bool:
    return bool(
        os.environ.get("UPSTASH_REDIS_REST_URL", "").strip()
        and os.environ.get("UPSTASH_REDIS_REST_TOKEN", "").strip()
    )


async def _command(command: list[object]) -> object:
    url = os.environ.get("UPSTASH_REDIS_REST_URL", "").strip().rstrip("/")
    token = os.environ.get("UPSTASH_REDIS_REST_TOKEN", "").strip()
    if not url or not token:
        raise SharedLimitError("Upstash is not configured.")
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            response = await client.post(url, json=command, headers={"Authorization": f"Bearer {token}"})
            response.raise_for_status()
            body = response.json()
    except (httpx.HTTPError, ValueError) as error:
        raise SharedLimitError("The shared request limiter is unavailable.") from error
    if not isinstance(body, dict) or body.get("error") or "result" not in body:
        raise SharedLimitError("The shared request limiter returned an invalid response.")
    return body["result"]


async def reserve(*, per_minute: int, per_day: int, max_active: int) -> None:
    now = datetime.now(timezone.utc)
    prefix = os.environ.get("UPSTASH_KEY_PREFIX", "agent-toolbench").strip() or "agent-toolbench"
    keys = [
        f"{prefix}:minute:{now:%Y%m%d%H%M}",
        f"{prefix}:day:{now:%Y%m%d}",
        f"{prefix}:active",
    ]
    result = await _command([
        "EVAL", RESERVE_SCRIPT, 3, *keys, per_minute, per_day, max_active,
    ])
    messages = {
        -1: "Demo busy. Please try again shortly.",
        -2: "The free demo has reached its daily request limit. Try again tomorrow.",
        -3: "Demo busy. Please try again shortly.",
    }
    if result in messages:
        raise SharedLimitError(messages[result])
    if result != 1:
        raise SharedLimitError("The shared request limiter returned an invalid result.")


async def release() -> None:
    prefix = os.environ.get("UPSTASH_KEY_PREFIX", "agent-toolbench").strip() or "agent-toolbench"
    await _command(["EVAL", RELEASE_SCRIPT, 1, f"{prefix}:active"])


async def reserve_model_call(daily_limit: int) -> None:
    now = datetime.now(timezone.utc)
    prefix = os.environ.get("UPSTASH_KEY_PREFIX", "agent-toolbench").strip() or "agent-toolbench"
    result = await _command([
        "EVAL", MODEL_CALL_SCRIPT, 1, f"{prefix}:model-day:{now:%Y%m%d}", daily_limit,
    ])
    if result == -1:
        raise SharedLimitError("The hosted model has reached its daily call limit.")
    if not isinstance(result, int) or result < 1:
        raise SharedLimitError("The shared model budget returned an invalid result.")
