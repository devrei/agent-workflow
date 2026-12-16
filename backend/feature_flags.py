"""Server-evaluated LaunchDarkly flags with local, dependency-free defaults."""

import atexit
import logging
import os
import re
from dataclasses import asdict, dataclass

import ldclient
from ldclient import Context
from ldclient.config import Config

logger = logging.getLogger(__name__)
VISITOR_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_client = None
_configured_key: str | None = None


@dataclass(frozen=True)
class FeatureFlags:
    hosted_ai: bool = True
    translator: bool = True
    voice: bool = True

    def public(self) -> dict[str, bool]:
        return asdict(self)


def visitor_key(value: str | None) -> str:
    """Accept only an opaque identifier; never use email or other user data."""
    value = (value or "").strip()
    return value if VISITOR_RE.fullmatch(value) else "anonymous-demo"


def _get_client():
    global _client, _configured_key
    sdk_key = os.environ.get("LAUNCHDARKLY_SDK_KEY", "").strip()
    if not sdk_key:
        return None
    if _client is None or _configured_key != sdk_key:
        if _client is not None:
            _client.close()
        ldclient.set_config(Config(sdk_key))
        _client = ldclient.get()
        _configured_key = sdk_key
        if not _client.is_initialized():
            logger.error("LaunchDarkly did not initialize; safe flag fallbacks will be used")
    return _client


def evaluate_flags(visitor: str | None) -> FeatureFlags:
    """Evaluate all public-demo flags once for one anonymous context."""
    client = _get_client()
    if client is None:
        return FeatureFlags()
    context = Context.builder(visitor_key(visitor)).anonymous(True).build()
    # Once an SDK key is configured, paid hosted inference fails closed when
    # LaunchDarkly has no flag state. Local/voice features retain useful fallbacks.
    if not client.is_initialized():
        return FeatureFlags(hosted_ai=False, translator=True, voice=True)
    return FeatureFlags(
        hosted_ai=bool(client.variation("hosted-ai-enabled", context, False)),
        translator=bool(client.variation("translator-enabled", context, True)),
        voice=bool(client.variation("voice-workflow-enabled", context, True)),
    )


def close_feature_flags() -> None:
    global _client, _configured_key
    if _client is not None:
        _client.close()
    _client = None
    _configured_key = None


atexit.register(close_feature_flags)
