"""Checkpointed, human-approved simulation with an ephemeral audit trail."""

import logging
import secrets
import time
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from datetime import datetime, timezone
from threading import Lock
from typing import NotRequired, TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

from backend import agent
from backend.telemetry import record_approval_decision, record_workflow, span

logger = logging.getLogger(__name__)
SESSION_TTL_SECONDS = 15 * 60
MAX_SESSIONS = 100


class ApprovalState(TypedDict):
    question: str
    documents: NotRequired[list[agent.ProfileDocument]]
    proposal: NotRequired[str]
    approved: NotRequired[bool]
    outcome: NotRequired[str]
    error: NotRequired[bool]


class AuditEntry(TypedDict):
    event: str
    at: str


@dataclass
class ApprovalSession:
    created_at: float
    status: str = "running"
    audit: list[AuditEntry] = field(default_factory=list)


_sessions: dict[str, ApprovalSession] = {}
_sessions_lock = Lock()


def _timestamp() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _purge_expired(now: float) -> None:
    expired = [
        workflow_id for workflow_id, session in _sessions.items()
        if now - session.created_at >= SESSION_TTL_SECONDS
    ]
    for workflow_id in expired:
        del _sessions[workflow_id]
        _delete_checkpoint(workflow_id)


def _delete_checkpoint(workflow_id: str) -> None:
    graph = globals().get("approval_graph")
    if graph is not None:
        graph.checkpointer.delete_thread(workflow_id)


def create_session() -> str:
    """Create an opaque, short-lived handle without storing user content."""
    now = time.monotonic()
    with _sessions_lock:
        _purge_expired(now)
        if len(_sessions) >= MAX_SESSIONS:
            oldest = min(_sessions, key=lambda key: _sessions[key].created_at)
            del _sessions[oldest]
            _delete_checkpoint(oldest)
        workflow_id = secrets.token_urlsafe(18)
        _sessions[workflow_id] = ApprovalSession(
            created_at=now,
            audit=[{"event": "workflow_started", "at": _timestamp()}],
        )
    return workflow_id


def record_event(workflow_id: str, event: str, *, status: str | None = None) -> list[AuditEntry]:
    with _sessions_lock:
        session = _sessions.get(workflow_id)
        if session is None:
            raise KeyError(workflow_id)
        session.audit.append({"event": event, "at": _timestamp()})
        if status:
            session.status = status
        logger.info("Approval audit event", extra={"approval_event": event})
        return [dict(item) for item in session.audit]


def claim_decision(workflow_id: str, approved: bool) -> list[AuditEntry]:
    """Atomically accept exactly one decision for a live paused workflow."""
    now = time.monotonic()
    with _sessions_lock:
        _purge_expired(now)
        session = _sessions.get(workflow_id)
        if session is None:
            raise KeyError(workflow_id)
        if session.status != "pending":
            raise ValueError("This workflow is no longer waiting for a decision.")
        session.status = "resuming"
        session.audit.append({
            "event": "proposal_approved" if approved else "proposal_rejected",
            "at": _timestamp(),
        })
        logger.info(
            "Approval audit event",
            extra={"approval_event": "proposal_approved" if approved else "proposal_rejected"},
        )
        return [dict(item) for item in session.audit]


def audit_for(workflow_id: str) -> list[AuditEntry]:
    with _sessions_lock:
        session = _sessions.get(workflow_id)
        if session is None:
            raise KeyError(workflow_id)
        return [dict(item) for item in session.audit]


def session_age(workflow_id: str) -> float:
    with _sessions_lock:
        session = _sessions.get(workflow_id)
        if session is None:
            raise KeyError(workflow_id)
        return max(0.0, time.monotonic() - session.created_at)


def clear_sessions() -> None:
    """Reset process-local demo state in tests."""
    with _sessions_lock:
        workflow_ids = list(_sessions)
        _sessions.clear()
        for workflow_id in workflow_ids:
            _delete_checkpoint(workflow_id)


def delete_terminal_checkpoint(workflow_id: str) -> None:
    with _sessions_lock:
        session = _sessions.get(workflow_id)
        if session and session.status in {"completed", "failed"}:
            _delete_checkpoint(workflow_id)


async def documents_node(state: ApprovalState) -> dict:
    get_stream_writer()({"type": "node", "node": "documents", "status": "running"})
    try:
        with span("agent.node.documents", **{"agent.tool": "list_demo_documents"}):
            return {"documents": await agent.read_documents()}
    except agent.AgentError:
        logger.exception("Approval document retrieval failed")
        return {"error": True}


async def propose_node(state: ApprovalState) -> dict:
    get_stream_writer()({"type": "node", "node": "propose", "status": "running"})
    try:
        with span("agent.node.propose", **{"agent.document_count": len(state["documents"])}):
            return {"proposal": await agent.propose_action(state["question"], state["documents"])}
    except agent.AgentError:
        logger.exception("Action proposal failed")
        return {"error": True}


def approval_node(state: ApprovalState) -> dict:
    decision = interrupt({"proposal": state["proposal"]})
    approved = decision.get("approved") if isinstance(decision, dict) else decision
    return {"approved": approved is True}


