# Agent Toolbench

An observable AI-workflow portfolio project built with **Next.js**, **FastAPI**,
**LangGraph**, **LangChain**, **MCP**, and **Ollama**. It shows what an agent is
doing, where data travels, and where operational controls apply instead of
hiding everything behind a chat box.

**[Live demo](https://devrei.github.io/agent-workflow/demo/)** ·
**[Architecture](https://devrei.github.io/agent-workflow/technology/)** ·
**[Fictional source data](https://devrei.github.io/agent-workflow/documents/)** ·
**[API health](https://agent-toolbench-api.onrender.com/api/health)**

> All business profiles and actions are fictional. Approval resumes a
> simulation only; it never writes to an external business system.

## System at a glance

```mermaid
flowchart LR
    User([User])

    subgraph Browser["Browser · GitHub Pages"]
        UI["Next.js UI"]
        Speech["Web Speech APIs<br/>hosted voice"]
    end

    subgraph Render["Render · Python service"]
        API["FastAPI boundary<br/>validate · sanitize · stream NDJSON"]
        Flags["Feature decisions"]
        Limits["Request and model budgets"]

        subgraph Graphs["LangGraph orchestration"]
            MainGraph["Assistant and translator graph"]
            ApprovalGraph["Approval graph<br/>interrupt · checkpoint · resume"]
        end

        MCP["Local MCP subprocess<br/>read-only profile tools"]
        Profiles[("10 fictional profiles")]
    end

    Ollama["Ollama API<br/>local or hosted model"]
    LD["LaunchDarkly<br/>kill switches"]
    Redis["Upstash Redis<br/>shared limits"]
    Grafana["Grafana Cloud<br/>traces and metrics"]
    Amplitude["Amplitude<br/>content-free events"]

    User --> UI
    UI -->|"HTTPS"| API
    API -->|"streamed node events"| UI
    UI --- Speech
    API --> Flags
    API --> Limits
    API --> MainGraph
    API --> ApprovalGraph
    MainGraph --> MCP
    ApprovalGraph --> MCP
    MCP --> Profiles
    MainGraph --> Ollama
    ApprovalGraph --> Ollama

    Flags -. "anonymous context" .-> LD
    Limits -. "atomic counters" .-> Redis
    API -. "content-free telemetry" .-> Grafana
    UI -. "allowlisted events" .-> Amplitude
```

The **solid path** is the application. The **dotted paths** are optional
delivery and observability integrations. Local development still works when
those four integrations are absent.

## The three interactive workflows

```mermaid
flowchart TD
    Input["Validated text or voice input"] --> Choice{"Experience"}

    Choice -->|"Document assistant"| Decide{"Model decides"}
    Decide -->|"Search or read a branch"| Lookup["Look up through MCP"]
    Lookup -->|"Result"| Decide
    Decide -->|"Enough, or limit reached"| Answer["Answer"]
    Answer --> OptionalTranslation{"Spanish output?"}
    OptionalTranslation -->|"Yes"| TranslateAnswer["Translate answer"]
    OptionalTranslation -->|"No"| Result1["Stream result"]
    TranslateAnswer --> Result1

    Choice -->|"Translator"| TranslateInput["Translate supplied text"]
    TranslateInput --> Result2["Stream result"]

    Choice -->|"Approval workflow"| Docs2["Read profiles through MCP"]
    Docs2 --> Proposal["Draft fictional action"]
    Proposal --> Pause["Interrupt and checkpoint"]
    Pause --> Decision{"Human decision"}
    Decision -->|"Approve"| Simulate["Simulate action"]
    Decision -->|"Reject"| Skip["Skip action"]
    Simulate --> Audit["Return audit trail"]
    Skip --> Audit
```

### The agent loop

Only the document assistant is an agent. The translator and approval workflows
follow steps fixed in code.

The model starts with the question and no profile text. Each turn it either
requests lookups or answers:

| Tool | What the model gets back |
|---|---|
| `search_branches(query)` | Up to five short summaries, or all ten for an empty query |
| `read_branch(branch)` | One full profile |

Code sets the limits: three lookup rounds, three lookups per round, and four
model calls per question. After the last round the model must answer without
tools. Requests for another tool or with invalid arguments never reach MCP;
the model is told why and can try again. The demo lists every choice and
whether the model stopped by itself or hit the limit.

The model must support tool calling. In hosted mode each turn counts toward
`OLLAMA_MAX_MODEL_CALLS_PER_DAY`, so the default of 25 covers roughly 6 to 12
assistant questions a day.

### Human-in-the-loop approval

```mermaid
sequenceDiagram
    actor Person
    participant UI as Next.js UI
    participant API as FastAPI
    participant Graph as LangGraph
    participant MCP as MCP server
    participant Model as Ollama

    Person->>UI: Describe a fictional action
    UI->>API: POST /api/workflow/stream
    API->>Graph: Start approval graph
    Graph->>MCP: Read allowlisted profiles
    MCP-->>Graph: Fictional documents
    Graph->>Model: Draft proposal
    Model-->>Graph: Proposed action
    Graph-->>API: interrupt(proposal)
    API-->>UI: approval_required + opaque ID
    UI-->>Person: Show proposal and audit events
    Person->>UI: Approve or reject
    UI->>API: POST /api/approval/{id}/decision
    API->>Graph: Command(resume=decision)
    alt approved
        Graph-->>API: Simulated completion
    else rejected
        Graph-->>API: Execution skipped
    end
    API-->>UI: Result + content-free audit trail
```

The checkpoint is intentionally process-local and short-lived:

- opaque IDs expire after 15 minutes;
- each workflow accepts exactly one decision;
- completed, failed, expired, and evicted checkpoints are removed;
- a Render restart or another instance cannot resume the checkpoint.

A production action system would also need authentication, authorization,
durable shared checkpoints, idempotency, and a real audited action layer.

## Integration map

| Integration | Why it exists | What it receives | Configuration | Failure behavior |
|---|---|---|---|---|
| **LaunchDarkly** | Remotely disables hosted AI, translation, or voice | Anonymous visitor key and three evaluations | Render secret | Hosted AI fails closed if the configured SDK cannot initialize |
| **Upstash Redis** | Coordinates minute, daily, concurrent, and model-call limits | Counter keys and TTLs; never content | Render secret | Requests fail closed when configured Redis is unavailable |
| **Grafana Cloud** | Receives OpenTelemetry traces and workflow metrics | Low-cardinality metadata; never prompt, answer, audio, or documents | Render secret | Export problems do not become workflow content |
| **Amplitude** | Shows whether demos start, complete, or fail | Four event names and safe properties | GitHub variable | Disabled without a key or when Do Not Track is enabled |

### LaunchDarkly kill switches

| Flag key | Protects | On | Off |
|---|---|---:|---:|
| `hosted-ai-enabled` | All paid hosted inference | `true` | `false` |
| `translator-enabled` | Translator experience | `true` | `false` |
| `voice-workflow-enabled` | Voice controls and API paths | `true` | `false` |

Evaluation happens on the FastAPI server. Hiding a browser control is never
treated as authorization.

### Upstash limit flow

```mermaid
flowchart LR
    Request["Accepted API request"] --> Reserve{"Atomic Redis reserve"}
    Reserve -->|"minute limit"| Busy["429 · try shortly"]
    Reserve -->|"daily limit"| Daily["429 · try tomorrow"]
    Reserve -->|"concurrency limit"| Busy
    Reserve -->|"lease granted"| Workflow["Run graph"]
    Workflow --> Provider{"Hosted model call?"}
    Provider -->|"Yes"| Budget["Atomic model-day budget"]
    Provider -->|"No"| Finish["Finish"]
    Budget --> Finish
    Finish --> Release["Release active lease"]
```

The browser keeps a rolling 24-hour count for user feedback, but the API is
authoritative. Upstash coordinates limits across restarts and instances. When
it is absent, the demo uses a process-local fallback.

### Grafana telemetry path

```mermaid
flowchart LR
    FastAPI["FastAPI requests"] --> OTel["OpenTelemetry SDK"]
    HTTP["Outbound HTTP"] --> OTel
    Nodes["LangGraph node spans"] --> OTel
    Workflows["Workflow and approval metrics"] --> OTel
    OTel --> OTLP["OTLP · HTTP/protobuf"]
    OTLP --> Grafana["Grafana Cloud"]
```

Useful trace names include `agent.workflow`, `agent.approval.start`,
`agent.approval.resume`, and `agent.node.*`. Metrics cover workflow runs,
duration, approval decisions, and approval wait time.

### Amplitude event boundary

Only these browser events pass through the analytics wrapper:

```text
demo_configured
workflow_started
workflow_completed
workflow_failed
```

Autocapture is off. The property allowlist covers task, language, input type,
mode, speech requested, feature booleans, and a generic failure reason. Prompt,
answer, audio, document, and tool content are excluded.

## Where configuration belongs

```mermaid
flowchart TB
    subgraph GitHub["GitHub variables · public at build time"]
        PublicAPI["NEXT_PUBLIC_API_URL"]
        PublicAmplitude["NEXT_PUBLIC_AMPLITUDE_API_KEY"]
    end

    subgraph Render["Render environment · server-side"]
        ModelSecret["OLLAMA_API_KEY"]
        LDSecret["LAUNCHDARKLY_SDK_KEY"]
        RedisSecret["UPSTASH_REDIS_REST_TOKEN"]
        OTelSecret["OTEL_EXPORTER_OTLP_HEADERS"]
        ServerConfig["mode · hosts · models · endpoints · limits"]
    end

    GitHub --> Pages["Static Next.js build"]
    Render --> Service["FastAPI service"]
```

Never put server credentials in a `NEXT_PUBLIC_` variable. See
[`.env.example`](.env.example) for the full contract and
[`render.yaml`](render.yaml) for the hosted service shape.

## Technology by responsibility

| Layer | Technology | Responsibility |
|---|---|---|
| Experience | Next.js 16, React 19 | Static pages, demo state, browser audio, streamed progress |
| HTTP boundary | FastAPI, Pydantic | Validation, sanitization, CORS, limits, NDJSON transport |
| Orchestration | LangGraph | Nodes, routing, errors, interrupts, checkpoints, resume |
| Prompts | LangChain Core | Templates for translation and proposals |
| Tool protocol | MCP | Read-only profile tools; the model may use two |
| Inference | Ollama API | Local-first models or hosted text inference |
| Shared controls | LaunchDarkly, Upstash | Kill switches, leases, and model budgets |
| Observability | OpenTelemetry, Grafana, Amplitude | Operational and product signals without content |
| Delivery | GitHub Actions, Pages, Render | Test, build, static hosting, and API hosting |

## Local and hosted modes

| Concern | Local mode | Hosted mode |
|---|---|---|
| Frontend | FastAPI static files or Next.js dev server | GitHub Pages static export |
| API | Local FastAPI | Render FastAPI service |
| Text model | Loopback Ollama | HTTPS Ollama-compatible provider |
| MCP | Local Python subprocess | Subprocess inside Render |
| Speech | Local Ollama audio | Browser Web Speech APIs |
| Limits | Process-local unless Upstash is set | Upstash shared limits |
| Checkpoints | In-memory | In-memory; lost on restart or cross-instance resume |

Hosted browser speech may send audio to the browser-selected provider. Typed
text goes to the configured model provider. Render cannot reach a developer's
local Ollama through `localhost`.

## Repository map

```text
backend/
  main.py          FastAPI validation, limits, CORS, and NDJSON streaming
  graph.py         assistant/translator graph and event projection
  approval.py      interrupt, checkpoint, replay protection, and audit events
  tool_agent.py    agent loop turn: model decisions, allowed lookups, limits
  agent.py         MCP and Ollama clients plus response validation
  mcp_server.py    read-only tools over fictional profiles
  feature_flags.py server-side LaunchDarkly evaluation
  rate_limit.py    Upstash Lua scripts and shared leases
  telemetry.py     content-free OpenTelemetry spans and metrics
frontend/
  app/             routes and page-level presentation
  app/components/  focused demo components
  lib/             stream, sanitization, profile, and analytics utilities
  data/            profiles shared by UI and MCP
  tests/           browser-independent JavaScript tests
  e2e/             Playwright user journeys
tests/             API, graph, integration, and MCP subprocess tests
```

The documents page and MCP server read the same
`frontend/data/documents.json`. The landing page is static and does not
initialize the interactive workflow.

## Run locally

Requirements: Python 3.11+, [uv](https://docs.astral.sh/uv/), Node.js 22, and
[Ollama](https://ollama.com/).

```sh
ollama pull qwen3:4b
ollama pull lfm3-omni
cd frontend
npm ci
npm run build
cd ..
uv sync
uv run uvicorn backend.main:app --host 127.0.0.1 --port 18763
```

Open <http://127.0.0.1:18763>. Build the frontend before starting FastAPI so
it can serve the static export.

```text
OLLAMA_MODE=local
OLLAMA_HOST=http://localhost:11434
OLLAMA_MODEL=qwen3:4b
OLLAMA_AUDIO_MODEL=lfm3-omni:latest
```

The local boundary rejects non-loopback Ollama hosts. For separate frontend
development, run the API and `npm run dev`, then set:

```text
FRONTEND_ORIGIN=http://localhost:3000
NEXT_PUBLIC_API_URL=http://127.0.0.1:18763
```

## Live deployment

```mermaid
flowchart LR
    Push["Push to main"] --> CI["GitHub Actions<br/>unit · e2e · backend tests"]
    CI --> Build["Next.js static export"]
    Build --> Pages["GitHub Pages"]
    Push --> Render["Render deployment"]
    Render --> API["FastAPI service"]
    Pages --> API
```

The workflow publishes the frontend only after its test job passes. Render
builds with `pip install .` and starts Uvicorn using `render.yaml`. Free hosting
may cold-start after inactivity.

## Test

```sh
uv run --group dev pytest
cd frontend
npm ci
npm test
npm run build
npm run test:e2e
```

Tests cover validation, routing, the agent loop and its limits, streamed events, limits, provider guards,
approval pause/resume and replay protection, profile contracts, a real MCP
subprocess, analytics boundaries, static routes, and browser journeys. Live
provider dashboards require separate smoke tests.

## Safety and privacy

- Browser and API sanitizers perform best-effort replacement of recognized
  email addresses, phone numbers, links, valid payment-card numbers, API keys
  or tokens, and common explicit language.
- Input is limited to 300 characters. Voice recordings are bounded and
  validated as mono 16 kHz PCM before local audio processing.
- MCP exposes no shell or general filesystem tool. The model
  can choose only two read-only lookups over one JSON collection.
- Expected failures follow a visible graph error path. Unexpected details stay
  in server logs.
- No prompt, recording, answer, or document body is intentionally stored by
  the app or added to analytics and telemetry.
- Hosted text and fictional documents go to the configured model provider.
  Provider, browser, hosting, and observability retention policies still apply.

## Intentional limitations

This is a portfolio demonstration, not a production action platform:

- approval checkpoints are ephemeral and process-local;
- there are no user accounts or authorization rules;
- browser quotas can be cleared and are only a usability boundary;
- shared limits and budgets reduce risk but are not a spending guarantee;
- hosted voice depends on browser support;
- profiles the model read are context, not verified citations;
- generated answers and translations can be inaccurate.

Review dependencies, licenses, history, hosting settings, provider budgets, and
secrets before adapting this project for real data or users.
