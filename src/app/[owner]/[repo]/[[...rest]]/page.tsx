import { notFound, redirect } from "next/navigation";

import { swapTarget } from "@/lib/swap-link";

/**
 * The GitHub shortcut: change "github" to "archgit" in any repository link,
 * like github.com/pallets/flask → archgit.com/pallets/flask, to open its map.
 */
type Props = { params: Promise<{ owner: string; repo: string; rest?: string[] }> };

export default async function GitHubSwapPage({ params }: Props) {
  const { owner, repo, rest } = await params;
  const target = swapTarget(decodeURIComponent(owner), decodeURIComponent(repo), (rest ?? []).map(decodeURIComponent));
  if (!target) notFound();
  redirect(target);
}
