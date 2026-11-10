import { parseRepoLink } from "@/lib/github-link";

/**
 * First parts of an address that belong to ArchGit's own pages, so they are
 * never read as a GitHub owner.
 */
const RESERVED = new Set([
  "_next", "actions", "admin", "api", "auth", "codebases", "dashboard", "explore", "hero", "learn",
  "login", "privacy", "projects", "settings", "signup", "terms",
]);

/**
 * Where archgit.com/<owner>/<repo>/... should go: the same address as on
 * GitHub with "github" swapped for "archgit". Handles /tree/<branch> links too.
 * Null when the address isn't a repository.
 */
export function swapTarget(owner: string, repo: string, rest: string[] = []): string | null {
  if (RESERVED.has(owner.toLowerCase())) return null;
  const link = parseRepoLink(`https://github.com/${[owner, repo, ...rest].map(encodeURIComponent).join("/")}`);
  if (!link) return null;
  return `/explore/${link.fullName}${link.branch ? `?branch=${encodeURIComponent(link.branch)}` : ""}`;
}
