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
  audioOutput,
  browserPlayback,
  onBrowserPlayback,
  proposal,
  workflowId,
  audit,
  busy,
  onDecision,
}) {
  return (
    <div className="workflow-column">
      <section className="graph-section" aria-label="Live workflow">
        <div className="section-heading"><h2>Live workflow</h2><span>LANGGRAPH</span></div>
        <p className="hint">Nodes update as the backend executes them. Browser speech runs outside the graph.</p>
        <ol className="workflow-list" role="list" aria-live="polite">
          <li className="node start"><b aria-hidden="true">01</b><span>Input</span><small>{submitted ? "Submitted" : "Ready"}</small></li>
          {steps.map(([name, label], index) => <li className={`node ${nodes[name]}`} key={name}><b aria-hidden="true">{String(index + 2).padStart(2, "0")}</b><span>{label}</span><small>{nodes[name]}</small></li>)}
        </ol>
        <p className={`error-path ${nodes.error === "failed" ? "visible" : ""}`}>Error path · workflow stopped</p>
      </section>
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
          {documents.length > 0 && <small>MCP documents provided: {documents.join(", ")}. These are not verified citations.</small>}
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
