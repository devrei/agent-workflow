import asyncio
import json

import httpx
import pytest

from backend import agent, tool_agent
from backend.graph import run_agent, stream_agent
from scripted_model import asks, lookup, says, script_model


def events_for(question):
    async def collect():
        return [event async for event in stream_agent(question)]

    return asyncio.run(collect())


def tool_results(request):
    return [json.loads(item["content"]) for item in request["messages"] if item["role"] == "tool"]


def test_model_chooses_lookups_reads_results_and_stops(monkeypatch):
    requests = script_model(
        monkeypatch,
        asks(lookup("search_branches", query="cold-chain logistics")),
        asks(lookup("read_branch", branch="Atlanta")),
        says("The Atlanta branch handles cold-chain logistics."),
    )
    events = events_for("Which branch handles cold-chain logistics?")

    assert [event for event in events if event["type"] == "step"] == [
        {"type": "step", "round": 1, "tool": "search_branches", "input": "cold-chain logistics",
         "ok": True, "found": ["Atlanta"]},
        {"type": "step", "round": 2, "tool": "read_branch", "input": "Atlanta",
         "ok": True, "found": ["Atlanta"]},
    ]
    assert events[-2] == {"type": "stopped", "rounds": 2, "reason": "answered"}
    assert events[-1] == {"type": "result", "answer": "The Atlanta branch handles cold-chain logistics."}
    # The model starts with no profile text and sees only what it looked up.
    assert "Atlanta" not in json.dumps(requests[0]["messages"])
    assert "Seattle" not in json.dumps(requests[2]["messages"])
    assert tool_results(requests[2])[1]["profile"]["contact"] == "atlanta-coldchain@helioworks.example"
    assert [tool["function"]["name"] for tool in requests[0]["tools"]] == ["search_branches", "read_branch"]


def test_model_can_read_several_branches_in_one_round(monkeypatch):
    requests = script_model(
        monkeypatch,
        asks(lookup("read_branch", branch="chicago"), lookup("read_branch", branch="Denver")),
        says("Chicago does warehouses; Denver does fleets."),
    )
    result = asyncio.run(run_agent("Compare the Chicago and Denver offerings."))
    assert result["tools_used"] == ["read_branch"]
    assert result["documents_provided"] == [
        "Chicago branch — Warehouse automation", "Denver branch — Fleet operations",
    ]
    assert len(tool_results(requests[1])) == 2


def test_model_may_answer_without_looking_anything_up(monkeypatch):
    script_model(monkeypatch, says("I can only answer questions about HelioWorks branches."))
    events = events_for("What is the weather?")
    assert {"type": "node", "node": "tools", "status": "skipped"} in events
    assert not any(event["type"] == "step" for event in events)
    assert events[-2] == {"type": "stopped", "rounds": 0, "reason": "answered"}


def test_lookup_limit_forces_an_answer(monkeypatch):
    again = asks(lookup("search_branches", query="sensors"))
    requests = script_model(monkeypatch, again, again, again, says("Seattle sells sensors."))
    events = events_for("Who sells sensors?")
    assert events[-2] == {"type": "stopped", "rounds": 3, "reason": "limit"}
    assert events[-1]["answer"] == "Seattle sells sensors."
    assert len(requests) == tool_agent.MAX_LOOKUP_ROUNDS + 1
    assert requests[-1]["tools"] is None
    # As a system message, gpt-oss ignored this and asked for another lookup.
    assert requests[-1]["messages"][-1] == {"role": "user", "content": tool_agent.LIMIT_PROMPT}


def test_model_that_keeps_asking_at_the_limit_gets_a_plain_answer(monkeypatch):
    again = asks(lookup("search_branches", query="sensors"))
    script_model(monkeypatch, again, again, again, again)
    events = events_for("Who sells sensors?")
    assert events[-2]["reason"] == "limit"
    assert events[-1] == {"type": "result", "answer": tool_agent.NO_ANSWER}


@pytest.mark.parametrize("call", [
    lookup("list_demo_documents"),
    lookup("run_shell", command="ls"),
    lookup("read_branch"),
    lookup("read_branch", branch=["Atlanta"]),
    lookup("search_branches", query="x" * 101),
    {"function": {"name": "read_branch", "arguments": "Atlanta"}},
])
def test_disallowed_requests_never_reach_mcp(monkeypatch, call):
    async def unexpected(*args):
        raise AssertionError("MCP must not be called")

    monkeypatch.setattr("backend.agent.mcp_session", unexpected)
    messages, steps, titles = asyncio.run(tool_agent.look_up(
        tool_agent.requested_calls(asks(call)), 1,
    ))
    assert "error" in json.loads(messages[0]["content"])
    assert steps[0]["ok"] is False
    assert steps[0]["tool"] in {"search_branches", "read_branch", "unknown"}
    assert titles == []


