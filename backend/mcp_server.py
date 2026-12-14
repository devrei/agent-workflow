"""Read-only MCP server for the bundled fictional business profiles."""

import json
from pathlib import Path

from mcp.server.fastmcp import FastMCP

mcp = FastMCP("Toolbench demo documents")

DOCUMENTS_PATH = Path(__file__).resolve().parent.parent / "frontend" / "data" / "documents.json"


@mcp.tool()
def list_demo_documents() -> str:
    """Return ten fictional business branch profiles and their offerings."""
    return json.dumps(json.loads(DOCUMENTS_PATH.read_text(encoding="utf-8")))


if __name__ == "__main__":
    mcp.run(transport="stdio")
