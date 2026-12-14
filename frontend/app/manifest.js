import { SITE_NAME, SITE_URL } from "../lib/site.js";

export const dynamic = "force-static";

export default function manifest() {
  return {
    name: SITE_NAME,
    short_name: "Toolbench",
    description: "An observable LangGraph, MCP, and Ollama workflow demo.",
    start_url: SITE_URL,
    scope: SITE_URL,
    display: "standalone",
    background_color: "#f5f7f3",
    theme_color: "#17683a",
    icons: [
      { src: `${SITE_URL}icon.svg`, sizes: "any", type: "image/svg+xml" },
      { src: `${SITE_URL}apple-icon.png`, sizes: "180x180", type: "image/png" },
    ],
  };
}
