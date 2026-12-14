import { profileSlug, profiles } from "./profileData.js";
import { SITE_URL } from "../lib/site.js";

export const dynamic = "force-static";

export default function sitemap() {
  const pages = [
    ["", 1],
    ["demo/", .9],
    ["documents/", .8],
    ["technology/", .7],
    ["faq/", .7],
  ];
  return [
    ...pages.map(([path, priority]) => ({
      url: new URL(path, SITE_URL).toString(),
      changeFrequency: "monthly",
      priority,
    })),
    ...profiles.map((profile) => ({
      url: new URL(`documents/${profileSlug(profile)}/`, SITE_URL).toString(),
      changeFrequency: "monthly",
      priority: .6,
    })),
  ];
}
