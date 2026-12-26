"""Read-only MCP server for the bundled fictional business profiles."""

import json
import re
from pathlib import Path

from mcp.server.fastmcp import FastMCP

mcp = FastMCP("Toolbench demo documents")

DOCUMENTS_PATH = Path(__file__).resolve().parent.parent / "frontend" / "data" / "documents.json"
SUMMARY_FIELDS = ("branch", "specialty", "offerings", "startingPrice")
MAX_MATCHES = 5
# Words that appear in most questions or every profile and would match everything.
COMMON_WORDS = frozenset(
    "a an and are at branch branches by can do does fictional for from handle handles has have "
    "helioworks how i in is it me of on or our sell sells serve serves that the their to what "
    "when where which who with".split()
)


def load_profiles() -> list[dict]:
    return json.loads(DOCUMENTS_PATH.read_text(encoding="utf-8"))


def search_words(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", text.lower())) - COMMON_WORDS


def match_count(words: set[str], profile: dict) -> int:
    """Count query words that begin a word in the profile, ignoring a plural ending."""
    profile_words = search_words(" ".join([*profile["offerings"], *(
        value for value in profile.values() if isinstance(value, str)
    )]))
    stems = {word.removesuffix("s") or word for word in words}
    return sum(any(found.startswith(stem) for found in profile_words) for stem in stems)


@mcp.tool()
def list_demo_documents() -> str:
    """Return ten fictional business branch profiles and their offerings."""
    return json.dumps(load_profiles())


@mcp.tool()
def search_branches(query: str = "") -> str:
    """Search branch profiles by topic, place, service, or customer type.

    Returns up to five short summaries, best match first. Pass an empty query
    to list every branch with its specialty and starting price.
    """
    profiles = load_profiles()
    words = search_words(query)
    if words:
        scored = [(match_count(words, profile), profile) for profile in profiles]
        ranked = sorted((item for item in scored if item[0]), key=lambda item: -item[0])
        found = [profile for _, profile in ranked[:MAX_MATCHES]]
    else:
        found = profiles
    return json.dumps({"matches": [
        {field: profile[field] for field in SUMMARY_FIELDS} for profile in found
    ]})


@mcp.tool()
def read_branch(branch: str) -> str:
    """Read one branch's full profile: offerings, customers, territory, price, contact, and hours."""
    profiles = load_profiles()
    for profile in profiles:
        if profile["branch"].casefold() == branch.strip().casefold():
            return json.dumps({"profile": profile})
    return json.dumps({
        "error": "There is no branch with that name.",
        "branches": [profile["branch"] for profile in profiles],
    })


if __name__ == "__main__":
    mcp.run(transport="stdio")
