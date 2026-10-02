import "server-only";

/**
 * Thin GitHub REST client used with the user's own OAuth token, so every
 * call is limited to what that user can already see on GitHub.
 */

// Overridable for GitHub Enterprise Server and local testing.
const API = (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/$/, "");

export type GitHubErrorKind = "unauthorized" | "forbidden" | "not_found" | "rate_limited" | "unavailable" | "unknown";

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly kind: GitHubErrorKind,
    readonly status?: number,
    readonly resetAt?: Date,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}

export type GitHubUser = { id: number; login: string; avatar_url: string | null; name: string | null };

export type GitHubRepo = {
  id: number;
  full_name: string;
  name: string;
  owner: { login: string };
  private: boolean;
  html_url: string;
  description: string | null;
  default_branch: string;
  language: string | null;
  size: number; // KB
  pushed_at: string | null;
  updated_at: string;
  fork: boolean;
  archived: boolean;
};

export type GitHubBranch = { name: string; commit: { sha: string }; protected: boolean };

export type GitHubTreeEntry = { path: string; mode: string; type: "blob" | "tree" | "commit"; sha: string; size?: number };

export type GitHubTree = { sha: string; tree: GitHubTreeEntry[]; truncated: boolean };

const FULL_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function assertRepoFullName(fullName: string): void {
  if (!FULL_NAME.test(fullName)) throw new GitHubError("That doesn't look like a GitHub repository name.", "not_found");
}

function encodePath(path: string) {
  return path.split("/").map(encodeURIComponent).join("/");
}

export class GitHubClient {
  constructor(
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async request<T>(
    path: string,
    init?: { accept?: string; signal?: AbortSignal; as?: "json" | "text" | "stream" },
  ): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${API}${path}`, {
        headers: {
          Accept: init?.accept ?? "application/vnd.github+json",
          Authorization: `Bearer ${this.token}`,
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "Vilopran",
        },
        signal: init?.signal,
        cache: "no-store",
      });
    } catch {
      throw new GitHubError("Couldn't reach GitHub. Try again in a moment.", "unavailable");
    }

    if (response.ok) {
      const as = init?.as ?? "json";
      if (as === "stream") {
        if (!response.body) throw new GitHubError("GitHub returned an empty response.", "unavailable");
        return response.body as T;
      }
      return (as === "text" ? await response.text() : await response.json()) as T;
    }

    const remaining = response.headers.get("x-ratelimit-remaining");
    const reset = response.headers.get("x-ratelimit-reset");
    const resetAt = reset ? new Date(Number(reset) * 1000) : undefined;
    if (response.status === 401) {
      throw new GitHubError("GitHub access has expired or was revoked. Reconnect GitHub.", "unauthorized", 401);
    }
    if (response.status === 429 || (response.status === 403 && remaining === "0")) {
      throw new GitHubError("GitHub's rate limit was reached. Try again shortly.", "rate_limited", response.status, resetAt);
    }
    if (response.status === 403) {
      throw new GitHubError("GitHub denied access to that resource.", "forbidden", 403);
    }
    if (response.status === 404) {
      throw new GitHubError("Not found on GitHub, or your account can't access it.", "not_found", 404);
    }
    if (response.status >= 500) {
      throw new GitHubError("GitHub is having trouble right now. Try again shortly.", "unavailable", response.status);
    }
    throw new GitHubError(`GitHub request failed (${response.status}).`, "unknown", response.status);
  }

  viewer() {
    return this.request<GitHubUser>("/user");
  }

  /** Repositories the user owns, collaborates on, or can access through orgs, most recently pushed first. */
  async listRepos(limit = 300): Promise<GitHubRepo[]> {
    const repos: GitHubRepo[] = [];
    for (let page = 1; repos.length < limit && page <= Math.ceil(limit / 100); page++) {
      const batch = await this.request<GitHubRepo[]>(
        `/user/repos?per_page=100&page=${page}&sort=pushed&affiliation=owner,collaborator,organization_member`,
      );
      repos.push(...batch);
      if (batch.length < 100) break;
    }
    return repos.slice(0, limit);
  }

  getRepo(fullName: string) {
    assertRepoFullName(fullName);
    return this.request<GitHubRepo>(`/repos/${fullName}`);
  }

  async listBranches(fullName: string, limit = 200): Promise<GitHubBranch[]> {
    assertRepoFullName(fullName);
    const branches: GitHubBranch[] = [];
    for (let page = 1; branches.length < limit && page <= Math.ceil(limit / 100); page++) {
      const batch = await this.request<GitHubBranch[]>(`/repos/${fullName}/branches?per_page=100&page=${page}`);
      branches.push(...batch);
      if (batch.length < 100) break;
    }
    return branches.slice(0, limit);
  }

  getBranch(fullName: string, branch: string) {
    assertRepoFullName(fullName);
    return this.request<GitHubBranch>(`/repos/${fullName}/branches/${encodeURIComponent(branch)}`);
  }

  getTree(fullName: string, sha: string) {
    assertRepoFullName(fullName);
    return this.request<GitHubTree>(`/repos/${fullName}/git/trees/${encodeURIComponent(sha)}?recursive=1`);
  }

  /** Raw file text at a commit. Callers must have filtered the path through the secret rules first. */
  getFileText(fullName: string, path: string, ref: string) {
    assertRepoFullName(fullName);
    return this.request<string>(`/repos/${fullName}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`, {
      accept: "application/vnd.github.raw+json",
      as: "text",
    });
  }

  /**
   * The repository at a commit as a gzipped tarball stream: one request
   * instead of one per file. Callers must apply the secret and ignore rules
   * to every entry before reading it.
   */
  downloadTarball(fullName: string, ref: string, signal?: AbortSignal) {
    assertRepoFullName(fullName);
    return this.request<ReadableStream<Uint8Array>>(`/repos/${fullName}/tarball/${encodeURIComponent(ref)}`, {
      as: "stream",
      signal,
    });
  }
}
