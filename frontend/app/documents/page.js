import Link from "next/link";
import { profileSlug, profiles } from "../profileData.js";
import { buildPageMetadata } from "../../lib/site.js";

export const metadata = buildPageMetadata({
  title: "Business profiles",
  description: "Browse the ten fictional HelioWorks branch profiles used by the Agent Toolbench demo.",
  path: "documents/",
});

export default function Documents() {
  return (
    <main className="inner-page">
      <Link className="back-link" href="/">← Back to overview</Link>
      <p className="eyebrow">10 FICTIONAL BUSINESS PROFILES</p>
      <h1>Useful source data,<br /><em>without hidden context.</em></h1>
      <p className="page-intro">These HelioWorks branch profiles are the complete dataset the MCP tool provides to the model. Each one describes a market, offering, territory, price point, sales route, and operating hours so the assistant can answer realistic business questions.</p>
      <div className="document-list">
        {profiles.map((profile, index) => (
          <Link className="profile-card-link" href={`/documents/${profileSlug(profile)}/`} key={profile.title}>
            <article>
              <span className="document-number">PROFILE {String(index + 1).padStart(2, "0")}</span>
              <h2>{profile.title}</h2>
              <p>{profile.customers}</p>
              <div className="profile-card-meta"><span>{profile.startingPrice} start</span><span>View profile →</span></div>
            </article>
          </Link>
        ))}
      </div>
    </main>
  );
}
