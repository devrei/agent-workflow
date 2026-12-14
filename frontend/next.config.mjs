import { fileURLToPath } from "node:url";

const [owner, repository] = (process.env.GITHUB_REPOSITORY || "/").split("/");
const frontendRoot = fileURLToPath(new URL(".", import.meta.url));
const pagesBasePath =
  process.env.GITHUB_ACTIONS === "true" &&
  repository &&
  repository.toLowerCase() !== `${owner.toLowerCase()}.github.io`
    ? `/${repository}`
    : "";

export default {
  output: "export",
  trailingSlash: true,
  basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? pagesBasePath,
  agentRules: false,
  experimental: { agentUpgrade: false },
  turbopack: { root: frontendRoot },
};
