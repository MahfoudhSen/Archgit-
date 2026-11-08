"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import dagre from "@dagrejs/dagre";
import { Maximize, Minus, Plus } from "lucide-react";
import type { CfgBlock, CfgEdge, FunctionFlow, Range } from "@/lib/code-analysis/types";

const CHAR = 7.5;
const LINE = 17;
const PAD_X = 14;
const PAD_Y = 10;
const MIN_FIT = 0.85;

interface PlacedBlock extends CfgBlock {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface PlacedEdge extends CfgEdge {
  d: string;
  labelX?: number;
  labelY?: number;
}

function layout(flow: FunctionFlow) {
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir: "TB", nodesep: 26, ranksep: 36, edgesep: 14, marginx: 24, marginy: 24 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const block of flow.blocks) {
    const longest = Math.max(...block.lines.map((line) => line.length), 4);
    const pointed = block.kind === "branch" || block.kind === "loop";
    g.setNode(block.id, {
      width: longest * CHAR + PAD_X * 2 + (pointed ? 24 : 0),
      height: block.lines.length * LINE + PAD_Y * 2,
    });
  }
  flow.edges.forEach((edge, index) => {
    g.setEdge(
      { v: edge.from, w: edge.to, name: String(index) },
      edge.label ? { width: edge.label.length * 6.6 + 10, height: 16, labelpos: "c" } : {},
    );
  });
  dagre.layout(g);

  const blocks: PlacedBlock[] = flow.blocks.map((block) => {
    const node = g.node(block.id);
    return { ...block, x: node.x, y: node.y, width: node.width, height: node.height };
  });
  const edges: PlacedEdge[] = flow.edges.map((edge, index) => {
    const placed = g.edge({ v: edge.from, w: edge.to, name: String(index) });
    return { ...edge, d: smooth(placed.points), labelX: placed.x, labelY: placed.y };
  });
  const { width = 0, height = 0 } = g.graph();
  return { blocks, edges, width, height };
}

function smooth(points: { x: number; y: number }[]) {
  if (points.length < 3) return `M${points.map((p) => `${p.x},${p.y}`).join("L")}`;
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const mid = { x: (points[i].x + points[i + 1].x) / 2, y: (points[i].y + points[i + 1].y) / 2 };
    d += `Q${points[i].x},${points[i].y} ${mid.x},${mid.y}`;
  }
  const last = points[points.length - 1];
  return `${d}L${last.x},${last.y}`;
}

function edgeColor(edge: CfgEdge) {
  if (edge.back) return "var(--layer-frontend)";
  const label = edge.label ?? "";
  if (label === "true" || label === "next" || label.startsWith("case") || label === "default") return "var(--success)";
  if (label === "false" || label === "done" || label === "no match") return "var(--destructive)";
  if (label === "throw" || label === "throws") return "var(--destructive)";
  if (label === "return") return "var(--primary)";
  return "var(--muted-foreground)";
}

function BlockShape({ block, active }: { block: PlacedBlock; active: boolean }) {
  const { width: w, height: h, kind } = block;
  const stroke = active
    ? "var(--primary)"
    : kind === "unreachable"
      ? "var(--destructive)"
      : kind === "loop"
        ? "var(--layer-frontend)"
        : kind === "branch"
          ? "var(--layer-api)"
          : "var(--border)";
  const common = {
    fill: active ? "color-mix(in oklch, var(--primary) 22%, var(--card))" : kind === "entry" || kind === "exit" ? "var(--muted)" : "var(--card)",
    stroke,
    strokeWidth: active ? 2 : 1.25,
    strokeDasharray: kind === "unreachable" ? "5 4" : undefined,
  };
  if (kind === "branch" || kind === "loop") {
    // Flowchart decision shape: pointed sides mean the path splits here.
    return <path {...common} d={`M12,0H${w - 12}L${w},${h / 2}L${w - 12},${h}H12L0,${h / 2}Z`} />;
  }
  const radius = kind === "entry" || kind === "exit" ? h / 2 : 3;
  return <rect {...common} width={w} height={h} rx={radius} />;
}

interface Props {
  flow: FunctionFlow;
  /** Changes when a different function is shown, which re-frames the graph. */
  flowKey: string;
  offset: number;
  onSelect(range: Range): void;
  onHover(range: Range | null): void;
}

