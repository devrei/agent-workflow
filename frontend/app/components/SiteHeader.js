import Link from "next/link";
import ThemeToggle from "./ThemeToggle.js";

export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="wordmark" href="/" aria-label="Agent Toolbench home">
          <span className="wordmark-mark" aria-hidden="true">AT</span>
          <span>Agent Toolbench<small>Observable AI workflows</small></span>
        </Link>
        <nav className="site-nav" aria-label="Primary navigation">
          <Link href="/">Overview</Link>
          <Link className="nav-demo-cta" href="/demo/">Try live demo <span aria-hidden="true">→</span></Link>
          <Link href="/technology/">Technology</Link>
          <Link href="/faq/">FAQ</Link>
          <ThemeToggle />
          <Link className="nav-cta" href="/documents/">Source data <span aria-hidden="true">↗</span></Link>
        </nav>
      </div>
    </header>
  );
}
