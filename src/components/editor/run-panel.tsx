"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";

import type { OutputLine } from "@/lib/code-runner/languages";
import { cn } from "@/lib/utils";

type Props = {
  lines: OutputLine[];
  status: string;
  stdin: string;
  showStdin: boolean;
  onStdin(value: string): void;
  onClose(): void;
};

export function RunPanel({ lines, status, stdin, showStdin, onStdin, onClose }: Props) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [lines.length]);

  return (
    <section aria-label="Program output" className="bg-card flex h-48 shrink-0 flex-col border-t">
      <div className="flex h-8 shrink-0 items-center justify-between border-b pr-1 pl-3 text-xs">
        <span className="font-medium">Output</span>
        <span className="text-muted-foreground ml-3 min-w-0 flex-1 truncate" role="status" data-testid="run-status">{status}</span>
        <button type="button" aria-label="Close output" className="text-muted-foreground hover:text-foreground grid size-6 place-items-center" onClick={onClose}>
          <X className="size-3.5" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-auto p-3 font-mono text-xs leading-5" data-testid="run-output">
          {lines.map((line, index) => (
            <div key={index} className={cn("break-words whitespace-pre-wrap", line.kind === "stderr" && "text-destructive", line.kind === "info" && "text-muted-foreground")}>
              {line.text || " "}
            </div>
          ))}
          <div ref={end} />
        </div>
        {showStdin ? (
          <label className="flex w-40 shrink-0 flex-col border-l">
            <span className="text-muted-foreground px-2 pt-1.5 text-xs">Program input</span>
            <textarea
              value={stdin}
              onChange={(event) => onStdin(event.target.value)}
              spellCheck={false}
              className="min-h-0 flex-1 resize-none bg-transparent p-2 font-mono text-xs outline-none"
            />
          </label>
        ) : null}
      </div>
    </section>
  );
}
