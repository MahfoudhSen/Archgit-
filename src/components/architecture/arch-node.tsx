"use client";

import { memo } from "react";
import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import {
  Blocks,
  ChevronDown,
  Cloud,
  Cog,
  Database,
  FileCode2,
  Layers,
  type LucideIcon,
  Monitor,
  Network,
  Puzzle,
  ShieldCheck,
  Table2,
  Timer,
  Wrench,
} from "lucide-react";

import { type Era, mainPath, sideAndKind } from "@/lib/architecture/history";
import type { ArchitectureNode, NodeType } from "@/lib/architecture/types";
import { LAYERS, NODE_TYPE_LABELS } from "@/lib/architecture/types";
import { cn } from "@/lib/utils";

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

const FILES_SHOWN = 8;
const BASE_HEIGHT = 96;
const FILE_ROW = 22;

/** Height the layout reserves for a node, collapsed or with its file list open. */
export function nodeHeight(node: ArchitectureNode, expanded: boolean): number {
  if (!expanded || node.files.length === 0) return BASE_HEIGHT;
  const rows = Math.min(node.files.length, FILES_SHOWN) + (node.fileCount > FILES_SHOWN ? 1 : 0);
  return BASE_HEIGHT + 12 + rows * FILE_ROW;
}

export type ArchNodeData = {
  node: ArchitectureNode;
  expanded: boolean;
  dimmed: boolean;
  related: boolean;
  height: number;
  onToggle: (id: string) => void;
  /** While the history plays: not there yet, just added, or already there. */
  era?: Era;
  /** Reading order: 1 for where to start, the same order Watch it grow uses. */
  step?: number;
};

export type ArchFlowNode = Node<ArchNodeData, "arch">;

function shortPath(path: string): string {
  const parts = path.split("/");
  return parts.length > 3 ? `…/${parts.slice(-3).join("/")}` : path;
}

export const ArchNode = memo(function ArchNode({ data, selected }: NodeProps<ArchFlowNode>) {
  const { node, expanded, dimmed, related, height, onToggle, era, step } = data;
  const label = sideAndKind(LAYERS.find((l) => l.id === node.layer)?.name ?? node.layer, node.group ?? NODE_TYPE_LABELS[node.type]);
  // Short enough to fit the box, keeping the end of the path, which names the file.
  const where = mainPath(node.files, 22);
  const Icon = NODE_ICONS[node.type] ?? Blocks;
  const color = LAYER_COLORS[node.layer];
  const canExpand = node.files.length > 0;

  return (
    <div
      data-arch-node
      data-layer={node.layer}
      data-era={era}
      style={{ height, ["--node-accent" as string]: color }}
      className={cn(
        "bg-card text-card-foreground relative flex w-[208px] flex-col overflow-hidden rounded-lg border shadow-sm transition-[opacity,border-color,box-shadow,filter] duration-500",
        selected && "border-primary ring-primary/30 ring-[3px]",
        !selected && related && "border-primary/50",
        dimmed && "opacity-35",
        era === "absent" && "border-dashed opacity-[0.12] shadow-none grayscale",
        era === "new" && "border-primary ring-primary/40 shadow-primary/30 shadow-lg ring-[3px]",
      )}
    >
      {era === "new" ? (
        <span className="bg-primary text-primary-foreground absolute top-1.5 right-1.5 z-10 rounded px-1.5 py-0.5 text-[10px] font-semibold">
          New
        </span>
      ) : null}
      <span aria-hidden className="absolute inset-y-0 left-0 w-[3px]" style={{ background: "var(--node-accent)" }} />
      <Handle type="target" position={Position.Top} className="!size-1.5 !border-0 !bg-transparent" isConnectable={false} />
      <div className="flex items-start gap-2.5 px-3.5 pt-3 pb-2.5">
        <span
          className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums"
          style={{ background: "color-mix(in oklch, var(--node-accent) 18%, transparent)", color: "var(--node-accent)" }}
          aria-label={step ? `Step ${step}` : undefined}
          title={step ? `Read this one ${step === 1 ? "first" : `${step}th`}` : undefined}
        >
          {step ?? <Icon className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 truncate text-[11px] font-medium" style={{ color: "var(--node-accent)" }}>
            <Icon className="size-3 shrink-0" aria-hidden />
            <span className="truncate">
              {label.side}
              {label.kind ? <span className="text-muted-foreground font-normal"> {label.kind}</span> : null}
            </span>
          </p>
          <p className="truncate text-sm leading-5 font-medium" title={node.name}>
            {node.name}
          </p>
          <p className="text-foreground/80 truncate font-mono text-[11px] leading-4" title={node.files.length === 1 ? node.files[0] : where ?? undefined}>
            {where ?? (node.type === "external" ? "Outside service" : "No files")}
          </p>
          <p className="text-muted-foreground text-xs">
            {node.detail ?? (node.fileCount ? `${node.fileCount} file${node.fileCount === 1 ? "" : "s"}` : "Not in this repository")}
          </p>
        </div>
        {canExpand ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onToggle(node.id);
            }}
            aria-expanded={expanded}
            aria-label={expanded ? `Collapse ${node.name}` : `Show files in ${node.name}`}
            className="nodrag text-muted-foreground hover:text-foreground hover:bg-accent -mr-1 grid size-6 shrink-0 place-items-center rounded-md"
          >
            <ChevronDown className={cn("size-4 transition-transform", expanded && "rotate-180")} />
          </button>
        ) : null}
      </div>
      {expanded && canExpand ? (
        <ul className="border-t px-3.5 py-1.5">
          {node.files.slice(0, FILES_SHOWN).map((file) => (
            <li
              key={file}
              className="text-muted-foreground flex h-[22px] items-center gap-1.5 font-mono text-[11px]"
              title={file}
            >
              <FileCode2 className="size-3 shrink-0" />
              <span className="truncate">{shortPath(file)}</span>
            </li>
          ))}
          {node.fileCount > FILES_SHOWN ? (
            <li className="text-muted-foreground flex h-[22px] items-center text-[11px]">
              +{node.fileCount - FILES_SHOWN} more
            </li>
          ) : null}
        </ul>
      ) : null}
      <Handle type="source" position={Position.Bottom} className="!size-1.5 !border-0 !bg-transparent" isConnectable={false} />
    </div>
  );
});

export type LaneData = { name: string; width: number; height: number; color: string };
export type LaneFlowNode = Node<LaneData, "lane">;

/** A labeled background band for one layer. */
export const LaneNode = memo(function LaneNode({ data }: NodeProps<LaneFlowNode>) {
  return (
    <div
      className="pointer-events-none rounded-xl border border-dashed"
      style={{
        width: data.width,
        height: data.height,
        background: `color-mix(in oklch, ${data.color} 4%, transparent)`,
        borderColor: `color-mix(in oklch, ${data.color} 22%, transparent)`,
      }}
    >
      <span
        className="absolute top-2 left-3 text-[10px] font-medium tracking-wider uppercase"
        style={{ color: data.color }}
      >
        {data.name}
      </span>
    </div>
  );
});
