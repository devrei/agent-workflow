import test from "node:test";
import assert from "node:assert/strict";
import { buildPageMetadata, SOCIAL_IMAGE_URL } from "../lib/site.js";

test("builds route-specific canonical and social metadata", () => {
  const metadata = buildPageMetadata({
    title: "Technology",
    description: "Architecture details.",
    path: "technology/",
  });
  assert.equal(metadata.alternates.canonical, "https://devrei.github.io/agent-workflow/technology/");
  assert.equal(metadata.openGraph.url, metadata.alternates.canonical);
  assert.equal(metadata.openGraph.title, "Technology — Agent Toolbench");
  assert.equal(metadata.openGraph.images[0].url, SOCIAL_IMAGE_URL);
  assert.equal(metadata.twitter.card, "summary_large_image");
});
