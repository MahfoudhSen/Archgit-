"use client";

import { memo } from "react";
import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import {
  Blocks,
  ChevronRight,
  Cloud,
  Cog,
  Database,
  Layers,
  type LucideIcon,
  Maximize2,
  Monitor,
  Network,
  Puzzle,
  ShieldCheck,
  Table2,
  Timer,
  Wrench,
} from "lucide-react";

import { type Era, mainPath } from "@/lib/architecture/history";
import { MORE_HEIGHT, PART_HEIGHT, PART_WIDTH } from "@/lib/architecture/layout";
import type { Section, SectionTone } from "@/lib/architecture/overview";
import type { ArchitectureNode, NodeType } from "@/lib/architecture/types";
import { NODE_TYPE_LABELS } from "@/lib/architecture/types";
import { cn } from "@/lib/utils";

/**
 * The diagram's three kinds of shape: a part (one component of the app), a
 * "+N more" box standing for a section's smaller parts, and the section that
 * contains them. Every part is the same size; the section colour says where
 * it belongs, and the few central parts get a stronger outline.
 */

export const NODE_ICONS: Record<NodeType, LucideIcon> = {
  page: Monitor,
  component: Puzzle,
  state: Layers,
  api: Network,
  service: Cog,
  auth: ShieldCheck,
  worker: Timer,
  utility: Wrench,
  model: Table2,
  database: Database,
  external: Cloud,
};

export const LAYER_COLORS: Record<string, string> = {
  frontend: "var(--layer-frontend)",
  api: "var(--layer-api)",
  backend: "var(--layer-backend)",
  data: "var(--layer-data)",
  external: "var(--layer-external)",
};

export const TONE_COLORS: Record<SectionTone, string> = {
  blue: "var(--layer-frontend)",
  indigo: "var(--layer-api)",
  teal: "var(--layer-backend)",
  mint: "var(--layer-data)",
  amber: "var(--layer-external)",
  rose: "var(--tone-rose)",
  slate: "var(--muted-foreground)",
};

/** Data stores are drawn as cylinders, like on a whiteboard. */
function isStore(node: ArchitectureNode): boolean {
  return (
    node.type === "database" ||
    (node.layer === "external" && /\b(db|database|sql|postgres|postgresql|mongo|mongodb|redis|firestore|dynamo|sqlite|supabase)\b/i.test(node.name))
  );
}

const HIDDEN_HANDLE = "!size-1 !min-h-0 !min-w-0 !border-0 !bg-transparent";

function Handles() {
  return (
    <>
      <Handle type="target" position={Position.Top} className={HIDDEN_HANDLE} isConnectable={false} />
      <Handle type="source" position={Position.Bottom} className={HIDDEN_HANDLE} isConnectable={false} />
    </>
  );
}

export type PartData = {
  node: ArchitectureNode;
  /** The section colour, or the outside-service colour. */
  color: string;
  key: boolean;
  dimmed: boolean;
  related: boolean;
  /** While Watch it grow plays: not there yet, just added, or already there. */
  era?: Era;
  /** Reading order, the same order Watch it grow uses. */
  step?: number;
};
export type PartFlowNode = Node<PartData, "part">;

export const PartNode = memo(function PartNode({ data, selected }: NodeProps<PartFlowNode>) {
  const { node, color, key, dimmed, related, era, step } = data;
  const Icon = NODE_ICONS[node.type] ?? Blocks;
  const external = node.layer === "external";
  const store = isStore(node);
  const where = mainPath(node.files, 26);
  const hint = where ?? (external ? (store ? "Database" : "Outside service") : NODE_TYPE_LABELS[node.type]);

  return (
    <div
      data-arch-node
      data-layer={node.layer}
      data-era={era}
      data-key={key || undefined}
      style={{ width: PART_WIDTH, height: PART_HEIGHT, ["--tone" as string]: color }}
      className={cn(
        "text-card-foreground relative flex items-center gap-3 px-3.5 transition-[opacity,box-shadow,border-color,transform,filter] duration-300",
        store ? "rounded-[16px/12px]" : "rounded-xl",
        external
          ? "border border-dashed bg-[color-mix(in_oklch,var(--tone)_5%,var(--card))] [border-color:color-mix(in_oklch,var(--tone)_55%,transparent)]"
          : "border bg-[color-mix(in_oklch,var(--tone)_11%,var(--card))] [border-color:color-mix(in_oklch,var(--tone)_42%,transparent)]",
        key && "border-2 [border-color:var(--tone)] shadow-[0_0_0_4px_color-mix(in_oklch,var(--tone)_12%,transparent)]",
        "hover:-translate-y-px hover:shadow-md",
        selected && "ring-primary/70 ring-2 ring-offset-2 ring-offset-[var(--background)]",
        !selected && related && "[border-color:var(--primary)]",
        dimmed && "opacity-30",
        era === "absent" && "scale-95 border-dashed opacity-[0.1] shadow-none grayscale",
        era === "new" && "ring-primary/60 shadow-primary/25 shadow-lg ring-[3px]",
      )}
    >
      {store ? (
        // The top of the cylinder.
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-px h-3 rounded-[50%] border"
          style={{ borderColor: "color-mix(in oklch, var(--tone) 55%, transparent)" }}
        />
      ) : null}
      <Handles />
      <span
        className="grid size-9 shrink-0 place-items-center rounded-lg"
        style={{ background: "color-mix(in oklch, var(--tone) 20%, transparent)", color: "var(--tone)" }}
      >
        <Icon className="size-[18px]" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-[13.5px] leading-5", key ? "font-semibold" : "font-medium")} title={node.name}>
          {node.name}
        </p>
        <p
          className="text-muted-foreground truncate font-mono text-[11px] leading-4"
          title={node.files.length === 1 ? node.files[0] : (where ?? undefined)}
        >
          {hint}
        </p>
      </div>
      {step ? (
        <span
          className="text-muted-foreground absolute top-1.5 right-2 text-[10px] font-medium tabular-nums"
          aria-label={`Reading order ${step}`}
          title={`Reading order: ${step}`}
        >
          {step}
        </span>
      ) : null}
      {era === "new" ? (
        <span className="bg-primary text-primary-foreground absolute -top-2.5 right-2 z-10 rounded px-1.5 py-0.5 text-[10px] font-semibold">
          New
        </span>
      ) : null}
    </div>
  );
});

