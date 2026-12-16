# Agent Toolbench

A small, standalone **Next.js**, **LangGraph**, **LangChain**, **MCP**, and **Ollama API** portfolio demo. The data is fictional; this project is not connected to a private application.

```text
Next.js browser -> FastAPI -> LangGraph
                               ├─ MCP client -> local MCP document server
                               └─ LangChain prompt -> Ollama API -> answer
```

The browser displays real streamed LangGraph node events as a list of workflow steps. The document assistant calls the MCP tool, then sends its documents and a LangChain prompt to Ollama; it does not let the model choose tools. A separate approval workflow drafts a fictional action, pauses at a native LangGraph interrupt, and resumes only after a human approves or rejects it. Approved execution is simulated and never writes to an external system. The dataset contains ten fictional HelioWorks business branch profiles with distinct products, territories, pricing, sales contacts, and hours. The separate translator skips MCP. Optional English/Spanish translation, local speech transcription, and local speech synthesis appear as graph steps when used. Expected tool/model failures follow the graph's error branch. Unexpected failures are logged and reported without internal details. Model text and speech are returned once complete, not token-by-token. The listed documents are context provided to the model, not verified citations.

## Project structure

```text
backend/
  main.py          validated HTTP and NDJSON streaming boundary
  graph.py         LangGraph nodes, routing and event projection
  approval.py      checkpointed human-approval graph and ephemeral audit trail
  agent.py         MCP and Ollama clients plus response validation
  mcp_server.py    one read-only tool over the fictional profiles
frontend/
  app/             routes and page-level presentation
  app/components/  shared header and focused demo components
  lib/             testable profile and stream utilities
  data/            the ten business profiles used by UI and MCP
  tests/           browser-independent JavaScript unit tests
tests/             API, graph, validation and real MCP subprocess tests
```

The landing route is static and does not initialize the interactive workflow. The demo route owns client state, while its form and result panel remain presentational components. NDJSON parsing is kept outside React so chunk-boundary behavior can be tested directly.

## Optional delivery, limits, and telemetry integrations

The local application works without cloud integrations. Hosted deployments may
enable four independent boundaries:

- **LaunchDarkly** evaluates `hosted-ai-enabled`, `translator-enabled`, and
  `voice-workflow-enabled` on the FastAPI server. The browser receives only the
  resulting booleans. Paid hosted inference is blocked server-side when its flag
  is off; hiding a browser control is never treated as authorization.
- **Upstash Redis** replaces process-local request counters with an atomic,
  shared per-minute, daily, and concurrent request lease, and coordinates the
  hosted model's daily call budget across instances. If Upstash credentials are
  configured but unavailable, new requests fail closed instead of silently
  bypassing the shared limit.
- **OpenTelemetry** instruments FastAPI, outbound HTTP, content-free LangGraph
  node spans, and low-cardinality workflow count and duration metrics. Set
  standard `OTEL_EXPORTER_OTLP_*` variables to send telemetry to Grafana Cloud
  or another OTLP backend. Prompts, answers, audio, document bodies, and
  credentials are never telemetry attributes.
- **Amplitude** records only `demo_configured`, `workflow_started`,
  `workflow_completed`, and `workflow_failed` from the browser. Autocapture is
  disabled, Do Not Track is respected, and the allowlist excludes prompts,
  answers, audio, tool results, and credentials.

Copy the relevant values from `.env.example`. Keep `LAUNCHDARKLY_SDK_KEY`,
`UPSTASH_REDIS_REST_TOKEN`, and `OTEL_EXPORTER_OTLP_HEADERS` in server-side
hosting secrets. `NEXT_PUBLIC_AMPLITUDE_API_KEY` is intentionally public and
must be provided as a GitHub Actions repository variable when building Pages.
Use anonymous targeting contexts only; this demo does not need user profiles.

## Run locally

