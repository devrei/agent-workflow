"""HTTP boundary for validated requests and streamed workflow events."""

import base64
import binascii
import io
import json
import logging
import os
import time
import wave
from collections import deque
from collections.abc import AsyncIterator
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator, model_validator

from backend.agent import AgentError, ollama_mode
from backend.approval import resume_approval, start_approval
from backend.feature_flags import FeatureFlags, evaluate_flags
from backend.graph import run_agent, stream_agent
from backend import rate_limit
from backend.rate_limit import SharedLimitError
from backend.sanitization import sanitize_text
from backend.telemetry import configure as configure_telemetry, span

logger = logging.getLogger(__name__)
app = FastAPI(title="Agent Toolbench")
frontend_origin = os.environ.get("FRONTEND_ORIGIN", "").strip()
if frontend_origin:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[frontend_origin],
        allow_methods=["POST", "GET"],
        allow_headers=["Content-Type", "X-Toolbench-Visitor"],
    )
configure_telemetry(app)

FRONTEND = Path(__file__).resolve().parent.parent / "frontend" / "out"
REQUESTS_PER_MINUTE = 10
REQUESTS_PER_DAY = 25
MAX_IN_FLIGHT = 2
STREAM_HEADERS = {"Cache-Control": "no-store", "X-Accel-Buffering": "no"}
recent_requests: deque[float] = deque()
in_flight = 0
daily_request_date: date | None = None
daily_request_count = 0


class Question(BaseModel):
    question: str = Field(min_length=1, max_length=300)

    @field_validator("question")
    @classmethod
    def question_not_blank(cls, value: str) -> str:
        value = sanitize_text(value).strip()[:300]
        if not value:
            raise ValueError("Enter a question.")
        return value


class WorkflowRequest(BaseModel):
    task: Literal["assistant", "translator", "approval"] = "assistant"
    question: str = Field(default="", max_length=300)
    audio: str | None = Field(default=None, max_length=900_000)
    source: Literal["en", "es"] = "en"
    target: Literal["en", "es"] = "en"
    speak: bool = False

    @model_validator(mode="after")
    def validate_input(self):
        self.question = sanitize_text(self.question).strip()[:300]
        if bool(self.question) == bool(self.audio):
            raise ValueError("Provide either text or a voice recording.")
        if self.task == "approval" and (self.audio or self.speak or self.target != "en"):
            raise ValueError("Approval workflows require English text input without speech.")
        return self


class ApprovalDecision(BaseModel):
    approved: bool


def decode_recording(encoded: str) -> bytes:
    """Decode and verify the exact WAV shape accepted by the audio model."""
    try:
        audio = base64.b64decode(encoded, validate=True)
        if len(audio) > 650_000:
            raise ValueError("Recording is too large.")
        with wave.open(io.BytesIO(audio), "rb") as wav:
            if (
                wav.getnchannels() != 1 or wav.getsampwidth() != 2 or wav.getframerate() != 16000
                or not 1 <= wav.getnframes() <= 320_000 or wav.getcomptype() != "NONE"
            ):
                raise ValueError("Recording must be mono 16 kHz PCM and at most 20 seconds.")
            if len(wav.readframes(wav.getnframes())) != wav.getnframes() * 2:
                raise ValueError("Recording is incomplete.")
        return audio
    except (binascii.Error, wave.Error, EOFError) as error:
        raise ValueError("Invalid voice recording.") from error


@app.get("/api/health")
async def health():
    return {"status": "ok"}


def flags_for(request: Request) -> FeatureFlags:
    return evaluate_flags(request.headers.get("X-Toolbench-Visitor"))


@app.get("/api/config")
async def config(request: Request):
    try:
        return {"mode": ollama_mode(), "features": flags_for(request).public()}
    except AgentError:
        logger.exception("Invalid model configuration")
        raise HTTPException(status_code=503, detail="Model mode is not configured correctly.")


def reserve_local_request():
    """Apply the intentionally small, per-process limits used by this demo."""
    global daily_request_count, daily_request_date, in_flight
    now = time.monotonic()
    while recent_requests and now - recent_requests[0] >= 60:
        recent_requests.popleft()
    if len(recent_requests) >= REQUESTS_PER_MINUTE or in_flight >= MAX_IN_FLIGHT:
        raise HTTPException(status_code=429, detail="Demo busy. Please try again shortly.")
    today = datetime.now(timezone.utc).date()
    if daily_request_date != today:
        daily_request_date = today
        daily_request_count = 0
    if daily_request_count >= REQUESTS_PER_DAY:
        raise HTTPException(
            status_code=429,
            detail="The free demo has reached its daily request limit. Try again tomorrow.",
        )
    recent_requests.append(now)
    daily_request_count += 1
    in_flight += 1


