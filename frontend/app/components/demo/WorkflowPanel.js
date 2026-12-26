import { describeStep, describeStop, stageIntegrations } from "../../../lib/workflow.js";

function IntegrationTags({ stage, mode }) {
  return <span className="node-integrations" aria-label={`Integrations used by ${stage}`}>
    {stageIntegrations(stage, mode).map(({ service, purpose }) => (
      <span className="integration-chip" key={`${service}-${purpose}`}>
        <strong>{service}</strong><em>{purpose}</em>
      </span>
    ))}
  </span>;
}

function AgentChoices({ choices, stopped }) {
  return <section className="agent-choices" aria-label="What the AI chose">
    <div className="section-heading"><h2>What the AI chose</h2><span>{choices.length} {choices.length === 1 ? "LOOKUP" : "LOOKUPS"}</span></div>
    <ol aria-live="polite">
      {choices.map((choice, index) => {
        const { action, outcome } = describeStep(choice);
        return <li className={choice.ok ? "" : "refused"} key={index}>
          <small>Round {choice.round}</small><strong>{action}</strong><span>{outcome}</span>
        </li>;
      })}
      {stopped && <li className="stopped"><small>Done</small><strong>{describeStop(stopped)}</strong></li>}
    </ol>
  </section>;
}

export default function WorkflowPanel({
  steps,
  nodes,
  submitted,
  answer,
  task,
  target,
  originalText,
  answerLanguage,
  documents,
  choices,
  stopped,
  audioOutput,
  browserPlayback,
  onBrowserPlayback,
  proposal,
  workflowId,
  audit,
  busy,
  onDecision,
  mode,
}) {
  return (
    <div className="workflow-column">
      <section className="graph-section" aria-label="Live workflow">
        <div className="section-heading"><h2>Live workflow</h2><span>LANGGRAPH</span></div>
        <p className="hint">Each node shows the service used at that stage. Optional hosted integrations apply when configured; browser speech runs outside the graph.</p>
        <div className="integration-map" aria-label="Integration checkpoints">
          <div><small>PRE-RUN</small><strong>LaunchDarkly</strong><span>feature gates</span></div>
          <div><small>ADMISSION</small><strong>Upstash</strong><span>limits + leases</span></div>
          <div><small>THROUGHOUT</small><strong>OTel → Grafana</strong><span>traces + metrics</span></div>
          <div><small>BROWSER</small><strong>Amplitude</strong><span>lifecycle events</span></div>
        </div>
        <ol className="workflow-list" role="list" aria-live="polite">
          <li className="node start">
            <b aria-hidden="true">01</b>
            <span className="node-content"><span className="node-title">Input</span><IntegrationTags stage="input" mode={mode} /></span>
            <small>{submitted ? "Submitted" : "Ready"}</small>
          </li>
          {steps.map(([name, label], index) => <li className={`node ${nodes[name]}`} key={name}>
            <b aria-hidden="true">{String(index + 2).padStart(2, "0")}</b>
            <span className="node-content"><span className="node-title">{label}</span><IntegrationTags stage={name} mode={mode} /></span>
            <small>{nodes[name]}</small>
          </li>)}
        </ol>
        <p className={`error-path ${nodes.error === "failed" ? "visible" : ""}`}>Error path · workflow stopped</p>
      </section>
      {(choices.length > 0 || stopped) && <AgentChoices choices={choices} stopped={stopped} />}
      {proposal && <section className="approval-card" aria-live="polite">
        <p className="eyebrow">HUMAN CHECKPOINT</p>
        <h2>Review the proposed action</h2>
        <p>{proposal}</p>
        {workflowId && <div className="approval-actions">
          <button type="button" disabled={busy} onClick={() => onDecision(true)}>Approve simulation</button>
          <button className="secondary" type="button" disabled={busy} onClick={() => onDecision(false)}>Reject</button>
        </div>}
        <small>This demo never writes to an external business system.</small>
      </section>}
      <section className={`answer ${answer ? "has-answer" : "answer-empty"}`} aria-live="polite">
        {answer ? <>
          <h2>{task === "translator" ? "Translation" : "Answer"}</h2>
          {(audioOutput || browserPlayback) && <div className="answer-audio">
            <span>Spoken response</span>
            {audioOutput && <audio controls src={`data:audio/wav;base64,${audioOutput}`}>Your browser cannot play this audio.</audio>}
            {browserPlayback && <button className="secondary" type="button" onClick={onBrowserPlayback}>Play browser speech</button>}
          </div>}
          {target === "es" && originalText && <><h3>{task === "translator" ? "English input" : "English answer"}</h3><p lang="en">{originalText}</p><h3>Spanish translation</h3></>}
          <p lang={answerLanguage}>{answer}</p>
          {documents.length > 0 && <small>Profiles the AI read: {documents.join(", ")}. These are not verified citations.</small>}
        </> : <>
          <span className="answer-placeholder-icon" aria-hidden="true">AI</span>
          <div><p className="eyebrow">AI RESPONSE</p><h2>The answer will appear here.</h2><p>Run the workflow to generate an answer from the fictional business profiles.</p></div>
        </>}
      </section>
      {audit.length > 0 && <section className="audit-trail" aria-label="Decision audit trail">
        <div className="section-heading"><h2>Audit trail</h2><span>CONTENT-FREE</span></div>
        <ol>{audit.map((item, index) => <li key={`${item.event}-${index}`}><span>{item.event.replaceAll("_", " ")}</span><time dateTime={item.at}>{item.at}</time></li>)}</ol>
      </section>}
    </div>
  );
}