export function FlowGraph({ flow, flowKey, offset, onSelect, onHover }: Props) {
  const graph = useMemo(() => layout(flow), [flow]);
  const frame = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const fit = () => {
    const box = frame.current?.getBoundingClientRect();
    if (!box || !graph.width) return;
    // Stay readable: a big graph overflows and pans rather than shrinking to fit.
    const k = Math.max(MIN_FIT, Math.min(1, (box.width - 8) / graph.width, (box.height - 8) / graph.height));
    const overflowsX = graph.width * k > box.width;
    const entry = graph.blocks[0];
    setView({
      // A wide graph starts on its entry block, so the top of the function is in view.
      x: overflowsX ? box.width / 2 - entry.x * k : (box.width - graph.width * k) / 2,
      y: Math.max(4, (box.height - graph.height * k) / 2),
      k,
    });
  };

  // Frame again when the function changes or typing adds or removes a block.
  const fitLatest = useRef(fit);
  useLayoutEffect(() => {
    fitLatest.current = fit;
  });
  const blockCount = flow.blocks.length;
  useLayoutEffect(() => {
    fitLatest.current();
  }, [flowKey, blockCount]);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const observer = new ResizeObserver(() => fitLatest.current());
    observer.observe(el);
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = el.getBoundingClientRect();
      const px = event.clientX - box.left;
      const py = event.clientY - box.top;
      setView((v) => {
        const k = Math.min(2.5, Math.max(0.2, v.k * Math.exp(-event.deltaY * 0.0015)));
        return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", onWheel);
    };
  }, []);

  const activeId = useMemo(() => {
    let best: CfgBlock | null = null;
    for (const block of flow.blocks) {
      if (block.kind === "entry" || block.kind === "exit") continue;
      if (offset >= block.start && offset <= block.end && (!best || block.end - block.start < best.end - best.start)) best = block;
    }
    return best?.id;
  }, [flow, offset]);

  // Keep the block under the cursor in view when it would be off-screen.
  useEffect(() => {
    const box = frame.current?.getBoundingClientRect();
    const block = graph.blocks.find((b) => b.id === activeId);
    if (!box || !block) return;
    setView((v) => {
      const left = v.x + (block.x - block.width / 2) * v.k;
      const right = v.x + (block.x + block.width / 2) * v.k;
      const top = v.y + (block.y - block.height / 2) * v.k;
      const bottom = v.y + (block.y + block.height / 2) * v.k;
      if (left >= 0 && top >= 0 && right <= box.width && bottom <= box.height) return v;
      return { ...v, x: box.width / 2 - block.x * v.k, y: box.height / 2 - block.y * v.k };
    });
  }, [activeId, graph]);

  const onPointerDown = (event: ReactPointerEvent) => {
    if ((event.target as Element).closest("[data-block],button")) return;
    drag.current = { x: event.clientX, y: event.clientY, moved: false };
    frame.current?.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent) => {
    if (!drag.current) return;
    const dx = event.clientX - drag.current.x;
    const dy = event.clientY - drag.current.y;
    drag.current = { x: event.clientX, y: event.clientY, moved: true };
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  };
  const zoomBy = (factor: number) => {
    const box = frame.current!.getBoundingClientRect();
    setView((v) => {
      const k = Math.min(2.5, Math.max(0.2, v.k * factor));
      return { k, x: box.width / 2 - ((box.width / 2 - v.x) * k) / v.k, y: box.height / 2 - ((box.height / 2 - v.y) * k) / v.k };
    });
  };

  const control = "grid size-7 place-items-center bg-muted text-muted-foreground hover:text-foreground";

  return (
    <div
      ref={frame}
      data-testid="flow-graph"
      className="relative h-full cursor-grab touch-none overflow-hidden active:cursor-grabbing"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => (drag.current = null)}
      style={{
        backgroundImage: "radial-gradient(var(--muted) 1px, transparent 1px)",
        backgroundSize: `${22 * view.k}px ${22 * view.k}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
    >
      <svg width="100%" height="100%" role="img" aria-label={`Control-flow graph of ${flow.name}`} className="block">
        <defs>
          {["success", "destructive", "layer-frontend", "primary", "muted-foreground"].map((name) => (
            <marker key={name} id={`vp-arrow-${name}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0.5L7,4L0,7.5Z" fill={`var(--${name})`} />
            </marker>
          ))}
        </defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {graph.edges.map((edge, index) => {
            const color = edgeColor(edge);
            const name = color.match(/--([\w-]+)/)?.[1] ?? "muted-foreground";
            return (
              <g key={index} data-edge={edge.label ?? ""}>
                <path d={edge.d} fill="none" stroke={color} strokeWidth={1.5} strokeDasharray={edge.back ? "6 4" : undefined} markerEnd={`url(#vp-arrow-${name})`} />
                {edge.label && (
                  <text x={edge.labelX} y={edge.labelY} dy="0.35em" textAnchor="middle" fill={color} fontSize={11} fontWeight={500} stroke="var(--background)" strokeWidth={4} paintOrder="stroke" style={{ fontFamily: "var(--font-geist-sans)" }}>
                    {edge.label}
                  </text>
                )}
              </g>
            );
          })}
          {graph.blocks.map((block) => {
            const active = block.id === activeId;
            const clickable = block.kind !== "exit";
            const range = block.kind === "entry" ? { start: flow.start, end: flow.end } : block;
            return (
              <g
                key={block.id}
                data-block={block.kind}
                data-active={active || undefined}
                transform={`translate(${block.x - block.width / 2} ${block.y - block.height / 2})`}
                tabIndex={clickable ? 0 : undefined}
                role={clickable ? "button" : undefined}
                aria-label={clickable ? `Find in code: ${block.lines[0]}` : undefined}
                className={clickable ? "cursor-pointer" : ""}
                onClick={clickable ? () => onSelect(range) : undefined}
                onKeyDown={(e) => { if (clickable && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onSelect(range); } }}
                onPointerEnter={() => clickable && onHover(range)}
                onPointerLeave={() => onHover(null)}
              >
                <BlockShape block={block} active={active} />
                {block.lines.map((line, i) => (
                  <text
                    key={i}
                    x={block.width / 2}
                    y={PAD_Y + LINE * i + LINE / 2}
                    dy="0.35em"
                    textAnchor="middle"
                    fontSize={12}
                    fill={block.kind === "entry" || block.kind === "exit" ? "var(--primary)" : block.kind === "unreachable" ? "var(--destructive)" : "var(--foreground)"}
                    style={{ fontFamily: "var(--font-geist-mono)" }}
                  >
                    {line}
                  </text>
                ))}
              </g>
            );
          })}
        </g>
      </svg>
      <div className="absolute bottom-3 right-3 flex gap-px overflow-hidden rounded-sm border border-border">
        <button className={control} aria-label="Zoom out" title="Zoom out" onClick={() => zoomBy(0.8)}><Minus size={14} /></button>
        <button className={control} aria-label="Zoom in" title="Zoom in" onClick={() => zoomBy(1.25)}><Plus size={14} /></button>
        <button className={control} aria-label="Fit graph to panel" title="Fit to panel" onClick={fit}><Maximize size={14} /></button>
      </div>
    </div>
  );
}
