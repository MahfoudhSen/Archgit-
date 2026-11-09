"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, ExternalLink, KeyRound, Loader2, Sparkles, X } from "lucide-react";

import { finishDetailedMap, prepareDetailedMap } from "@/app/actions/detailed";
import { callDirect, DirectAIError } from "@/lib/ai/direct";
import type { Architecture } from "@/lib/architecture/types";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  BAD_KEY,
  type Choice,
  CLAUDE_KEY,
  CLAUDE_KEYS_URL,
  OPENAI_KEY,
  OPENAI_KEYS_URL,
  readSavedChoice,
  readSavedKey,
  writeSavedChoice,
  writeSavedKey,
} from "./ai-key";

type Target = { kind: "guest"; repo: string; branch: string } | { kind: "project"; projectId: string };

const CHOICES: { value: Choice; label: string; detail: string }[] = [
  { value: "fast", label: "Fast", detail: "Claude Haiku, about 1 cent a map" },
  { value: "accurate", label: "Most accurate", detail: "Claude Sonnet, about 15 to 20 cents a map" },
];

/**
 * "Bring your own key": a person pastes their Claude (or OpenAI) API key to
 * get a detailed map billed to their own account. The key lives only in this
 * browser (if they choose) and goes to the server for one request at a time.
 */
export function DetailedMapPanel({
  target,
  isDetailed,
  onGuestMap,
}: {
  target: Target;
  isDetailed: boolean;
  /** Guests see their detailed map in this tab only; it isn't saved for others. */
  onGuestMap?: (architecture: Architecture, summary: string) => void;
}) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [saved, setSaved] = useState(false);
  const [remember, setRemember] = useState(true);
  const [show, setShow] = useState(false);
  const [choice, setChoice] = useState<Choice>("fast");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [stage, setStage] = useState("");

  // The saved key is read when the panel opens, so the server and browser render the same page first.
  function openPanel() {
    const stored = readSavedKey();
    if (stored) {
      setKey(stored);
      setSaved(true);
    }
    setChoice(readSavedChoice());
    setOpen(true);
  }

  const trimmed = key.trim();
  const isClaude = CLAUDE_KEY.test(trimmed);
  const isOpenAI = !isClaude && OPENAI_KEY.test(trimmed);
  const looksValid = isClaude || isOpenAI;

  function forget() {
    writeSavedKey(null);
    setKey("");
    setSaved(false);
  }

  function generate(event: React.FormEvent) {
    event.preventDefault();
    if (!looksValid) {
      setError(BAD_KEY);
      return;
    }
    setError(null);
    writeSavedKey(remember ? trimmed : null);
    writeSavedChoice(choice);
    setSaved(remember);
    startTransition(async () => {
      setStage("Reading the code…");
      const prepared = await prepareDetailedMap(target);
      if (!prepared.ok) return setError(prepared.error);
      // The key goes from this browser straight to the AI provider, never to ArchGit.
      setStage("Asking the AI… this can take up to 2 minutes.");
      let reply;
      try {
        reply = await callDirect(trimmed, choice, {
          system: prepared.system,
          messages: [{ role: "user", content: prepared.prompt }],
          maxTokens: 16_000,
          effort: "medium",
          jsonSchema: prepared.jsonSchema,
        });
      } catch (err) {
        return setError(err instanceof DirectAIError ? err.message : "Couldn't reach the AI. Try again.");
      }
      if (reply.finishReason !== "complete") {
        return setError(
          reply.finishReason === "refused" ? "The AI declined to map this repository." : "The AI's answer was cut off. Try again, or choose Most accurate.",
        );
      }
      setStage("Checking every box and arrow against the code…");
      const finished = await finishDetailedMap({ ticket: prepared.ticket, text: reply.text, model: reply.model, usage: reply.usage });
      if (!finished.ok) return setError(finished.error);
      setOpen(false);
      if (target.kind === "guest") onGuestMap?.(finished.architecture, finished.summary);
      else router.refresh();
    });
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button variant="outline" size="sm" onClick={openPanel}>
          <Sparkles aria-hidden />
          {isDetailed ? "Make the detailed map again" : "Make a detailed map with AI"}
        </Button>
        <span className="text-muted-foreground text-xs">
          {isDetailed ? "Uses your own Claude key." : "Uses your own Claude key. The map you see now is free and comes from the code."}
        </span>
      </div>
    );
  }

  return (
    <form onSubmit={generate} className="bg-card max-w-2xl space-y-4 rounded-lg border p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 font-semibold">
            <KeyRound className="size-4" aria-hidden />
            Claude API key
          </h2>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Use your own key to generate detailed diagrams with your Claude account. Create an API key in the Claude Console.
            Generations with this key are billed to your Claude account.
          </p>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={() => setOpen(false)} disabled={pending}>
          <X aria-hidden />
        </Button>
      </div>

      <a href={CLAUDE_KEYS_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm underline underline-offset-4">
        Create a key in the Claude Console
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
            placeholder="sk-ant-..."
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
        <p className="text-muted-foreground text-xs">
          Have an OpenAI key instead? Paste it here and ArchGit uses GPT-6 Luna (about 1 cent a map).{" "}
          <a href={OPENAI_KEYS_URL} target="_blank" rel="noreferrer" className="underline underline-offset-4">
            OpenAI keys
          </a>
        </p>
      </div>

      {isOpenAI ? null : (
        <fieldset className="space-y-2" disabled={pending}>
          <legend className="text-sm font-medium">Model</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {CHOICES.map((option) => (
              <label
                key={option.value}
                className="has-[:checked]:border-primary has-[:checked]:bg-primary/5 flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm"
              >
                <input
                  type="radio"
                  name={`${id}-model`}
                  value={option.value}
                  checked={choice === option.value}
                  onChange={() => setChoice(option.value)}
                  className="accent-primary mt-0.5"
                />
                <span>
                  <span className="block font-medium">{option.label}</span>
                  <span className="text-muted-foreground">{option.detail}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <p className="text-muted-foreground text-xs leading-relaxed">
        Your key goes straight from this browser to the AI provider. ArchGit&apos;s server never sees it. Every box and arrow the AI
        suggests is then checked against the real code; anything it can&apos;t prove is dropped or shown dashed as &ldquo;implied&rdquo;.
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
          <span className="text-muted-foreground text-sm">{stage}</span>
        ) : null}
      </div>
    </form>
  );
}