export type MoreData = { members: ArchitectureNode[]; color: string; dimmed: boolean; era?: Era };
export type MoreFlowNode = Node<MoreData, "more">;

/** Stands for a section's smaller parts; clicking it shows them all. */
export const MoreNode = memo(function MoreNode({ data }: NodeProps<MoreFlowNode>) {
  const names = data.members.slice(0, 3).map((m) => m.name);
  return (
    <div
      data-more-node
      data-era={data.era}
      style={{ width: PART_WIDTH, height: MORE_HEIGHT, ["--tone" as string]: data.color }}
      className={cn(
        "hover:bg-accent/60 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed px-3.5 transition-[opacity,background-color] duration-300 [border-color:color-mix(in_oklch,var(--tone)_50%,transparent)]",
        data.dimmed && "opacity-30",
        data.era === "absent" && "opacity-[0.1]",
      )}
      title="Show these parts"
    >
      <Handles />
      <span
        className="grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-semibold tabular-nums"
        style={{ background: "color-mix(in oklch, var(--tone) 18%, transparent)", color: "var(--tone)" }}
      >
        +{data.members.length}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium">
          {data.members.length} more part{data.members.length === 1 ? "" : "s"}
        </p>
        <p className="text-muted-foreground truncate text-[11px]">
          {names.join(", ")}
          {data.members.length > 3 ? ", …" : ""}
        </p>
      </div>
      <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
    </div>
  );
});

export type SectionData = {
  section: Section;
  width: number;
  height: number;
  color: string;
  focused: boolean;
  dimmed: boolean;
  onFocus: (id: string) => void;
};
export type SectionFlowNode = Node<SectionData, "section">;

/** A labeled container around one app or subsystem. */
export const SectionNode = memo(function SectionNode({ data }: NodeProps<SectionFlowNode>) {
  const { section, width, height, color, focused } = data;
  return (
    <div
      data-section={section.id}
      style={{
        width,
        height,
        ["--tone" as string]: color,
        background: "color-mix(in oklch, var(--tone) 4%, transparent)",
        borderColor: "color-mix(in oklch, var(--tone) 30%, transparent)",
      }}
      className={cn("pointer-events-none relative rounded-2xl border transition-opacity duration-300", data.dimmed && "opacity-40")}
    >
      <div className="pointer-events-auto absolute top-0 right-0 left-0 flex h-[34px] items-center gap-2 px-4">
        <span className="size-2 shrink-0 rounded-full" style={{ background: "var(--tone)" }} aria-hidden />
        <span className="truncate text-[13px] font-semibold" style={{ color: "var(--tone)" }}>
          {section.title}
        </span>
        {section.folder ? <span className="text-muted-foreground truncate font-mono text-[11px]">{section.folder}</span> : null}
        <span className="text-muted-foreground ml-auto shrink-0 text-[11px] tabular-nums">
          {section.nodeIds.length} part{section.nodeIds.length === 1 ? "" : "s"}
        </span>
        {!focused ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              data.onFocus(section.id);
            }}
            className="nodrag nopan text-muted-foreground hover:text-foreground hover:bg-accent -mr-1.5 grid size-6 shrink-0 place-items-center rounded-md"
            aria-label={`Open ${section.title} on its own`}
            title="Open this section on its own"
          >
            <Maximize2 className="size-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
});
