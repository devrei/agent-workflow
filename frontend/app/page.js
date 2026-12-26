import Link from "next/link";
import { buildPageMetadata } from "../lib/site.js";

export const metadata = buildPageMetadata();

export default function Home() {
  return (
    <main>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow"><span>PORTFOLIO PROJECT</span> · AGENTIC AI ENGINEERING</p>
          <h1 id="hero-title">AI workflows you can<br /><em>see and test.</em></h1>
          <p className="hero-intro">This project exposes each orchestration step—from the lookups the model chooses to its final answer—instead of hiding the system behind a chat box.</p>
          <div className="hero-actions">
            <Link className="button-link primary-link hero-demo-link" href="/demo/">Try the interactive live demo <span aria-hidden="true">→</span></Link>
            <Link className="button-link quiet-link" href="/technology/">Review the architecture <span aria-hidden="true">→</span></Link>
          </div>
          <p className="hero-action-note"><span aria-hidden="true" /> Three working examples · No sign-in required</p>
          <ul className="proof-list" aria-label="Project highlights">
            <li><strong>3</strong><span>interactive workflows</span></li>
            <li><strong>10</strong><span>business profiles</span></li>
            <li><strong>Local-first</strong><span>inference option</span></li>
          </ul>
        </div>
        <div className="architecture-card" aria-label="System architecture overview">
          <div className="architecture-top"><span>WORKFLOW TRACE</span><span className="status"><i /> READY</span></div>
          <div className="trace-input"><small>USER INPUT</small><strong>Ask or speak</strong></div>
          <div className="trace-line" aria-hidden="true" />
          <div className="trace-grid">
            <div className="trace-node active"><b>01</b><span><small>ORCHESTRATE</small>LangGraph</span></div>
            <div className="trace-node"><b>02</b><span><small>RETRIEVE</small>MCP server</span></div>
            <div className="trace-node"><b>03</b><span><small>GENERATE</small>Ollama</span></div>
          </div>
          <div className="trace-output"><span><small>STREAMED RESULT</small>Answer + workflow events</span><b aria-hidden="true">✓</b></div>
          <p>Every node reports its state as the graph executes.</p>
        </div>
      </section>
      <section className="capability-strip" aria-label="Core capabilities">
        <div><span>01</span><strong>Visible orchestration</strong><p>Stream node-level status so users understand what the system is doing.</p></div>
        <div><span>02</span><strong>Bounded tool access</strong><p>The model picks its own lookups, but only from two read-only tools over fictional data.</p></div>
        <div><span>03</span><strong>Human checkpoints</strong><p>Pause a proposed action, review it, and explicitly approve or reject simulated execution.</p></div>
      </section>
      <section className="page-cta landing-cta">
        <div><p className="eyebrow">EXPLORE THE DATA</p><h2>Ten branches. Ten business stories.</h2><p>See the exact profiles supplied to the model, each presented as its own product-quality detail page.</p></div>
        <Link className="button-link primary-link" href="/documents/">Browse branch profiles →</Link>
      </section>
      <footer><span>Built as a portfolio demonstration of observable agent systems.</span><span><Link href="/technology/">Technology</Link> · <Link href="/faq/">FAQ</Link></span></footer>
    </main>
  );
}
