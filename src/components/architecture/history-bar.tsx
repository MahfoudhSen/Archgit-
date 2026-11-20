"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, History, LoaderCircle, Pause, Play, RotateCcw, Sparkles, X } from "lucide-react";

import { getMapHistory } from "@/app/actions/history";
import type { HistoryPoint } from "@/server/architecture/history";
import { Button } from "@/components/ui/button";
import {
  historyPaths,
  type MapTimeline,
  mapTimeline,
  sideAndKind,
  walkthroughOrder,
  walkthroughTimeline,
} from "@/lib/architecture/history";
import { type Architecture, edgeText, LAYERS, NODE_TYPE_LABELS } from "@/lib/architecture/types";

export type HistoryTarget = { kind: "guest"; repo: string; branch: string } | { kind: "project"; projectId: string };

export type HistoryView = {
  mode: "steps" | "commits";
  timeline: MapTimeline;
  index: number;
  /** In steps mode, the part each step adds. */
  order?: string[];
};

const STEP_MS = { steps: 1800, commits: 1400 } as const;

function formatDate(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/** The buttons that start a walkthrough. */
export function HistoryButtons({ history }: { history: ReturnType<typeof useMapHistory> }) {
  const loading = history.state.status === "loading";
  return (
    <span className="ml-auto flex items-center gap-1.5">
      <Button type="button" size="sm" onClick={history.openSteps} disabled={loading} className="h-7 rounded-full text-xs">
        <Sparkles className="size-3.5" />
        Watch it grow
      </Button>
      {history.available ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={history.openCommits}
          disabled={loading}
          className="h-7 rounded-full text-xs"
        >
          {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : <History className="size-3.5" />}
          {loading ? "Reading the history" : "Commit history"}
        </Button>
      ) : null}
    </span>
  );
}

type Ready =
  | { status: "ready"; mode: "steps"; order: string[]; timeline: MapTimeline }
  | { status: "ready"; mode: "commits"; points: HistoryPoint[]; totalCommits: number; timeline: MapTimeline };

/**
 * Two ways to watch a map come together. Steps: build it one part at a time,
 * with Next and Back, in the order the app flows; works for every map. Commit
 * history: moments spread across the repository's real history.
 */
export function useMapHistory(architecture: Architecture, target: HistoryTarget | undefined) {
  const [state, setState] = useState<{ status: "idle" } | { status: "loading" } | { status: "error"; error: string } | Ready>({
    status: "idle",
  });
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  const available = Boolean(target && architecture.commitSha);

  const openSteps = () => {
    const order = walkthroughOrder(architecture);
    if (!order.length) return;
    setState({ status: "ready", mode: "steps", order, timeline: walkthroughTimeline(architecture, order) });
    setIndex(0);
    setPlaying(false);
  };

  const openCommits = async () => {
    if (!target || !architecture.commitSha) return;
    setPlaying(false);
    setState({ status: "loading" });
    const result = await getMapHistory({ target, sha: architecture.commitSha, paths: historyPaths(architecture) }).catch(() => null);
    if (!result) return setState({ status: "error", error: "Couldn't read the history. Try again." });
    if (!result.ok) return setState({ status: "error", error: result.error });
    if (result.points.length < 2) {
      return setState({
        status: "error",
        error: "This repository was pushed in one commit, so there's no history to play. Use Watch it grow to build it step by step.",
      });
    }
    setState({
      status: "ready",
      mode: "commits",
      points: result.points,
      totalCommits: result.totalCommits,
      timeline: mapTimeline(architecture, result.files, result.points.length),
    });
    setIndex(0);
    setPlaying(true);
  };

  const close = () => {
    setState({ status: "idle" });
    setPlaying(false);
  };

  const last = state.status === "ready" ? (state.mode === "steps" ? state.order.length : state.points.length) - 1 : 0;
  const mode = state.status === "ready" ? state.mode : null;
  useEffect(() => {
    if (!playing || index >= last || !mode) return;
    const timer = setTimeout(() => {
      const next = Math.min(index + 1, last);
      setIndex(next);
      if (next >= last) setPlaying(false);
    }, STEP_MS[mode]);
    return () => clearTimeout(timer);
  }, [playing, index, last, mode]);

  const go = (to: number) => {
    setPlaying(false);
    setIndex(Math.max(0, Math.min(last, to)));
  };

  // Arrow keys step through while a walkthrough is open (unless typing).
  useEffect(() => {
    if (!mode) return;
    const onKey = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && (el as HTMLInputElement).type !== "range")) return;
      if (event.key === "ArrowRight") {
        event.preventDefault();
        setPlaying(false);
        setIndex((i) => Math.min(last, i + 1));
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        setPlaying(false);
        setIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, last]);

  const view: HistoryView | null =
    state.status === "ready"
      ? { mode: state.mode, timeline: state.timeline, index, order: state.mode === "steps" ? state.order : undefined }
      : null;
  return { available, state, index, last, go, playing, setPlaying, setIndex, openSteps, openCommits, close, view };
}

