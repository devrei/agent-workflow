import test from "node:test";
import assert from "node:assert/strict";

import { anonymousVisitorId } from "../lib/analytics.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test("creates one opaque analytics and feature-flag visitor ID", () => {
  const storage = memoryStorage();
  const first = anonymousVisitorId(storage);
  assert.match(first, /^[A-Za-z0-9._-]{1,64}$/);
  assert.equal(anonymousVisitorId(storage), first);
  assert.equal(first.includes("@"), false);
});
