import "./globals.css";
import SiteHeader from "./components/SiteHeader.js";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  REPOSITORY_URL,
  SITE_NAME,
  SITE_URL,
} from "../lib/site.js";

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: "%s — Agent Toolbench",
  },
  applicationName: SITE_NAME,
  description: DEFAULT_DESCRIPTION,
  keywords: ["tool calling", "LangGraph", "Model Context Protocol", "MCP", "Ollama", "FastAPI", "Next.js", "AI workflow"],
  authors: [{ name: "devrei", url: "https://github.com/devrei" }],
  creator: "devrei",
  publisher: "devrei",
  category: "technology",
};

export const viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f7f3" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0d0c" },
  ],
};

const structuredData = {
  "@context": "https://schema.org",
  "@type": "SoftwareSourceCode",
  name: SITE_NAME,
  description: DEFAULT_DESCRIPTION,
  url: SITE_URL,
  codeRepository: REPOSITORY_URL,
  programmingLanguage: ["JavaScript", "Python"],
  runtimePlatform: ["Web browser", "Python 3.11+"],
  isAccessibleForFree: true,
  author: { "@type": "Person", name: "devrei", url: "https://github.com/devrei" },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-theme="light" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} />
        <SiteHeader />
        {children}
      </body>
    </html>
  );
}