def release_local_request():
    global in_flight
    in_flight -= 1


async def reserve_request() -> str:
    """Use shared limits when configured and retain the tested local fallback."""
    if rate_limit.configured():
        try:
            await rate_limit.reserve(
                per_minute=REQUESTS_PER_MINUTE, per_day=REQUESTS_PER_DAY,
                max_active=MAX_IN_FLIGHT,
            )
        except SharedLimitError as error:
            raise HTTPException(status_code=429, detail=str(error)) from error
        return "upstash"
    reserve_local_request()
    return "local"


async def release_request(lease: str) -> None:
    if lease == "upstash":
        try:
            await rate_limit.release()
        except SharedLimitError:
            logger.exception("Could not release the shared request lease")
    else:
        release_local_request()


async def encode_events(events: AsyncIterator[dict], lease: str | None = None):
    """Serialize graph events as NDJSON and always release the request slot."""
    try:
        async for event in events:
            yield json.dumps(event) + "\n"
    finally:
        if lease:
            await release_request(lease)


def stream_response(events: AsyncIterator[dict], lease: str | None = None) -> StreamingResponse:
    return StreamingResponse(
        encode_events(events, lease), media_type="application/x-ndjson", headers=STREAM_HEADERS,
    )


@app.post("/api/ask")
async def ask(data: Question, request: Request):
    flags = flags_for(request)
    if ollama_mode() == "hosted" and not flags.hosted_ai:
        raise HTTPException(status_code=503, detail="Hosted AI is temporarily disabled.")
    lease = await reserve_request()
    try:
        with span("agent.workflow", **{"agent.task": "assistant", "agent.streaming": False}):
            return await run_agent(data.question)
    except AgentError:
        logger.exception("Agent request failed")
        raise HTTPException(status_code=503, detail="The AI or demo tools are unavailable.")
    finally:
        await release_request(lease)


@app.post("/api/ask/stream")
async def ask_stream(data: Question, request: Request):
    flags = flags_for(request)
    if ollama_mode() == "hosted" and not flags.hosted_ai:
        raise HTTPException(status_code=503, detail="Hosted AI is temporarily disabled.")
    lease = await reserve_request()
    return stream_response(stream_agent(data.question), lease)


@app.post("/api/workflow/stream")
async def workflow_stream(data: WorkflowRequest, request: Request):
    flags = flags_for(request)
    if data.task == "translator" and not flags.translator:
        raise HTTPException(status_code=503, detail="Translation is temporarily disabled.")
    if (data.audio or data.speak) and not flags.voice:
        raise HTTPException(status_code=503, detail="Voice features are temporarily disabled.")
    if ollama_mode() == "hosted" and not flags.hosted_ai:
        raise HTTPException(status_code=503, detail="Hosted AI is temporarily disabled.")
    audio = None
    if data.audio:
        try:
            audio = decode_recording(data.audio)
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error
    if audio or data.speak:
        try:
            mode = ollama_mode()
        except AgentError as error:
            logger.exception("Invalid model configuration")
            raise HTTPException(status_code=503, detail="Model mode is not configured correctly.") from error
        if mode != "local":
            raise HTTPException(status_code=400, detail="Use browser speech in hosted mode.")
    lease = await reserve_request()
    if data.task == "approval":
        return stream_response(start_approval(data.question), lease)
    return stream_response(
        stream_agent(
            data.question, task=data.task, target=data.target, source=data.source,
            audio=audio, speak=data.speak,
        ), lease
    )


@app.post("/api/approval/{workflow_id}/decision")
async def approval_decision(workflow_id: str, data: ApprovalDecision):
    if not 20 <= len(workflow_id) <= 64 or not all(
        character.isalnum() or character in "-_" for character in workflow_id
    ):
        raise HTTPException(status_code=404, detail="Approval workflow not found or expired.")
    try:
        events = resume_approval(workflow_id, data.approved)
    except KeyError as error:
        raise HTTPException(status_code=404, detail="Approval workflow not found or expired.") from error
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return stream_response(events)


if FRONTEND.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
