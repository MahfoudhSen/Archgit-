"use client";

import { createElement, memo } from "react";
import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import { Braces, ChevronRight, Database, ExternalLink, FileCode2, type LucideIcon, Monitor, Server } from "lucide-react";

import type { TreeNode } from "@/lib/architecture/hierarchy";
import { NODE_TYPE_LABELS, type NodeType } from "@/lib/architecture/types";
import { cn } from "@/lib/utils";
import { LAYER_COLORS, NODE_ICONS } from "./arch-node";

export function toneColor(tone: TreeNode["tone"]): string {
  return tone === "root" ? "var(--primary)" : LAYER_COLORS[tone]!;
}

export function treeIcon(node: TreeNode): LucideIcon {
  switch (node.kind) {
    case "root":
      return Braces;
    case "side":
      return node.side === "frontend" ? Monitor : Server;
    case "group": {
      const key = node.id.split(":")[2];
      return key === "data" ? Database : (NODE_ICONS[key as NodeType] ?? Braces);
    }
    case "part":
      return NODE_ICONS[node.part!.type] ?? Braces;
    default:
      return FileCode2;
  }
}

/** Renders the icon for a tree node. */
export function TreeIcon({ node, className }: { node: TreeNode; className?: string }) {
  return createElement(treeIcon(node), { className });
}

export const KIND_LABELS: Record<TreeNode["kind"], string> = {
  root: "Codebase",
  side: "Side",
  group: "Group",
  part: "Part",
  file: "File",
  more: "Files",
};

export type TreeNodeData = {
  node: TreeNode;
  depth: number;
  width: number;
  height: number;
  expanded: boolean;
  /** On the path from Code to the selected node. */
  onPath: boolean;
  /** A part the selected part uses or is used by. */
  related: boolean;
  dimmed: boolean;
  fileUrl: string | null;
  onToggle: (id: string) => void;
};

export type TreeFlowNode = Node<TreeNodeData, "tree">;

function subtitle(node: TreeNode): string {
  const files = `${node.fileCount} file${node.fileCount === 1 ? "" : "s"}`;
  switch (node.kind) {
    case "root":
    case "side":
    case "group": {
      const count = node.children.length;
      const unit = node.kind === "group" ? "part" : node.kind === "side" ? "group" : "side";
      const inside = `${count} ${unit}${count === 1 ? "" : "s"}`;
      return node.fileCount ? `${inside} · ${files}` : inside;
    }
    case "part":
      return node.fileCount ? `${NODE_TYPE_LABELS[node.part!.type]} · ${files}` : "External service";
    default:
      return "";
  }
}

export const TreeNodeView = memo(function TreeNodeView({ data, selected }: NodeProps<TreeFlowNode>) {
  const { node, depth, width, height, expanded, onPath, related, dimmed, fileUrl, onToggle } = data;
  const color = toneColor(node.tone);
  const style = { width, height, ["--node-accent" as string]: color };
  const handles = (
    <>
      <Handle type="target" position={Position.Left} className="!size-1.5 !border-0 !bg-transparent" isConnectable={false} />
      <Handle type="source" position={Position.Right} className="!size-1.5 !border-0 !bg-transparent" isConnectable={false} />
    </>
  );

  if (node.kind === "file" || node.kind === "more") {
    const content = (
      <>
        <FileCode2 className="size-3.5 shrink-0" style={{ color: "var(--node-accent)" }} />
        <span className="truncate">{node.name}</span>
        {fileUrl ? <ExternalLink className="ml-auto size-3 shrink-0 opacity-0 group-hover:opacity-100" /> : null}
      </>
    );
    const className = cn(
      "bg-card/80 text-muted-foreground group flex items-center gap-1.5 rounded-md border border-dashed px-2.5 text-[11px] transition-opacity",
      node.kind === "file" && "font-mono",
      fileUrl && "hover:text-foreground hover:border-solid",
      dimmed && "opacity-35",
    );
    return (
      <div data-tree-node data-depth={depth} style={style} className="relative" title={node.path}>
        {handles}
        {fileUrl ? (
          <a href={fileUrl} target="_blank" rel="noreferrer" className={cn("nodrag size-full", className)}>
            {content}
          </a>
        ) : (
          <div className={cn("size-full", className)}>{content}</div>
        )}
      </div>
    );
  }

  const canExpand = node.children.length > 0;
  const big = node.kind === "root" || node.kind === "side";

  return (
    <div
      data-tree-node
      data-depth={depth}
      style={style}
      className={cn(
        "bg-card text-card-foreground relative flex items-center gap-2.5 rounded-lg border px-3 shadow-sm transition-[opacity,border-color,box-shadow] duration-200",
        big && "rounded-xl",
        selected && "border-primary ring-primary/30 ring-[3px]",
        !selected && (onPath || related) && "border-[color-mix(in_oklch,var(--node-accent)_60%,transparent)]",
        related && !selected && "ring-[color-mix(in_oklch,var(--node-accent)_25%,transparent)] ring-2",
        dimmed && "opacity-35",
      )}
    >
      {handles}
      <span
        className={cn("grid shrink-0 place-items-center rounded-md", big ? "size-9" : "size-7")}
        style={{ background: "color-mix(in oklch, var(--node-accent) 16%, transparent)", color: "var(--node-accent)" }}
      >
        <TreeIcon node={node} className={big ? "size-[18px]" : "size-4"} />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("truncate leading-5 font-medium", big ? "text-[15px]" : "text-sm")} title={node.name}>
          {node.name}
        </p>
        <p className="text-muted-foreground truncate text-[11px]">{subtitle(node)}</p>
      </div>
      {canExpand ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggle(node.id);
          }}
          aria-expanded={expanded}
          aria-label={expanded ? `Collapse ${node.name}` : `Open ${node.name}`}
          className="nodrag text-muted-foreground hover:text-foreground hover:bg-accent -mr-1 grid size-6 shrink-0 place-items-center rounded-md"
        >
          <ChevronRight className={cn("size-4 transition-transform", expanded && "rotate-180")} />
        </button>
      ) : null}
    </div>
  );
});
