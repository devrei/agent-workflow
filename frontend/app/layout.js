import "./globals.css";
import SiteHeader from "./components/SiteHeader.js";

export const metadata = {
  title: {
    default: "Agent Toolbench — Observable AI workflows",
    template: "%s — Agent Toolbench",
  },
  description: "A production-minded agentic AI demo built with Next.js, FastAPI, LangGraph, MCP, and Ollama.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-theme="light" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <SiteHeader />
        {children}
      </body>
    </html>
  );
}
