"""Best-effort redaction for text that can reach a model provider."""

import re

EMAIL = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.IGNORECASE)
URL = re.compile(r"\b(?:https?://|www\.)[^\s<>{}\[\]]+", re.IGNORECASE)
US_PHONE = re.compile(
    r"(?<!\w)(?:\+?1[\s.-]?)?(?:\([2-9]\d{2}\)|[2-9]\d{2})"
    r"[\s.-]?[2-9]\d{2}[\s.-]?\d{4}(?!\w)"
)
INTERNATIONAL_PHONE = re.compile(r"(?<!\w)\+\d{1,3}(?:[\s().-]*\d){7,14}(?!\w)")
CARD_CANDIDATE = re.compile(r"\b(?:\d[ -]?){12,18}\d\b")
SECRET = re.compile(
    r"\b(?:sk-[A-Z0-9_-]{12,}|gh[pousr]_[A-Z0-9]{20,}|AIza[A-Z0-9_-]{20,})\b",
    re.IGNORECASE,
)
LABELED_SECRET = re.compile(
    r"\b(?:api[_ -]?key|token|secret)\s*[:=]\s*[^\s,;.!?]+", re.IGNORECASE
)
BEARER_SECRET = re.compile(r"\bBearer\s+[A-Z0-9._~+/-]{12,}={0,2}", re.IGNORECASE)
EXPLICIT_LANGUAGE = re.compile(
    r"\b(?:fuck(?:ed|er|ers|ing)?|shit(?:ting|ty)?|bitch(?:es|y)?|"
    r"assholes?|bastards?|damn(?:ed|it)?)\b",
    re.IGNORECASE,
)


def _passes_luhn(value: str) -> bool:
    digits = [int(character) for character in value if character.isdigit()]
    if not 13 <= len(digits) <= 19:
        return False
    total = 0
    parity = len(digits) % 2
    for index, digit in enumerate(digits):
        if index % 2 == parity:
            digit *= 2
            if digit > 9:
                digit -= 9
        total += digit
    return total % 10 == 0


def _redact_cards(match: re.Match[str]) -> str:
    return "[card]" if _passes_luhn(match.group(0)) else match.group(0)


def sanitize_text(value: str) -> str:
    """Replace recognizable private or explicit patterns with neutral markers."""
    value = EMAIL.sub("[email]", value)
    value = URL.sub("[link]", value)
    value = BEARER_SECRET.sub("[secret]", value)
    value = LABELED_SECRET.sub("[secret]", value)
    value = SECRET.sub("[secret]", value)
    value = INTERNATIONAL_PHONE.sub("[phone]", value)
    value = US_PHONE.sub("[phone]", value)
    value = CARD_CANDIDATE.sub(_redact_cards, value)
    return EXPLICIT_LANGUAGE.sub("[language]", value)
