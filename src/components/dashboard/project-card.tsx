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
  updated_at: string;
  conversationCount: number;
};

export function ProjectCard({ project }: { project: ProjectSummary }) {
  const stack = stackLabel(project);
  return (
    <Card className="hover:border-primary/40 gap-4 py-5 transition-colors">
      <CardHeader className="px-5">
        <CardTitle className="truncate text-base">{project.name}</CardTitle>
        <CardDescription className="truncate">
          {stack ?? (project.github_repo_url ? "Waiting for analysis" : "No repository connected")}
        </CardDescription>
      </CardHeader>
      <CardContent className="text-muted-foreground flex items-center justify-between gap-2 px-5 text-xs">
        <span className="flex items-center gap-1.5">
          <MessagesSquare className="size-3.5" />
          {project.conversationCount} {project.conversationCount === 1 ? "conversation" : "conversations"}
        </span>
        <span>Last worked {timeAgo(project.updated_at)}</span>
      </CardContent>
      {!project.github_repo_url ? (
        <CardContent className="px-5">
          <Badge variant="outline" className="text-muted-foreground font-normal">
            Not analyzed yet
          </Badge>
        </CardContent>
      ) : null}
    </Card>
  );
}
