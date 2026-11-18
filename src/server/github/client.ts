import "server-only";

/**
 * Thin GitHub REST client used with the user's own OAuth token, so every
 * call is limited to what that user can already see on GitHub. Guests use it
 * with no token or a public-only one.
 */

// Overridable for GitHub Enterprise Server and local testing.
const API = (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/$/, "");

export type GitHubErrorKind = "unauthorized" | "forbidden" | "not_found" | "rate_limited" | "unavailable" | "conflict" | "rejected" | "unknown";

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

export type GitHubCommit = {
  sha: string;
  commit: { message: string; committer: { date: string } | null; author: { date: string } | null; tree: { sha: string } };
};

/** The page number of rel="last" in a Link header, or null when there's only one page. */
export function lastPage(link: string | null): number | null {
  const match = link?.match(/[?&]page=(\d+)[^>]*>;\s*rel="last"/);
  return match ? Number(match[1]) : null;
}

const FULL_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function assertRepoFullName(fullName: string): void {
  if (!FULL_NAME.test(fullName)) throw new GitHubError("That doesn't look like a GitHub repository name.", "not_found");
}

function encodePath(path: string) {
  return path.split("/").map(encodeURIComponent).join("/");
}

export type GitHubClientOptions = {
  /**
   * Called once when GitHub rejects the token (it expired). Returns a fresh
   * token to retry with, or null to give up.
   */
  renewToken?: () => Promise<string | null>;
};

export class GitHubClient {
  constructor(
    private token: string | null,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly options: GitHubClientOptions = {},
  ) {}

  private async request<T>(
    path: string,
    init?: {
      accept?: string;
      signal?: AbortSignal;
      as?: "json" | "text" | "stream" | "response";
      method?: string;
      body?: unknown;
      retried?: boolean;
    },
  ): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${API}${path}`, {
        headers: {
          Accept: init?.accept ?? "application/vnd.github+json",
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "ArchGit",
          ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        method: init?.method,
        body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
        signal: init?.signal,
        cache: "no-store",
      });
    } catch {
      throw new GitHubError("Couldn't reach GitHub. Try again in a moment.", "unavailable");
    }

    if (response.ok) {
      const as = init?.as ?? "json";
      if (as === "response") return response as T;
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
      if (this.options.renewToken && !init?.retried) {
        const fresh = await this.options.renewToken().catch(() => null);
        if (fresh) {
          this.token = fresh;
          return this.request<T>(path, { ...init, retried: true });
        }
      }
      throw new GitHubError("Your GitHub connection expired. Reconnect GitHub to continue.", "unauthorized", 401);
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
    if (response.status === 409) {
      throw new GitHubError("The file changed on GitHub at the same time.", "conflict", 409);
    }
    if (response.status === 422) {
      throw new GitHubError("GitHub refused this change. The branch may be protected.", "rejected", 422);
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

  /**
   * One page of a branch's history, newest first, and how many pages there
   * are. With perPage 1 the page number is how far back the commit is.
   */
  async commitPage(fullName: string, sha: string, page: number, perPage = 1): Promise<{ commits: GitHubCommit[]; pages: number }> {
    assertRepoFullName(fullName);
    const response = await this.request<Response>(
      `/repos/${fullName}/commits?sha=${encodeURIComponent(sha)}&per_page=${perPage}&page=${page}`,
      { as: "response" },
    );
    const commits = (await response.json()) as GitHubCommit[];
    return { commits, pages: lastPage(response.headers.get("link")) ?? page };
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

  /** The blob sha of a file on a branch, or null when it doesn't exist there. */
  async getFileSha(fullName: string, path: string, branch: string): Promise<string | null> {
    assertRepoFullName(fullName);
    try {
      const file = await this.request<{ sha: string }>(`/repos/${fullName}/contents/${encodePath(path)}?ref=${encodeURIComponent(branch)}`);
      return file.sha;
    } catch (error) {
      if (error instanceof GitHubError && error.kind === "not_found") return null;
      throw error;
    }
  }

  /** Creates or updates one file with a commit. `sha` must be the current blob when updating. */
  putFile(fullName: string, path: string, input: { branch: string; message: string; text: string; sha: string | null }) {
    assertRepoFullName(fullName);
    return this.request<{ content: { sha: string; html_url: string } }>(`/repos/${fullName}/contents/${encodePath(path)}`, {
      method: "PUT",
      body: {
        message: input.message,
        branch: input.branch,
        content: Buffer.from(input.text, "utf8").toString("base64"),
        ...(input.sha ? { sha: input.sha } : {}),
      },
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
