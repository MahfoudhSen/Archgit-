import type { Metadata } from "next";
import { siteMapModel } from "@/server/ai";
import { headers } from "next/headers";
import Link from "next/link";
import { ExternalLink, TriangleAlert } from "lucide-react";

import { MapChat } from "@/components/ai/map-chat";
import { GuestMapView } from "@/components/explore/guest-map-view";
import { RememberCodebase } from "@/components/explore/recent-codebases";
import { Button } from "@/components/ui/button";
import { parseRepoLink } from "@/lib/github-link";
import { allowGuestAnalysis, clientIp } from "@/server/explore/guest-limit";
import { currentUserId } from "@/server/auth";
import { logEvent } from "@/server/events";
import { databaseMapCache, getPublicMap, guestGitHubClient } from "@/server/explore/public-map";

export const maxDuration = 300;


type Props = { params: Promise<{ owner: string; repo: string }>; searchParams: Promise<{ branch?: string | string[]; from?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { owner, repo } = await params;
  // Maps are made on request, so they stay out of search results.
  return { title: `${owner}/${repo}`, robots: { index: false, follow: false } };
}

export default async function ExploreRepoPage({ params, searchParams }: Props) {
  const [{ owner, repo }, query, requestHeaders] = await Promise.all([params, searchParams, headers()]);
  const parsed = parseRepoLink(`${owner}/${repo}`);
  const visitor = clientIp(requestHeaders);

  const map = parsed
    ? await getPublicMap(
        { fullName: parsed.fullName, branch: typeof query.branch === "string" ? query.branch : null },
        {
          github: guestGitHubClient(),
          cache: databaseMapCache,
          allowNewAnalysis: () => allowGuestAnalysis(visitor),
          ai: siteMapModel(),
        },
      )
    : ({ ok: false, error: "That isn't a GitHub repository link." } as const);

  const signedIn = Boolean(await currentUserId().catch(() => null));
  logEvent(
    map.ok
      ? { name: query.from === "example" ? "example_opened" : "guest_map", signedIn, repo: map.repo, detail: map.architecture.source === "ai" ? "detailed" : null }
      : { name: "guest_map_failed", signedIn, repo: parsed?.fullName ?? null, detail: map.error.slice(0, 120) },
  );

  if (!map.ok) {
    return (
      <div className="mx-auto max-w-xl space-y-4 py-10 text-center">
        <TriangleAlert className="text-destructive mx-auto size-6" aria-hidden />
        <p role="alert">{map.error}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild>
            <Link href="/explore">Try another codebase</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/login">Sign in with GitHub</Link>
          </Button>
        </div>
      </div>
    );
  }

  const commit = map.architecture.commitSha;
  return (
    <>
      <RememberCodebase repo={map.repo} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="text-xl font-semibold tracking-tight">{map.repo}</h1>
        <a href={map.repoUrl} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm">
          {map.branch}
          <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </div>
      <GuestMapView
        repo={map.repo}
        branch={map.branch}
        architecture={map.architecture}
        summary={map.summary}
        fileUrlBase={commit ? `${map.repoUrl}/blob/${commit}/` : null}
        // When the site pays for detailed maps, visitors don't need their own key.
        showPanel={!(siteMapModel() && map.architecture.source === "ai")}
      />
      <MapChat
        target={{ kind: "guest", repo: map.repo, branch: map.branch }}
        siteAI={Boolean(siteMapModel())}
        fileUrlBase={commit ? `${map.repoUrl}/blob/${commit}/` : null}
      />
    </>
  );
}
