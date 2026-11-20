"use client";

import "@xyflow/react/dist/style.css";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  MarkerType,
  MiniMap,
  type NodeChange,
  type NodeTypes,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { Maximize, Minimize } from "lucide-react";

import { gsap, MOTION_OK, useGSAP } from "@/components/motion/gsap";
import { edgesToDraw, focusedNode } from "@/lib/architecture/edge-visibility";
import { eraAt, walkthroughOrder } from "@/lib/architecture/history";
import { layoutArchitecture, NODE_WIDTH } from "@/lib/architecture/layout";
import { recallMap, rememberMap } from "@/lib/architecture/map-memory";
import { type Architecture, edgeText, LAYERS, type LayerId, RELATIONSHIP_LABELS } from "@/lib/architecture/types";
import { cn } from "@/lib/utils";
import { type ArchFlowNode, ArchNode, LAYER_COLORS, type LaneFlowNode, LaneNode, nodeHeight } from "./arch-node";
import { HistoryBar, HistoryButtons, type HistoryTarget, useMapHistory } from "./history-bar";
import { Inspector } from "./inspector";

const nodeTypes: NodeTypes = { arch: ArchNode, lane: LaneNode };
const LANE_INSET = 32;

type Props = {
  /** Separates one project's remembered map from another's. */
  projectId: string;
  architecture: Architecture;
  /** Base for file links, e.g. https://github.com/owner/repo/blob/<sha>/ */
  fileUrlBase: string | null;
  /** Which repository's history the time slider reads; no slider without it. */
  history?: HistoryTarget;
};

/** "best_model.pkl" or "best_model.pkl + 2 more". */
function dataLabel(files: string[] | undefined): string {
  if (!files?.length) return RELATIONSHIP_LABELS["shares-data"];
  const name = files[0]!.split("/").pop()!;
  return files.length > 1 ? `${name} + ${files.length - 1} more` : name;
}

export function ArchitectureMap(props: Props) {
  return (
    <ReactFlowProvider>
      <MapCanvas {...props} />
    </ReactFlowProvider>
  );
}

