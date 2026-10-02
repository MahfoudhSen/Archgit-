"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CircleCheck, Circle, Loader2, RefreshCw, TriangleAlert } from "lucide-react";

import { analyzeProject } from "@/app/(app)/projects/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import type { IngestionResult } from "@/server/ingestion/ingest";

const STEPS = ["Files discovered", "Framework detected", "Dependencies analyzed"];

/** Runs repository ingestion and shows the "Analyzing your project..." flow (spec 52). */
export function AnalyzePanel({
  projectId,
  autoStart,
  hasAnalysis,
}: {
  projectId: string;
  autoStart: boolean;
  hasAnalysis: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<IngestionResult | null>(null);
  const started = useRef(false);

  function run() {
    startTransition(async () => {
      const outcome = await analyzeProject(projectId);
      setResult(outcome);
      router.replace(pathname, { scroll: false });
      router.refresh();
    });
  }

  useEffect(() => {
    if (autoStart && !started.current) {
      started.current = true;
      run();
    }
    // run is stable enough for a one-shot auto start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  if (pending) {
    return (
      <div className="bg-card space-y-3 rounded-xl border p-5" aria-live="polite">
        <p className="flex items-center gap-2 font-medium">
          <Loader2 className="text-primary size-4 animate-spin" />
          Analyzing your project...
        </p>
        <ul className="text-muted-foreground space-y-1.5 text-sm">
          {STEPS.map((step) => (
            <li key={step} className="flex items-center gap-2">
              <Circle className="size-3.5" />
              {step}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {result?.ok ? (
        <div className="bg-card space-y-3 rounded-xl border p-5" aria-live="polite">
          <p className="font-medium">Your project is ready.</p>
          <Reveal as="ul" className="space-y-1.5 text-sm" stagger={0.12}>
            <li data-reveal className="flex items-center gap-2">
              <CircleCheck className="text-success size-4" />
              {result.fileCount} files discovered
              {result.skippedSecretCount ? `, ${result.skippedSecretCount} secret files skipped` : ""}
            </li>
            <li data-reveal className="flex items-center gap-2">
              <CircleCheck className="text-success size-4" />
              {result.stack ? `Framework detected: ${result.stack}` : "No known framework detected"}
            </li>
            <li data-reveal className="flex items-center gap-2">
              <CircleCheck className="text-success size-4" />
              {result.dependencyCount} dependencies analyzed
            </li>
          </Reveal>
        </div>
      ) : result && !result.ok ? (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertDescription>{result.error}</AlertDescription>
        </Alert>
      ) : null}
      <Button onClick={run} variant={hasAnalysis ? "outline" : "default"}>
        <RefreshCw />
        {hasAnalysis ? "Re-analyze" : "Analyze repository"}
      </Button>
    </div>
  );
}
