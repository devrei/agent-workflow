import test from "node:test";
import assert from "node:assert/strict";
import {
  BROWSER_REQUEST_LIMIT,
  consumeBrowserQuota,
  describeStep,
  describeStop,
  friendlyRequestError,
  readBrowserQuota,
  readNdjsonStream,
  responseErrorMessage,
  stageIntegrations,
  workflowSteps,
} from "../lib/workflow.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test("limits each browser to 25 runs in a rolling 24-hour window", () => {
  const storage = memoryStorage();
  const now = Date.UTC(2026, 11, 13);
  for (let index = 0; index < BROWSER_REQUEST_LIMIT; index += 1) {
    assert.deepEqual(consumeBrowserQuota(storage, now + index), {
      allowed: true, remaining: BROWSER_REQUEST_LIMIT - index - 1,
    });
  }
  assert.deepEqual(consumeBrowserQuota(storage, now + BROWSER_REQUEST_LIMIT), { allowed: false, remaining: 0 });
  assert.deepEqual(readBrowserQuota(storage, now + BROWSER_REQUEST_LIMIT + 24 * 60 * 60 * 1000), {
    allowed: true, remaining: BROWSER_REQUEST_LIMIT,
  });
});

test("maps each workflow stage to the service and purpose visible in the demo", () => {
  assert.deepEqual(stageIntegrations("input", "hosted"), [
    { service: "FastAPI", purpose: "validation" },
    { service: "Upstash", purpose: "request lease" },
  ]);
  assert.deepEqual(stageIntegrations("documents", "hosted"), [
    { service: "MCP", purpose: "document retrieval" },
  ]);
  assert.deepEqual(stageIntegrations("agent", "hosted"), [
    { service: "Ollama API", purpose: "chooses next step" },
    { service: "Upstash", purpose: "model budget" },
  ]);
  assert.deepEqual(stageIntegrations("approval", "hosted"), [
    { service: "LangGraph", purpose: "checkpoint" },
  ]);
  assert.deepEqual(stageIntegrations("execute", "hosted"), [
    { service: "Internal only", purpose: "simulation" },
  ]);
  assert.deepEqual(stageIntegrations("agent", "local"), [
    { service: "Ollama API", purpose: "chooses next step" },
  ]);
  assert.deepEqual(stageIntegrations("input", "local"), [
    { service: "FastAPI", purpose: "validation" },
    { service: "Process memory", purpose: "request limit" },
  ]);
});

test("builds only the workflow steps used by the selected experience", () => {
  assert.deepEqual(workflowSteps({
    hasAudio: true, task: "assistant", target: "es", wantSpeech: true, mode: "local",
  }), [
    ["transcribe", "Ollama transcription"],
    ["agent", "AI decides"],
    ["tools", "Looks up branches"],
    ["translate", "Translation"],
    ["speak", "Ollama speech"],
  ]);
  assert.deepEqual(workflowSteps({
    hasAudio: false, task: "translator", target: "es", wantSpeech: true, mode: "hosted",
  }), [["translate", "Translation"]]);
  assert.deepEqual(workflowSteps({
    hasAudio: false, task: "approval", target: "en", wantSpeech: false, mode: "hosted",
  }), [
    ["documents", "MCP documents"],
    ["propose", "Draft proposal"],
    ["approval", "Human approval"],
    ["execute", "Simulated action"],
  ]);
});

test("describes each lookup the model chose in plain words", () => {
  assert.deepEqual(describeStep({ tool: "search_branches", input: "cold chain", ok: true, found: ["Atlanta"] }),
    { action: "Searched for “cold chain”", outcome: "Found Atlanta" });
  assert.deepEqual(describeStep({ tool: "search_branches", input: "zebra", ok: true, found: [] }),
    { action: "Searched for “zebra”", outcome: "No matches" });
  assert.equal(describeStep({ tool: "search_branches", input: "", ok: true, found: ["Boston"] }).action, "Listed every branch");
  assert.deepEqual(describeStep({ tool: "read_branch", input: "Atlanta", ok: true, found: ["Atlanta"] }),
    { action: "Read the Atlanta profile", outcome: "Full profile returned" });
  assert.equal(describeStep({ tool: "read_branch", input: "", ok: false, found: [] }).action, "Tried to read a profile");
  assert.equal(describeStep({ tool: "unknown", input: "", ok: false, found: [] }).action, "Asked for a tool it cannot use");
});

test("says why the model stopped", () => {
  assert.equal(describeStop({ rounds: 2, reason: "answered" }), "Decided it had enough, then answered");
  assert.equal(describeStop({ rounds: 0, reason: "answered" }), "Answered without looking anything up");
  assert.equal(describeStop({ rounds: 3, reason: "limit" }), "Reached the limit of 3 lookup rounds, then answered");
});

test("parses NDJSON when JSON records cross network chunk boundaries", async () => {
  const encoder = new TextEncoder();
  const chunks = [
    '{"type":"node","status":"run',
    'ning"}\n{"type":"result",',
    '"answer":"ready"}',
  ];
  const body = new ReadableStream({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
      controller.close();
    },
  });
  const events = [];
  await readNdjsonStream(body, (event) => events.push(event));
  assert.deepEqual(events, [
    { type: "node", status: "running" },
    { type: "result", answer: "ready" },
  ]);
});

test("uses API detail messages and gives HTML 404 responses a useful fallback", async () => {
  assert.equal(await responseErrorMessage(new Response(
    JSON.stringify({ detail: "Demo busy." }),
    { status: 429, headers: { "content-type": "application/json" } },
  )), "Demo busy.");
  assert.equal(await responseErrorMessage(new Response("not found", { status: 404 })),
    "The AI backend is not connected to this demo.");
});

test("replaces Safari's low-level URL error with an actionable message", () => {
  assert.equal(friendlyRequestError(new Error("The string did not match the expected pattern.")),
    "Could not reach the AI backend. Check the API connection and try again.");
  assert.equal(friendlyRequestError(new Error("Model unavailable.")), "Model unavailable.");
});
