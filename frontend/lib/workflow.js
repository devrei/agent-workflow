export const INITIAL_NODES = Object.freeze({
  transcribe: "waiting",
  documents: "waiting",
  answer: "waiting",
  translate: "waiting",
  speak: "waiting",
  error: "waiting",
});

export function workflowSteps({ hasAudio, task, target, wantSpeech, mode }) {
  return [
    ...(hasAudio ? [["transcribe", "Ollama transcription"]] : []),
    ...(task === "assistant" ? [["documents", "MCP documents"], ["answer", "Ollama answer"]] : []),
    ...(task === "translator" || target === "es" ? [["translate", "Translation"]] : []),
    ...(wantSpeech && mode === "local" ? [["speak", "Ollama speech"]] : []),
  ];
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
