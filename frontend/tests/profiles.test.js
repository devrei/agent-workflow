import test from "node:test";
import assert from "node:assert/strict";
import { profileSlug, titleSlug } from "../lib/profiles.js";

test("creates stable URL slugs from profile titles", () => {
  assert.equal(titleSlug("Seattle branch — Edge systems"), "seattle-branch-edge-systems");
  assert.equal(profileSlug({ title: "New York branch — Enterprise enablement" }),
    "new-york-branch-enterprise-enablement");
});
