"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, Cloud, Database, FolderOpen, Maximize, Minimize, Minus, Plus, Route, Scan, Server, User, X } from "lucide-react";

import { placeEveryFile } from "@/lib/architecture/all-files";
import { buildFolderGraph, SERVICE_PREFIX } from "@/lib/architecture/folders";
import { buildSystem, type SystemBox, type SystemKind } from "@/lib/architecture/system";
import { arrowPath, boxHeight, COLUMN_TITLES, layoutSystem, summaryChars, TEXT, wrap } from "@/lib/architecture/system-layout";
import { requestTour } from "@/lib/architecture/tour";
import type { Architecture } from "@/lib/architecture/types";
import { cn } from "@/lib/utils";
import { MapModeSwitch, type MapMode, TourCard } from "./folder-map";

/**
 * The System view: the codebase as an engineer would sketch it on a
 * whiteboard. A person, the web app, the API, the backend and the data, with
 * arrows that say what happens. Click a box for what it does and to open its
 * real files; "Follow a request" moves a dot across the diagram step by step.
 */

const COLORS: Record<SystemKind, string> = {
  person: "var(--muted-foreground)",
  web: "var(--layer-frontend)",
  api: "var(--layer-api)",
  service: "var(--layer-backend)",
  data: "var(--layer-data)",
  database: "var(--layer-data)",
  outside: "var(--layer-external)",
};
const NARROW = "(max-width: 760px)";

type Props = {
  architecture: Architecture;
  fileUrlBase: string | null;
  onMode: (mode: MapMode) => void;
  /** Opens these files in the Folders view. */
  onOpenFiles: (files: string[]) => void;
};