def execute_node(state: ApprovalState) -> dict:
    get_stream_writer()({"type": "node", "node": "execute", "status": "running"})
    return {
        "outcome": "Approved. The fictional follow-up action was simulated; no external system was changed."
    }


def reject_node(state: ApprovalState) -> dict:
    return {"outcome": "Rejected. The proposed action was not simulated and no external system was changed."}


def error_node(state: ApprovalState) -> dict:
    return {}


def route_after_work(state: ApprovalState) -> str:
    return "error" if state.get("error") else "next"


def route_decision(state: ApprovalState) -> str:
    return "execute" if state.get("approved") else "reject"


def build_approval_graph():
    builder = StateGraph(ApprovalState)
    builder.add_node("documents", documents_node)
    builder.add_node("propose", propose_node)
    builder.add_node("approval", approval_node)
    builder.add_node("execute", execute_node)
    builder.add_node("reject", reject_node)
    builder.add_node("error", error_node)
    builder.add_edge(START, "documents")
    builder.add_conditional_edges("documents", route_after_work, {"next": "propose", "error": "error"})
    builder.add_conditional_edges("propose", route_after_work, {"next": "approval", "error": "error"})
    builder.add_conditional_edges("approval", route_decision, {"execute": "execute", "reject": "reject"})
    builder.add_edge("execute", END)
    builder.add_edge("reject", END)
    builder.add_edge("error", END)
    return builder.compile(checkpointer=InMemorySaver())


approval_graph = build_approval_graph()


def _config(workflow_id: str) -> dict:
    return {"configurable": {"thread_id": workflow_id}}


async def _project_parts(parts, workflow_id: str) -> AsyncIterator[dict]:
    async for part in parts:
        if part["type"] == "custom":
            yield part["data"]
            continue
        if part["type"] != "updates":
            continue
        for node, update in part["data"].items():
            if node == "__interrupt__":
                proposal = update[0].value["proposal"]
                audit = record_event(workflow_id, "approval_requested", status="pending")
                yield {
                    "type": "approval_required", "workflow_id": workflow_id,
                    "proposal": proposal, "audit": audit,
                }
            elif node == "error":
                record_event(workflow_id, "workflow_failed", status="failed")
                record_workflow(task="approval", status="failed", duration=session_age(workflow_id))
                yield {"type": "error", "message": "The AI or demo tools are unavailable."}
            elif update.get("error"):
                yield {"type": "node", "node": node, "status": "failed"}
            elif node == "documents":
                yield {
                    "type": "node", "node": node, "status": "complete",
                    "documents": [item["title"] for item in update["documents"]],
                }
            elif node == "propose":
                yield {"type": "node", "node": node, "status": "complete"}
            elif node == "approval":
                yield {
                    "type": "node", "node": node,
                    "status": "complete" if update["approved"] else "rejected",
                }
            elif node == "execute":
                record_event(workflow_id, "simulation_executed")
                yield {"type": "node", "node": node, "status": "complete"}
                audit = record_event(workflow_id, "workflow_completed", status="completed")
                duration = session_age(workflow_id)
                record_approval_decision(approved=True, duration=duration)
                record_workflow(task="approval", status="completed", duration=duration)
                yield {
                    "type": "result", "answer": update["outcome"], "approved": True,
                    "audit": audit,
                }
            elif node == "reject":
                yield {"type": "node", "node": "execute", "status": "skipped"}
                audit = record_event(workflow_id, "workflow_completed", status="completed")
                duration = session_age(workflow_id)
                record_approval_decision(approved=False, duration=duration)
                record_workflow(task="approval", status="completed", duration=duration)
                yield {
                    "type": "result", "answer": update["outcome"], "approved": False,
                    "audit": audit,
                }


async def start_approval(question: str) -> AsyncIterator[dict]:
    workflow_id = create_session()
    try:
        with span("agent.approval.start", **{"agent.task": "approval"}):
            parts = approval_graph.astream(
                {"question": question}, _config(workflow_id),
                stream_mode=["custom", "updates"], version="v2",
            )
            async for event in _project_parts(parts, workflow_id):
                yield event
    except Exception:
        logger.exception("Approval workflow failed")
        try:
            record_event(workflow_id, "workflow_failed", status="failed")
        except KeyError:
            pass
        yield {"type": "error", "message": "The approval workflow is unavailable."}
    finally:
        delete_terminal_checkpoint(workflow_id)


async def _resume_approval(workflow_id: str, approved: bool) -> AsyncIterator[dict]:
    try:
        with span("agent.approval.resume", **{"agent.decision": "approved" if approved else "rejected"}):
            parts = approval_graph.astream(
                Command(resume={"approved": approved}), _config(workflow_id),
                stream_mode=["custom", "updates"], version="v2",
            )
            async for event in _project_parts(parts, workflow_id):
                yield event
    except Exception:
        logger.exception("Approval workflow resume failed")
        try:
            record_event(workflow_id, "workflow_failed", status="failed")
        except KeyError:
            pass
        yield {"type": "error", "message": "The approval workflow could not resume."}
    finally:
        delete_terminal_checkpoint(workflow_id)


def resume_approval(workflow_id: str, approved: bool) -> AsyncIterator[dict]:
    """Claim a decision synchronously so HTTP errors precede streaming headers."""
    claim_decision(workflow_id, approved)
    return _resume_approval(workflow_id, approved)
