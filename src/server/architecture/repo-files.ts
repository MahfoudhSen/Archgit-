import "server-only";

import { type Architecture, repoFileList } from "@/lib/architecture/types";
import { githubClientFor } from "@/server/github/connection";
import { hiddenSecretCount, listedFiles } from "@/server/ingestion/filters";

/**
 * A project map made before maps kept their file list gets it straight from
 * GitHub at the mapped commit, so the file tree shows every folder without
 * a re-analysis. If GitHub can't be reached, the map shows its own files.
 */
export async function withRepoFiles(architecture: Architecture, input: { userId: string | null; repo: string }): Promise<Architecture> {
  if (architecture.repoFiles || !architecture.commitSha || !input.userId) return architecture;
  try {
    const github = await githubClientFor(input.userId);
    const tree = await github.getTree(input.repo, architecture.commitSha);
    return { ...architecture, repoFiles: repoFileList(listedFiles(tree.tree)), hiddenFiles: hiddenSecretCount(tree.tree) };
  } catch {
    return architecture;
  }
}
