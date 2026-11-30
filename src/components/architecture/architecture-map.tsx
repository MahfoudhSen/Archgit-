"use client";

import "@xyflow/react/dist/style.css";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  type EdgeTypes,
  MarkerType,
  MiniMap,
  type NodeChange,
  type NodeTypes,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { ArrowLeft, FolderTree, Maximize, Minimize } from "lucide-react";

import { gsap, MOTION_OK, useGSAP } from "@/components/motion/gsap";
import { focusedNode } from "@/lib/architecture/edge-visibility";
import { placeEveryFile } from "@/lib/architecture/all-files";
import { folderArchitecture } from "@/lib/architecture/folders";
import { type Era, eraAt, walkthroughOrder } from "@/lib/architecture/history";
import { bezierPoint, layoutDiagram } from "@/lib/architecture/layout";
import { recallMap, rememberMap } from "@/lib/architecture/map-memory";
import { buildOverview, type OverviewNode } from "@/lib/architecture/overview";
import type { Architecture } from "@/lib/architecture/types";
import { cn } from "@/lib/utils";
import {
  LAYER_COLORS,
  type MoreFlowNode,
  MoreNode,
  type PartFlowNode,
  PartNode,
  type SectionFlowNode,
  SectionNode,
  TONE_COLORS,
} from "./arch-node";
import { FileTree } from "./file-tree";
import { HistoryBar, HistoryButtons, type HistoryTarget, useMapHistory } from "./history-bar";
import { Inspector } from "./inspector";
import { midpoint, RouteEdge, type RouteFlowEdge } from "./route-edge";

const nodeTypes: NodeTypes = { part: PartNode, more: MoreNode, section: SectionNode };
const edgeTypes: EdgeTypes = { route: RouteEdge };
/** Up to this many arrows, every arrow keeps its label on screen. */
const LABEL_ALL_BELOW = 40;
const FIT = { padding: 0.1, minZoom: 0.2 } as const;

type Props = {
  /** Separates one project's remembered map from another's. */
  projectId: string;
  architecture: Architecture;
  /** Base for file links, e.g. https://github.com/owner/repo/blob/<sha>/ */
  fileUrlBase: string | null;
  /** Which repository's history the time slider reads; no slider without it. */
  history?: HistoryTarget;
};

type MapMode = "parts" | "folders";
const MODE_KEY = "archgit:map-mode";

export function ArchitectureMap(props: Props) {
  const [mode, setMode] = useState<MapMode>("parts");
  // The page is drawn on the server first, so the remembered view applies once it's open.
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        if (window.localStorage.getItem(MODE_KEY) === "folders") setMode("folders");
      } catch {
        // Remembering the choice is only a convenience.
      }
    });
    return () => clearTimeout(timer);
  }, []);
  const choose = useCallback((next: MapMode) => {
    setMode(next);
    try {
      window.localStorage.setItem(MODE_KEY, next);
    } catch {
      // Remembering the choice is only a convenience.
    }
  }, []);
  return (
    <ReactFlowProvider>
      {/* Each view keeps its own selection and camera. */}
      <MapCanvas key={mode} {...props} mode={mode} onMode={choose} />
    </ReactFlowProvider>
  );
}

