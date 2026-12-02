"use server";

import { headers } from "next/headers";
import { z } from "zod";

import { parseArchitecture } from "@/lib/architecture/types";
import { parseRepoLink } from "@/lib/github-link";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import { siteMapModel } from "@/server/ai";
import { OwnKeyError } from "@/server/ai/key-error";
import { currentUserId } from "@/server/auth";
import { answerMapQuestion, buildChatPrompt, CHAT_MAX_TOKENS, type ChatPromptInput, type ChatTurn } from "@/server/chat/map-chat";
import { allowSiteQuestion, clientIp, visitorKey } from "@/server/explore/guest-limit";
import { databaseMapCache, guestGitHubClient } from "@/server/explore/public-map";
import { createRateLimiter } from "@/server/explore/rate-limit";
import { logEvent } from "@/server/events";
import { githubClientFor } from "@/server/github/connection";

export type ChatTarget = { kind: "guest"; repo: string; branch: string } | { kind: "project"; projectId: string };

export type ChatReply =
  | { ok: true; answer: string; filesRead: string[]; model: string; tokens: number; costUsd: number | null }
  | { ok: false; error: string; needsKey?: boolean };

export type PreparedQuestion =
  | { ok: true; system: string; messages: ChatTurn[]; filesRead: string[]; maxTokens: number }
  | { ok: false; error: string };

// Limits GitHub reads per visitor; the AI itself is paid by the visitor's key or the site's.
const guestQuestions = createRateLimiter(40, 60 * 60 * 1000);
const ANSWER_TIMEOUT_MS = 90_000;

const historySchema = z
  .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(20_000) }))
  .max(40);

type Question = { target: ChatTarget; question: string; history: ChatTurn[]; focusNodeId?: string | null };

/** The map and a file reader for the codebase being asked about, checked for access. */
async function loadContext(input: Question): Promise<({ ok: true } & ChatPromptInput) | { ok: false; error: string }> {
  const question = String(input.question ?? "").trim();
  if (!question) return { ok: false, error: "Type a question first." };
  const history = historySchema.safeParse(input.history);
  if (!history.success) return { ok: false, error: "This conversation is too long. Clear it and ask again." };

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
    // A repository made private after it was mapped is no longer open to guests.
    const live = await github.getRepo(link.fullName).catch(() => null);
    if (!live || live.private) return { ok: false, error: "Guests can only ask about public repositories." };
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
    const fullName = project.github_repo_full_name;
    repo = fullName;
    summary = project.project_summary ?? "";
    architectureJson = project.architecture_state;
    const github = await githubClientFor(userId);
    const commit = parseArchitecture(architectureJson as Json)?.commitSha;
    readFile = async (path) => {
      if (!commit) throw new Error("No commit");
      return github.getFileText(fullName, path, commit);
    };
  }

  const architecture = parseArchitecture(architectureJson as Json);
  if (!architecture) return { ok: false, error: "Map this codebase first, then ask about it." };
  return {
    ok: true,
    architecture,
    summary,
    repo,
    question,
    history: history.data,
    focusNodeId: typeof input.focusNodeId === "string" ? input.focusNodeId : null,
    readFile,
  };
}

/** Only that a question was asked, never its words; the repository is named for public guest maps. */
function logQuestion(input: Question, repo: string, paidBy: string) {
  const guest = input.target.kind === "guest";
  logEvent({ name: "question", signedIn: !guest, repo: guest ? repo : null, detail: paidBy });
}

/**
 * The prompt for a question, for the browser to send to Claude or OpenAI with
 * the visitor's own key. The key never comes here.
 */
export async function prepareCodebaseQuestion(input: Question): Promise<PreparedQuestion> {
  const context = await loadContext(input);
  if (!context.ok) return context;
  const prompt = await buildChatPrompt(context);
  logQuestion(input, context.repo, "own key");
  return { ok: true, ...prompt, maxTokens: CHAT_MAX_TOKENS };
}

/** Answers with the site's own AI key, when the site pays for AI. */
export async function askAboutCodebase(input: Question): Promise<ChatReply> {
  const model = siteMapModel();
  if (!model) return { ok: false, error: "Add your Claude key to ask questions about this codebase.", needsKey: true };
  const context = await loadContext(input);
  if (!context.ok) return context;
  // The site pays for these answers, so they're limited across all servers.
  const who = input.target.kind === "guest" ? { ip: clientIp(await headers()) } : { userId: (await currentUserId())! };
  if (!(await allowSiteQuestion(who))) {
    return { ok: false, error: "The free questions for this hour are used up. Add your own Claude key to keep asking, or try again later.", needsKey: true };
  }
  try {
    const reply = await answerMapQuestion({ ...context, model, signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS) });
    logQuestion(input, context.repo, "site key");
    return {
      ok: true,
      answer: reply.answer,
      filesRead: reply.filesRead,
      model: reply.model,
      tokens: reply.usage.inputTokens + reply.usage.outputTokens,
      costUsd: reply.costUsd,
    };
  } catch (error) {
    if (error instanceof OwnKeyError) return { ok: false, error: error.message };
    console.error("Codebase question failed", error instanceof Error ? error.message : error);
    return { ok: false, error: error instanceof Error && error.message.startsWith("The AI") ? error.message : "Couldn't answer that. Try again." };
  }
}
