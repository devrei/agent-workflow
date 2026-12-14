import Link from "next/link";
import { notFound } from "next/navigation";
import { findProfile, profileSlug, profiles } from "../../profileData.js";
import { buildPageMetadata } from "../../../lib/site.js";

export function generateStaticParams() {
  return profiles.map((profile) => ({ slug: profileSlug(profile) }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const profile = findProfile(slug);
  if (!profile) return { title: "Profile not found" };
  return buildPageMetadata({
    title: `${profile.branch} branch`,
    description: `Fictional HelioWorks ${profile.branch} business profile for ${profile.specialty}.`,
    path: `documents/${slug}/`,
  });
}

export default async function ProfilePage({ params }) {
  const { slug } = await params;
  const profile = findProfile(slug);
  if (!profile) notFound();
  const index = profiles.findIndex((item) => item.title === profile.title);
  const previous = profiles[(index - 1 + profiles.length) % profiles.length];
  const next = profiles[(index + 1) % profiles.length];

  return (
    <main className="inner-page profile-page">
      <Link className="back-link" href="/documents/">← All branch profiles</Link>
      <section className="profile-hero">
        <div>
          <p className="eyebrow">HELIOWORKS · PROFILE {String(index + 1).padStart(2, "0")}</p>
          <h1>{profile.branch}<br /><em>{profile.specialty}.</em></h1>
          <p className="page-intro">A fictional regional business unit serving {profile.customers.toLowerCase()}.</p>
        </div>
        <div className="profile-index" aria-hidden="true"><span>{String(index + 1).padStart(2, "0")}</span><small>/ 10</small></div>
      </section>

      <section className="profile-layout">
        <div className="profile-main">
          <article className="profile-section">
            <p className="eyebrow">BRANCH OVERVIEW</p>
            <h2>Built for the work in this market.</h2>
            <p>{profile.text}</p>
          </article>
          <article className="profile-section">
            <p className="eyebrow">WHAT THEY SELL</p>
            <ul className="offering-list">
              {profile.offerings.map((offering, offeringIndex) => <li key={offering}><span>0{offeringIndex + 1}</span><strong>{offering}</strong></li>)}
            </ul>
          </article>
          <article className="profile-section profile-audience">
            <div><p className="eyebrow">IDEAL CUSTOMER</p><h3>{profile.customers}</h3></div>
            <div><p className="eyebrow">SERVICE TERRITORY</p><h3>{profile.territory}</h3></div>
          </article>
        </div>

        <aside className="profile-sidebar" aria-label="Branch sales details">
          <div className="profile-contact-card">
            <p className="eyebrow">SALES SNAPSHOT</p>
            <dl>
              <div><dt>Engagements from</dt><dd>{profile.startingPrice}</dd></div>
              <div><dt>Contact</dt><dd>{profile.contact}</dd></div>
              <div><dt>Consultation hours</dt><dd>{profile.hours}</dd></div>
            </dl>
            <Link className="button-link primary-link" href="/demo/">Ask the business assistant →</Link>
            <small>Fictional company and contact information.</small>
          </div>
        </aside>
      </section>

      <nav className="profile-pagination" aria-label="Profile navigation">
        <Link href={`/documents/${profileSlug(previous)}/`}><small>← PREVIOUS</small><strong>{previous.branch}</strong></Link>
        <Link href={`/documents/${profileSlug(next)}/`}><small>NEXT →</small><strong>{next.branch}</strong></Link>
      </nav>
    </main>
  );
}
