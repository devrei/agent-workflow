import * as amplitude from "@amplitude/analytics-browser/lite";

const API_KEY = process.env.NEXT_PUBLIC_AMPLITUDE_API_KEY || "";
const STORAGE_KEY = "agent-toolbench.visitor.v1";
const EVENTS = new Set([
  "demo_configured",
  "workflow_started",
  "workflow_completed",
  "workflow_failed",
]);
let initialized = false;

export function anonymousVisitorId(storage = window.localStorage) {
  const existing = storage.getItem(STORAGE_KEY);
  if (existing && /^[A-Za-z0-9._-]{1,64}$/.test(existing)) return existing;
  const value = globalThis.crypto?.randomUUID?.() || `anon-${Date.now().toString(36)}`;
  storage.setItem(STORAGE_KEY, value);
  return value;
}

export function initializeAnalytics(visitorId) {
  if (!API_KEY || initialized || navigator.doNotTrack === "1") return false;
  amplitude.init(API_KEY, visitorId, {
    autocapture: false,
    identityStorage: "localStorage",
  });
  initialized = true;
  return true;
}

export function trackProductEvent(name, properties = {}) {
  if (!initialized || !EVENTS.has(name)) return;
  const safe = {};
  for (const [key, value] of Object.entries(properties)) {
    if (/^(task|target|input|mode|speech|hosted_ai|translator|voice|reason)$/.test(key)
      && ["string", "boolean", "number"].includes(typeof value)) safe[key] = value;
  }
  amplitude.track(name, safe);
}
