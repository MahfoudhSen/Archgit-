"use client";

import { useMemo, useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { Analysis, FunctionFlow, Range } from "@/lib/code-analysis/types";
import { AstTree } from "./ast-tree";
import { FlowGraph } from "./flow-graph";
import { Outline } from "./outline";

type View = "flow" | "tree" | "outline";
const VIEWS: { id: View; label: string }[] = [
  { id: "flow", label: "Control flow" },
  { id: "tree", label: "Syntax tree" },
  { id: "outline", label: "Outline" },
];

/** The innermost function around the cursor, or the top-level code. */
export function flowAt(flows: FunctionFlow[], offset: number) {
  let best = flows[0];
  for (const flow of flows) {
    if (offset >= flow.start && offset <= flow.end && flow.end - flow.start <= best.end - best.start) best = flow;
  }
  return best;
}

interface Props {
  analysis: Analysis;
  offset: number;
  onSelect(range: Range): void;
  onJump(offset: number): void;
  onHover(range: Range | null): void;
}

export function VisualPanel({ analysis, offset, onSelect, onJump, onHover }: Props) {
  const [view, setView] = useState<View>("flow");
  const flow = useMemo(() => flowAt(analysis.flows, offset), [analysis, offset]);
  const unreachable = flow.blocks.filter((block) => block.kind === "unreachable").length;

  return (
    <section className="flex h-full min-h-0 flex-col bg-background" aria-label="Code visualizer">
      <div role="tablist" aria-label="Visualizer views" className="flex h-10 shrink-0 items-stretch bg-card">
        {VIEWS.map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={view === item.id}
            onClick={() => setView(item.id)}
            className={`border-r border-border px-3.5 ${view === item.id ? "bg-background text-foreground shadow-[inset_0_2px_0_var(--primary)]" : "text-muted-foreground hover:text-foreground"}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {analysis.problems.length > 0 && (
        <button
          className="flex shrink-0 items-center gap-2 border-b border-border bg-destructive/10 px-3 py-1.5 text-left text-destructive hover:bg-destructive/20"
          data-testid="syntax-problem"
          onClick={() => onSelect(analysis.problems[0])}
        >
          <TriangleAlert size={14} className="shrink-0" />
          <span className="truncate">Line {analysis.problems[0].line}: {analysis.problems[0].message}</span>
          {analysis.problems.length > 1 && <span className="ml-auto shrink-0">{analysis.problems.length} errors</span>}
        </button>
      )}

      {view === "flow" && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-9 shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-3 py-1">
            <label className="flex min-w-0 items-center gap-2">
              <span className="text-muted-foreground">Showing</span>
              <select
                value={flow.id}
                onChange={(e) => {
                  const next = analysis.flows.find((f) => f.id === e.target.value);
                  if (next) onJump(next.id === "module" ? 0 : next.start);
                }}
                className="max-w-52 rounded-sm border border-border bg-card px-1.5 py-0.5 font-mono text-xs"
              >
                {analysis.flows.map((f) => (
                  <option key={f.id} value={f.id}>{"  ".repeat(f.depth)}{f.name}</option>
                ))}
              </select>
            </label>
            <span className="tabular-nums text-muted-foreground" data-testid="complexity">
              {flow.complexity} {flow.complexity === 1 ? "path" : "paths"}
            </span>
            {unreachable > 0 && (
              <span className="text-destructive" data-testid="unreachable">
                {unreachable} unreachable {unreachable === 1 ? "block" : "blocks"}
              </span>
            )}
          </div>
          <div className="min-h-0 flex-1">
            <FlowGraph flow={flow} flowKey={`${analysis.path}:${flow.name}`} offset={offset} onSelect={onSelect} onHover={onHover} />
          </div>
        </div>
      )}
      {view === "tree" && (
        <div className="min-h-0 flex-1">
          <AstTree root={analysis.ast} offset={offset} onSelect={onSelect} onHover={onHover} />
        </div>
      )}
      {view === "outline" && (
        <div className="min-h-0 flex-1">
          <Outline analysis={analysis} activeFlowId={flow.id} onJump={(range) => onJump(range.start)} onHover={onHover} />
        </div>
      )}
    </section>
  );
}
