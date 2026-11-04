import Link from "next/link";
import { MessagesSquare } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { stackLabel, timeAgo } from "@/lib/format";

export type ProjectSummary = {
  id: string;
  name: string;
  description: string | null;
  language: string | null;
  framework: string | null;
  github_repo_url: string | null;
  last_analyzed_at: string | null;
  updated_at: string;
  conversationCount: number;
};

function subtitle(project: ProjectSummary, analyzed: boolean) {
  const stack = stackLabel(project);
  if (stack) return stack;
  if (!project.github_repo_url) return "No repository connected";
  return analyzed ? "No known framework detected" : "Waiting for analysis";
}

export function ProjectCard({ project }: { project: ProjectSummary }) {
  const analyzed = Boolean(project.last_analyzed_at);
  return (
    <Link
      href={`/projects/${project.id}/architecture`}
      className="focus-visible:ring-ring/50 rounded-xl outline-none focus-visible:ring-[3px]"
    >
      <Card className="hover:border-primary/40 h-full gap-4 py-5 transition-colors">
        <CardHeader className="px-5">
          <CardTitle className="truncate text-base">{project.name}</CardTitle>
          <CardDescription className="truncate">{subtitle(project, analyzed)}</CardDescription>
        </CardHeader>
        <CardContent className="text-muted-foreground flex items-center justify-between gap-2 px-5 text-xs">
          <span className="flex items-center gap-1.5">
            <MessagesSquare className="size-3.5" />
            {project.conversationCount} {project.conversationCount === 1 ? "conversation" : "conversations"}
          </span>
          <span>Last worked {timeAgo(project.updated_at)}</span>
        </CardContent>
        {!analyzed ? (
          <CardContent className="px-5">
            <Badge variant="outline" className="text-muted-foreground font-normal">
              Not analyzed yet
            </Badge>
          </CardContent>
        ) : null}
      </Card>
    </Link>
  );
}
