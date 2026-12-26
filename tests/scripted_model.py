"""A stand-in for the model that plays back a fixed list of replies."""


def lookup(name, **arguments):
    return {"function": {"name": name, "arguments": arguments}}


def asks(*calls):
    return {"role": "assistant", "content": "", "tool_calls": list(calls)}


def says(text):
    return {"role": "assistant", "content": text}


def script_model(monkeypatch, *replies):
    """Replace the model and return the list of requests it receives."""
    requests = []
    remaining = list(replies)

    async def request_chat(messages, *, model=None, tools=None, options=None):
        requests.append({"messages": list(messages), "tools": tools})
        return remaining.pop(0)

    monkeypatch.setattr("backend.agent.request_chat", request_chat)
    return requests
