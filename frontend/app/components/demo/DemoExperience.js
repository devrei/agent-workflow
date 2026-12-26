"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { recordingToBase64 } from "../../audio.js";
import {
  BROWSER_REQUEST_LIMIT,
  consumeBrowserQuota,
  friendlyRequestError,
  INITIAL_NODES,
  MAX_INPUT_CHARS,
  readNdjsonStream,
  readBrowserQuota,
  responseErrorMessage,
  workflowSteps,
} from "../../../lib/workflow.js";
import DemoForm from "./DemoForm.js";
import WorkflowPanel from "./WorkflowPanel.js";
import { sanitizeUserInput } from "../../../lib/sanitize.js";
import {
  anonymousVisitorId,
  initializeAnalytics,
  trackProductEvent,
} from "../../../lib/analytics.js";

const API_URL = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

export default function DemoExperience() {
  const [question, setQuestion] = useState("");
  const [mode, setMode] = useState("");
  const [features, setFeatures] = useState({ hosted_ai: true, translator: true, voice: true });
  const [task, setTask] = useState("assistant");
  const [target, setTarget] = useState("en");
  const [wantSpeech, setWantSpeech] = useState(true);
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [audioInput, setAudioInput] = useState("");
  const [nodes, setNodes] = useState(() => ({ ...INITIAL_NODES }));
  const [documents, setDocuments] = useState([]);
  const [choices, setChoices] = useState([]);
  const [stopped, setStopped] = useState(null);
  const [answer, setAnswer] = useState("");
  const [originalText, setOriginalText] = useState("");
  const [answerLanguage, setAnswerLanguage] = useState("en");
  const [audioOutput, setAudioOutput] = useState("");
  const [browserPlayback, setBrowserPlayback] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [remainingRequests, setRemainingRequests] = useState(BROWSER_REQUEST_LIMIT);
  const [sanitizationNotice, setSanitizationNotice] = useState("");
  const [proposal, setProposal] = useState("");
  const [workflowId, setWorkflowId] = useState("");
  const [audit, setAudit] = useState([]);
  const recorder = useRef(null);
  const timer = useRef(null);
  const visitorId = useRef("");
  const activeNode = useRef(null);

  function clearResult() {
    setNodes({ ...INITIAL_NODES });
    setDocuments([]);
    setChoices([]);
    setStopped(null);
    setAnswer("");
    setOriginalText("");
    setAudioOutput("");
    setBrowserPlayback(false);
    setError("");
    setSubmitted(false);
    setSanitizationNotice("");
    setProposal("");
    setWorkflowId("");
    setAudit([]);
    activeNode.current = null;
    window.speechSynthesis?.cancel();
  }

  function handleWorkflowEvent(data) {
    if (data.type === "node") {
      activeNode.current = data.status === "running" ? data.node : null;
      setNodes((current) => ({ ...current, [data.node]: data.status }));
      if (data.documents) setDocuments(data.documents);
      if (data.transcript) setQuestion(data.transcript);
    } else if (data.type === "step") {
      setChoices((current) => [...current, data]);
    } else if (data.type === "stopped") {
      setStopped(data);
    } else if (data.type === "approval_required") {
      activeNode.current = null;
      setProposal(data.proposal);
      setWorkflowId(data.workflow_id);
      setAudit(data.audit || []);
      setNodes((current) => ({ ...current, approval: "paused" }));
    } else if (data.type === "result") {
      activeNode.current = null;
      setAnswer(data.answer);
      setOriginalText(data.original_text || "");
      setAnswerLanguage(target);
      setAudioOutput(data.audio || "");
      setBrowserPlayback(task !== "approval" && wantSpeech && mode === "hosted");
      setWorkflowId("");
      if (data.audit) setAudit(data.audit);
    } else if (data.type === "error") {
      if (activeNode.current) {
        setNodes((current) => ({ ...current, [activeNode.current]: "failed" }));
      }
      setNodes((current) => ({ ...current, error: "failed" }));
      throw new Error(data.message);
    }
    return data.type;
  }

  useEffect(() => {
    const controller = new AbortController();
    visitorId.current = anonymousVisitorId(window.localStorage);
    initializeAnalytics(visitorId.current);
    setRemainingRequests(readBrowserQuota(window.localStorage).remaining);
    fetch(`${API_URL}/api/config`, {
      signal: controller.signal,
      headers: { "X-Toolbench-Visitor": visitorId.current },
    })
      .then((response) => {
        if (!response.ok) throw new Error("Configuration unavailable.");
        return response.json();
      })
      .then((data) => {
        const nextFeatures = { hosted_ai: true, translator: true, voice: true, ...data.features };
        setMode(data.mode);
        setFeatures(nextFeatures);
        trackProductEvent("demo_configured", { mode: data.mode, ...nextFeatures });
      })
      .catch((reason) => {
        if (reason.name !== "AbortError") setMode("unavailable");
      });
    return () => {
      controller.abort();
      clearTimeout(timer.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
      else recorder.current?.abort?.();
      window.speechSynthesis?.cancel();
    };
  }, []);

  async function toggleRecording() {
    setError("");
    if (recording) {
      clearTimeout(timer.current);
      recorder.current?.stop();
      return;
    }
    if (!features.voice) {
      setError("Voice features are temporarily disabled.");
      return;
    }

    // Hosted deployments use browser speech APIs because the hosted Ollama
    // endpoint does not expose the audio routes used by the local workflow.
    if (mode === "hosted") {
      const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Recognition) {
        setError("Speech recognition is not available in this browser. You can type instead.");
        return;
      }
      const recognition = new Recognition();
      recognition.lang = "en-US";
      recognition.onresult = (event) => {
        setQuestion(event.results[0][0].transcript.slice(0, MAX_INPUT_CHARS));
        setAudioInput("");
      };
      recognition.onerror = (event) => setError(`Browser speech recognition failed: ${event.error}.`);
      recognition.onend = () => { setRecording(false); recorder.current = null; };
      recorder.current = recognition;
      try {
        recognition.start();
        setRecording(true);
      } catch {
        recorder.current = null;
        setError("Could not start browser speech recognition.");
      }
      return;
    }

    if (mode !== "local" || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError("Microphone recording is unavailable. Use HTTPS or localhost and a supported browser.");
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const media = new MediaRecorder(stream);
      const chunks = [];
      media.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      media.onerror = () => setError("Microphone recording failed.");
      media.onstop = async () => {
        clearTimeout(timer.current);
        stream.getTracks().forEach((track) => track.stop());
        recorder.current = null;
        setRecording(false);
        setProcessing(true);
        try {
          setAudioInput(await recordingToBase64(new Blob(chunks, { type: media.mimeType })));
          setQuestion("");
        } catch {
          setError("Could not process the recording. Please try again or type your question.");
        } finally {
          setProcessing(false);
        }
      };
      recorder.current = media;
      media.start();
      setRecording(true);
      timer.current = setTimeout(() => { if (media.state === "recording") media.stop(); }, 20_000);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      recorder.current = null;
      setError("Could not start the microphone. Check microphone permissions.");
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (!["local", "hosted"].includes(mode)) {
      setError("The AI backend is not connected. Start the local API or configure the hosted API URL.");
      return;
    }
    const sanitized = sanitizeUserInput(question);
    const text = sanitized.text.trim().slice(0, MAX_INPUT_CHARS);
    if (!text && !audioInput) {
      setError("Enter text or record your voice.");
      return;
    }
    if (sanitized.categories.length) {
      setQuestion(text);
      setSanitizationNotice(`Removed before sending: ${sanitized.categories.join(", ")}.`);
    }
    const quota = consumeBrowserQuota(window.localStorage);
    if (!quota.allowed) {
      setRemainingRequests(0);
      setError("This browser has used its 25 demo runs for the last 24 hours. Try again later.");
      return;
    }
    setRemainingRequests(quota.remaining);

    setSubmitted(true);
    setBusy(true);
    setError("");
    setAnswer("");
    setOriginalText("");
    setAudioOutput("");
    setBrowserPlayback(false);
    setDocuments([]);
    setChoices([]);
    setStopped(null);
    setNodes({ ...INITIAL_NODES });
    setProposal("");
    setWorkflowId("");
    setAudit([]);
    activeNode.current = null;
    let terminalEvent = "";
    trackProductEvent("workflow_started", {
      task, target, input: audioInput ? "audio" : "text", mode,
      speech: task !== "approval" && wantSpeech && features.voice,
    });

    try {
      const response = await fetch(`${API_URL}/api/workflow/stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Toolbench-Visitor": visitorId.current,
        },
        body: JSON.stringify({
          task,
          question: audioInput ? "" : text,
          audio: audioInput || null,
          source: "en",
          target,
          speak: task !== "approval" && wantSpeech && features.voice && mode === "local",
        }),
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
      await readNdjsonStream(response.body, (data) => {
        const eventType = handleWorkflowEvent(data);
        if (["result", "approval_required"].includes(eventType)) terminalEvent = eventType;
      });
      if (!terminalEvent) throw new Error("The workflow ended without a result.");
      if (terminalEvent === "result") {
        trackProductEvent("workflow_completed", {
          task, target, input: audioInput ? "audio" : "text", mode,
          speech: task !== "approval" && wantSpeech && features.voice,
        });
      }
    } catch (reason) {
      if (activeNode.current) {
        setNodes((current) => ({ ...current, [activeNode.current]: "failed" }));
      }
      setError(friendlyRequestError(reason));
      trackProductEvent("workflow_failed", {
        task, target, input: audioInput ? "audio" : "text", mode, reason: "workflow_error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function decide(approved) {
    if (!workflowId || busy) return;
    const pendingWorkflowId = workflowId;
    setBusy(true);
    setError("");
    activeNode.current = null;
    let receivedResult = false;
    try {
      const response = await fetch(`${API_URL}/api/approval/${pendingWorkflowId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approved }),
      });
      if (!response.ok) {
        if ([404, 409].includes(response.status)) setWorkflowId("");
        throw new Error(await responseErrorMessage(response));
      }
      await readNdjsonStream(response.body, (data) => {
        if (handleWorkflowEvent(data) === "result") receivedResult = true;
      });
      if (!receivedResult) throw new Error("The approval workflow ended without a result.");
      trackProductEvent("workflow_completed", {
        task: "approval", target: "en", input: "text", mode, speech: false,
      });
    } catch (reason) {
      setError(friendlyRequestError(reason));
      trackProductEvent("workflow_failed", {
        task: "approval", target: "en", input: "text", mode, reason: "decision_error",
      });
    } finally {
      setBusy(false);
    }
  }

  function speakInBrowser() {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setError("Speech playback is unavailable in this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(answer);
    utterance.lang = answerLanguage === "es" ? "es-MX" : "en-US";
    utterance.onerror = () => setError("Browser speech playback failed.");
    window.speechSynthesis.speak(utterance);
  }

  function changeTask(nextTask) {
    setTask(nextTask);
    setTarget(nextTask === "translator" ? "es" : "en");
    clearResult();
  }

  function replaceText(nextQuestion) {
    setQuestion(nextQuestion.slice(0, MAX_INPUT_CHARS));
    setAudioInput("");
    clearResult();
  }

  const backendReady = ["local", "hosted"].includes(mode)
    && (mode !== "hosted" || features.hosted_ai);
  const steps = workflowSteps({
    hasAudio: Boolean(audioInput), task, target, wantSpeech: wantSpeech && features.voice, mode,
  });

  return (
    <main className="demo-page">
      <section className="demo-intro">
        <div><p className="eyebrow">INTERACTIVE DEMO</p><h1>Run the<br /><em>workflow.</em></h1></div>
        <p>Ask about fictional business branches and watch the AI choose what to look up, translate text and speech, or pause an action for human approval. The backend graph reports each active step in real time.</p>
      </section>
      <p className={`notice ${mode === "unavailable" ? "notice-error" : ""}`}>
        <span>
          <strong>{mode === "local" ? "Local Ollama" : mode === "hosted" ? "Hosted Ollama" : mode === "unavailable" ? "Backend unavailable" : "Checking backend..."}</strong>
          {mode === "unavailable" ? " · Connect the FastAPI service to run the interactive workflow." : <> · Don&apos;t enter private information. {mode === "hosted" ? "Browser speech recognition may send audio to the browser provider; text goes to the model provider." : "Local Ollama can also use cloud models."}</>}
        </span>
        {mode === "hosted" && (
          <span className="hosting-badge" title="The free API service may take up to a minute to wake after inactivity.">
            API on Render · Free tier
          </span>
        )}
      </p>
      <div className="demo-grid">
        <DemoForm
          task={task} target={target} question={question} mode={mode} wantSpeech={wantSpeech}
          features={features}
          recording={recording} processing={processing} busy={busy} hasAudio={Boolean(audioInput)}
          backendReady={backendReady} remainingRequests={remainingRequests} error={error}
          sanitizationNotice={sanitizationNotice} onTaskChange={changeTask}
          onTargetChange={(value) => { setTarget(value); clearResult(); }} onQuestionChange={replaceText}
          onExample={replaceText} onToggleRecording={() => { if (!recording) clearResult(); toggleRecording(); }}
          onSpeechChange={(value) => { setWantSpeech(value); clearResult(); }} onSubmit={submit}
        />
        <WorkflowPanel
          steps={steps} nodes={nodes} submitted={submitted} answer={answer} task={task} target={target}
          originalText={originalText} answerLanguage={answerLanguage} documents={documents}
          choices={choices} stopped={stopped}
          audioOutput={audioOutput} browserPlayback={browserPlayback} onBrowserPlayback={speakInBrowser}
          proposal={proposal} workflowId={workflowId} audit={audit} busy={busy} onDecision={decide}
          mode={mode}
        />
      </div>
      <footer><span>Built as a portfolio demonstration of observable agent systems.</span><span>Fictional data · <Link href="/documents/">Explore the source documents</Link></span></footer>
    </main>
  );
}
