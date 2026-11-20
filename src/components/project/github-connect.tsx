import { CircleCheck, TriangleAlert } from "lucide-react";

import { GitHubIcon } from "@/components/brand";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * Connecting GitHub is the same GitHub sign-in used to log in, so it's one
 * approval with one GitHub app, never a second one.
 */
export function ConnectGitHubButton({
  next,
  variant = "default",
}: {
  next: string;
  /** Kept for older callers; sign-in is always available. */
  configured?: boolean;
  variant?: "default" | "outline";
}) {
  return (
    <Button variant={variant} asChild>
      {/* A plain link: this starts a full-page GitHub sign-in. */}
      <a href={`/auth/reconnect?next=${encodeURIComponent(next)}`}>
        <GitHubIcon />
        Connect GitHub
      </a>
    </Button>
  );
}

const NOTICES: Record<string, { tone: "ok" | "error"; text: string }> = {
  connected: { tone: "ok", text: "GitHub connected. Choose a repository to analyze." },
  denied: { tone: "error", text: "GitHub access was not granted. You can try again anytime." },
  error: { tone: "error", text: "Couldn't connect GitHub. Try again." },
  not_configured: {
    tone: "error",
    text: "GitHub connection isn't configured on this server yet (missing GitHub OAuth settings).",
  },
};

export function GitHubNotice({ status }: { status: string | string[] | undefined }) {
  const notice = typeof status === "string" ? NOTICES[status] : undefined;
  if (!notice) return null;
  return (
    <Alert variant={notice.tone === "error" ? "destructive" : "default"}>
      {notice.tone === "error" ? <TriangleAlert /> : <CircleCheck className="text-success" />}
      <AlertDescription className={notice.tone === "ok" ? "text-foreground" : undefined}>{notice.text}</AlertDescription>
    </Alert>
  );
}
