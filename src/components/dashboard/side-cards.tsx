import { GraduationCap, Sparkles } from "lucide-react";

import { GitHubIcon } from "@/components/brand";
import { ConnectGitHubButton } from "@/components/project/github-connect";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { formatDate, timeAgo } from "@/lib/format";

export function UsageCard({ used, limit, resetsAt }: { used: number; limit: number | null; resetsAt: Date }) {
  const percent = limit ? (used / limit) * 100 : 0;
  return (
    <Card className="gap-4 py-5">
      <CardHeader className="px-5">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Sparkles className="text-primary size-4" />
          AI usage this month
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 px-5">
        <p className="text-sm">
          <span className="text-2xl font-semibold tabular-nums">{used}</span>
          <span className="text-muted-foreground"> / {limit ?? "unlimited"} AI actions</span>
        </p>
        {limit ? <Progress value={percent} aria-label="AI actions used this month" /> : null}
        <p className="text-muted-foreground text-xs">Resets {formatDate(resetsAt)}</p>
      </CardContent>
    </Card>
  );
}

export function GitHubCard({
  connection,
  configured,
}: {
  connection: { login: string } | null;
  configured: boolean;
}) {
  return (
    <Card className="gap-3 py-5">
      <CardHeader className="px-5">
        <CardTitle className="flex items-center gap-2 text-sm">
          <GitHubIcon />
          GitHub
          <Badge variant="secondary" className="ml-auto font-normal">
            {connection ? `@${connection.login}` : "Not connected"}
          </Badge>
        </CardTitle>
        <CardDescription className="text-xs">
          {connection
            ? "Vilopran reads your repositories to map them and never changes code without your review."
            : "Connect GitHub to map an existing repository. Vilopran never changes code without your review."}
        </CardDescription>
      </CardHeader>
      {connection ? null : (
        <CardContent className="px-5">
          <ConnectGitHubButton next="/projects/new" configured={configured} variant="outline" />
        </CardContent>
      )}
    </Card>
  );
}

export type LearningItem = { id: string; concept: string; created_at: string; projectName: string | null };

export function LearningCard({ items }: { items: LearningItem[] }) {
  return (
    <Card className="gap-3 py-5">
      <CardHeader className="px-5">
        <CardTitle className="flex items-center gap-2 text-sm">
          <GraduationCap className="size-4" />
          Learning activity
        </CardTitle>
      </CardHeader>
      <CardContent className="px-5">
        {items.length === 0 ? (
          <p className="text-muted-foreground text-xs">
            Concepts you work with in your projects, like REST APIs or authentication, will be recorded here as you
            build.
          </p>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.id} className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate">{item.concept}</span>
                <span className="text-muted-foreground shrink-0 text-xs">{timeAgo(item.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
