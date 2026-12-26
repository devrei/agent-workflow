import Link from "next/link";
import { buildPageMetadata } from "../../lib/site.js";

export const metadata = buildPageMetadata({
  title: "Technology",
  description: "Explore the architecture and engineering decisions behind Agent Toolbench.",
  path: "technology/",
});

const layers = [
  { number: "01", title: "Experience", tech: "Next.js · React", copy: "A static-exportable interface captures text or voice, consumes streamed workflow events, and makes system state legible." },
  { number: "02", title: "API boundary", tech: "FastAPI · Pydantic", copy: "Typed request validation, narrow CORS configuration, payload limits, and concurrency controls protect the model boundary." },
  { number: "03", title: "Orchestration", tech: "LangGraph", copy: "An agent loop lets the model choose its next lookup or answer, within a fixed number of rounds. Explicit graphs route translation, speech, expected failures, and a checkpointed human approval interrupt." },
  { number: "04", title: "Tool protocol", tech: "MCP", copy: "A subprocess server exposes read-only tools over the bundled fictional profiles. The model may use two of them: search branches and read one branch." },
  { number: "05", title: "Inference", tech: "Ollama · LangChain", copy: "Local-first text and audio models keep the development loop portable while allowing a hosted-compatible deployment mode." },
];

const integrations = [
  { stage: "Pre-run", service: "LaunchDarkly", purpose: "Feature gates", copy: "Server-side kill switches can disable hosted AI, translation, or voice before a workflow starts." },
  { stage: "Admission", service: "Upstash Redis", purpose: "Limits and leases", copy: "Shared counters coordinate request limits, concurrent-work leases, and hosted model-call budgets across instances." },
  { stage: "Throughout", service: "OpenTelemetry → Grafana", purpose: "Operational signals", copy: "Low-cardinality traces and metrics show request and node health without exporting prompts, answers, audio, or documents." },
  { stage: "Browser", service: "Amplitude", purpose: "Product signals", copy: "Allowlisted lifecycle events show whether demos start, complete, or fail. Prompt and response content is never included." },
  { stage: "Delivery", service: "GitHub Pages · Render", purpose: "Hosting", copy: "The static Next.js experience is published separately from the containerized FastAPI service and its MCP subprocess." },
];

export default function Technology() {
  return (
    <main className="inner-page">
      <Link className="back-link" href="/">← Back to overview</Link>
      <p className="eyebrow">TECHNOLOGY &amp; ARCHITECTURE</p>
      <h1>Designed as<br /><em>a system.</em></h1>
      <p className="page-intro">The project separates interface, orchestration, tools, and inference into inspectable boundaries. That makes behavior easier to explain, test, and change.</p>

      <section className="architecture-flow" aria-labelledby="architecture-heading">
        <div className="section-title-row"><div><p className="eyebrow">REQUEST LIFECYCLE</p><h2 id="architecture-heading">Five deliberate layers</h2></div><span>Browser → Model → Browser</span></div>
        <ol className="layer-list">
          {layers.map((layer) => (
            <li key={layer.number}>
              <b>{layer.number}</b>
              <div><small>{layer.title}</small><h3>{layer.tech}</h3></div>
              <p>{layer.copy}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="integration-lifecycle" aria-labelledby="integrations-heading">
        <div className="section-title-row">
          <div><p className="eyebrow">OPERATIONAL INTEGRATIONS</p><h2 id="integrations-heading">Services around the core workflow</h2></div>
          <span>Before → During → After</span>
        </div>
        <p className="section-intro">The graph owns workflow behavior. These services add deployment controls, shared safeguards, and content-free telemetry at specific boundaries.</p>
        <ol className="integration-stage-list">
          {integrations.map((integration, index) => (
            <li key={integration.service}>
              <b>{String(index + 1).padStart(2, "0")}</b>
              <div className="integration-stage-label"><small>{integration.stage}</small><span>{integration.purpose}</span></div>
              <div><h3>{integration.service}</h3><p>{integration.copy}</p></div>
            </li>
          ))}
        </ol>
        <p className="privacy-boundary"><strong>Content boundary:</strong> prompts, answers, recordings, and source documents stay out of LaunchDarkly, Upstash, Grafana, and Amplitude.</p>
      </section>

      <section className="engineering-grid" aria-labelledby="decisions-heading">
        <div className="section-title-row"><div><p className="eyebrow">ENGINEERING DECISIONS</p><h2 id="decisions-heading">Built for observable behavior</h2></div></div>
        <div className="decision-cards">
          <article><span>STREAMING</span><h3>Events, not a spinner</h3><p>The API emits newline-delimited graph events so the interface can identify the running, completed, or failed node.</p></article>
          <article><span>SECURITY</span><h3>Constrained by design</h3><p>The model chooses only between two read-only lookups. Its requests are checked, its rounds are capped, input sizes are bounded, and errors are sanitized.</p></article>
          <article><span>RESILIENCE</span><h3>Failures are graph states</h3><p>Expected tool and model failures follow a visible error branch rather than leaking implementation details to the user.</p></article>
          <article><span>HUMAN CONTROL</span><h3>Pause before action</h3><p>A short-lived checkpoint requires an explicit approve or reject decision before any simulated execution and prevents decision replay.</p></article>
          <article><span>PORTABILITY</span><h3>Local or hosted</h3><p>Ollama supports a private local development path while environment configuration enables a hosted text-model deployment.</p></article>
          <article><span>DEGRADATION</span><h3>Optional services stay optional</h3><p>Analytics and telemetry disable cleanly when unconfigured. Hosted safety controls fail closed when their configured dependency is unavailable.</p></article>
        </div>
      </section>

      <section className="page-cta"><div><p className="eyebrow">SEE IT IN CONTEXT</p><h2>Watch the architecture execute.</h2></div><Link className="button-link primary-link" href="/demo/">Open the live demo →</Link></section>
    </main>
  );
}
