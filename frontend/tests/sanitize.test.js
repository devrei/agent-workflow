import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeUserInput } from "../lib/sanitize.js";

test("redacts sensitive patterns and reports each category", () => {
  const result = sanitizeUserInput(
    "Email me@example.com, call (415) 555-2671, visit https://example.com/private, "
    + "use api_key=super-secret-value, charge 4111 1111 1111 1111, and damn it.",
  );
  assert.equal(result.text,
    "Email [email], call [phone], visit [link] use [secret], charge [card], and [language] it.");
  assert.deepEqual(result.categories, [
    "email addresses", "web links", "API keys or tokens", "phone numbers",
    "common explicit language", "payment-card numbers",
  ]);
});

test("preserves non-sensitive business numbers", () => {
  const text = "Compare the $12,500 plan with 2026 results and branch 12345.";
  assert.deepEqual(sanitizeUserInput(text), { text, categories: [] });
});
