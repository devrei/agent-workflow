"""LangGraph definition and projection of graph updates into public events."""

import logging
import base64
import time
from collections.abc import AsyncIterator
from typing import NotRequired, TypedDict

from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph

from backend import agent, tool_agent
from backend.sanitization import sanitize_text
from backend.telemetry import record_workflow, span

logger = logging.getLogger(__name__)


class GraphState(TypedDict):
    question: str
    task: NotRequired[str]
    target: NotRequired[str]
    source: NotRequired[str]
    audio: NotRequired[bytes | None]
    speak: NotRequired[bool]
    speech: NotRequired[bytes]
    messages: NotRequired[list[dict]]
    calls: NotRequired[list[tool_agent.ToolCall]]
    rounds: NotRequired[int]
    steps: NotRequired[list[tool_agent.Step]]
    documents: NotRequired[list[str]]
    answer: NotRequired[str]
    original_text: NotRequired[str]
    error: NotRequired[bool]


async def transcribe_node(state: GraphState) -> dict:
    get_stream_writer()({"type": "node", "node": "transcribe", "status": "running"})
    try:
        audio = state.get("audio")
        if not audio:
            raise agent.AgentError("Audio is missing.")
        with span("agent.node.transcribe", **{"agent.source_language": state.get("source", "en")}):
            transcript = await agent.transcribe_audio(audio, state.get("source", "en"))
        return {"question": sanitize_text(transcript).strip()[:300]}
    except agent.AgentError:
        logger.exception("Transcription failed")
        return {"error": True}


async def agent_node(state: GraphState) -> dict:
    """Ask the model for its next move: more lookups, or the answer."""
    get_stream_writer()({"type": "node", "node": "agent", "status": "running"})
    messages = state.get("messages") or tool_agent.first_messages(state["question"])
    rounds = state.get("rounds", 0)
    try:
        with span("agent.node.agent", **{"agent.lookup_rounds": rounds}) as current:
            decision = await tool_agent.decide(messages, rounds)
            current.set_attribute("agent.tool_calls", len(decision["calls"]))
    except agent.AgentError:
        logger.exception("Ollama generation failed")
        return {"error": True}
    if "answer" in decision:
        return {"answer": decision["answer"], "calls": []}
    return {"messages": [*messages, decision["message"]], "calls": decision["calls"]}


async def tools_node(state: GraphState) -> dict:
    """Run the lookups the model chose and hand the results back to it."""
    get_stream_writer()({"type": "node", "node": "tools", "status": "running"})
    round_number = state.get("rounds", 0) + 1
    try:
        with span("agent.node.tools", **{
            "agent.lookup_rounds": round_number, "agent.tool_calls": len(state["calls"]),
        }):
            results, steps, titles = await tool_agent.look_up(state["calls"], round_number)
    except agent.AgentError:
        logger.exception("MCP lookup failed")
        return {"error": True}
    return {
        "messages": [*state["messages"], *results],
        "rounds": round_number,
        "steps": steps,
        "documents": list(dict.fromkeys([*state.get("documents", []), *titles])),
    }


async def translate_node(state: GraphState) -> dict:
    get_stream_writer()({"type": "node", "node": "translate", "status": "running"})
    try:
        original_text = state.get("answer", state["question"])
        with span("agent.node.translate", **{"agent.target_language": state.get("target", "en")}):
            return {
                "original_text": original_text,
                "answer": await agent.translate_text(original_text, state.get("target", "en")),
            }
    except agent.AgentError:
        logger.exception("Translation failed")
        return {"error": True}


async def speak_node(state: GraphState) -> dict:
    get_stream_writer()({"type": "node", "node": "speak", "status": "running"})
    try:
        with span("agent.node.speak"):
            return {"speech": await agent.synthesize_speech(state["answer"])}
    except agent.AgentError:
        logger.exception("Speech generation failed")
        return {"error": True}


def finish_node(state: GraphState) -> dict:
    return {
        "answer": state["answer"],
        **({"original_text": state["original_text"]} if "original_text" in state else {}),
        **({"speech": state["speech"]} if state.get("speech") else {}),
    }


def error_node(state: GraphState) -> dict:
    return {}


def initial_node(state: GraphState) -> str:
    if state.get("audio"):
        return "transcribe"
    return "translate" if state.get("task") == "translator" else "agent"


def next_after_transcribe(state: GraphState) -> str:
    if state.get("error"):
        return "error"
    return "translate" if state.get("task") == "translator" else "agent"


def next_after_tools(state: GraphState) -> str:
    return "error" if state.get("error") else "agent"


def next_after_agent(state: GraphState) -> str:
    if state.get("error"):
        return "error"
    if state.get("calls"):
        return "tools"
    if state.get("target", "en") == "es":
        return "translate"
    return "speak" if state.get("speak") else "finish"


def next_after_translate(state: GraphState) -> str:
    if state.get("error"):
        return "error"
    return "speak" if state.get("speak") else "finish"


