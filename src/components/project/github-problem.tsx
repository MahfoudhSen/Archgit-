import { GitHubIcon } from "@/components/brand";
import { Button } from "@/components/ui/button";

/** Errors that a fresh GitHub sign-in fixes. */
export function needsReconnect(message: string | null | undefined): boolean {
  return Boolean(message && /reconnect github|connect github first/i.test(message));
}

export function ReconnectGitHubButton({ next, size = "sm" }: { next: string; size?: "sm" | "default" }) {
  return (
    <Button size={size} variant="outline" asChild>
      {/* A plain link: this starts a full-page GitHub sign-in. */}
      <a href={`/auth/reconnect?next=${encodeURIComponent(next)}`}>
        <GitHubIcon />
        Reconnect GitHub
      </a>
    </Button>
  );
}

/** An error message, with a Reconnect GitHub button when signing in again would fix it. */
export function GitHubProblem({ message, next, className }: { message: string; next: string; className?: string }) {
  return (
    <div className={className}>
      <p className="text-destructive text-sm">{message}</p>
      {needsReconnect(message) ? (
        <div className="mt-2">
          <ReconnectGitHubButton next={next} />
        </div>
      ) : null}
    </div>
  );
}