function MapCanvas({
  projectId,
  architecture: given,
  fileUrlBase,
  history: historyTarget,
  mode,
  onMode,
}: Props & { mode: MapMode; onMode: (mode: MapMode) => void }) {
  // Maps saved before every file had a place get theirs here. The Folders view
  // redraws the same files as the repository's folders.
  const architecture = useMemo(() => {
    const placed = placeEveryFile(given);
    return mode === "folders" ? folderArchitecture(placed) : placed;
  }, [given, mode]);
  const { fitView, fitBounds, getZoom, zoomTo } = useReactFlow();
  const scope = useRef<HTMLDivElement>(null);
  // A new analysis is a new map, so it starts fresh.
  const memoryKey = `${projectId}:${architecture.generatedAt}${mode === "folders" ? ":folders" : ""}`;
  const [restored] = useState(() =>
    recallMap(
      memoryKey,
      architecture.nodes.map((node) => node.id),
    ),
  );
  const [selectedId, setSelectedId] = useState<string | null>(restored?.selectedId ?? null);
  const [hoveredId, setHoveredId] = useState<string | null>(restored?.litId ?? null);
  const [openSections, setOpenSections] = useState<Set<string>>(() => new Set(restored?.openSections));
  const [focusSection, setFocusSection] = useState<string | null>(restored?.focusSection ?? null);
  const viewport = useRef(restored?.viewport ?? null);
  const [fullscreen, setFullscreen] = useState(false);
  const [ready, setReady] = useState(false);
  // Zoomed far out, arrow labels are too small to read, so only the lit ones show.
  const [zoomedOut, setZoomedOut] = useState(false);
  const history = useMapHistory(architecture, historyTarget);
  const view = history.view;
  // Reading order for the numbers on the boxes: the same order Watch it grow uses.
  const stepOf = useMemo(() => new Map(walkthroughOrder(architecture).map((id, i) => [id, i + 1])), [architecture]);

  const remember = useCallback(() => {
    rememberMap(memoryKey, {
      selectedId,
      litId: hoveredId,
      expanded: [],
      hiddenLayers: [],
      project: null,
      viewport: viewport.current,
      openSections: [...openSections],
      focusSection,
    });
  }, [memoryKey, selectedId, hoveredId, openSections, focusSection]);
  useEffect(remember, [remember]);

  // While Watch it grow plays, every part is shown so each can appear in turn.
  const overview = useMemo(
    () => buildOverview(architecture, { openSections, focusSection, showAll: Boolean(view) }),
    [architecture, openSections, focusSection, view],
  );
  const labelAll = overview.edges.filter((e) => e.primary).length <= LABEL_ALL_BELOW;
  const layout = useMemo(() => layoutDiagram(overview, { labels: labelAll, aspect: fullscreen ? 1.8 : 1.45 }), [overview, labelAll, fullscreen]);
  const colorOf = useMemo(() => {
    const tones = new Map(overview.sections.map((s) => [s.id, TONE_COLORS[s.tone]]));
    return (node: OverviewNode) => (node.sectionId ? tones.get(node.sectionId)! : LAYER_COLORS.external!);
  }, [overview.sections]);

  const focusId = focusedNode(selectedId, hoveredId);
  const related = useMemo(() => {
    if (!focusId) return null;
    const ids = new Set([focusId]);
    for (const edge of overview.edges) {
      if (edge.source === focusId) ids.add(edge.target);
      if (edge.target === focusId) ids.add(edge.source);
    }
    return ids;
  }, [focusId, overview.edges]);

  /** A box's place in Watch it grow; a "+N more" box shows once any of its parts does. */
  const eraOf = useCallback(
    (node: OverviewNode): Era | undefined => {
      if (!view) return undefined;
      const steps = view.mode === "steps";
      if (node.kind === "part") return eraAt(view.timeline.nodes.get(node.id), view.index, steps);
      const eras = node.members.map((m) => eraAt(view.timeline.nodes.get(m.id), view.index, steps));
      return eras.includes("new") ? "new" : eras.includes("present") ? "present" : "absent";
    },
    [view],
  );

  const onFocusSection = useCallback((id: string | null) => {
    setFocusSection(id);
    setSelectedId(null);
    setHoveredId(null);
  }, []);

  const nodes = useMemo<(PartFlowNode | MoreFlowNode | SectionFlowNode)[]>(() => {
    const sectionNodes: SectionFlowNode[] = overview.sections.flatMap((section) => {
      const box = layout.sections.get(section.id);
      if (!box) return [];
      return [
        {
          id: `section:${section.id}`,
          type: "section",
          position: { x: box.x, y: box.y },
          data: {
            section,
            width: box.width,
            height: box.height,
            color: TONE_COLORS[section.tone],
            focused: focusSection === section.id,
            dimmed: related !== null && !section.nodeIds.some((id) => related.has(id)),
            onFocus: onFocusSection,
          },
          draggable: false,
          selectable: false,
          focusable: false,
          zIndex: -1,
        },
      ];
    });
    const boxNodes = overview.nodes.map((node): PartFlowNode | MoreFlowNode => {
      const box = layout.boxes.get(node.id)!;
      // Known anchor points, so an arrow never waits on the browser measuring its box.
      const handles = [
        { type: "target" as const, position: Position.Top, x: box.width / 2, y: 0, width: 1, height: 1 },
        { type: "source" as const, position: Position.Bottom, x: box.width / 2, y: box.height, width: 1, height: 1 },
      ];
      const dimmed = related !== null && !related.has(node.id) && node.id !== selectedId;
      if (node.kind === "more") {
        return {
          id: node.id,
          type: "more",
          position: { x: box.x, y: box.y },
          width: box.width,
          height: box.height,
          handles,
          selectable: false,
          ariaLabel: `${node.members.length} more parts. Show them.`,
          data: { members: node.members, color: colorOf(node), dimmed, era: eraOf(node) },
        };
      }
      return {
        id: node.id,
        type: "part",
        position: { x: box.x, y: box.y },
        width: box.width,
        height: box.height,
        handles,
        selected: node.id === selectedId,
        ariaLabel: `${node.node.name}, ${node.node.type}`,
        data: {
          node: node.node,
          color: colorOf(node),
          key: node.key,
          dimmed,
          related: related !== null && related.has(node.id) && node.id !== focusId,
          era: eraOf(node),
          step: stepOf.get(node.id),
        },
      };
    });
    return [...sectionNodes, ...boxNodes];
  }, [overview, layout, focusSection, related, onFocusSection, colorOf, selectedId, focusId, eraOf, stepOf]);

  const edges = useMemo<RouteFlowEdge[]>(() => {
    return overview.edges.flatMap((edge) => {
      const route = layout.edges.get(edge.id);
      if (!route) return [];
      // Helper imports appear only around the part being pointed at.
      if (!edge.primary && (focusId === null || (edge.source !== focusId && edge.target !== focusId))) return [];
      const era = view ? eraAt(view.timeline.edges.get(edge.edges[0]!.id), view.index, view.mode === "steps") : undefined;
      const touchesFocus = focusId !== null && (edge.source === focusId || edge.target === focusId);
      const active = era === "new" || touchesFocus;
      const placedLabel = zoomedOut && !active ? null : route.label;
      const labelAt = placedLabel ?? (active ? (route.curve ? bezierPoint(route.points, 0.5) : midpoint(route.points)) : null);
      return [
        {
          id: edge.id,
          type: "route" as const,
          source: edge.source,
          target: edge.target,
          focusable: false,
          selectable: false,
          zIndex: active ? 1 : 0,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 16,
            height: 16,
            color: active ? "var(--primary)" : "color-mix(in oklch, var(--foreground) 48%, transparent)",
          },
          data: {
            points: route.points,
            curve: route.curve,
            label: edge.label,
            labelAt,
            dashed: edge.dashed,
            active,
            faded: focusId !== null && !active,
            hidden: era === "absent",
            count: edge.count,
          },
        },
      ];
    });
  }, [overview.edges, layout, focusId, view, zoomedOut]);

  const onNodesChange = useCallback((changes: NodeChange[]) => {
    for (const change of changes) {
      if (change.type !== "select" || change.id.startsWith("section:") || change.id.startsWith("more:")) continue;
      if (change.selected) setSelectedId(change.id);
      else setSelectedId((current) => (current === change.id ? null : current));
    }
  }, []);

  const enterFullscreen = () => {
    setFullscreen(true);
    // Filling the browser window still works where real full screen isn't allowed.
    scope.current?.requestFullscreen?.().catch(() => {});
  };
  const exitFullscreen = useCallback(() => {
    setFullscreen(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, []);

  useEffect(() => {
    if (!fullscreen) return;
    const onChange = () => {
      if (!document.fullscreenElement) setFullscreen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") exitFullscreen();
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("keydown", onKey);
    };
  }, [fullscreen, exitFullscreen]);

  // While stepping through, the camera zooms in on each new part and what it
  // connects to, then pulls back to the whole map at the end.
  const stepFocus = view?.mode === "steps" && view.order ? view.order[view.index] : null;
  const stepAtEnd = view?.mode === "steps" && view.order ? view.index >= view.order.length - 1 : false;
  useEffect(() => {
    if (!stepFocus || !view?.order) return;
    const shown = new Set(view.order.slice(0, view.index + 1));
    const ids = stepAtEnd
      ? [...shown]
      : [
          stepFocus,
          ...architecture.edges.flatMap((e) =>
            e.source === stepFocus && shown.has(e.target) ? [e.target] : e.target === stepFocus && shown.has(e.source) ? [e.source] : [],
          ),
        ];
    const boxes = ids.flatMap((id) => {
      const box = layout.boxes.get(id);
      return box ? [box] : [];
    });
    if (!boxes.length) return;
    const x = Math.min(...boxes.map((b) => b.x));
    const y = Math.min(...boxes.map((b) => b.y));
    const bounds = {
      x,
      y,
      width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
      height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
    };
    const frame = requestAnimationFrame(() => {
      void fitBounds(bounds, { padding: stepAtEnd ? 0.12 : 0.5, duration: 600 }).then(() => {
        // Don't zoom in past comfortable reading size on a single part.
        if (getZoom() > 1.1) void zoomTo(1.1, { duration: 200 });
      });
    });
    return () => cancelAnimationFrame(frame);
    // view.index and order are covered by stepFocus and stepAtEnd.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepFocus, stepAtEnd, fitBounds, layout, architecture]);

  // Refit once the canvas has its new size.
  const fittedFullscreen = useRef(fullscreen);
  useEffect(() => {
    if (fittedFullscreen.current === fullscreen) return;
    fittedFullscreen.current = fullscreen;
    const timer = setTimeout(() => fitView({ ...FIT, duration: 300 }), 150);
    return () => clearTimeout(timer);
  }, [fullscreen, fitView]);

  // Refit when a section opens, closes or is opened on its own.
  const fittedShape = useRef(`${focusSection}|${[...openSections].join(",")}`);
  useEffect(() => {
    const shape = `${focusSection}|${[...openSections].join(",")}`;
    if (fittedShape.current === shape) return;
    fittedShape.current = shape;
    const frame = requestAnimationFrame(() => fitView({ ...FIT, duration: 400 }));
    return () => cancelAnimationFrame(frame);
  }, [focusSection, openSections, fitView]);

  // Build-in once the canvas is ready: sections and parts appear top to bottom.
  useGSAP(
    () => {
      // Coming back continues the map, so there's nothing to build in.
      if (!ready || restored) return;
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const targets = scope.current?.querySelectorAll("[data-section], [data-arch-node], [data-more-node]");
        if (!targets?.length) return;
        const sorted = [...targets].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
        gsap.from(sorted, {
          autoAlpha: 0,
          y: 6,
          duration: 0.32,
          ease: "power2.out",
          stagger: { amount: 0.45 },
          clearProps: "opacity,visibility,transform",
        });
      });
      return () => mm.revert();
    },
    { scope, dependencies: [ready, restored] },
  );

  // The file tree beside the map: every file in the repository, each linked to its part.
  const repoFiles = useMemo(
    () => architecture.repoFiles ?? [...new Set(architecture.nodes.flatMap((n) => n.files))].sort(),
    [architecture],
  );
  const partOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const node of architecture.nodes) for (const file of node.files) if (!map.has(file)) map.set(file, node.id);
    return map;
  }, [architecture]);
  /** Where a part sits in the overview: its own box, or the "+N more" box it's folded into. */
  const shownAs = useMemo(() => {
    const map = new Map<string, string>();
    for (const node of overview.nodes) {
      if (node.kind === "part") map.set(node.id, node.id);
      else for (const member of node.members) map.set(member.id, node.id);
    }
    return map;
  }, [overview.nodes]);
  const [centerOn, setCenterOn] = useState<string | null>(null);
  const pointFromTree = useCallback((partId: string | null) => setHoveredId(partId ? (shownAs.get(partId) ?? null) : null), [shownAs]);
  const openFromTree = useCallback(
    (partId: string) => {
      // A part folded into "+N more" opens its section first.
      const shown = shownAs.get(partId);
      if (shown?.startsWith("more:")) setOpenSections((current) => new Set(current).add(shown.slice("more:".length)));
      setSelectedId(partId);
      setHoveredId(null);
      setCenterOn(partId);
    },
    [shownAs],
  );
  // Bring a part opened from the file tree into view once it has a place on the map.
  useEffect(() => {
    if (!centerOn) return;
    const box = layout.boxes.get(centerOn);
    if (!box) return;
    const frame = requestAnimationFrame(() => {
      void fitBounds(box, { padding: 1.2, duration: 500 });
      setCenterOn(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [centerOn, layout, fitBounds]);
  const [showFiles, setShowFiles] = useState(true);
  const fileTree = (
    <FileTree
      paths={repoFiles}
      partOf={partOf}
      activePart={hoveredId && !hoveredId.startsWith("more:") ? hoveredId : selectedId}
      onPoint={pointFromTree}
      onOpen={openFromTree}
      partial={!architecture.repoFiles}
      className="h-full"
    />
  );

  const selected = selectedId ? architecture.nodes.find((n) => n.id === selectedId) : undefined;
  const inspector = selected ? (
    <Inspector
      node={selected}
      architecture={architecture}
      fileUrl={(path) => (fileUrlBase ? `${fileUrlBase}${path.split("/").map(encodeURIComponent).join("/")}` : null)}
      onSelect={(id) => {
        // A part folded into "+N more" opens its section so it can be seen.
        const folded = overview.nodes.find((n) => n.kind === "more" && n.members.some((m) => m.id === id));
        if (folded?.sectionId) setOpenSections((current) => new Set(current).add(folded.sectionId!));
        setSelectedId(id);
      }}
      onClose={() => setSelectedId(null)}
    />
  ) : null;
  const allSections = useMemo(() => buildOverview(architecture).sections, [architecture]);
  const focused = focusSection ? allSections.find((s) => s.id === focusSection) : null;
  const noConnections = overview.nodes.length > 1 && overview.edges.length === 0;

  return (
    <div className={cn("grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]", showFiles && "xl:grid-cols-[17rem_minmax(0,1fr)_20rem]")}>
      {showFiles && !fullscreen ? (
        <div className="order-last h-[420px] min-w-0 lg:col-span-2 xl:order-first xl:col-span-1 xl:h-[min(74vh,800px)] xl:self-start xl:mt-10">{fileTree}</div>
      ) : null}
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Sections">
          <div className="bg-muted/60 flex rounded-full border p-0.5" role="radiogroup" aria-label="Draw the map as">
            {(
              [
                ["parts", "Parts", "What the app is made of"],
                ["folders", "Folders", "The repository's folders, and which uses which"],
              ] as const
            ).map(([value, label, hint]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={mode === value}
                onClick={() => onMode(value)}
                title={hint}
                className={cn(
                  "rounded-full px-3 py-[3px] text-xs transition-colors",
                  mode === value ? "bg-background text-foreground font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {focused ? (
            <button
              type="button"
              onClick={() => onFocusSection(null)}
              className="hover:bg-accent flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
            >
              <ArrowLeft className="size-3.5" />
              Whole app
            </button>
          ) : null}
          {allSections.map((section) => {
            const active = focusSection === section.id;
            return (
              <button
                key={section.id}
                type="button"
                aria-pressed={active}
                onClick={() => onFocusSection(active ? null : section.id)}
                title={active ? "Back to the whole app" : `Open ${section.title} on its own`}
                className={cn(
                  "flex items-center gap-2 rounded-full border px-3 py-1 text-xs transition-colors",
                  active ? "bg-accent border-foreground/30 font-medium" : "hover:bg-accent",
                  focused && !active && "text-muted-foreground",
                )}
              >
                <span className="size-2 rounded-full" style={{ background: TONE_COLORS[section.tone] }} />
                {section.title}
                <span className="text-muted-foreground tabular-nums">{section.nodeIds.length}</span>
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={showFiles}
            onClick={() => setShowFiles((v) => !v)}
            className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors", showFiles ? "bg-accent font-medium" : "hover:bg-accent")}
            title={showFiles ? "Hide the file tree" : "Show the file tree"}
          >
            <FolderTree className="size-3.5" />
            Files
          </button>
          {history.state.status !== "ready" ? <HistoryButtons history={history} /> : null}
        </div>
        {!fullscreen && (history.state.status === "ready" || history.state.status === "error") ? (
          <HistoryBar history={history} architecture={architecture} />
        ) : null}
        <div
          ref={scope}
          className={cn(
            "vp-flow overflow-hidden",
            fullscreen ? "bg-background fixed inset-0 z-50 h-svh w-screen" : "bg-card/40 relative h-[min(74vh,800px)] min-h-[500px] rounded-xl border",
          )}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onNodeClick={(_, node) => {
              if (node.type === "more") {
                const sectionId = node.id.slice("more:".length);
                setOpenSections((current) => new Set(current).add(sectionId));
              }
            }}
            onNodeMouseEnter={(_, node) => {
              if (node.type === "part") setHoveredId(node.id);
            }}
            // With nothing selected, the last box pointed at stays lit until another takes over or the map is clicked.
            onNodeMouseLeave={() => {
              if (selectedId) setHoveredId(null);
            }}
            onPaneClick={() => {
              setSelectedId(null);
              setHoveredId(null);
            }}
            onInit={() => setReady(true)}
            nodesDraggable={false}
            nodesConnectable={false}
            edgesFocusable={false}
            fitView={!restored?.viewport}
            defaultViewport={restored?.viewport ?? undefined}
            onMove={(_, next) => {
              const out = next.zoom < 0.62;
              setZoomedOut((current) => (current === out ? current : out));
            }}
            onMoveEnd={(_, next) => {
              viewport.current = next;
              remember();
            }}
            fitViewOptions={FIT}
            minZoom={0.15}
            maxZoom={2}
            attributionPosition="bottom-left"
            colorMode="dark"
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--grid-dot)" />
            <Controls showInteractive={false} position="bottom-left" />
            <MiniMap
              pannable
              zoomable
              position="bottom-right"
              nodeColor={(node) =>
                node.type === "section"
                  ? "color-mix(in oklch, var(--foreground) 6%, transparent)"
                  : ((node as PartFlowNode | MoreFlowNode).data.color ?? "var(--muted-foreground)")
              }
              nodeStrokeWidth={0}
              maskColor="color-mix(in oklch, var(--background) 70%, transparent)"
              className="hidden sm:block"
              style={{ width: 160, height: 110 }}
            />
          </ReactFlow>
          {noConnections ? (
            <p
              role="status"
              className="bg-card/95 absolute bottom-3 left-1/2 z-10 w-[min(32rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-lg border p-3 text-sm backdrop-blur"
            >
              <span className="font-medium">No connections found.</span>{" "}
              <span className="text-muted-foreground">
                These parts may still work together, but ArchGit found no imports, API calls, or saved files they share.
              </span>
            </p>
          ) : null}
          <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
            {focused ? (
              <button
                type="button"
                onClick={() => onFocusSection(null)}
                className="bg-card hover:bg-accent flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium"
              >
                <ArrowLeft className="size-3.5" />
                Whole app
              </button>
            ) : null}
            <button
              type="button"
              onClick={fullscreen ? exitFullscreen : enterFullscreen}
              className="bg-card hover:bg-accent flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium"
            >
              {fullscreen ? <Minimize className="size-3.5" /> : <Maximize className="size-3.5" />}
              {fullscreen ? "Exit full screen" : "Full screen"}
            </button>
          </div>
          {fullscreen && history.state.status === "ready" ? (
            <div className="absolute bottom-3 left-1/2 z-10 w-[min(40rem,calc(100%-1.5rem))] -translate-x-1/2">
              <HistoryBar history={history} architecture={architecture} />
            </div>
          ) : null}
          {fullscreen && showFiles ? <div className="absolute top-14 bottom-28 left-3 z-10 w-72 max-w-[calc(100vw-1.5rem)]">{fileTree}</div> : null}
          {fullscreen && inspector ? (
            <div className="absolute top-14 right-3 bottom-3 z-10 w-80 max-w-[calc(100vw-1.5rem)]">{inspector}</div>
          ) : null}
          {!selected ? (
            <p className="text-muted-foreground bg-card/80 pointer-events-none absolute top-3 left-3 rounded-md border px-2.5 py-1 text-xs backdrop-blur">
              {focused ? `${focused.title}: click a part to see what it does` : "Click a part to see what it does"}
            </p>
          ) : null}
        </div>
      </div>
      <div className="lg:pt-10">
        {selected ? (
          <div className="lg:sticky lg:top-6 lg:h-[min(74vh,800px)]">{fullscreen ? null : inspector}</div>
        ) : (
          <Legend folders={mode === "folders"} />
        )}
      </div>
    </div>
  );
}

function Legend({ folders }: { folders: boolean }) {
  if (folders) {
    return (
      <div className="bg-card space-y-3 rounded-xl border p-4 text-sm">
        <p className="font-medium">Reading the folders</p>
        <ul className="text-muted-foreground space-y-2.5 text-xs leading-relaxed">
          <li>
            <span className="text-foreground font-medium">Sections</span> are the repository&rsquo;s top folders, like
            backend/ and frontend/. Dot folders and files at the top sit together in Project files.
          </li>
          <li>
            <span className="text-foreground font-medium">Boxes</span> are folders, holding exactly their files. In a
            big repository, small folders deep down are shown inside their parent folder.
          </li>
          <li>
            <span className="text-foreground font-medium">Arrows</span> point from a folder to a folder whose code it
            imports. &ldquo;×3&rdquo; means three imports. Dashed boxes are outside services.
          </li>
          <li>Point at a folder in the file list to light up its box. Click a box to see its files.</li>
        </ul>
      </div>
    );
  }
  return (
    <div className="bg-card space-y-3 rounded-xl border p-4 text-sm">
      <p className="font-medium">Reading the map</p>
      <ul className="text-muted-foreground space-y-2.5 text-xs leading-relaxed">
        <li>
          <span className="text-foreground font-medium">Sections</span> are the apps or areas of the codebase, each with
          its own colour. Open one on its own with the button in its corner, or the chips above the map.
        </li>
        <li>
          <span className="text-foreground font-medium">Boxes</span> are parts of the app, with the file or folder they
          live in. Outlined boxes are the most connected parts. Dashed boxes are outside services, and rounded-top boxes
          are databases. A &ldquo;more parts&rdquo; box opens the rest of its section.
        </li>
        <li>
          <span className="text-foreground font-medium">Arrows</span> point from a part to what it uses, labelled with
          how. Solid arrows are calls and requests; dashed ones are shared code or files. &ldquo;×3&rdquo; means three
          connections.
        </li>
        <li>Point at a box to light up its connections. Click it for details and files; click empty space to clear.</li>
      </ul>
    </div>
  );
}
