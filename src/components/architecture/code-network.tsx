"use client";

import "@xyflow/react/dist/style.css";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  type NodeChange,
  type NodeTypes,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, X } from "lucide-react";

import { gsap, MOTION_OK, useGSAP } from "@/components/motion/gsap";
import { Button } from "@/components/ui/button";
import {
  allExpandable,
  buildCodeTree,
  findNode,
  initialExpanded,
  layoutTree,
  pathTo,
  type TreeNode,
} from "@/lib/architecture/hierarchy";
import type { Architecture } from "@/lib/architecture/types";
import { cn } from "@/lib/utils";
import { Inspector } from "./inspector";
import { KIND_LABELS, toneColor, type TreeFlowNode, TreeIcon, TreeNodeView } from "./tree-node";

const nodeTypes: NodeTypes = { tree: TreeNodeView };

type Props = {
  architecture: Architecture;
  /** Base for file links, e.g. https://github.com/owner/repo/blob/<sha>/ */
  fileUrlBase: string | null;
};

/**
 * The codebase as a network: Code splits into Frontend and Backend, then
 * groups, parts and files. Learners open one branch at a time.
 */
export function CodeNetwork(props: Props) {
  return (
    <ReactFlowProvider>
      <NetworkCanvas {...props} />
    </ReactFlowProvider>
  );
}