def next_after_speak(state: GraphState) -> str:
    return "error" if state.get("error") else "finish"


def build_graph():
    """Build the explicit workflow so routing remains separate from transport."""
    builder = StateGraph(GraphState)
    builder.add_node("transcribe", transcribe_node)
    builder.add_node("agent", agent_node)
    builder.add_node("tools", tools_node)
    builder.add_node("translate", translate_node)
    builder.add_node("speak", speak_node)
    builder.add_node("finish", finish_node)
    builder.add_node("error", error_node)
    builder.add_conditional_edges(START, initial_node, {"transcribe": "transcribe", "agent": "agent", "translate": "translate"})
    builder.add_conditional_edges("transcribe", next_after_transcribe, {"agent": "agent", "translate": "translate", "error": "error"})
    builder.add_conditional_edges("agent", next_after_agent, {"tools": "tools", "translate": "translate", "speak": "speak", "finish": "finish", "error": "error"})
    builder.add_conditional_edges("tools", next_after_tools, {"agent": "agent", "error": "error"})
    builder.add_conditional_edges("translate", next_after_translate, {"speak": "speak", "finish": "finish", "error": "error"})
    builder.add_conditional_edges("speak", next_after_speak, {"finish": "finish", "error": "error"})
    builder.add_edge("finish", END)
    builder.add_edge("error", END)
    return builder.compile()


graph = build_graph()


async def _stream_agent_events(
    question: str, *, task: str = "assistant", target: str = "en",
    source: str = "en", audio: bytes | None = None, speak: bool = False,
) -> AsyncIterator[dict]:
    """Run the graph and expose only sanitized, UI-facing progress events."""
    rounds = 0
    try:
        async for part in graph.astream(
            {"question": question, "task": task, "target": target, "source": source,
             "audio": audio, "speak": speak}, stream_mode=["custom", "updates"], version="v2"
        ):
            if part["type"] == "custom":
                yield part["data"]
            elif part["type"] == "updates":
                for node, update in part["data"].items():
                    if node == "error":
                        yield {"type": "error", "message": "The AI or demo tools are unavailable."}
                    elif update.get("error"):
                        yield {"type": "node", "node": node, "status": "failed"}
                    elif node == "tools":
                        for step in update["steps"]:
                            yield {"type": "step", **step}
                        rounds = update["rounds"]
                        yield {
                            "type": "node", "node": node, "status": "complete",
                            "documents": update["documents"],
                        }
                    elif node == "agent":
                        yield {"type": "node", "node": node, "status": "complete"}
                        if "answer" in update:
                            if not rounds:
                                yield {"type": "node", "node": "tools", "status": "skipped"}
                            yield {"type": "stopped", "rounds": rounds, "reason": (
                                "limit" if rounds >= tool_agent.MAX_LOOKUP_ROUNDS else "answered"
                            )}
                    elif node == "transcribe":
                        yield {"type": "node", "node": node, "status": "complete", "transcript": update["question"]}
                    elif node in {"translate", "speak"}:
                        yield {"type": "node", "node": node, "status": "complete"}
                    elif node == "finish":
                        result = {"type": "result", "answer": update["answer"]}
                        if "original_text" in update:
                            result["original_text"] = update["original_text"]
                        if update.get("speech"):
                            result["audio"] = base64.b64encode(update["speech"]).decode("ascii")
                        yield result
    except Exception:
        logger.exception("Graph execution failed")
        yield {"type": "error", "message": "The AI or demo tools are unavailable."}


async def stream_agent(
    question: str, *, task: str = "assistant", target: str = "en",
    source: str = "en", audio: bytes | None = None, speak: bool = False,
) -> AsyncIterator[dict]:
    """Trace one complete workflow without recording its user-provided content."""
    started = time.monotonic()
    status = "completed"
    with span("agent.workflow", **{
        "agent.task": task,
        "agent.target_language": target,
        "agent.has_audio": bool(audio),
        "agent.speech_requested": speak,
        "agent.streaming": True,
    }):
        try:
            async for event in _stream_agent_events(
                question, task=task, target=target, source=source, audio=audio, speak=speak,
            ):
                if event.get("type") == "error":
                    status = "failed"
                yield event
        finally:
            record_workflow(task=task, status=status, duration=time.monotonic() - started)


async def run_agent(question: str) -> dict:
    """Compatibility wrapper for callers that need one completed answer."""
    documents = []
    tools_used = []
    answer = None
    async for event in stream_agent(question):
        if event["type"] == "error":
            raise agent.AgentError(event["message"])
        if event["type"] == "step" and event["tool"] not in tools_used:
            tools_used.append(event["tool"])
        if event.get("node") == "tools" and event.get("status") == "complete":
            documents = event["documents"]
        if event["type"] == "result":
            answer = event["answer"]
    if answer is None:
        raise agent.AgentError("Graph completed without an answer.")
    return {"answer": answer, "tools_used": tools_used, "documents_provided": documents}
