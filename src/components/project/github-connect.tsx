import { CircleCheck, TriangleAlert } from "lucide-react";

import { GitHubIcon } from "@/components/brand";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export function ConnectGitHubButton({
  next,
  configured,
  variant = "default",
}: {
  next: string;
  configured: boolean;
  variant?: "default" | "outline";
}) {
  if (!configured) {
    return (
      <Button variant={variant} disabled title="GitHub sign-in isn't configured on this server yet">
        <GitHubIcon />
        Connect GitHub
      </Button>
    );
  }
  return (
    <Button variant={variant} asChild>
      {/* A plain link: this starts a full-page OAuth redirect. */}
      <a href={`/api/github/connect?next=${encodeURIComponent(next)}`}>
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
