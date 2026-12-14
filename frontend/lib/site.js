export const SITE_NAME = "Agent Toolbench";
export const SITE_URL = "https://devrei.github.io/agent-workflow/";
export const REPOSITORY_URL = "https://github.com/devrei/agent-workflow";
export const DEFAULT_TITLE = "Agent Toolbench — Observable AI workflows";
export const DEFAULT_DESCRIPTION = "Explore an observable agent workflow built with Next.js, FastAPI, LangGraph, MCP, and Ollama.";
export const SOCIAL_IMAGE_URL = `${SITE_URL}social-preview-v2.png`;

export function buildPageMetadata({ title, description = DEFAULT_DESCRIPTION, path = "" } = {}) {
  const url = new URL(path, SITE_URL).toString();
  const socialTitle = title ? `${title} — ${SITE_NAME}` : DEFAULT_TITLE;
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      locale: "en_US",
      siteName: SITE_NAME,
      title: socialTitle,
      description,
      url,
      images: [{ url: SOCIAL_IMAGE_URL, width: 1200, height: 630, alt: "Agent Toolbench observable workflow" }],
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description,
      images: [SOCIAL_IMAGE_URL],
    },
  };
}
