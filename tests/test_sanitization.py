from backend.sanitization import sanitize_text


def test_redacts_sensitive_patterns_and_explicit_language():
    text = (
        "Email me@example.com, call (415) 555-2671, visit https://example.com/private, "
        "use api_key=super-secret-value, charge 4111 1111 1111 1111, and damn it."
    )
    assert sanitize_text(text) == (
        "Email [email], call [phone], visit [link] "
        "use [secret], charge [card], and [language] it."
    )


def test_preserves_non_sensitive_business_numbers():
    text = "Compare the $12,500 plan with 2026 results and branch 12345."
    assert sanitize_text(text) == text