function PlayButton({ history }: { history: ReturnType<typeof useMapHistory> }) {
  const { playing, setPlaying, index, last, setIndex } = history;
  const atEnd = index >= last;
  return (
    <Button
      type="button"
      size="icon"
      variant="outline"
      className="size-9 shrink-0 rounded-full"
      aria-label={playing ? "Pause" : atEnd ? "Play again from the start" : "Play"}
      onClick={() => {
        if (atEnd && !playing) setIndex(0);
        setPlaying(!playing);
      }}
    >
      {playing ? <Pause className="size-4" /> : atEnd ? <RotateCcw className="size-4" /> : <Play className="size-4" />}
    </Button>
  );
}

function Slider({ history, label, valueText }: { history: ReturnType<typeof useMapHistory>; label: string; valueText: string }) {
  return (
    <input
      type="range"
      min={0}
      max={history.last}
      step={1}
      value={history.index}
      onChange={(event) => history.go(Number(event.target.value))}
      aria-label={label}
      aria-valuetext={valueText}
      className="accent-primary h-2 min-w-0 flex-1 cursor-pointer"
    />
  );
}

function CloseLink({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-muted-foreground hover:text-foreground shrink-0 text-xs underline-offset-4 hover:underline"
    >
      {label}
    </button>
  );
}

export function HistoryBar({ history, architecture }: { history: ReturnType<typeof useMapHistory>; architecture: Architecture }) {
  const { state, index, close } = history;
  if (state.status === "error") {
    return (
      <div role="alert" className="bg-card flex items-start justify-between gap-3 rounded-xl border p-3 text-sm">
        <p className="text-destructive">{state.error}</p>
        <button type="button" onClick={close} aria-label="Close" className="text-muted-foreground hover:text-foreground">
          <X className="size-4" />
        </button>
      </div>
    );
  }
  if (state.status !== "ready") return null;
  return state.mode === "steps" ? (
    <StepsBar history={history} architecture={architecture} order={state.order} />
  ) : (
    <CommitsBar history={history} architecture={architecture} state={state} index={index} />
  );
}

