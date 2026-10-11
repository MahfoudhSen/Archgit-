"use client";

import { useState } from "react";
import { Network, Rows3 } from "lucide-react";

import type { Architecture } from "@/lib/architecture/types";
import { cn } from "@/lib/utils";
import { ArchitectureMap } from "./architecture-map";
import { CodeNetwork } from "./code-network";

type Props = {
  architecture: Architecture;
  fileUrlBase: string | null;
};

const VIEWS = [
  { id: "network", name: "Network", icon: Network, hint: "Code split into frontend and backend, one level at a time" },
  { id: "layers", name: "Layers", icon: Rows3, hint: "Every part at once, with the connections between them" },
] as const;

type ViewId = (typeof VIEWS)[number]["id"];

/** Switches between the code network (the learner's starting point) and the layered map. */
export function ArchitectureViews(props: Props) {
  const [view, setView] = useState<ViewId>("network");

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Architecture view" className="bg-muted inline-flex rounded-lg p-1">
        {VIEWS.map(({ id, name, icon: Icon, hint }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            title={hint}
            onClick={() => setView(id)}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors",
              view === id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
            {name}
          </button>
        ))}
      </div>
      {view === "network" ? <CodeNetwork {...props} /> : <ArchitectureMap {...props} />}
    </div>
  );
}
