import profiles from "../data/documents.json";
import { profileSlug } from "../lib/profiles.js";

export function findProfile(slug) {
  return profiles.find((profile) => profileSlug(profile) === slug);
}

export { profileSlug, profiles };
