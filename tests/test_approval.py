import asyncio
import json

import pytest
from fastapi.testclient import TestClient

from backend import approval
from backend import main


@pytest.fixture(autouse=True)
def reset_approval_sessions():
    approval.clear_sessions()
    yield
    approval.clear_sessions()


def demo_document():
    return {
        "title": "Atlanta branch — Cold chain",
        "text": "The fictional Atlanta branch supports cold-chain pilots.",
        "branch": "Atlanta",
        "specialty": "Cold chain",
        "offerings": ["Monitored-lane pilot"],
        "customers": "Food distributors",
        "territory": "Southeast",
        "startingPrice": "$14,000",
        "contact": "atlanta-coldchain@helioworks.example",
        "hours": "Weekdays",
    }


async def collect(events):
    return [event async for event in events]


def test_approval_graph_pauses_and_resumes_after_approval(monkeypatch):
    async def documents():
        return [demo_document()]

    async def proposal(question, supplied_documents):
        assert question == "Prepare a cold-chain pilot."
        assert supplied_documents[0]["branch"] == "Atlanta"
        return "Atlanta: prepare a fictional monitored-lane pilot for review."

    monkeypatch.setattr("backend.agent.read_documents", documents)
    monkeypatch.setattr("backend.agent.propose_action", proposal)

    started = asyncio.run(collect(approval.start_approval("Prepare a cold-chain pilot.")))
    paused = started[-1]
    assert [event.get("node") for event in started if event["type"] == "node"] == [
        "documents", "documents", "propose", "propose",
    ]
    assert paused["type"] == "approval_required"
    assert paused["proposal"].startswith("Atlanta:")
    assert [item["event"] for item in paused["audit"]] == [
        "workflow_started", "approval_requested",
    ]

    resumed = asyncio.run(collect(approval.resume_approval(paused["workflow_id"], True)))
    assert [(event.get("node"), event.get("status")) for event in resumed if event["type"] == "node"] == [
        ("approval", "complete"), ("execute", "running"), ("execute", "complete"),
    ]
    assert resumed[-1]["approved"] is True
    assert resumed[-1]["answer"].startswith("Approved.")
    assert [item["event"] for item in resumed[-1]["audit"]] == [
        "workflow_started", "approval_requested", "proposal_approved",
        "simulation_executed", "workflow_completed",
    ]
    assert paused["workflow_id"] not in approval.approval_graph.checkpointer.storage


def test_rejection_skips_execution_and_decision_cannot_be_replayed(monkeypatch):
    async def documents():
        return [demo_document()]

    async def proposal(question, supplied_documents):
        return "Review this fictional action."

    monkeypatch.setattr("backend.agent.read_documents", documents)
    monkeypatch.setattr("backend.agent.propose_action", proposal)
    paused = asyncio.run(collect(approval.start_approval("Draft a follow-up.")))[-1]

    resumed = asyncio.run(collect(approval.resume_approval(paused["workflow_id"], False)))
    assert ("approval", "rejected") in [
        (event.get("node"), event.get("status")) for event in resumed
    ]
    assert ("execute", "skipped") in [
        (event.get("node"), event.get("status")) for event in resumed
    ]
    assert resumed[-1]["approved"] is False
    assert resumed[-1]["answer"].startswith("Rejected.")
    with pytest.raises(ValueError, match="no longer waiting"):
        asyncio.run(collect(approval.resume_approval(paused["workflow_id"], True)))


def test_unknown_or_expired_workflow_is_not_resumable(monkeypatch):
    with pytest.raises(KeyError):
        asyncio.run(collect(approval.resume_approval("missing", True)))

    monkeypatch.setattr(approval.time, "monotonic", lambda: 0)
    workflow_id = approval.create_session()
    approval.record_event(workflow_id, "approval_requested", status="pending")
    monkeypatch.setattr(approval.time, "monotonic", lambda: approval.SESSION_TTL_SECONDS + 1)
    with pytest.raises(KeyError):
        asyncio.run(collect(approval.resume_approval(workflow_id, True)))


def test_approval_http_contract_starts_and_accepts_one_decision(monkeypatch):
    async def documents():
        return [demo_document()]

    async def proposal(question, supplied_documents):
        return "Atlanta: prepare a fictional monitored-lane pilot for review."

    monkeypatch.setattr("backend.agent.read_documents", documents)
    monkeypatch.setattr("backend.agent.propose_action", proposal)
    with TestClient(main.app) as client:
        started_response = client.post("/api/workflow/stream", json={
            "task": "approval", "question": "Prepare a cold-chain pilot.",
        })
        started = [json.loads(line) for line in started_response.text.splitlines()]
        paused = started[-1]
        decision_response = client.post(
            f"/api/approval/{paused['workflow_id']}/decision", json={"approved": True},
        )
        resumed = [json.loads(line) for line in decision_response.text.splitlines()]
        replay = client.post(
            f"/api/approval/{paused['workflow_id']}/decision", json={"approved": False},
        )

    assert started_response.status_code == 200
    assert paused["type"] == "approval_required"
    assert decision_response.status_code == 200
    assert resumed[-1]["type"] == "result"
    assert resumed[-1]["approved"] is True
    assert replay.status_code == 409


def test_approval_http_contract_rejects_unknown_ids_and_invalid_inputs():
    with TestClient(main.app) as client:
        assert client.post(
            "/api/approval/not-valid/decision", json={"approved": True},
        ).status_code == 404
        assert client.post("/api/workflow/stream", json={
            "task": "approval", "question": "Prepare a pilot.", "target": "es",
        }).status_code == 422