function MapCanvas({ projectId, architecture, fileUrlBase, history: historyTarget }: Props) {
  const { fitView, fitBounds, getZoom, zoomTo } = useReactFlow();
  const scope = useRef<HTMLDivElement>(null);
  // A new analysis is a new map, so it starts fresh.
  const memoryKey = `${projectId}:${architecture.generatedAt}`;
  const [restored] = useState(() =>
    recallMap(
      memoryKey,
      architecture.nodes.map((node) => node.id),
    ),
  );
  const [selectedId, setSelectedId] = useState<string | null>(restored?.selectedId ?? null);
  const [hoveredId, setHoveredId] = useState<string | null>(restored?.litId ?? null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(restored?.expanded));
  const [hiddenLayers, setHiddenLayers] = useState<Set<LayerId>>(() => new Set(restored?.hiddenLayers as LayerId[] | undefined));
  const [project, setProject] = useState<string | null>(restored?.project ?? null);
  const viewport = useRef(restored?.viewport ?? null);
  const [relayout, setRelayout] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [ready, setReady] = useState(false);
  const history = useMapHistory(architecture, historyTarget);
  // Reading order for the numbers on the boxes: the same order Watch it grow uses.
  const stepOf = useMemo(() => new Map(walkthroughOrder(architecture).map((id, i) => [id, i + 1])), [architecture]);
  const view = history.view;


  const toggleExpanded = useCallback((id: string) => {
    setRelayout(true);
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const remember = useCallback(() => {
    rememberMap(memoryKey, {
      selectedId,
      litId: hoveredId,
      expanded: [...expanded],
      hiddenLayers: [...hiddenLayers],
      project,
      viewport: viewport.current,
    });
  }, [memoryKey, selectedId, hoveredId, expanded, hiddenLayers, project]);
  useEffect(remember, [remember]);

  useEffect(() => {
    if (!relayout) return;
    const timer = setTimeout(() => setRelayout(false), 320);
    return () => clearTimeout(timer);
  }, [relayout]);

  const visible = useMemo(() => {
    const nodes = architecture.nodes.filter((n) => !hiddenLayers.has(n.layer) && (!project || n.project === project));
    const ids = new Set(nodes.map((n) => n.id));
    const edges = architecture.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
    return { nodes, edges, ids };
  }, [architecture, hiddenLayers, project]);

  const layout = useMemo(
    () =>
      layoutArchitecture(
        visible.nodes.map((n) => ({
          id: n.id,
          layer: n.layer,
          height: nodeHeight(n, expanded.has(n.id)),
        })),
        visible.edges,
      ),
    [visible, expanded],
  );

  const focusId = focusedNode(selectedId, hoveredId);
  const related = useMemo(() => {
    if (!focusId) return null;
    const ids = new Set([focusId]);
    for (const edge of visible.edges) {
      if (edge.source === focusId) ids.add(edge.target);
      if (edge.target === focusId) ids.add(edge.source);
    }
    return ids;
  }, [focusId, visible.edges]);

  const nodes = useMemo<(ArchFlowNode | LaneFlowNode)[]>(() => {
    const laneWidth = layout.width + LANE_INSET * 2 + 120;
    const lanes: LaneFlowNode[] = layout.lanes.map((lane) => ({
      id: `lane:${lane.id}`,
      type: "lane",
      position: { x: -laneWidth / 2, y: lane.y },
      data: {
        name: lane.name,
        width: laneWidth,
        height: lane.height,
        color: LAYER_COLORS[lane.id]!,
      },
      draggable: false,
      selectable: false,
      focusable: false,
      zIndex: -1,
    }));
    const archNodes: ArchFlowNode[] = visible.nodes.map((node) => {
      const isExpanded = expanded.has(node.id);
      const height = nodeHeight(node, isExpanded);
      return {
        id: node.id,
        type: "arch",
        position: layout.positions.get(node.id)!,
        width: NODE_WIDTH,
        height,
        // Known anchor points, so an arrow never waits on the browser measuring its box.
        handles: [
          { type: "target", position: Position.Top, x: NODE_WIDTH / 2 - 0.5, y: 0, width: 1, height: 1 },
          { type: "source", position: Position.Bottom, x: NODE_WIDTH / 2 - 0.5, y: height - 1, width: 1, height: 1 },
        ],
        selected: node.id === selectedId,
        ariaLabel: `${node.name}, ${node.type}`,
        data: {
          node,
          expanded: isExpanded,
          height,
          dimmed: related !== null && !related.has(node.id) && node.id !== selectedId,
          related: related !== null && related.has(node.id) && node.id !== focusId,
          onToggle: toggleExpanded,
          era: view ? eraAt(view.timeline.nodes.get(node.id), view.index, view.mode === "steps") : undefined,
          step: stepOf.get(node.id),
        },
      };
    });
    return [...lanes, ...archNodes];
  }, [layout, visible.nodes, expanded, selectedId, related, focusId, toggleExpanded, view, stepOf]);

  // Labels only when they stay readable; the inspector lists every relationship.
  const showLabels =
    focusId !== null && visible.edges.filter((e) => e.source === focusId || e.target === focusId).length <= 6;

  const edges = useMemo<Edge[]>(
    () =>
      edgesToDraw(visible.edges, focusId)
        .map((edge) => {
          const era = view ? eraAt(view.timeline.edges.get(edge.id), view.index, view.mode === "steps") : undefined;
          const active = era === "new" || (focusId !== null && (edge.source === focusId || edge.target === focusId));
          const faded = focusId !== null && !active;
          const soft = edge.relationship === "imports";
          const isData = edge.relationship === "shares-data";
          const color = active
            ? "var(--primary)"
            : isData
              ? "var(--layer-external)"
              : "color-mix(in oklch, var(--foreground) 55%, transparent)";
          return {
            id: edge.id,
            source: edge.source,
            target: edge.target,
            label:
              active && showLabels
                ? isData
                  ? dataLabel(edge.dataFiles)
                  : edgeText(edge)
                : undefined,
            labelStyle: { fill: "var(--foreground)", fontSize: 11 },
            labelBgStyle: { fill: "var(--card)" },
            labelBgPadding: [6, 3] as [number, number],
            labelBgBorderRadius: 4,
            focusable: false,
            selectable: false,
            zIndex: active ? 1 : 0,
            markerEnd: {
              type: MarkerType.ArrowClosed,
              width: 14,
              height: 14,
              color,
            },
            style: {
              stroke: color,
              strokeWidth: active ? 1.75 : Math.min(1 + edge.weight * 0.08, 1.75),
              strokeDasharray: isData ? "2 5" : edge.inferred || (soft && !active) ? "4 4" : undefined,
              opacity: era === "absent" ? 0 : faded ? 0.25 : active ? 1 : 0.8,
              transition: "opacity 500ms, stroke 300ms",
            },
          };
        }),
    [visible.edges, focusId, showLabels, view],
  );

  const onNodesChange = useCallback((changes: NodeChange[]) => {
    for (const change of changes) {
      if (change.type !== "select" || change.id.startsWith("lane:")) continue;
      if (change.selected) setSelectedId(change.id);
      else setSelectedId((current) => (current === change.id ? null : current));
    }
  }, []);

  const toggleLayer = (id: LayerId) => {
    setHiddenLayers((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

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
    // Work out the box around those parts from the layout, then frame it.
    const boxes = ids.flatMap((id) => {
      const position = layout.positions.get(id);
      const node = architecture.nodes.find((n) => n.id === id);
      return position && node ? [{ ...position, height: nodeHeight(node, expanded.has(id)) }] : [];
    });
    if (!boxes.length) return;
    const x = Math.min(...boxes.map((b) => b.x));
    const y = Math.min(...boxes.map((b) => b.y));
    const bounds = {
      x,
      y,
      width: Math.max(...boxes.map((b) => b.x + NODE_WIDTH)) - x,
      height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
    };
    const frame = requestAnimationFrame(() => {
      void fitBounds(bounds, { padding: stepAtEnd ? 0.15 : 0.5, duration: 600 }).then(() => {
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
    const timer = setTimeout(() => fitView({ padding: 0.15, minZoom: 0.45, duration: 300 }), 150);
    return () => clearTimeout(timer);
  }, [fullscreen, fitView]);

  // Refit when layers are shown or hidden, or another project is picked.
  const fittedLayers = useRef(hiddenLayers);
  const fittedProject = useRef(project);
  useEffect(() => {
    if (fittedLayers.current === hiddenLayers && fittedProject.current === project) return;
    fittedLayers.current = hiddenLayers;
    fittedProject.current = project;
    const frame = requestAnimationFrame(() => fitView({ padding: 0.15, minZoom: 0.45, duration: 300 }));
    return () => cancelAnimationFrame(frame);
  }, [hiddenLayers, project, fitView]);

  // Build-in once the canvas is ready: layers appear top to bottom.
  useGSAP(
    () => {
      // Coming back continues the map, so there's nothing to build in.
      if (!ready || restored) return;
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const tl = gsap.timeline();
        LAYERS.forEach((layer, index) => {
          const targets = scope.current?.querySelectorAll(`[data-arch-node][data-layer="${layer.id}"]`);
          if (!targets?.length) return;
          tl.from(
            targets,
            {
              autoAlpha: 0,
              y: 8,
              duration: 0.35,
              ease: "power2.out",
              stagger: 0.03,
              clearProps: "opacity,visibility,transform",
            },
            index === 0 ? 0 : "-=0.2",
          );
        });
      });
      return () => mm.revert();
    },
    { scope, dependencies: [ready, restored] },
  );

  const selected = selectedId ? architecture.nodes.find((n) => n.id === selectedId) : undefined;
  const inspector = selected ? (
    <Inspector
      node={selected}
      architecture={architecture}
      fileUrl={(path) => (fileUrlBase ? `${fileUrlBase}${path.split("/").map(encodeURIComponent).join("/")}` : null)}
      onSelect={setSelectedId}
      onClose={() => setSelectedId(null)}
    />
  ) : null;
  const usedLayers = LAYERS.filter((layer) => architecture.nodes.some((n) => n.layer === layer.id));
  const projects = [...new Set(architecture.nodes.flatMap((n) => (n.project ? [n.project] : [])))];
  const noConnections = visible.nodes.length > 1 && visible.edges.length === 0;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="min-w-0 space-y-3">
        {projects.length > 1 ? (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Choose a project">
            <span className="text-muted-foreground text-xs">Projects in this repository:</span>
            {[null, ...projects].map((name) => (
              <button
                key={name ?? "all"}
                type="button"
                aria-pressed={project === name}
                onClick={() => {
                  setProject(name);
                  setSelectedId(null);
                  setHoveredId(null);
                }}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                  project === name ? "bg-primary text-primary-foreground border-primary" : "hover:bg-accent",
                )}
              >
                {name ?? "All"}
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Show layers">
          {usedLayers.map((layer) => {
            const hidden = hiddenLayers.has(layer.id);
            const count = architecture.nodes.filter((n) => n.layer === layer.id).length;
            return (
              <button
                key={layer.id}
                type="button"
                aria-pressed={!hidden}
                onClick={() => toggleLayer(layer.id)}
                className={cn(
                  "hover:bg-accent flex items-center gap-2 rounded-full border px-3 py-1 text-xs transition-colors",
                  hidden && "text-muted-foreground opacity-60",
                )}
              >
                <span
                  className="size-2 rounded-full"
                  style={{
                    background: hidden ? "transparent" : LAYER_COLORS[layer.id],
                    boxShadow: `inset 0 0 0 1px ${LAYER_COLORS[layer.id]}`,
                  }}
                />
                {layer.name}
                <span className="text-muted-foreground">{count}</span>
              </button>
            );
          })}
          {history.state.status !== "ready" ? <HistoryButtons history={history} /> : null}
        </div>
        {!fullscreen && (history.state.status === "ready" || history.state.status === "error") ? (
          <HistoryBar history={history} architecture={architecture} />
        ) : null}
        <div
          ref={scope}
          className={cn(
            "vp-flow overflow-hidden",
            fullscreen
              ? "bg-background fixed inset-0 z-50 h-svh w-screen"
              : "bg-card/40 relative h-[min(72vh,760px)] min-h-[480px] rounded-xl border",
            relayout && "vp-relayout",
          )}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onNodeMouseEnter={(_, node) => !node.id.startsWith("lane:") && setHoveredId(node.id)}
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
            onMoveEnd={(_, next) => {
              viewport.current = next;
              remember();
            }}
            fitViewOptions={{ padding: 0.15, minZoom: 0.45 }}
            minZoom={0.2}
            maxZoom={2}
            attributionPosition="bottom-left"
            colorMode="dark"
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--grid-dot)" />
            <Controls showInteractive={false} position="bottom-left" />
            <MiniMap
              pannable
              zoomable
              position="bottom-right"
              nodeColor={(node) =>
                node.type === "lane" ? "transparent" : LAYER_COLORS[(node as ArchFlowNode).data.node.layer]!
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
          <button
            type="button"
            onClick={fullscreen ? exitFullscreen : enterFullscreen}
            className="bg-card hover:bg-accent absolute top-3 right-3 z-10 flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium"
          >
            {fullscreen ? <Minimize className="size-3.5" /> : <Maximize className="size-3.5" />}
            {fullscreen ? "Exit full screen" : "Full screen"}
          </button>
          {fullscreen && history.state.status === "ready" ? (
            <div className="absolute bottom-3 left-1/2 z-10 w-[min(40rem,calc(100%-1.5rem))] -translate-x-1/2">
              <HistoryBar history={history} architecture={architecture} />
            </div>
          ) : null}
          {fullscreen && inspector ? (
            <div className="absolute top-14 right-3 bottom-3 z-10 w-80 max-w-[calc(100vw-1.5rem)]">{inspector}</div>
          ) : null}
          {!selected ? (
            <p className="text-muted-foreground bg-card/80 pointer-events-none absolute top-3 left-3 rounded-md border px-2.5 py-1 text-xs backdrop-blur">
              Click a component to see what it does
            </p>
          ) : null}
        </div>
      </div>
      <div className="lg:pt-10">
        {selected ? (
          <div className="lg:sticky lg:top-6 lg:h-[min(72vh,760px)]">
            {fullscreen ? null : inspector}
          </div>
        ) : (
          <Legend />
        )}
      </div>
    </div>
  );
}

function Legend() {
  return (
    <div className="bg-card space-y-3 rounded-xl border p-4 text-sm">
      <p className="font-medium">Reading the map</p>
      <ul className="text-muted-foreground space-y-2 text-xs leading-relaxed">
        <li>
          Each box is a part of your app. Bands group them into layers, from what users see down to where data lives.
        </li>
        <li>
          Arrows point from a part to what it uses. Dashed arrows are links to shared helper code. Very large maps show
          the strongest of those, and all of a box&apos;s links when you point at or select it. Dotted arrows mean one
          part saves a file that another part loads.
        </li>
        <li>
          Point at any box to light up its connections, which stay lit until you point at another box. Click a box to see
          its details, and click empty space to clear everything.
          Use the arrow on a box to list its files in place.
        </li>
      </ul>
    </div>
  );
}
