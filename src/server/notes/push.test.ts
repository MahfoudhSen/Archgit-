import { describe, expect, it, vi } from "vitest";

import { noteFileName } from "@/lib/notes/file-name";
import { GitHubClient, GitHubError } from "@/server/github/client";
import { pushNote } from "./push";

describe("noteFileName", () => {
  it.each([
    ["API Design!", "api-design.md"],
    ["week_1.md", "week_1.md"],
    ["../../etc/passwd", "etc-passwd.md"],
    ["  Notes.MARKDOWN ", "notes.md"],
  ])("%s -> %s", (input, expected) => expect(noteFileName(input)).toBe(expected));

  it("rejects names with nothing usable", () => {
    expect(noteFileName("!!!")).toBeNull();
    expect(noteFileName("")).toBeNull();
  });

  it("keeps names within the database limit", () => {
    expect(noteFileName("a".repeat(300))!.length).toBeLessThanOrEqual(79);
  });
});

describe("pushNote", () => {
  const input = { repo: "me/app", branch: "main", fileName: "a.md", content: "héllo", pushedSha: null, replace: false };
  const github = (sha: string | null) => ({
    getFileSha: vi.fn().mockResolvedValue(sha),
    putFile: vi.fn().mockResolvedValue({ content: { sha: "new", html_url: "https://github.com/x" } }),
  });

  it("adds a new file under notes/", async () => {
    const g = github(null);
    await expect(pushNote(g, input)).resolves.toEqual({ status: "pushed", sha: "new", url: "https://github.com/x" });
    expect(g.putFile).toHaveBeenCalledWith("me/app", "notes/a.md", expect.objectContaining({ message: "Add notes/a.md", sha: null, branch: "main" }));
  });

  it("updates a file it pushed before", async () => {
    const g = github("old");
    await pushNote(g, { ...input, pushedSha: "old" });
    expect(g.putFile).toHaveBeenCalledWith("me/app", "notes/a.md", expect.objectContaining({ message: "Update notes/a.md", sha: "old" }));
  });

  it("won't overwrite a file changed on GitHub unless told to", async () => {
    const g = github("theirs");
    await expect(pushNote(g, { ...input, pushedSha: "old" })).resolves.toEqual({ status: "changed-on-github" });
    expect(g.putFile).not.toHaveBeenCalled();
    await expect(pushNote(g, { ...input, pushedSha: "old", replace: true })).resolves.toMatchObject({ status: "pushed" });
  });

  it("won't overwrite an existing file it never pushed", async () => {
    await expect(pushNote(github("exists"), input)).resolves.toEqual({ status: "changed-on-github" });
  });
});

describe("GitHubClient writing files", () => {
  const respond = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

  it("sends UTF-8 content as base64 with a PUT", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(respond(201, { content: { sha: "s", html_url: "u" } }));
    await new GitHubClient("t", fetchImpl as typeof fetch).putFile("me/app", "notes/my note.md", { branch: "main", message: "m", text: "héllo", sha: null });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toContain("/repos/me/app/contents/notes/my%20note.md");
    expect(init.method).toBe("PUT");
    const body = JSON.parse(init.body);
    expect(Buffer.from(body.content, "base64").toString("utf8")).toBe("héllo");
    expect(body.sha).toBeUndefined();
  });

  it("treats a missing file as null, not an error", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(respond(404));
    await expect(new GitHubClient("t", fetchImpl as typeof fetch).getFileSha("me/app", "notes/a.md", "main")).resolves.toBeNull();
  });

  it.each([
    [403, "forbidden"],
    [409, "conflict"],
    [422, "rejected"],
  ])("reports a %i on push as %s", async (status, kind) => {
    const fetchImpl = vi.fn().mockResolvedValue(respond(status));
    const put = new GitHubClient("t", fetchImpl as typeof fetch).putFile("me/app", "notes/a.md", { branch: "main", message: "m", text: "x", sha: null });
    await expect(put).rejects.toMatchObject({ kind });
    await expect(put).rejects.toBeInstanceOf(GitHubError);
  });
});