export function SystemMap({ architecture: given, onMode, onOpenFiles }: Props) {
  const placed = useMemo(() => placeEveryFile(given), [given]);
  const graph = useMemo(() => buildFolderGraph(placed), [placed]);
  const diagram = useMemo(() => buildSystem(placed, graph), [placed, graph]);
  const layout = useMemo(() => layoutSystem(diagram), [diagram]);
  const byId = useMemo(() => new Map(diagram.boxes.map((b) => [b.id, b])), [diagram]);

  // Follow a request: each step of the tour, shown on the box holding its file.
  const tour = useMemo(() => requestTour(placed, graph), [placed, graph]);
  const boxOfKey = useCallback(
    (key: string) => {
      if (key.startsWith(SERVICE_PREFIX)) return `box:${key.slice(SERVICE_PREFIX.length)}`;
      return diagram.boxes.find((b) => b.files.includes(key))?.id ?? null;
    },
    [diagram],
  );
  const [step, setStep] = useState<number | null>(null);
  const touring = step !== null && tour.length > 0;
  const tourBoxes = useMemo(() => tour.map((s) => boxOfKey(s.key)), [tour, boxOfKey]);

  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const active = touring ? tourBoxes[step!] : (hover ?? selected);
  const related = useMemo(() => {
    const set = new Set<string>();
    if (!active) return set;
    set.add(active);
    for (const a of diagram.arrows) {
      if (a.from === active) set.add(a.to);
      if (a.to === active) set.add(a.from);
    }
    return set;
  }, [active, diagram.arrows]);

  const narrow = useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(NARROW);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );

  // Zoom: fits the width to start; the buttons make it bigger or smaller.
  const frame = useRef<HTMLDivElement>(null);
  const [frameSize, setFrameSize] = useState({ width: 1200, height: 800 });
  const [zoom, setZoom] = useState<number | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setFrameSize({ width: entry!.contentRect.width, height: entry!.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [fullscreen]);
  // Fit the whole diagram when that keeps text readable; otherwise fit the width and scroll down.
  const fit = Math.min(1.15, (frameSize.width - 32) / (layout.width + 40), Math.max(0.62, (frameSize.height - 16) / (layout.height + 20)));
  const scale = zoom ?? fit;

  useEffect(() => {
    if (!touring) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") setStep((i) => (i === null ? i : Math.min(i + 1, tour.length - 1)));
      else if (event.key === "ArrowLeft") setStep((i) => (i === null ? i : Math.max(i - 1, 0)));
      else if (event.key === "Escape") setStep(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [touring, tour.length]);
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setFullscreen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  // The arrow the current tour step travels along, if the diagram has one.
  const tourArrow = useMemo(() => {
    if (!touring || step! < 1) return null;
    const from = tourBoxes[step! - 1];
    const to = tourBoxes[step!];
    if (!from || !to || from === to) return null;
    const existing = layout.arrows.find((a) => a.from === from && a.to === to);
    if (existing) return { path: arrowPath(existing.points), id: existing.id };
    const a = layout.boxes.get(from);
    const b = layout.boxes.get(to);
    if (!a || !b) return null;
    const x0 = a.x + a.width;
    const y0 = a.y + Math.min(60, a.height / 2);
    const x1 = b.x;
    const y1 = b.y + Math.min(60, b.height / 2);
    return { path: `M${x0},${y0} C${(x0 + x1) / 2},${y0} ${(x0 + x1) / 2},${y1} ${x1},${y1}`, id: null };
  }, [touring, step, tourBoxes, layout]);

  const selectedBox = selected ? byId.get(selected) : null;
  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <MapModeSwitch mode="system" onMode={onMode} />
      <button
        type="button"
        onClick={() => {
          setSelected(null);
          setStep(touring ? null : 0);
        }}
        disabled={!tour.length}
        className={cn(
          "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:opacity-40",
          touring ? "bg-primary text-primary-foreground border-primary" : "border-primary/50 text-primary hover:bg-primary/10",
        )}
        title={tour.length ? "Walk through one request, from a screen to the database" : "No request path was found in this code"}
      >
        <Route className="size-3.5" />
        {touring ? "Stop following" : "Follow a request"}
      </button>
      {diagram.notes.length ? <span className="text-muted-foreground text-xs">{diagram.notes.join(" ")}</span> : null}
    </div>
  );

  if (narrow) {
    return (
      <div className="space-y-3">
        {toolbar}
        <StackedSystem diagram={diagram} onOpenFiles={onOpenFiles} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {toolbar}
      <div
        className={cn(
          "relative",
          fullscreen ? "bg-background fixed inset-0 z-50 h-svh w-screen" : "bg-card/40 h-[min(78vh,860px)] min-h-[520px] rounded-xl border",
        )}
      >
      <div ref={frame} className="absolute inset-0 overflow-auto" onClick={() => !touring && setSelected(null)}>
        <svg
          width={(layout.width + 40) * scale}
          height={(layout.height + 20) * scale}
          viewBox={`-20 -10 ${layout.width + 40} ${layout.height + 20}`}
          className="mx-auto block"
          role="img"
          aria-label="System diagram of this codebase"
          style={{ minWidth: (layout.width + 40) * scale }}
        >
          <defs>
            <marker id="sys-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="var(--muted-foreground)" />
            </marker>
            <marker id="sys-arrow-hot" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="var(--primary)" />
            </marker>
          </defs>
          {layout.columns.map((col, i) => (
            <g key={COLUMN_TITLES[i]}>
              <rect x={col.x} y={col.y} width={col.width} height={col.height} rx={14} fill="color-mix(in oklch, var(--foreground) 3%, transparent)" />
              <text x={col.x + 16} y={col.y + 26} className="fill-muted-foreground" style={{ font: "600 11px var(--font-geist-sans), system-ui", letterSpacing: "0.07em" }}>
                {COLUMN_TITLES[i]!.toUpperCase()}
              </text>
            </g>
          ))}

          {layout.arrows.map((arrow) => {
            const lit = active ? arrow.from === active || arrow.to === active : false;
            const dim = Boolean(active) && !lit;
            const onTour = tourArrow?.id === arrow.id;
            return (
              <g key={arrow.id} style={{ opacity: dim ? 0.18 : 1, transition: "opacity 200ms" }}>
                <path
                  d={arrowPath(arrow.points)}
                  fill="none"
                  stroke={lit || onTour ? "var(--primary)" : "color-mix(in oklch, var(--foreground) 40%, transparent)"}
                  strokeWidth={lit || onTour ? 2.2 : 1.5}
                  markerEnd={`url(#${lit || onTour ? "sys-arrow-hot" : "sys-arrow"})`}
                />
              </g>
            );
          })}

          {diagram.boxes.map((box) => {
            const b = layout.boxes.get(box.id);
            if (!b) return null;
            const visited = touring && tourBoxes.slice(0, step! + 1).includes(box.id);
            return (
              <SystemBoxShape
                key={box.id}
                box={box}
                x={b.x}
                y={b.y}
                width={b.width}
                active={box.id === active}
                dimmed={Boolean(active) && !related.has(box.id) && !visited}
                visited={visited && box.id !== active}
                onEnter={() => !touring && setHover(box.id)}
                onLeave={() => setHover(null)}
                onClick={() => {
                  if (touring || box.kind === "person") return;
                  setSelected(box.id);
                }}
              />
            );
          })}

          {/* Labels on top of everything, so a box never hides one. */}
          {layout.arrows.map((arrow) => {
            const lit = active ? arrow.from === active || arrow.to === active : false;
            const dim = Boolean(active) && !lit;
            return (
              <g key={`label-${arrow.id}`} style={{ opacity: dim ? 0.18 : 1, transition: "opacity 200ms" }}>
                <ArrowLabel x={arrow.labelAt.x} y={arrow.labelAt.y} lines={arrow.labelLines} lit={lit} />
              </g>
            );
          })}

          {tourArrow ? (
            <g key={`dot-${step}`}>
              <path id="sys-tour-path" d={tourArrow.path} fill="none" stroke="var(--primary)" strokeWidth={2.4} strokeDasharray={tourArrow.id ? undefined : "6 5"} />
              <circle r={7} fill="var(--primary)" stroke="var(--background)" strokeWidth={2.5}>
                <animateMotion dur="1.1s" fill="freeze" path={tourArrow.path} keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.4 0 0.2 1" />
              </circle>
            </g>
          ) : null}
        </svg>
      </div>

        <div className="absolute right-3 bottom-3 z-10 flex items-center gap-2">
          <div className="bg-card flex items-center rounded-md border">
            <IconButton label="Zoom out" onClick={() => setZoom(Math.max(0.4, scale - 0.15))}>
              <Minus className="size-3.5" />
            </IconButton>
            <IconButton label="Fit to the window" onClick={() => setZoom(null)}>
              <Scan className="size-3.5" />
            </IconButton>
            <IconButton label="Zoom in" onClick={() => setZoom(Math.min(2, scale + 0.15))}>
              <Plus className="size-3.5" />
            </IconButton>
          </div>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setFullscreen((v) => !v);
            }}
            className="bg-card hover:bg-accent flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium"
          >
            {fullscreen ? <Minimize className="size-3.5" /> : <Maximize className="size-3.5" />}
            {fullscreen ? "Exit full screen" : "Full screen"}
          </button>
        </div>

        {selectedBox && !touring ? (
          <BoxPanel
            box={selectedBox}
            diagram={diagram}
            onClose={() => setSelected(null)}
            onPick={(id) => setSelected(id)}
            onOpenFiles={() => onOpenFiles(selectedBox.files)}
          />
        ) : null}
        {touring ? <TourCard steps={tour} step={step!} onStep={setStep} /> : null}
      </div>
      <p className="text-muted-foreground text-xs">
        Every box and arrow comes from the code. Click a box to see what it does and open its files. Parts and Folders show more
        detail.
      </p>
    </div>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className="text-muted-foreground hover:text-foreground hover:bg-accent grid size-7 place-items-center"
    >
      {children}
    </button>
  );
}

