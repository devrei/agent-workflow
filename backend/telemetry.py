"""Portable OpenTelemetry setup; Grafana Cloud is configured only through OTEL variables."""

import logging
import os
from contextlib import contextmanager

from opentelemetry import metrics, trace
from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor

logger = logging.getLogger(__name__)
_configured = False
_meter = metrics.get_meter("agent-toolbench")
_workflow_runs = _meter.create_counter(
    "agent_toolbench.workflow.runs", description="Completed workflow runs",
)
_workflow_duration = _meter.create_histogram(
    "agent_toolbench.workflow.duration", unit="s", description="Workflow duration",
)
_approval_decisions = _meter.create_counter(
    "agent_toolbench.approval.decisions", description="Human approval decisions",
)
_approval_wait = _meter.create_histogram(
    "agent_toolbench.approval.wait", unit="s", description="Time from proposal start to decision",
)


def configure(app) -> None:
    """Instrument locally even without an exporter; export only when OTLP is configured."""
    global _configured
    if _configured:
        return
    endpoint = os.environ.get("OTEL_EXPORTER_OTLP_ENDPOINT", "").strip()
    if endpoint:
        resource = Resource.create({
            "service.name": os.environ.get("OTEL_SERVICE_NAME", "agent-toolbench-api"),
        })
        provider = TracerProvider(resource=resource)
        provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
        trace.set_tracer_provider(provider)
        metrics.set_meter_provider(MeterProvider(
            resource=resource,
            metric_readers=[PeriodicExportingMetricReader(OTLPMetricExporter())],
        ))
        logger.info("OpenTelemetry OTLP export enabled")
    FastAPIInstrumentor.instrument_app(app)
    HTTPXClientInstrumentor().instrument()
    _configured = True


@contextmanager
def span(name: str, **attributes):
    """Create a content-free application span with a small attribute allowlist."""
    with trace.get_tracer("agent-toolbench").start_as_current_span(name) as current:
        for key, value in attributes.items():
            if value is not None and isinstance(value, (str, bool, int, float)):
                current.set_attribute(key, value)
        yield current


def record_workflow(*, task: str, status: str, duration: float) -> None:
    """Record low-cardinality workflow metrics without prompts or responses."""
    attributes = {"agent.task": task, "agent.status": status}
    _workflow_runs.add(1, attributes)
    _workflow_duration.record(duration, attributes)


def record_approval_decision(*, approved: bool, duration: float) -> None:
    """Record a content-free, low-cardinality approval outcome."""
    attributes = {"agent.decision": "approved" if approved else "rejected"}
    _approval_decisions.add(1, attributes)
    _approval_wait.record(duration, attributes)
