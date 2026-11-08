"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, CircleCheck, Circle, CircleAlert, Loader2, RefreshCw, TriangleAlert } from "lucide-react";

import { analyzeProject } from "@/app/(app)/projects/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import type { AnalysisResult } from "@/lib/analysis";

const STEPS = ["Files discovered", "Framework detected", "Dependencies analyzed", "Architecture mapped"];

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
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const started = useRef(false);

  function run() {
    startTransition(async () => {
      const outcome = await analyzeProject(projectId);
      setResult(outcome);
      // A finished map is the point of analyzing, so show it straight away.
      const architecturePath = `/projects/${projectId}/architecture`;
      if (outcome.ok && outcome.architecture.ok) {
        if (pathname === architecturePath) router.refresh();
        else router.push(architecturePath);
        return;
      }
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
            {result.architecture.ok ? (
              <li data-reveal className="flex items-center gap-2">
                <CircleCheck className="text-success size-4" />
                Architecture mapped: {result.architecture.components} components, {result.architecture.connections}{" "}
                connections
              </li>
            ) : (
              <li data-reveal className="text-muted-foreground flex items-center gap-2">
                <CircleAlert className="text-warning size-4" />
                {result.architecture.error}
              </li>
            )}
          </Reveal>
          {result.architecture.ok && result.architecture.aiNote ? (
            <p className="text-muted-foreground text-xs">{result.architecture.aiNote}</p>
          ) : null}
          {result.architecture.ok ? (
            <Button asChild size="sm">
              <Link href={`/projects/${projectId}/architecture`}>
                View architecture
                <ArrowRight />
              </Link>
            </Button>
          ) : null}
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
