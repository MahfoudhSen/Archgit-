"use client";

import type { Analysis, Range } from "@/lib/code-analysis/types";

const KIND_LABEL = { class: "class", interface: "interface", type: "type", enum: "enum" } as const;

/** Above 10 is the usual point where a function gets hard to test. */
function ComplexityChip({ value }: { value: number }) {
  const tone = value > 10 ? "bg-destructive/20 text-destructive" : value > 5 ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground";
  return (
    <span title={`${value} independent ${value === 1 ? "path" : "paths"} through this function`} className={`shrink-0 rounded-sm px-1.5 py-px text-xs tabular-nums ${tone}`}>
      {value} {value === 1 ? "path" : "paths"}
    </span>
  );
}

interface Props {
  analysis: Analysis;
  activeFlowId: string;
  onJump(flowOrRange: Range): void;
  onHover(range: Range | null): void;
}

export function Outline({ analysis, activeFlowId, onJump, onHover }: Props) {
  const entries = [
    ...analysis.flows.filter((flow) => flow.id !== "module").map((flow) => ({ type: "flow" as const, flow, start: flow.start })),
    ...analysis.declarations.map((declaration) => ({ type: "declaration" as const, declaration, start: declaration.start })),
  ].sort((a, b) => a.start - b.start);

  if (entries.length === 0) {
    return <p className="p-3 text-muted-foreground">This file has no functions or types yet. Add one and it appears here.</p>;
  }

  const rowClass = "flex min-h-8 w-full items-center gap-2 pr-3 text-left hover:bg-muted";
  return (
    <ul className="h-full overflow-auto py-1" data-testid="outline">
      {entries.map((entry) =>
        entry.type === "flow" ? (
          <li key={entry.flow.id}>
            <button
              style={{ paddingLeft: 2 + entry.flow.depth * 12 }}
              className={`${rowClass} ${entry.flow.id === activeFlowId ? "bg-primary/15" : ""}`}
              onClick={() => onJump(entry.flow)}
              onPointerEnter={() => onHover(entry.flow)}
              onPointerLeave={() => onHover(null)}
            >
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-[var(--layer-frontend)]">{entry.flow.name}</span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">line {entry.flow.line}</span>
              <ComplexityChip value={entry.flow.complexity} />
            </button>
          </li>
        ) : (
          <li key={`d${entry.declaration.start}`}>
            <button
              className={`${rowClass} pl-3.5`}
              onClick={() => onJump(entry.declaration)}
              onPointerEnter={() => onHover(entry.declaration)}
              onPointerLeave={() => onHover(null)}
            >
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-[var(--layer-api)]">{entry.declaration.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{KIND_LABEL[entry.declaration.kind]}, line {entry.declaration.line}</span>
            </button>
          </li>
        ),
      )}
    </ul>
  );
}