function NetworkCanvas({ architecture, fileUrlBase }: Props) {
  const { fitView } = useReactFlow();
  const scope = useRef<HTMLDivElement>(null);
  const tree = useMemo(() => buildCodeTree(architecture), [architecture]);
  const [expanded, setExpanded] = useState<Set<string>>(() => initialExpanded(tree));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [relayout, setRelayout] = useState(false);
  const [focus, setFocus] = useState<{ ids: string[] | null } | null>(null);
  const [ready, setReady] = useState(false);

  const fileUrl = useCallback(
    (path: string) => (fileUrlBase ? `${fileUrlBase}${path.split("/").map(encodeURIComponent).join("/")}` : null),
    [fileUrlBase],
  );

  const changeExpanded = useCallback((update: (current: Set<string>) => Set<string>) => {
    setRelayout(true);
    setExpanded(update);
  }, []);

  useEffect(() => {
    if (!relayout) return;
    const timer = setTimeout(() => setRelayout(false), 320);
    return () => clearTimeout(timer);
  }, [relayout]);

  /** Opens or closes one node and brings what it reveals into view. */
  const toggle = useCallback(
    (id: string) => {
      const node = findNode(tree, id);
      if (!node) return;
      changeExpanded((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      setFocus({ ids: expanded.has(id) ? [id] : [id, ...node.children.map((c) => c.id)] });
    },
    [tree, expanded, changeExpanded],
  );

  /** Selects a node anywhere in the tree, opening the branches above it. */
  const reveal = useCallback(
    (id: string) => {
      const path = pathTo(tree, id);
      if (!path.length) return;
      changeExpanded((current) => new Set([...current, ...path.slice(0, -1)]));
      setSelectedId(id);
      setFocus({ ids: [id] });
    },
    [tree, changeExpanded],
  );

  const layout = useMemo(() => layoutTree(tree, expanded), [tree, expanded]);

  const selected = selectedId ? findNode(tree, selectedId) : null;
  const selectedPath = useMemo(() => (selectedId ? pathTo(tree, selectedId) : []), [tree, selectedId]);

  // Parts connected to the focused part, from the analysis edges.
  const focusId = selectedId ?? hoveredId;
  const related = useMemo(() => {
    const ids = new Set<string>();
    if (!focusId) return ids;
    for (const edge of architecture.edges) {
      if (edge.source === focusId) ids.add(edge.target);
      if (edge.target === focusId) ids.add(edge.source);
    }
    return ids;
  }, [architecture.edges, focusId]);

  // When a part is focused, its branch and its connections stay bright.
  const lit = useMemo(() => {
    if (!focusId || findNode(tree, focusId)?.kind !== "part") return null;
    const ids = new Set(pathTo(tree, focusId));
    for (const id of related) for (const step of pathTo(tree, id)) ids.add(step);
    for (const child of findNode(tree, focusId)!.children) ids.add(child.id);
    return ids;
  }, [tree, focusId, related]);

  const nodes = useMemo<TreeFlowNode[]>(
    () =>
      layout.nodes.map(({ node, depth, x, y, width, height }) => ({
        id: node.id,
        type: "tree",
        position: { x, y },
        width,
        height,
        selected: node.id === selectedId,
        selectable: node.kind !== "file" && node.kind !== "more",
        ariaLabel: `${node.name}, ${KIND_LABELS[node.kind].toLowerCase()}`,
        data: {
          node,
          depth,
          width,
          height,
          expanded: expanded.has(node.id),
          onPath: selectedPath.includes(node.id),
          related: related.has(node.id),
          dimmed: lit !== null && !lit.has(node.id),
          fileUrl: node.path ? fileUrl(node.path) : null,
          onToggle: toggle,
        },
      })),
    [layout, selectedId, expanded, selectedPath, related, lit, fileUrl, toggle],
  );

  const edges = useMemo<Edge[]>(() => {
    const toneOf = new Map(layout.nodes.map((p) => [p.node.id, p.node.tone]));
    return layout.links.map(({ source, target }) => {
      const onPath = selectedPath.includes(source) && selectedPath.includes(target);
      const faded = lit !== null && !(lit.has(source) && lit.has(target));
      const color = toneColor(toneOf.get(target)!);
      return {
        id: `${source}->${target}`,
        source,
        target,
        focusable: false,
        selectable: false,
        style: {
          stroke: onPath ? color : `color-mix(in oklch, ${color} 55%, transparent)`,
          strokeWidth: onPath ? 2.25 : 1.5,
          opacity: faded ? 0.12 : 1,
          transition: "opacity 200ms, stroke 200ms",
        },
      };
    });
  }, [layout, selectedPath, lit]);

  const onNodesChange = useCallback((changes: NodeChange[]) => {
    for (const change of changes) {
      if (change.type !== "select") continue;
      if (change.selected) setSelectedId(change.id);
      else setSelectedId((current) => (current === change.id ? null : current));
    }
  }, []);

  // Pan to what was just opened or selected, once it is laid out.
  useEffect(() => {
    if (!focus) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() =>
        fitView({
          // No ids means the whole network.
          nodes: focus.ids?.map((id) => ({ id })),
          padding: focus.ids ? 0.25 : 0.1,
          maxZoom: 1.1,
          duration: 400,
        }),
      );
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [focus, fitView]);

  // Build-in: the network grows out of Code, one column at a time.
  useGSAP(
    () => {
      if (!ready) return;
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const tl = gsap.timeline();
        for (let depth = 0; depth < 3; depth++) {
          const targets = scope.current?.querySelectorAll(`[data-tree-node][data-depth="${depth}"]`);
          if (!targets?.length) continue;
          tl.from(
            targets,
            { autoAlpha: 0, x: -12, duration: 0.35, ease: "power2.out", stagger: 0.04, clearProps: "all" },
            depth === 0 ? 0 : "-=0.2",
          );
        }
        tl.from(
          scope.current?.querySelectorAll(".react-flow__edge") ?? [],
          { autoAlpha: 0, duration: 0.4, clearProps: "opacity,visibility" },
          "-=0.25",
        );
      });
      return () => mm.revert();
    },
    { scope, dependencies: [ready] },
  );

  const expandAll = () => {
    changeExpanded(() => allExpandable(tree, false));
    setFocus({ ids: null });
  };
  const collapse = () => {
    changeExpanded(() => initialExpanded(tree));
    setSelectedId(null);
    setFocus({ ids: null });
  };
  const everythingOpen = [...allExpandable(tree, false)].every((id) => expanded.has(id));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <nav aria-label="Where you are" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
            {(selectedPath.length ? selectedPath : [tree.id]).map((id, index, path) => {
              const node = findNode(tree, id)!;
              const last = index === path.length - 1;
              return (
                <Fragment key={id}>
                  {index > 0 ? <ChevronRight className="text-muted-foreground size-3.5 shrink-0" /> : null}
                  <button
                    type="button"
                    onClick={() => reveal(id)}
                    aria-current={last ? "location" : undefined}
                    className={cn(
                      "hover:bg-accent max-w-48 truncate rounded px-1.5 py-0.5",
                      last ? "font-medium" : "text-muted-foreground",
                    )}
                  >
                    {node.name}
                  </button>
                </Fragment>
              );
            })}
          </nav>
          <Button variant="outline" size="sm" onClick={everythingOpen ? collapse : expandAll}>
            {everythingOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}
            {everythingOpen ? "Collapse" : "Open every part"}
          </Button>
        </div>
        <div
          ref={scope}
          className={cn(
            "vp-flow bg-card/40 relative h-[min(72vh,760px)] min-h-[480px] overflow-hidden rounded-xl border",
            relayout && "vp-relayout",
          )}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onNodeClick={(_, node) => {
              const tn = (node as TreeFlowNode).data.node;
              // Opening a category is the point of clicking it; parts open their files from the arrow.
              if (tn.kind !== "part" && tn.children.length && !expanded.has(tn.id)) toggle(tn.id);
            }}
            onNodeMouseEnter={(_, node) => setHoveredId(node.id)}
            onNodeMouseLeave={() => setHoveredId(null)}
            onPaneClick={() => setSelectedId(null)}
            onInit={() => setReady(true)}
            nodesDraggable={false}
            nodesConnectable={false}
            edgesFocusable={false}
            fitView
            fitViewOptions={{ padding: 0.2, maxZoom: 1.1 }}
            minZoom={0.2}
            maxZoom={2}
            proOptions={{ hideAttribution: true }}
            colorMode="dark"
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--grid-dot)" />
            <Controls showInteractive={false} position="bottom-left" />
          </ReactFlow>
          {!selected ? (
            <p className="text-muted-foreground bg-card/80 pointer-events-none absolute top-3 left-3 rounded-md border px-2.5 py-1 text-xs backdrop-blur">
              Click a group to open it, then a part to see what it does
            </p>
          ) : null}
        </div>
      </div>
      <div className="lg:pt-10">
        <div className="lg:sticky lg:top-6 lg:h-[min(72vh,760px)]">
          {selected?.kind === "part" ? (
            <Inspector
              node={selected.part!}
              architecture={architecture}
              fileUrl={fileUrl}
              onSelect={reveal}
              onClose={() => setSelectedId(null)}
            />
          ) : (
            <CategoryPanel node={selected ?? tree} onSelect={reveal} onClose={selected ? () => setSelectedId(null) : null} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Explains a category (Code, a side or a group) and lists what is inside it. */
function CategoryPanel({
  node,
  onSelect,
  onClose,
}: {
  node: TreeNode;
  onSelect: (id: string) => void;
  onClose: (() => void) | null;
}) {
  const color = toneColor(node.tone);
  return (
    <aside aria-label={`${node.name} details`} className="bg-card flex h-full flex-col overflow-hidden rounded-xl border">
      <div className="flex items-start gap-3 border-b p-4">
        <span
          className="grid size-9 shrink-0 place-items-center rounded-lg"
          style={{ background: `color-mix(in oklch, ${color} 16%, transparent)`, color }}
        >
          <TreeIcon node={node} className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-6 font-semibold">{node.name}</h2>
          <p className="text-muted-foreground text-xs">
            {KIND_LABELS[node.kind]} · {node.fileCount} file{node.fileCount === 1 ? "" : "s"}
          </p>
        </div>
        {onClose ? (
          <Button variant="ghost" size="icon" className="-mt-1 -mr-2 size-8" onClick={onClose} aria-label="Close details">
            <X />
          </Button>
        ) : null}
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto p-4 text-sm">
        <section className="space-y-1.5">
          <h3 className="text-muted-foreground text-xs font-medium tracking-wider uppercase">What this is</h3>
          <p className="leading-relaxed">{node.blurb}</p>
        </section>
        <section className="space-y-1.5">
          <h3 className="text-muted-foreground text-xs font-medium tracking-wider uppercase">
            Inside <span className="font-normal normal-case">({node.children.length})</span>
          </h3>
          <ul className="space-y-0.5">
            {node.children.map((child) => (
              <li key={child.id}>
                <button
                  type="button"
                  onClick={() => onSelect(child.id)}
                  className="hover:bg-accent flex w-full items-center gap-2 rounded px-1.5 py-1 text-left"
                >
                  <span className="size-2 shrink-0 rounded-full" style={{ background: toneColor(child.tone) }} />
                  <span className="truncate">{child.name}</span>
                  <span className="text-muted-foreground ml-auto shrink-0 text-xs">
                    {child.kind !== "part"
                      ? `${child.children.length} inside`
                      : child.fileCount
                        ? `${child.fileCount} files`
                        : "External"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        {node.kind === "root" ? (
          <p className="text-muted-foreground text-xs leading-relaxed">
            Open one branch at a time. Each level answers one question: which side of the app, what kind of code, which
            part, and finally which files.
          </p>
        ) : null}
      </div>
    </aside>
  );
}
