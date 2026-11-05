export type RepoLink = { fullName: string; branch: string | null };

const NAME = /^[A-Za-z0-9_.-]+$/;

/**
 * Reads a GitHub repository from what someone pasted: a page link, a branch
 * link, a clone address or owner/repo. Other sites are rejected rather than
 * being mistaken for GitHub.
 */
export function parseRepoLink(input: string): RepoLink | null {
  const text = input.trim();
  let path: string;
  const ssh = text.match(/^git@github\.com:(.+)$/i);
  if (ssh) {
    path = ssh[1]!;
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text) || /^(www\.)?github\.com\//i.test(text)) {
    let url: URL;
    try {
      url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    } catch {
      return null;
    }
    if (!/^(https?|ssh|git)$/.test(url.protocol.replace(":", "")) || !/^(www\.)?github\.com$/i.test(url.hostname)) return null;
    path = url.pathname.replace(/^\//, "");
  } else {
    path = text;
    if (path.split("/").length !== 2) return null;
  }

  const [owner, rawRepo, kind, ...rest] = path.replace(/\/+$/, "").split("/");
  const repo = rawRepo?.replace(/\.git$/i, "");
  if (!owner || !repo || !NAME.test(owner) || !NAME.test(repo) || repo === "." || repo === "..") return null;
  const branch = kind === "tree" && rest.length ? rest.map(decodeURIComponent).join("/") : null;
  return { fullName: `${owner}/${repo}`, branch };
}
