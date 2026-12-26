import Link from "next/link";
import { buildPageMetadata } from "../../lib/site.js";

export const metadata = buildPageMetadata({
  title: "FAQ",
  description: "Recruiter and engineering questions about Agent Toolbench.",
  path: "faq/",
});

const questions = [
  ["What does this project demonstrate?", "It demonstrates full-stack AI workflow engineering: a Next.js experience, a validated FastAPI boundary, explicit LangGraph orchestration, a document assistant that chooses its own MCP lookups, a human approval checkpoint, local or hosted model inference, shared safety controls, and observable node-level streaming."],
  ["Is this a production application?", "It is a portfolio demonstration built with production-minded boundaries, not a claim of production readiness. The dataset and approved actions are fictional. The approval checkpointer is process-local and short-lived; production use would require durable shared checkpoints, authentication, and authorization."],
  ["Is this really an agent?", "The document assistant is. The model starts without any profile text, chooses whether to search or read a branch, sees the result, and decides whether to look again or answer. The demo lists each choice. It gets at most three rounds of lookups. The translator and approval experiences follow fixed steps set in code."],
  ["Why use LangGraph instead of a single prompt?", "The graph makes the workflow explicit. Model decisions, lookups, translation, audio, completion, and failure handling each have clear transitions that can be observed and tested independently."],
  ["How is MCP used?", "A local MCP subprocess exposes three read-only tools. In the document assistant, the model chooses between two of them: searching branches and reading one branch. In the approval workflow, code calls the third to load every profile. Requests for any other tool, or with invalid arguments, are refused before they reach MCP."],
  ["What do the external integrations do?", "LaunchDarkly provides pre-run kill switches. Upstash coordinates shared limits, leases, and model budgets. OpenTelemetry sends content-free traces and metrics to Grafana. Amplitude records allowlisted browser lifecycle events. GitHub Pages hosts the static frontend, while Render runs FastAPI and the MCP subprocess."],
  ["What data reaches analytics and observability services?", "Only allowlisted operational metadata such as route names, workflow type, node name, status, duration, and error category. Prompts, answers, audio, document text, personal identifiers, and approval content are excluded from LaunchDarkly, Upstash, Grafana, and Amplitude."],
  ["Does the application store prompts or recordings?", "The application does not intentionally persist prompts, recordings, or answers. In hosted mode, text is sent to the configured model provider and browser speech recognition may use the browser's provider. Users are told not to submit private information."],
  ["What happens when an integration is unavailable?", "Amplitude and telemetry disable cleanly when they are not configured and never block the workflow. Hosted AI fails closed if configured LaunchDarkly or Upstash safety controls cannot initialize. Expected model and MCP errors follow a visible graph error path, while the API returns a generic message and keeps internal details server-side."],
  ["Does approval change a real system?", "No. The graph pauses at a real LangGraph interrupt, but approval only resumes a simulated action. Opaque workflow IDs expire after 15 minutes, decisions cannot be replayed, and the visible audit trail contains event names and timestamps rather than prompts or answers."],
  ["Can it run entirely locally?", "Yes. In local mode, FastAPI, the MCP subprocess, Ollama text generation, transcription, and speech synthesis can run on the same machine with compatible models installed."],
  ["How is the project tested?", "Backend tests exercise the API, graph, safety controls, and a real MCP subprocess using an Ollama test double. Frontend tests cover sanitization, limits, integration-stage mapping, analytics identity, audio encoding, and network handling. Playwright verifies navigation, hosted streaming, approval, quota exhaustion, and safe backend failure before the static build is published."],
];

export default function FAQ() {
  return (
    <main className="inner-page faq-page">
      <Link className="back-link" href="/">← Back to overview</Link>
      <p className="eyebrow">PROJECT FAQ</p>
      <h1>Questions, answered<br /><em>with the tradeoffs intact.</em></h1>
      <p className="page-intro">A concise review of the project&apos;s scope, architecture, safety posture, and limitations.</p>
      <section className="faq-list" aria-label="Frequently asked questions">
        {questions.map(([question, answer], index) => (
          <details key={question} open={index === 0}>
            <summary><span>{String(index + 1).padStart(2, "0")}</span>{question}<i aria-hidden="true" /></summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
      <section className="page-cta"><div><p className="eyebrow">EXPLORE THE BUILD</p><h2>Start with the technical architecture.</h2></div><Link className="button-link primary-link" href="/technology/">View technology →</Link></section>
    </main>
  );
}
