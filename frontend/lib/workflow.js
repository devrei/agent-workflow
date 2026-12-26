export const INITIAL_NODES = Object.freeze({
  transcribe: "waiting",
  agent: "waiting",
  tools: "waiting",
  documents: "waiting",
  propose: "waiting",
  approval: "waiting",
  execute: "waiting",
  translate: "waiting",
  speak: "waiting",
  error: "waiting",
});

export const MAX_INPUT_CHARS = 300;
export const BROWSER_REQUEST_LIMIT = 25;
const REQUEST_WINDOW_MS = 24 * 60 * 60 * 1000;
const REQUEST_HISTORY_KEY = "agent-workflow-request-history-v1";

const STAGE_INTEGRATIONS = Object.freeze({
  input: [["FastAPI", "validation"]],
  transcribe: [["Ollama audio API", "transcription"]],
  documents: [["MCP", "document retrieval"]],
  agent: [["Ollama API", "chooses next step"]],
  tools: [["MCP", "search + read"]],
  propose: [["Ollama API", "proposal"]],
  approval: [["LangGraph", "checkpoint"]],
  execute: [["Internal only", "simulation"]],
  translate: [["Ollama API", "translation"]],
  speak: [["Ollama audio API", "speech"]],
});

export function stageIntegrations(stage, mode = "local") {
  const integrations = (STAGE_INTEGRATIONS[stage] || []).map(([service, purpose]) => ({
    service, purpose,
  }));
  if (stage === "input") {
    integrations.push(mode === "hosted"
      ? { service: "Upstash", purpose: "request lease" }
      : { service: "Process memory", purpose: "request limit" });
  }
  if (mode === "hosted" && ["agent", "propose", "translate"].includes(stage)) {
    integrations.push({ service: "Upstash", purpose: "model budget" });
  }
  return integrations;
}

function requestHistory(storage, now) {
  const stored = JSON.parse(storage.getItem(REQUEST_HISTORY_KEY) || "[]");
  if (!Array.isArray(stored)) return [];
  return stored.filter((timestamp) => (
    Number.isFinite(timestamp) && timestamp > now - REQUEST_WINDOW_MS && timestamp <= now
  ));
}

export function readBrowserQuota(storage, now = Date.now()) {
  try {
    const history = requestHistory(storage, now);
    storage.setItem(REQUEST_HISTORY_KEY, JSON.stringify(history));
    return { allowed: history.length < BROWSER_REQUEST_LIMIT, remaining: Math.max(0, BROWSER_REQUEST_LIMIT - history.length) };
  } catch {
    // Storage can be unavailable in privacy modes. The API remains the
    // authoritative limit when a browser cannot persist its local quota.
    return { allowed: true, remaining: null };
  }
}

export function consumeBrowserQuota(storage, now = Date.now()) {
  try {
    const history = requestHistory(storage, now);
    if (history.length >= BROWSER_REQUEST_LIMIT) return { allowed: false, remaining: 0 };
    history.push(now);
    storage.setItem(REQUEST_HISTORY_KEY, JSON.stringify(history));
    return { allowed: true, remaining: BROWSER_REQUEST_LIMIT - history.length };
  } catch {
    return { allowed: true, remaining: null };
  }
}

export function workflowSteps({ hasAudio, task, target, wantSpeech, mode }) {
  if (task === "approval") return [
    ["documents", "MCP documents"],
    ["propose", "Draft proposal"],
    ["approval", "Human approval"],
    ["execute", "Simulated action"],
  ];
  return [
    ...(hasAudio ? [["transcribe", "Ollama transcription"]] : []),
    ...(task === "assistant" ? [["agent", "AI decides"], ["tools", "Looks up branches"]] : []),
    ...(task === "translator" || target === "es" ? [["translate", "Translation"]] : []),
    ...(wantSpeech && mode === "local" ? [["speak", "Ollama speech"]] : []),
  ];
}

/** Describe one lookup the model chose, for the visible list of its choices. */
export function describeStep({ tool, input, ok, found }) {
  const action = tool === "search_branches"
    ? (input ? `Searched for “${input}”` : "Listed every branch")
    : tool === "read_branch"
      ? (ok ? `Read the ${input} profile` : input ? `Tried to read “${input}”` : "Tried to read a profile")
      : "Asked for a tool it cannot use";
  if (!ok) return { action, outcome: "Not allowed or not found; the AI was told why" };
  if (tool === "read_branch") return { action, outcome: "Full profile returned" };
  return { action, outcome: found.length ? `Found ${found.join(", ")}` : "No matches" };
}

export function describeStop({ rounds, reason }) {
  if (reason === "limit") return `Reached the limit of ${rounds} lookup rounds, then answered`;
  return rounds ? "Decided it had enough, then answered" : "Answered without looking anything up";
}

export async function readNdjsonStream(body, onEvent) {
  if (!body) throw new Error("Streaming is unavailable in this browser.");
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  // A network chunk can end in the middle of a JSON line. Keep the incomplete
  // tail and parse only newline-delimited records until the stream closes.
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      if (line.trim()) onEvent(JSON.parse(line));
    }
    if (done) break;
  }
  if (buffer.trim()) onEvent(JSON.parse(buffer));
}

export async function responseErrorMessage(response) {
  let message = "The AI backend could not complete the request.";
  try {
    const data = await response.json();
    if (typeof data.detail === "string") message = data.detail;
  } catch {
    if (response.status === 404) message = "The AI backend is not connected to this demo.";
  }
  return message;
}

export function friendlyRequestError(reason) {
  const message = reason instanceof Error ? reason.message : "";
  if (message && message !== "The string did not match the expected pattern.") return message;
  return "Could not reach the AI backend. Check the API connection and try again.";
}
