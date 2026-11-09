"use server";

import { headers } from "next/headers";
import { z } from "zod";

import { parseArchitecture } from "@/lib/architecture/types";
import { parseRepoLink } from "@/lib/github-link";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import { siteMapModel } from "@/server/ai";
import type { ClaudeChoice } from "@/server/ai/claude";
import { OwnKeyError } from "@/server/ai/key-error";
import { BAD_KEY_MESSAGE, modelForOwnKey } from "@/server/ai/own-key";
import { currentUserId } from "@/server/auth";
import { answerMapQuestion, type ChatTurn } from "@/server/chat/map-chat";
import { clientIp, visitorKey } from "@/server/explore/guest-limit";
import { databaseMapCache, guestGitHubClient } from "@/server/explore/public-map";
import { createRateLimiter } from "@/server/explore/rate-limit";
import { githubClientFor } from "@/server/github/connection";

export type ChatTarget = { kind: "guest"; repo: string; branch: string } | { kind: "project"; projectId: string };

export type ChatReply =
  | { ok: true; answer: string; filesRead: string[]; model: string; tokens: number; costUsd: number | null }
  | { ok: false; error: string; needsKey?: boolean };

// The visitor's own key pays for the AI; this only limits GitHub reads per visitor.
const guestQuestions = createRateLimiter(40, 60 * 60 * 1000);
const ANSWER_TIMEOUT_MS = 90_000;

const historySchema = z
  .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(20_000) }))
  .max(40);

/** Answers a question about a mapped codebase. Nothing is saved; the conversation stays in the browser. */
export async function askAboutCodebase(input: {
  target: ChatTarget;
  question: string;
  history: ChatTurn[];
  focusNodeId?: string | null;
  aiKey?: string;
  claudeChoice?: ClaudeChoice;
}): Promise<ChatReply> {
  const question = String(input.question ?? "").trim();
  if (!question) return { ok: false, error: "Type a question first." };
  const history = historySchema.safeParse(input.history);
  if (!history.success) return { ok: false, error: "This conversation is too long. Clear it and ask again." };

  const choice = input.claudeChoice === "accurate" ? "accurate" : "fast";
  const model = input.aiKey ? modelForOwnKey(String(input.aiKey), choice) : siteMapModel();
  if (input.aiKey && !model) return { ok: false, error: BAD_KEY_MESSAGE, needsKey: true };
  if (!model) return { ok: false, error: "Add your Claude key to ask questions about this codebase.", needsKey: true };

  let repo: string;
  let summary: string;
  let architectureJson: unknown;
  let readFile: (path: string) => Promise<string>;

  if (input.target.kind === "guest") {
    const link = parseRepoLink(String(input.target.repo ?? "").slice(0, 200));
    const branch = String(input.target.branch ?? "").slice(0, 200);
    if (!link || !branch) return { ok: false, error: "That isn't a GitHub repository link." };
    if (!guestQuestions(visitorKey(clientIp(await headers())))) {
      return { ok: false, error: "You've asked a lot of questions this hour. Wait a while, or sign in with GitHub." };
    }
    const cached = await databaseMapCache.get(link.fullName.toLowerCase(), branch).catch(() => null);
    if (!cached) return { ok: false, error: "Map this codebase first, then ask about it." };
    repo = link.fullName;
    summary = cached.summary ?? "";
    architectureJson = cached.architecture;
    const github = guestGitHubClient();
    readFile = (path) => github.getFileText(link.fullName, path, cached.commitSha);
  } else {
    const userId = await currentUserId();
    if (!userId) return { ok: false, error: "Sign in again to ask about this project." };
    if (!z.guid().safeParse(input.target.projectId).success) return { ok: false, error: "Project not found." };
    // Row Level Security limits this to the signed-in owner's projects.
    const { data: project } = await (await createClient())
      .from("projects")
      .select("architecture_state, project_summary, github_repo_full_name")
      .eq("id", input.target.projectId)
      .maybeSingle();
    if (!project?.github_repo_full_name) return { ok: false, error: "Project not found." };
    repo = project.github_repo_full_name;
    summary = project.project_summary ?? "";
    architectureJson = project.architecture_state;
    const github = await githubClientFor(userId);
    readFile = async (path) => {
      const commit = parseArchitecture(architectureJson as Json)?.commitSha;
      if (!commit) throw new Error("No commit");
      return github.getFileText(repo, path, commit);
    };
  }

  const architecture = parseArchitecture(architectureJson as Json);
  if (!architecture) return { ok: false, error: "Map this codebase first, then ask about it." };

  try {
    const reply = await answerMapQuestion({
      model,
      architecture,
      summary,
      repo,
      question,
      history: history.data,
      focusNodeId: typeof input.focusNodeId === "string" ? input.focusNodeId : null,
      readFile,
      signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
    });
    return {
      ok: true,
      answer: reply.answer,
      filesRead: reply.filesRead,
      model: reply.model,
      tokens: reply.usage.inputTokens + reply.usage.outputTokens,
      costUsd: reply.costUsd,
    };
  } catch (error) {
    if (error instanceof OwnKeyError) return { ok: false, error: error.message, needsKey: true };
    console.error("Codebase question failed", error instanceof Error ? error.message : error);
    return { ok: false, error: error instanceof Error && error.message.startsWith("The AI") ? error.message : "Couldn't answer that. Try again." };
  }
}
