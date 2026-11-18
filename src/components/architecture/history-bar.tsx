"use client";

import { useEffect, useState } from "react";
import { History, LoaderCircle, Pause, Play, RotateCcw, X } from "lucide-react";

import { getMapHistory } from "@/app/actions/history";
import type { HistoryPoint } from "@/server/architecture/history";
import { Button } from "@/components/ui/button";
import { historyPaths, type MapTimeline, mapTimeline } from "@/lib/architecture/history";
import type { Architecture } from "@/lib/architecture/types";

export type HistoryTarget = { kind: "guest"; repo: string; branch: string } | { kind: "project"; projectId: string };

export type HistoryView = { timeline: MapTimeline; index: number };

const STEP_MS = 1400;

function formatDate(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/** The button that opens the time slider. */
export function HistoryButton({ onClick, loading }: { onClick: () => void; loading: boolean }) {
  return (
    <Button type="button" variant="outline" size="sm" onClick={onClick} disabled={loading} className="h-7 rounded-full text-xs">
      {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : <History className="size-3.5" />}
      {loading ? "Reading the history" : "Watch it grow"}
    </Button>
  );
}

/**
 * Loads the repository's history for this map and plays it back: a slider
 * across moments in the commit history, oldest first.
 */
export function useMapHistory(architecture: Architecture, target: HistoryTarget | undefined) {
  const [state, setState] = useState<
    | { status: "idle" }
    | { status: "loading" }
    | { status: "error"; error: string }
    | { status: "ready"; points: HistoryPoint[]; totalCommits: number; timeline: MapTimeline }
  >({ status: "idle" });
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  const available = Boolean(target && architecture.commitSha);

  const open = async () => {
    if (!target || !architecture.commitSha) return;
    setState({ status: "loading" });
    const result = await getMapHistory({ target, sha: architecture.commitSha, paths: historyPaths(architecture) }).catch(() => null);
    if (!result) return setState({ status: "error", error: "Couldn't read the history. Try again." });
    if (!result.ok) return setState({ status: "error", error: result.error });
    if (result.points.length < 2) return setState({ status: "error", error: "This repository has only one commit, so there's no history to play yet." });
    setState({
      status: "ready",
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

  const last = state.status === "ready" ? state.points.length - 1 : 0;
  useEffect(() => {
    if (!playing || index >= last) return;
    const timer = setTimeout(() => {
      const next = Math.min(index + 1, last);
      setIndex(next);
      if (next >= last) setPlaying(false);
    }, STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, index, last]);

  const view: HistoryView | null = state.status === "ready" ? { timeline: state.timeline, index } : null;
  return { available, state, index, setIndex, playing, setPlaying, open, close, view };
}

export function HistoryBar({
  history,
  architecture,
}: {
  history: ReturnType<typeof useMapHistory>;
  architecture: Architecture;
}) {
  const { state, index, setIndex, playing, setPlaying, close } = history;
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

  const point = state.points[index]!;
  const atEnd = index === state.points.length - 1;
  const partsThen = architecture.nodes.filter((n) => state.timeline.nodes.get(n.id)?.[index] ?? true).length;
  const newThen = architecture.nodes.filter((n) => {
    const t = state.timeline.nodes.get(n.id);
    return t && index > 0 && t[index] && !t[index - 1];
  });

  return (
    <div className="bg-card space-y-3 rounded-xl border p-3 sm:p-4" aria-label="Repository history">
      <div className="flex items-center gap-3">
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
        <input
          type="range"
          min={0}
          max={state.points.length - 1}
          step={1}
          value={index}
          onChange={(event) => {
            setPlaying(false);
            setIndex(Number(event.target.value));
          }}
          aria-label="Moment in the repository's history"
          aria-valuetext={`${formatDate(point.date)}: ${point.message}`}
          className="accent-primary h-2 min-w-0 flex-1 cursor-pointer"
        />
        <button
          type="button"
          onClick={close}
          className="text-muted-foreground hover:text-foreground shrink-0 text-xs underline-offset-4 hover:underline"
        >
          Back to today
        </button>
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
        files that were renamed show up from the rename.
      </p>
    </div>
  );
}
