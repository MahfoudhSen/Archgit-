import "server-only";

import type { Architecture } from "@/lib/architecture/types";
import type { AIProvider, TokenUsage } from "@/server/ai/provider";
import { generateAiMap } from "./ai-map";

/** Long enough for a careful plan, short enough to stay inside a 5-minute request. */
const AI_MAP_TIMEOUT_MS = 150_000;

/**
 * The detailed map, or null when the model fails or returns too little that
 * matches the repository. Callers then keep the code-analysis map, so a map is
 * always shown.
 */
export async function detailedMap(
  provider: AIProvider,
  input: {
    paths: string[];
    contents: Map<string, string>;
    readmePath: string | null;
    staticMap: Architecture;
    stack: string | null;
    commitSha: string | null;
    snapshotId: string | null;
  },
): Promise<{ architecture: Architecture; summary: string; model: string; usage: TokenUsage } | null> {
  const readmeText = input.readmePath ? input.contents.get(input.readmePath) : undefined;
  // The README is context for the model, not code to show as a source file.
  const contents = new Map([...input.contents].filter(([path]) => path !== input.readmePath));
  try {
    return await generateAiMap(
      provider,
      {
        paths: input.paths,
        contents,
        readme: input.readmePath && readmeText ? { path: input.readmePath, text: readmeText } : null,
        staticMap: input.staticMap,
        stack: input.stack,
        commitSha: input.commitSha,
        snapshotId: input.snapshotId,
      },
      { signal: AbortSignal.timeout(AI_MAP_TIMEOUT_MS) },
    );
  } catch (error) {
    console.error("Detailed map failed; showing the code-analysis map", error);
    return null;
  }
}
