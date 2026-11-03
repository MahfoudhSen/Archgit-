import { createFileFilter } from "@/server/ingestion/filters";

/** Files above this open slowly in the browser and are rarely hand-written. */
export const MAX_EDITOR_FILE_BYTES = 1024 * 1024;

export type FileAccess = { ok: true } | { ok: false; status: 403 | 404 | 413; error: string };

/**
 * A file may open only if the last analysis listed it and it still passes the
 * secret and ignore rules, so this route can't be used to read anything else
 * in the repository.
 */
export function checkFileAccess(
  path: string,
  listed: { size_bytes: number } | null,
  ignorePatterns: string[],
): FileAccess {
  const verdict = createFileFilter(ignorePatterns)(path);
  if (verdict === "secret") return { ok: false, status: 403, error: "Vilopran never opens secret files." };
  if (!listed || verdict === "ignored") {
    return { ok: false, status: 404, error: "That file isn't in the latest analysis of this project." };
  }
  if (listed.size_bytes > MAX_EDITOR_FILE_BYTES) {
    return { ok: false, status: 413, error: "This file is over 1 MB, which is too large to open in the editor." };
  }
  return { ok: true };
}