function StepsBar({
  history,
  architecture,
  order,
}: {
  history: ReturnType<typeof useMapHistory>;
  architecture: Architecture;
  order: string[];
}) {
  const { index, last, go, close } = history;
  const byId = new Map(architecture.nodes.map((n) => [n.id, n]));
  const node = byId.get(order[index]!)!;
  const shown = new Set(order.slice(0, index));
  const links = architecture.edges
    .filter((e) => (e.source === node.id && shown.has(e.target)) || (e.target === node.id && shown.has(e.source)))
    .map((e) => ({
      other: byId.get(e.source === node.id ? e.target : e.source)!.name,
      text: edgeText(e),
      outgoing: e.source === node.id,
    }));

  return (
    <div className="bg-card space-y-3 rounded-xl border p-3 sm:p-4" aria-label="Map walkthrough" aria-live="polite">
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Back">
          <ChevronLeft className="size-4" />
          <span className="hidden sm:inline">Back</span>
        </Button>
        <Button type="button" size="sm" onClick={() => go(index + 1)} disabled={index >= last} aria-label="Next part">
          Next
          <ChevronRight className="size-4" />
        </Button>
        <PlayButton history={history} />
        <Slider history={history} label="Step in the walkthrough" valueText={`Step ${index + 1}: ${node.name}`} />
        <CloseLink onClick={close} label="Show everything" />
      </div>
      <div>
        <p className="text-muted-foreground text-xs tabular-nums">
          Step {index + 1} of {order.length}
        </p>
        <p className="mt-0.5 font-medium">
          {node.name}{" "}
          <span className="text-muted-foreground text-xs font-normal">
            {(() => {
              const label = sideAndKind(LAYERS.find((l) => l.id === node.layer)?.name ?? node.layer, NODE_TYPE_LABELS[node.type]);
              return label.kind ? `${label.side} ${label.kind.toLowerCase()}` : label.side;
            })()}
          </span>
        </p>
        {node.description ? <p className="text-muted-foreground mt-1 line-clamp-2 text-sm">{node.description}</p> : null}
        {node.files.length ? (
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`Files in ${node.name}`}>
            {node.files.slice(0, 4).map((file) => (
              <li key={file} className="bg-muted max-w-full truncate rounded px-1.5 py-0.5 font-mono text-[11px]" title={file}>
                {file}
              </li>
            ))}
            {node.fileCount > 4 ? (
              <li className="text-muted-foreground px-1 py-0.5 text-[11px]">and {node.fileCount - 4} more files</li>
            ) : null}
          </ul>
        ) : null}
      </div>
      {links.length ? (
        <ul className="space-y-0.5 text-sm">
          {links.slice(0, 4).map((link, i) => (
            <li key={i}>
              <span className="text-primary" aria-label={link.outgoing ? "uses" : "used by"}>
                {link.outgoing ? "→" : "←"}
              </span>{" "}
              <span className="font-medium">{link.other}</span>
              <span className="text-muted-foreground">: {link.text}</span>
            </li>
          ))}
          {links.length > 4 ? <li className="text-muted-foreground text-xs">and {links.length - 4} more connections</li> : null}
        </ul>
      ) : index > 0 ? (
        <p className="text-muted-foreground text-sm">A new starting point: nothing shown so far connects to it.</p>
      ) : (
        <p className="text-muted-foreground text-sm">Where it starts. Press Next, or use the arrow keys, to add the next part.</p>
      )}
      {index >= last ? (
        <p className="text-sm">
          That&apos;s the whole map: {architecture.nodes.length} parts and {architecture.edges.length} connections.
        </p>
      ) : null}
    </div>
  );
}

function CommitsBar({
  history,
  architecture,
  state,
  index,
}: {
  history: ReturnType<typeof useMapHistory>;
  architecture: Architecture;
  state: Extract<Ready, { mode: "commits" }>;
  index: number;
}) {
  const point = state.points[index]!;
  const partsThen = architecture.nodes.filter((n) => state.timeline.nodes.get(n.id)?.[index] ?? true).length;
  const newThen = architecture.nodes.filter((n) => {
    const t = state.timeline.nodes.get(n.id);
    return t && index > 0 && t[index] && !t[index - 1];
  });

  return (
    <div className="bg-card space-y-3 rounded-xl border p-3 sm:p-4" aria-label="Repository history">
      <div className="flex items-center gap-3">
        <PlayButton history={history} />
        <Slider history={history} label="Moment in the repository's history" valueText={`${formatDate(point.date)}: ${point.message}`} />
        <CloseLink onClick={history.close} label="Back to today" />
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
        <p className="min-w-0">
          <span className="font-medium tabular-nums">{formatDate(point.date)}</span>{" "}
          <span className="text-muted-foreground">&ldquo;{point.message || "No message"}&rdquo;</span>
        </p>
        <p className="text-muted-foreground shrink-0 text-xs tabular-nums">
          {partsThen} of {architecture.nodes.length} parts, {point.fileCount.toLocaleString()} files
          {point.partial ? " (partial list)" : ""}
        </p>
      </div>
      {newThen.length ? (
        <p className="text-xs">
          <span className="text-primary font-medium">New here:</span>{" "}
          <span className="text-muted-foreground">
            {newThen
              .slice(0, 5)
              .map((n) => n.name)
              .join(", ")}
            {newThen.length > 5 ? ` and ${newThen.length - 5} more` : ""}
          </span>
        </p>
      ) : null}
      <p className="text-muted-foreground text-[11px]">
        {state.points.length} moments from {state.totalCommits.toLocaleString()} commits. A part appears once its files exist;
        files that were renamed show up from the rename.{" "}
        <button type="button" onClick={history.openSteps} className="text-foreground underline underline-offset-4">
          Build it step by step instead
        </button>
      </p>
    </div>
  );
}
