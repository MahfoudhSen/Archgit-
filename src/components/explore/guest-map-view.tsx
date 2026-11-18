"use client";

import { useState } from "react";

import { DetailedMapPanel } from "@/components/ai/detailed-map-panel";
import { MapCost } from "@/components/ai/map-cost";
import { ArchitectureMap } from "@/components/architecture/architecture-map";
import type { Architecture } from "@/lib/architecture/types";

/**
 * A guest's map, which a detailed map made with their own key can replace in
 * this tab. That detailed map isn't saved, because its text came through the
 * visitor's browser rather than from ArchGit.
 */
export function GuestMapView({
  repo,
  branch,
  architecture: initial,
  summary: initialSummary,
  fileUrlBase,
  showPanel,
}: {
  repo: string;
  branch: string;
  architecture: Architecture;
  summary: string;
  fileUrlBase: string | null;
  showPanel: boolean;
}) {
  const [map, setMap] = useState({ architecture: initial, summary: initialSummary, local: false });
  return (
    <>
      {map.summary ? <p className="text-muted-foreground max-w-3xl text-sm">{map.summary}</p> : null}
      <MapCost architecture={map.architecture} />
      {map.local ? (
        <p className="text-muted-foreground text-xs">This detailed map is only in this tab. Refreshing the page shows the free map again.</p>
      ) : null}
      {showPanel ? (
        <DetailedMapPanel
          target={{ kind: "guest", repo, branch }}
          isDetailed={map.architecture.source === "ai"}
          onGuestMap={(architecture, summary) => setMap({ architecture, summary, local: true })}
        />
      ) : null}
      <ArchitectureMap
        key={map.architecture.generatedAt}
        projectId={`guest:${repo}${map.local ? ":detailed" : ""}`}
        architecture={map.architecture}
        fileUrlBase={fileUrlBase}
        history={{ kind: "guest", repo, branch }}
      />
    </>
  );
}