function ArrowLabel({ x, y, lines, lit }: { x: number; y: number; lines: string[]; lit: boolean }) {
  const width = Math.max(...lines.map((l, i) => l.length * (i === 0 ? 6.4 : 5.9))) + 14;
  const height = lines.length * 13 + 8;
  return (
    <g transform={`translate(${x - width / 2},${y - height / 2})`}>
      <rect width={width} height={height} rx={6} fill="var(--card)" stroke={lit ? "var(--primary)" : "var(--border)"} />
      {lines.map((line, i) => (
        <text
          key={line + i}
          x={width / 2}
          y={15 + i * 13}
          textAnchor="middle"
          className={i === 0 ? "fill-foreground" : "fill-muted-foreground"}
          style={{ font: i === 0 ? "500 11px var(--font-geist-sans), system-ui" : "400 10px var(--font-geist-mono), monospace" }}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

type ShapeProps = {
  box: SystemBox;
  x: number;
  y: number;
  width: number;
  active: boolean;
  dimmed: boolean;
  visited: boolean;
  onEnter: () => void;
  onLeave: () => void;
  onClick: () => void;
};

function SystemBoxShape({ box, x, y, width, active, dimmed, visited, onEnter, onLeave, onClick }: ShapeProps) {
  const color = COLORS[box.kind];
  const height = boxHeight(box, width);
  const stroke = active ? "var(--primary)" : color;
  const strokeWidth = active ? 2.6 : visited ? 2 : 1.5;
  const common = {
    onMouseEnter: onEnter,
    onMouseLeave: onLeave,
    onClick: (event: React.MouseEvent) => {
      event.stopPropagation();
      onClick();
    },
    style: { opacity: dimmed ? 0.3 : 1, transition: "opacity 200ms", cursor: box.kind === "person" ? "default" : "pointer" },
  };

  if (box.kind === "person") {
    const cx = x + width / 2;
    return (
      <g {...common} data-system-box={box.id}>
        <circle cx={cx} cy={y + 24} r={17} fill="none" stroke={stroke} strokeWidth={1.8} />
        <path d={`M${cx - 30},${y + 78} C${cx - 30},${y + 50} ${cx + 30},${y + 50} ${cx + 30},${y + 78}`} fill="none" stroke={stroke} strokeWidth={1.8} />
        <text x={cx} y={y + 100} textAnchor="middle" className="fill-foreground" style={{ font: "600 14px var(--font-geist-sans), system-ui" }}>
          Person
        </text>
        <text x={cx} y={y + 115} textAnchor="middle" className="fill-muted-foreground" style={{ font: "400 11px var(--font-geist-mono), monospace" }}>
          in a browser
        </text>
      </g>
    );
  }

  const top = box.kind === "database" ? y + 18 : y;
  let shape: React.ReactNode;
  if (box.kind === "database") {
    const rx = width / 2;
    shape = (
      <>
        <path
          d={`M${x},${y + 12} v${height - 24} a${rx},12 0 0 0 ${width},0 v${-(height - 24)}`}
          fill="color-mix(in oklch, var(--tone) 7%, var(--card))"
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        <ellipse cx={x + rx} cy={y + 12} rx={rx} ry={12} fill="color-mix(in oklch, var(--tone) 12%, var(--card))" stroke={stroke} strokeWidth={strokeWidth} />
      </>
    );
  } else if (box.kind === "outside") {
    shape = (
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={22}
        fill="color-mix(in oklch, var(--tone) 5%, var(--card))"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={active ? undefined : "6 4"}
      />
    );
  } else if (box.kind === "web") {
    shape = (
      <>
        <rect x={x} y={y} width={width} height={height} rx={10} fill="var(--card)" stroke={stroke} strokeWidth={strokeWidth} />
        <path d={`M${x},${y + 10} a10,10 0 0 1 10,-10 h${width - 20} a10,10 0 0 1 10,10 v14 h${-width}z`} fill="color-mix(in oklch, var(--tone) 18%, transparent)" />
        {[0, 1, 2].map((i) => (
          <circle key={i} cx={x + 13 + i * 10} cy={y + 12} r={3} fill={color} opacity={1 - i * 0.3} />
        ))}
      </>
    );
  } else {
    shape = (
      <>
        <rect x={x} y={y} width={width} height={height} rx={6} fill="var(--card)" stroke={stroke} strokeWidth={strokeWidth} />
        <rect x={x} y={y} width={width} height={6} rx={3} fill={color} opacity={0.8} />
      </>
    );
  }

  const Icon = box.kind === "database" ? Database : box.kind === "outside" ? Cloud : box.kind === "api" ? Server : null;
  // Vertical positions, top to bottom, worked out without reassigning anything.
  const titleTop = top + TEXT.pad + (box.kind === "web" ? 16 : 6);
  const titleY = titleTop + 10;
  const meta = [box.tech, box.where].filter((m): m is string => Boolean(m));
  const metaYs = meta.map((_, i) => titleTop + TEXT.title + i * TEXT.meta);
  const afterMeta = titleTop + TEXT.title + meta.length * TEXT.meta;
  const ruleY = afterMeta - 4;
  const linesTop = afterMeta + (box.lines.length ? TEXT.rule : 0);
  const lineYs = box.lines.map((_, i) => linesTop + 4 + i * TEXT.line);
  const afterLines = linesTop + box.lines.length * TEXT.line;
  const summaryRuleY = afterLines - 2;
  const cursor = afterLines + TEXT.rule;
  const summary = wrap(box.summary, summaryChars(width));

  return (
    <g {...common} data-system-box={box.id} style={{ ...common.style, ["--tone" as string]: color }}>
      {shape}
      {Icon ? <Icon x={x + width - 30} y={top + TEXT.pad} width={16} height={16} color={color} aria-hidden /> : null}
      <text x={x + TEXT.pad} y={titleY} className="fill-foreground" style={{ font: "600 15px var(--font-geist-sans), system-ui" }}>
        {box.title.length > 26 ? `${box.title.slice(0, 25)}…` : box.title}
      </text>
      {meta.map((m, i) => (
        <text key={m} x={x + TEXT.pad} y={metaYs[i]! + 10} className="fill-muted-foreground" style={{ font: "400 11px var(--font-geist-mono), monospace" }}>
          {m.length > 34 ? `…${m.slice(-33)}` : m}
        </text>
      ))}
      {box.lines.length ? <line x1={x + TEXT.pad} x2={x + width - TEXT.pad} y1={ruleY} y2={ruleY} stroke="var(--border)" /> : null}
      {box.lines.map((line, i) => (
        <text
          key={`${line.text}-${i}`}
          x={x + TEXT.pad}
          y={lineYs[i]! + 10}
          className={line.muted ? "fill-muted-foreground" : "fill-foreground"}
          style={{ font: "400 12px var(--font-geist-mono), monospace" }}
        >
          {line.text.length > Math.floor((width - 28) / 7.3) ? `${line.text.slice(0, Math.floor((width - 28) / 7.3) - 1)}…` : line.text}
        </text>
      ))}
      <line x1={x + TEXT.pad} x2={x + width - TEXT.pad} y1={summaryRuleY} y2={summaryRuleY} stroke="var(--border)" />
      {summary.map((line, i) => (
        <text key={i} x={x + TEXT.pad} y={cursor + i * TEXT.summary + 2} className="fill-muted-foreground" style={{ font: "400 12px var(--font-geist-sans), system-ui" }}>
          {line}
        </text>
      ))}
    </g>
  );
}

function BoxPanel({
  box,
  diagram,
  onClose,
  onPick,
  onOpenFiles,
}: {
  box: SystemBox;
  diagram: ReturnType<typeof buildSystem>;
  onClose: () => void;
  onPick: (id: string) => void;
  onOpenFiles: () => void;
}) {
  const name = (id: string) => diagram.boxes.find((b) => b.id === id)?.title ?? id;
  const out = diagram.arrows.filter((a) => a.from === box.id);
  const into = diagram.arrows.filter((a) => a.to === box.id);
  return (
    <aside
      className="bg-card absolute top-14 right-3 bottom-3 z-20 flex w-80 max-w-[calc(100%-1.5rem)] flex-col rounded-xl border shadow-xl"
      onClick={(event) => event.stopPropagation()}
      aria-label={box.title}
    >
      <div className="flex items-start gap-3 border-b p-4">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold">{box.title}</h2>
          <p className="text-muted-foreground truncate font-mono text-xs">{[box.tech, box.where].filter(Boolean).join(" · ") || (box.kind === "database" ? "Database" : "Outside service")}</p>
        </div>
        <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground -mt-1 -mr-1 grid size-8 place-items-center rounded-md" aria-label="Close">
          <X className="size-4" />
        </button>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm">
        <p className="leading-relaxed">{box.summary}</p>
        {box.lines.length ? (
          <ul className="space-y-0.5 font-mono text-xs">
            {box.lines.map((line, i) => (
              <li key={`${line.text}-${i}`} className={line.muted ? "text-muted-foreground" : undefined}>
                {line.text}
              </li>
            ))}
          </ul>
        ) : null}
        {[
          ["Uses", out, (a: (typeof out)[number]) => a.to],
          ["Used by", into, (a: (typeof out)[number]) => a.from],
        ].map(([title, list, other]) =>
          (list as typeof out).length ? (
            <section key={title as string}>
              <h3 className="text-muted-foreground mb-1.5 text-xs font-medium">{title as string}</h3>
              <ul className="space-y-1">
                {(list as typeof out).map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => onPick((other as (a: (typeof out)[number]) => string)(a))}
                      className="hover:bg-accent flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-xs"
                    >
                      <ArrowRight className="text-muted-foreground size-3.5 shrink-0" />
                      <span className="min-w-0 flex-1 truncate">
                        <span className="text-muted-foreground">{a.label}</span> {name((other as (a: (typeof out)[number]) => string)(a))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
        )}
        {box.files.length ? (
          <button
            type="button"
            onClick={onOpenFiles}
            className="bg-primary text-primary-foreground hover:bg-primary/90 flex w-full items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-medium"
          >
            <FolderOpen className="size-4" />
            Open its {box.files.length.toLocaleString()} file{box.files.length === 1 ? "" : "s"}
          </button>
        ) : (
          <p className="text-muted-foreground text-xs">This lives outside the repository, so it has no files here.</p>
        )}
      </div>
    </aside>
  );
}

/** On a phone: the same diagram as a list, column by column, with its arrows written out. */
function StackedSystem({ diagram, onOpenFiles }: { diagram: ReturnType<typeof buildSystem>; onOpenFiles: (files: string[]) => void }) {
  const name = (id: string) => diagram.boxes.find((b) => b.id === id)?.title ?? id;
  return (
    <div className="space-y-5">
      {COLUMN_TITLES.map((title, column) => {
        const boxes = diagram.boxes.filter((b) => b.column === column && b.kind !== "person");
        if (!boxes.length) return null;
        return (
          <section key={title} className="space-y-2">
            <h3 className="text-muted-foreground text-[11px] font-semibold tracking-[0.07em] uppercase">{title}</h3>
            {boxes.map((box) => (
              <div key={box.id} className="bg-card rounded-xl border p-3.5" style={{ borderColor: `color-mix(in oklch, ${COLORS[box.kind]} 55%, transparent)` }}>
                <div className="flex items-center gap-2">
                  {box.kind === "database" ? (
                    <Database className="size-4" style={{ color: COLORS[box.kind] }} />
                  ) : box.kind === "outside" ? (
                    <Cloud className="size-4" style={{ color: COLORS[box.kind] }} />
                  ) : box.kind === "api" ? (
                    <Server className="size-4" style={{ color: COLORS[box.kind] }} />
                  ) : (
                    <User className="hidden" />
                  )}
                  <p className="font-semibold">{box.title}</p>
                </div>
                <p className="text-muted-foreground font-mono text-[11px]">{[box.tech, box.where].filter(Boolean).join(" · ")}</p>
                <p className="mt-1.5 text-sm">{box.summary}</p>
                {diagram.arrows.filter((a) => a.from === box.id).length ? (
                  <ul className="mt-2 space-y-0.5 text-xs">
                    {diagram.arrows
                      .filter((a) => a.from === box.id)
                      .map((a) => (
                        <li key={a.id} className="text-muted-foreground">
                          → {a.label} <span className="text-foreground">{name(a.to)}</span>
                        </li>
                      ))}
                  </ul>
                ) : null}
                {box.files.length ? (
                  <button type="button" onClick={() => onOpenFiles(box.files)} className="text-primary mt-2 text-xs font-medium">
                    Open its files
                  </button>
                ) : null}
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
