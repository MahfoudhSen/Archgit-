/** What the "Analyzing your project..." screen gets back (spec 52). Safe to send to the browser. */
export type AnalysisResult =
  | {
      ok: true;
      fileCount: number;
      skippedSecretCount: number;
      stack: string | null;
      dependencyCount: number;
      truncated: boolean;
      /** Components and connections on the map, or the reason mapping failed. */
      architecture: { ok: true; components: number; connections: number; aiNote: string | null } | { ok: false; error: string };
    }
  | { ok: false; error: string };
