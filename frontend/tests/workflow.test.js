import test from "node:test";
import assert from "node:assert/strict";
import {
  friendlyRequestError,
  readNdjsonStream,
  responseErrorMessage,
  workflowSteps,
} from "../lib/workflow.js";

test("builds only the workflow steps used by the selected experience", () => {
  assert.deepEqual(workflowSteps({
    hasAudio: true, task: "assistant", target: "es", wantSpeech: true, mode: "local",
  }), [
    ["transcribe", "Ollama transcription"],
    ["documents", "MCP documents"],
    ["answer", "Ollama answer"],
    ["translate", "Translation"],
    ["speak", "Ollama speech"],
  ]);
  assert.deepEqual(workflowSteps({
    hasAudio: false, task: "translator", target: "es", wantSpeech: true, mode: "hosted",
  }), [["translate", "Translation"]]);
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