Requires Python 3.11+, [uv](https://docs.astral.sh/uv/), Node.js 20.9+, and [Ollama](https://ollama.com/). Start Ollama and pull a local model. From this folder:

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

Open http://127.0.0.1:18763. Build the frontend **before** starting the API so FastAPI can serve the exported site. If that port is in use, choose another available port.

Defaults are `OLLAMA_MODE=local`, `OLLAMA_HOST=http://localhost:11434`, `OLLAMA_MODEL=qwen3:4b`, and `OLLAMA_AUDIO_MODEL=lfm3-omni:latest`. The audio model must support both transcription and speech. Translation uses `OLLAMA_MODEL` by default; set `OLLAMA_TRANSLATION_MODEL` to choose another installed text model. The MCP server runs as a subprocess; no hosted demo service is needed. Local mode only connects to a loopback Ollama endpoint. For local inference, choose actual local models, not Ollama cloud models.

Select **Document assistant**, **Translator**, or **Approval workflow**. The first two support English text or up to 20 seconds of speech plus optional Spanish output. The approval workflow accepts English text, drafts a fictional follow-up action from the MCP documents, and pauses for an explicit approve or reject decision. Its opaque checkpoint ID and content-free audit events live in process memory for 15 minutes; a server restart, expiration, or another service instance invalidates the pending decision. Production use would require a durable shared checkpointer, authentication, and authorization. Local audio is converted to 16 kHz WAV in the browser, processed by local Ollama, and optionally returned for playback in the selected output language. The microphone requires permission and HTTPS or localhost. This is a turn-based demo, not continuous real-time interpretation.

For frontend development with `npm run dev`, run the API separately, set `FRONTEND_ORIGIN=http://localhost:3000` when starting the API, and set `NEXT_PUBLIC_API_URL=http://127.0.0.1:18763` when starting Next.js.

## Deploy later: GitHub Pages + Render

1. Copy **this folder's contents** into a new standalone GitHub repository. Review the files and commit only what you intend to publish.
2. Create a Render Python web service from the repository. You can use `render.yaml` as a blueprint, or set:
   - Build: `pip install .`
   - Start: `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
   - Environment: `OLLAMA_MODE=hosted`, `OLLAMA_HOST=https://ollama.com`, `OLLAMA_MODEL=<available cloud model>`, `OLLAMA_API_KEY=<dedicated demo key>`, `OLLAMA_MAX_MODEL_CALLS_PER_DAY=25`, `OLLAMA_MIN_BALANCE_USD=0.25`, `OLLAMA_ESTIMATED_MAX_CALL_USD=0.02`, and `FRONTEND_ORIGIN=https://<your-github-username>.github.io`.
3. In the GitHub repository, set the Actions **repository variable** `NEXT_PUBLIC_API_URL` to the Render service URL (e.g. `https://example.onrender.com`). This URL is public; do not put secrets in `NEXT_PUBLIC_` variables. Enable GitHub Pages with **GitHub Actions** as the source.
4. Push to `main` or run the included **Deploy frontend** workflow. It builds and publishes the Next.js static export. It automatically sets the project base path for GitHub Pages.

`FRONTEND_ORIGIN` is the exact Pages **origin**, without a repository path or trailing slash. Configure the Render URL and credentials in their respective dashboards; this scaffold does not deploy anything automatically until you publish and configure it. The hosted MCP server remains a local subprocess of the Render API service.

Render cannot reach Ollama on your computer via `localhost`: it refers to the Render service itself. Hosted mode uses [Ollama Cloud](https://docs.ollama.com/cloud) or another HTTPS Ollama-compatible service and requires an API key. Ollama Cloud's audio endpoints returned 404 when checked, so hosted voice uses the browser's Web Speech recognition and speech synthesis instead, outside the LangGraph workflow. Recognition availability and language/voice quality vary by browser, and recognition may send audio to the browser provider. Typing remains available. Hosted translation uses the configured Ollama text model. Model availability, account limits, costs, and Render availability depend on your provider and plan. Variables in `.env.example` are examples; set them in your shell or hosting dashboard. This app does not load `.env` automatically.

## Test

```sh
uv run --group dev pytest
cd frontend && npm ci && npm test && npm run build
```

Backend tests exercise input validation, graph events, approval pause/resume and replay protection, rate limits, profile contracts, and a real MCP subprocess with a test double for Ollama. Frontend and Playwright tests cover the approval UI, WAV encoding, profile URLs, workflow-step selection, streamed NDJSON chunk boundaries, and user-facing network errors. They do not prove cloud credentials or deployment. The documents page and MCP server read the same `frontend/data/documents.json` file.

## Public deployment and privacy

In hosted mode, text and the fictional documents are sent to the configured model provider. Browser speech recognition may also send audio to a separate browser-selected provider. In local mode, audio, text, and generated speech are sent to the configured local Ollama server; local Ollama can itself use cloud models, so choose local models for local inference. Before model processing, the browser and API replace recognized email addresses, phone numbers, links, payment-card numbers that pass a checksum, API keys or tokens, and common explicit language with neutral markers. This is best-effort pattern matching, not a guarantee that all sensitive content will be found. Do not submit private data. No recording, prompt, user input, or answer is intentionally stored by this application; consult your hosting, browser, and model providers' data policies.

Text input is limited to 300 characters. The browser records up to 25 submissions in a rolling 24-hour window using local storage, and the API applies a shared **per-process** ceiling of 25 accepted requests per UTC day, 10 requests per minute, and at most two concurrent requests. Hosted inference separately counts actual provider calls, including translation calls, and stops after `OLLAMA_MAX_MODEL_CALLS_PER_DAY`. For direct Ollama cloud access, `OLLAMA_MIN_BALANCE_USD` enables a cached balance check that fails closed if the balance cannot be verified or has reached the configured reserve. Each accepted call also subtracts `OLLAMA_ESTIMATED_MAX_CALL_USD` from the cached balance until the provider balance refreshes, preventing a burst of concurrent calls from relying on the same balance. Browser storage can be cleared, and process-local counters reset when Render restarts or spins the service down; they do not coordinate across workers or instances. Automatic credit replenishment must be managed in the provider account. These controls are not a spending guarantee. Use one worker, keep automatic replenishment off, set provider-side spending limits where available, and add a durable shared rate limiter, access controls, and monitoring before relying on a public paid service. MCP only reads the bundled fictional data and exposes no filesystem or shell tool.

Review all files, dependency licenses, history, and secrets before publishing. Do not copy private code, assets, prompts, or credentials into the public repository. Choose a license appropriate for work you own.
