"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import ReactMarkdown from "react-markdown";
import { ExternalLink, FileCode, Loader2, MessageCircle, SendHorizontal, Trash2, X } from "lucide-react";

import { askAboutCodebase, type ChatTarget, prepareCodebaseQuestion } from "@/app/actions/chat";
import { callDirect, DirectAIError } from "@/lib/ai/direct";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatUsd, mapCostUsd } from "@/lib/ai-pricing";
import { BAD_KEY, CLAUDE_KEYS_URL, isUsableKey, readSavedChoice, readSavedKey, writeSavedKey } from "./ai-key";

type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; filesRead: string[]; model: string; tokens: number; costUsd: number | null };

const SUGGESTIONS = ["Where does the app start?", "How does data get saved?", "What should I read first to understand this?"];

/**
 * Ask questions about the codebase on the map. Answers come from the map plus
 * the few files that match each question; the conversation stays in this tab.
 */
export function MapChat({ target, siteAI, fileUrlBase }: { target: ChatTarget; siteAI: boolean; fileUrlBase: string | null }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [key, setKey] = useState("");
  const [needsKey, setNeedsKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [messages, pending]);

  function openChat() {
    const saved = readSavedKey();
    setKey(saved);
    setNeedsKey(!siteAI && !saved);
    setOpen(true);
  }

  /** The server prepares the prompt; this browser sends it to the AI with the visitor's key, which never goes to ArchGit. */
  async function askDirect(
    question: string,
    history: { role: "user" | "assistant"; content: string }[],
    ownKey: string,
  ): Promise<
    | { ok: true; answer: string; filesRead: string[]; model: string; tokens: number; costUsd: number | null }
    | { ok: false; error: string; needsKey?: boolean }
  > {
    const prepared = await prepareCodebaseQuestion({ target, question, history });
    if (!prepared.ok) return prepared;
    try {
      const result = await callDirect(ownKey, readSavedChoice(), {
        system: prepared.system,
        messages: prepared.messages,
        maxTokens: prepared.maxTokens,
        effort: "low",
      });
      if (!result.text.trim()) return { ok: false, error: result.finishReason === "refused" ? "The AI declined to answer that." : "The AI didn't answer. Try again." };
      return {
        ok: true,
        answer: result.text.trim(),
        filesRead: prepared.filesRead,
        model: result.model,
        tokens: result.usage.inputTokens + result.usage.outputTokens,
        costUsd: mapCostUsd(result.model, result.usage),
      };
    } catch (err) {
      return { ok: false, error: err instanceof DirectAIError ? err.message : "Couldn't reach the AI. Try again.", needsKey: true };
    }
  }

  function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed || pending) return;
    const ownKey = key.trim();
    if (needsKey && !isUsableKey(ownKey)) {
      setError(BAD_KEY);
      return;
    }
    if (needsKey) writeSavedKey(ownKey);
    setError(null);
    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((current) => [...current, { role: "user", content: trimmed }]);
    setQuestion("");
    startTransition(async () => {
      const reply = ownKey ? await askDirect(trimmed, history, ownKey) : await askAboutCodebase({ target, question: trimmed, history });
      if (!reply.ok) {
        // Put the question back so it isn't lost.
        setMessages((current) => current.slice(0, -1));
        setQuestion(trimmed);
        setError(reply.error);
        if (reply.needsKey) setNeedsKey(true);
        return;
      }
      setNeedsKey(false);
      setMessages((current) => [...current, { role: "assistant", ...reply, content: reply.answer }]);
    });
  }

  if (!open) {
    return (
      <Button variant="outline" onClick={openChat}>
        <MessageCircle aria-hidden />
        Ask about this codebase
      </Button>
    );
  }

  const spent = messages.reduce((sum, m) => sum + (m.role === "assistant" && m.costUsd ? m.costUsd : 0), 0);

  return (
    <section aria-label="Ask about this codebase" className="bg-card flex max-w-3xl flex-col rounded-lg border">
      <header className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <MessageCircle className="size-4" aria-hidden />
            Ask about this codebase
          </h2>
          <p className="text-muted-foreground text-xs">
            Answers use the map and the files that match your question.
            {spent > 0 ? ` This conversation has cost about ${formatUsd(spent)}.` : ""}
          </p>
        </div>
        <div className="flex gap-1">
          {messages.length ? (
            <Button variant="ghost" size="icon" aria-label="Clear conversation" onClick={() => setMessages([])} disabled={pending}>
              <Trash2 aria-hidden />
            </Button>
          ) : null}
          <Button variant="ghost" size="icon" aria-label="Close" onClick={() => setOpen(false)}>
            <X aria-hidden />
          </Button>
        </div>
      </header>

      <div className="max-h-[28rem] space-y-4 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.length === 0 ? (
          <div className="space-y-2">
            <p className="text-muted-foreground text-sm">Try one of these, or ask your own:</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <Button key={s} variant="secondary" size="sm" onClick={() => ask(s)} disabled={pending}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="flex justify-end">
              <p className="bg-primary text-primary-foreground max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap">{m.content}</p>
            </div>
          ) : (
            <div key={i} className="space-y-2">
              <div className="vp-markdown text-sm leading-relaxed">
                <ReactMarkdown>{m.content}</ReactMarkdown>
              </div>
              {m.filesRead.length ? (
                <div className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
                  <FileCode className="size-3.5" aria-hidden />
                  Read:
                  {m.filesRead.map((file) =>
                    fileUrlBase ? (
                      <a key={file} href={`${fileUrlBase}${file}`} target="_blank" rel="noreferrer" className="bg-muted rounded px-1.5 py-0.5 font-mono hover:underline">
                        {file}
                      </a>
                    ) : (
                      <span key={file} className="bg-muted rounded px-1.5 py-0.5 font-mono">
                        {file}
                      </span>
                    ),
                  )}
                </div>
              ) : null}
              <p className="text-muted-foreground text-xs">
                {m.model}, {m.tokens.toLocaleString("en-US")} tokens{m.costUsd !== null ? `, about ${formatUsd(m.costUsd)}` : ""}
              </p>
            </div>
          ),
        )}
        {pending ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Reading the code…
          </p>
        ) : null}
        <div ref={endRef} />
      </div>

      <form
        className="space-y-2 border-t px-4 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        {needsKey ? (
          <div className="space-y-1">
            <label htmlFor={`${id}-key`} className="text-sm font-medium">
              Your Claude API key
            </label>
            <Input
              id={`${id}-key`}
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="sk-ant-..."
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
            <p className="text-muted-foreground text-xs">
              Questions are billed to your Claude account, usually a fraction of a cent each. Your key goes straight from this browser to Claude; ArchGit never sees it.{" "}
              <a href={CLAUDE_KEYS_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline underline-offset-4">
                Create a key
                <ExternalLink className="size-3" aria-hidden />
              </a>
            </p>
          </div>
        ) : null}
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <div className="flex items-end gap-2">
          <Textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                ask(question);
              }
            }}
            placeholder="Ask how something works, where it lives, or what to read next"
            aria-label="Your question"
            rows={2}
            maxLength={2000}
            className="min-h-0 resize-none"
          />
          <Button type="submit" size="icon" aria-label="Send" disabled={pending || !question.trim()}>
            <SendHorizontal aria-hidden />
          </Button>
        </div>
      </form>
    </section>
  );
}
