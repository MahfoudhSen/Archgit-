"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, ExternalLink, KeyRound, Loader2, Sparkles, X } from "lucide-react";

import { analyzeProject } from "@/app/(app)/projects/actions";
import { formatUsd, TYPICAL_MAP_COST_USD } from "@/lib/ai-pricing";
import { detailGuestMap } from "@/app/explore/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const STORAGE_KEY = "archgit:openai-key";
const KEY_PATTERN = /^sk-[A-Za-z0-9_-]{20,300}$/;
const API_KEYS_URL = "https://platform.openai.com/api-keys";

type Target = { kind: "guest"; repo: string; branch: string | null } | { kind: "project"; projectId: string };

function readSavedKey(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeSavedKey(value: string | null) {
  try {
    if (value) window.localStorage.setItem(STORAGE_KEY, value);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private windows can block storage; the key still works for this map.
  }
}

/**
 * "Bring your own key": a person pastes their OpenAI secret key to get a
 * detailed map billed to their own OpenAI account. The key lives only in this
 * browser (if they choose) and goes to the server for one request at a time.
 */
export function DetailedMapPanel({ target, isDetailed }: { target: Target; isDetailed: boolean }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [saved, setSaved] = useState(false);
  const [remember, setRemember] = useState(true);
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // The saved key is read when the panel opens, so the server and browser render the same page first.
  function openPanel() {
    const stored = readSavedKey();
    if (stored) {
      setKey(stored);
      setSaved(true);
    }
    setOpen(true);
  }

  const trimmed = key.trim();
  const looksValid = KEY_PATTERN.test(trimmed);

  function forget() {
    writeSavedKey(null);
    setKey("");
    setSaved(false);
  }

  function generate(event: React.FormEvent) {
    event.preventDefault();
    if (!looksValid) {
      setError("That doesn't look like an OpenAI secret key. It starts with sk-.");
      return;
    }
    setError(null);
    writeSavedKey(remember ? trimmed : null);
    setSaved(remember);
    startTransition(async () => {
      if (target.kind === "guest") {
        const outcome = await detailGuestMap({ repo: target.repo, branch: target.branch, openaiKey: trimmed });
        if (!outcome.ok) return setError(outcome.error ?? "Couldn't make the detailed map. Try again.");
      } else {
        const outcome = await analyzeProject(target.projectId, { openaiKey: trimmed });
        if (!outcome.ok) return setError(outcome.error);
        if (!outcome.architecture.ok) return setError(outcome.architecture.error);
        if (outcome.architecture.aiNote) {
          setError(outcome.architecture.aiNote);
          router.refresh();
          return;
        }
      }
      setOpen(false);
      router.refresh();
    });
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button variant="outline" size="sm" onClick={openPanel}>
          <Sparkles aria-hidden />
          {isDetailed ? "Make the detailed map again" : "Make a detailed map with AI"}
        </Button>
        <span className="text-muted-foreground text-xs">Uses your own OpenAI key. The map you see now is free and comes from the code.</span>
      </div>
    );
  }

  return (
    <form onSubmit={generate} className="bg-card max-w-2xl space-y-4 rounded-lg border p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 font-semibold">
            <KeyRound className="size-4" aria-hidden />
            OpenAI API key
          </h2>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Use your own key to generate detailed diagrams with your OpenAI account. Create a secret key in your OpenAI project.
            Generations with this key are billed to your OpenAI account, usually around one cent per map.
          </p>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={() => setOpen(false)} disabled={pending}>
          <X aria-hidden />
        </Button>
      </div>

      <a href={API_KEYS_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm underline underline-offset-4">
        Create a key on the OpenAI platform
        <ExternalLink className="size-3.5" aria-hidden />
      </a>

      <div className="space-y-1.5">
        <Label htmlFor={`${id}-key`}>Paste your key</Label>
        <div className="flex gap-2">
          <Input
            id={`${id}-key`}
            type={show ? "text" : "password"}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="sk-..."
            autoComplete="off"
            spellCheck={false}
            disabled={pending}
            aria-invalid={Boolean(trimmed) && !looksValid}
            className="font-mono"
          />
          <Button type="button" variant="outline" size="icon" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide key" : "Show key"}>
            {show ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
          </Button>
        </div>
        <label className="text-muted-foreground flex items-center gap-2 text-sm">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} disabled={pending} className="accent-primary size-4" />
          Remember this key in this browser
        </label>
      </div>

      <p className="text-muted-foreground text-xs leading-relaxed">
        ArchGit sends your key to OpenAI for this map only and never saves it on its servers. Every box and arrow the AI suggests
        is checked against the real code; anything it can&apos;t prove is dropped or shown dashed as &ldquo;implied&rdquo;.
      </p>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending || !trimmed}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
          {pending ? "Making the detailed map…" : "Generate detailed map"}
        </Button>
        {saved && !pending ? (
          <Button type="button" variant="ghost" onClick={forget}>
            Forget saved key
          </Button>
        ) : null}
        {pending ? (
          <span className="text-muted-foreground text-sm">
            This can take up to 2 minutes. A map usually costs about {formatUsd(TYPICAL_MAP_COST_USD)}; you&apos;ll see the exact cost when it&apos;s done.
          </span>
        ) : null}
      </div>
    </form>
  );
}
