import Link from "next/link";
import { buildPageMetadata } from "../../lib/site.js";

export const metadata = buildPageMetadata({
  title: "FAQ",
  description: "Recruiter and engineering questions about Agent Toolbench.",
  path: "faq/",
});

const questions = [
  ["What does this project demonstrate?", "It demonstrates full-stack agent engineering: a Next.js experience, a validated FastAPI boundary, explicit LangGraph orchestration, constrained MCP retrieval, a human approval checkpoint, local or hosted model inference, and node-level streaming feedback."],
  ["Is this a production application?", "It is a portfolio demonstration built with production-minded boundaries, not a claim of production readiness. The dataset and approved actions are fictional. The approval checkpointer is process-local and short-lived; production use would require durable shared checkpoints, authentication, and authorization."],
  ["Why use LangGraph instead of a single prompt?", "The graph makes the workflow explicit. Retrieval, generation, translation, audio, completion, and failure handling each have clear transitions that can be observed and tested independently."],
  ["How is MCP used?", "A local MCP subprocess exposes one read-only document tool. The application calls that tool deterministically before generation; the model is not allowed to discover or invoke arbitrary tools."],
  ["Does the application store prompts or recordings?", "The application does not intentionally persist prompts, recordings, or answers. In hosted mode, text is sent to the configured model provider and browser speech recognition may use the browser's provider. Users are told not to submit private information."],
  ["What happens when a service fails?", "Expected model and tool errors route through a dedicated graph error path. The UI marks the affected node as failed, while the API returns a generic message and logs internal details server-side."],
  ["Does approval change a real system?", "No. The graph pauses at a real LangGraph interrupt, but approval only resumes a simulated action. Opaque workflow IDs expire after 15 minutes, decisions cannot be replayed, and the visible audit trail contains event names and timestamps rather than prompts or answers."],
  ["Can it run entirely locally?", "Yes. In local mode, FastAPI, the MCP subprocess, Ollama text generation, transcription, and speech synthesis can run on the same machine with compatible models installed."],
  ["How is the project tested?", "Backend tests exercise the graph and a real MCP subprocess using an Ollama test double. Frontend tests cover audio encoding, and the static Next.js export is verified as part of the build workflow."],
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
