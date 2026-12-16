import { BROWSER_REQUEST_LIMIT, MAX_INPUT_CHARS } from "../../../lib/workflow.js";

const EXAMPLE_QUESTIONS = [
  "Which branch handles cold-chain logistics?",
  "Compare the Chicago and Denver offerings.",
  "Who coordinates national engagements?",
];
const EXAMPLE_ACTIONS = [
  "Prepare a fictional follow-up for Atlanta's cold-chain pilot.",
  "Draft a Denver field-services pilot for human review.",
];

export default function DemoForm({
  task,
  target,
  question,
  mode,
  features,
  wantSpeech,
  recording,
  processing,
  busy,
  hasAudio,
  backendReady,
  remainingRequests,
  sanitizationNotice,
  error,
  onTaskChange,
  onTargetChange,
  onQuestionChange,
  onExample,
  onToggleRecording,
  onSpeechChange,
  onSubmit,
}) {
  const disabled = busy || recording || processing;
  return (
    <form onSubmit={onSubmit}>
      <fieldset className="choices" disabled={disabled}>
        <legend>Choose an experience</legend>
        <div className="experience-options">
          <label className={`choice ${task === "assistant" ? "selected" : ""}`}>
            <input type="radio" name="experience" value="assistant" checked={task === "assistant"} onChange={() => onTaskChange("assistant")} />
            <span><strong>Document assistant</strong><small>Ask a question about the demo documents.</small></span>
          </label>
          <label className={`choice ${task === "translator" ? "selected" : ""}`}>
            <input type="radio" name="experience" value="translator" checked={task === "translator"} disabled={!features.translator} onChange={() => onTaskChange("translator")} />
            <span><strong>Translator</strong><small>Translate English text or speech.</small></span>
          </label>
          <label className={`choice ${task === "approval" ? "selected" : ""}`}>
            <input type="radio" name="experience" value="approval" checked={task === "approval"} onChange={() => onTaskChange("approval")} />
            <span><strong>Approval workflow</strong><small>Pause before a simulated business action.</small></span>
          </label>
        </div>
      </fieldset>
      {task !== "approval" && <fieldset className="choices language-options" disabled={disabled}>
        <legend>Output language</legend>
        <label><input type="radio" name="target" value="en" checked={target === "en"} onChange={() => onTargetChange("en")} /> English</label>
        <label><input type="radio" name="target" value="es" checked={target === "es"} onChange={() => onTargetChange("es")} /> Spanish</label>
      </fieldset>}
      <label htmlFor="question">{task === "assistant" ? "Ask about the documents in English" : task === "approval" ? "Describe a fictional action for review" : `Translate your English text or speech to ${target === "es" ? "Spanish" : "English"}`}</label>
      <p className="sanitization-disclosure">
        <strong>Automatic sanitization:</strong> Email addresses, phone numbers, web links, payment-card numbers, API keys or tokens, and common explicit language are replaced before processing. Detection is best-effort; do not enter private information.
      </p>
      {task === "assistant" && <div className="prompt-examples" aria-label="Example questions">
        {EXAMPLE_QUESTIONS.map((prompt) => <button key={prompt} type="button" disabled={disabled} onClick={() => onExample(prompt)}>{prompt}</button>)}
      </div>}
      {task === "approval" && <div className="prompt-examples" aria-label="Example actions">
        {EXAMPLE_ACTIONS.map((prompt) => <button key={prompt} type="button" disabled={disabled} onClick={() => onExample(prompt)}>{prompt}</button>)}
      </div>}
      <textarea
        id="question"
        maxLength={MAX_INPUT_CHARS}
        value={question}
        disabled={disabled}
        onChange={(event) => onQuestionChange(event.target.value)}
        placeholder={task === "assistant" ? "Which branch handles cold-chain logistics?" : task === "approval" ? "Prepare a fictional cold-chain pilot follow-up." : "Hello, how are you?"}
      />
      <div className="input-limits" aria-live="polite">
        <span>{question.length}/{MAX_INPUT_CHARS} characters</span>
        <span>{remainingRequests === null ? `Up to ${BROWSER_REQUEST_LIMIT} runs per browser every 24 hours` : `${remainingRequests}/${BROWSER_REQUEST_LIMIT} browser runs remaining`}</span>
      </div>
      {sanitizationNotice && <p className="sanitization-result" role="status">{sanitizationNotice}</p>}
      {task !== "approval" && <div className="controls">
        <button type="button" className="secondary" disabled={busy || processing || !backendReady || !features.voice} onClick={onToggleRecording}>{recording ? "Stop recording" : "🎙 Record voice"}</button>
        <label className="checkbox"><input type="checkbox" checked={wantSpeech && features.voice} disabled={disabled || !features.voice} onChange={(event) => onSpeechChange(event.target.checked)} /> Spoken output</label>
      </div>}
      {task !== "approval" && <p className="hint" aria-live="polite">
        {processing ? "Processing recording..." : hasAudio ? "Recording ready (up to 20 seconds). Type to replace it." : mode === "hosted" ? "Hosted voice uses your browser; availability varies." : "Record up to 20 seconds; microphone access requires permission."}
      </p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button disabled={disabled || !backendReady || remainingRequests === 0} type="submit">{busy ? "Running workflow..." : !backendReady ? "Backend required" : remainingRequests === 0 ? "Browser limit reached" : "Run the workflow →"}</button>
    </form>
  );
}