def test_model_can_recover_from_a_wrong_branch_name(monkeypatch):
    requests = script_model(
        monkeypatch,
        asks(lookup("read_branch", branch="Miami")),
        asks(lookup("read_branch", branch="Atlanta")),
        says("Atlanta."),
    )
    events = events_for("Who covers the Southeast?")
    assert [event["ok"] for event in events if event["type"] == "step"] == [False, True]
    assert "Atlanta" in tool_results(requests[1])[0]["branches"]


def test_only_the_calls_that_run_are_kept_in_the_conversation(monkeypatch):
    calls = [lookup("read_branch", branch=name) for name in ("Seattle", "Boston", "Austin", "Denver")]
    requests = script_model(monkeypatch, asks(*calls), says("Done."))
    events_for("Compare everything.")
    assert len(requests[1]["messages"][2]["tool_calls"]) == tool_agent.MAX_CALLS_PER_ROUND
    assert len(tool_results(requests[1])) == tool_agent.MAX_CALLS_PER_ROUND


def test_mcp_failure_marks_the_lookup_failed_without_detail(monkeypatch):
    script_model(monkeypatch, asks(lookup("read_branch", branch="Atlanta")))
    asyncio.run(tool_agent.tool_definitions())

    async def failed(*args):
        raise agent.AgentError("private error details")

    monkeypatch.setattr("backend.agent.mcp_session", failed)
    events = events_for("Hello")
    assert {"type": "node", "node": "tools", "status": "failed"} in events
    assert events[-1]["type"] == "error"
    assert "private error details" not in json.dumps(events)


def test_request_sends_tools_and_earlier_results_to_ollama(monkeypatch):
    bodies = []

    async def handler(request):
        bodies.append(json.loads(request.content))
        if len(bodies) == 1:
            return httpx.Response(200, json={"message": {
                "role": "assistant", "content": "", "thinking": "Look it up.",
                "tool_calls": [lookup("read_branch", branch="Boston")],
            }})
        return httpx.Response(200, json={"message": says("Boston.")})

    client = httpx.AsyncClient
    monkeypatch.setattr("backend.agent.httpx.AsyncClient", lambda **kwargs: client(
        transport=httpx.MockTransport(handler), **kwargs,
    ))
    monkeypatch.setenv("OLLAMA_MODE", "local")
    monkeypatch.delenv("OLLAMA_HOST", raising=False)
    assert asyncio.run(run_agent("Who does labs?"))["answer"] == "Boston."
    assert bodies[0]["tools"][1]["function"]["parameters"]["required"] == ["branch"]
    sent, returned = bodies[1]["messages"][2:]
    assert sent["thinking"] == "Look it up."
    assert sent["tool_calls"][0]["function"] == {"name": "read_branch", "arguments": {"branch": "Boston"}}
    assert (returned["role"], returned["tool_name"]) == ("tool", "read_branch")


@pytest.mark.parametrize(("query", "best"), [
    ("cold-chain logistics", "Atlanta"),
    ("industrial sensors", "Seattle"),
    ("vehicle fleets", "Denver"),
    ("Which branch does laboratory calibration?", "Boston"),
    ("national engagements", "New York"),
])
def test_real_search_puts_the_right_branch_first(query, best):
    _, steps, _ = asyncio.run(tool_agent.look_up(
        [{"name": "search_branches", "arguments": {"query": query}}], 1,
    ))
    assert steps[0]["found"][0] == best
    assert len(steps[0]["found"]) <= 5


def test_real_search_lists_everything_or_nothing():
    _, steps, _ = asyncio.run(tool_agent.look_up([
        {"name": "search_branches", "arguments": {}},
        {"name": "search_branches", "arguments": {"query": "zebra"}},
    ], 1))
    assert len(steps[0]["found"]) == 10
    assert steps[1]["found"] == [] and steps[1]["ok"]


def test_real_search_ignores_field_names():
    _, steps, _ = asyncio.run(tool_agent.look_up(
        [{"name": "search_branches", "arguments": {"query": "offerings Chicago Denver"}}], 1,
    ))
    assert set(steps[0]["found"]) == {"Chicago", "Denver"}
