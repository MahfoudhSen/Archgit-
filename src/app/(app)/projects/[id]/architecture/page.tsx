import type { Metadata } from "next";
import Link from "next/link";
import { GitCommitHorizontal, Sparkles, Workflow } from "lucide-react";

import { DetailedMapPanel } from "@/components/ai/detailed-map-panel";
import { MapChat } from "@/components/ai/map-chat";
import { MapCost } from "@/components/ai/map-cost";
import { siteMapModel } from "@/server/ai";
import { ArchitectureMap } from "@/components/architecture/architecture-map";
import { EmptyState } from "@/components/app/empty-state";
import { AnalyzePanel } from "@/components/project/analyze-panel";
import { Button } from "@/components/ui/button";
import { parseArchitecture } from "@/lib/architecture/types";
import { timeAgo } from "@/lib/format";
import { withRepoFiles } from "@/server/architecture/repo-files";
import { currentUserId } from "@/server/auth";
import { getLatestCompletedSnapshot, getProjectOr404 } from "@/server/projects";

export const metadata: Metadata = { title: "Architecture" };

// Analysis runs as a server action from this page (repository download plus AI descriptions).
export const maxDuration = 300;

export default async function ProjectArchitecturePage({ params }: PageProps<"/projects/[id]/architecture">) {
  const project = await getProjectOr404((await params).id);

  if (!project.github_repo_full_name) {
    return (
      <EmptyState
        icon={<Workflow />}
        title="Connect a repository first"
        description="ArchGit builds the architecture map from your code on GitHub."
      >
        <Button asChild>
          <Link href={`/projects/${project.id}`}>Connect a repository</Link>
        </Button>
      </EmptyState>
    );
  }

  const saved = parseArchitecture(project.architecture_state);
  if (!saved) {
    const completed = await getLatestCompletedSnapshot(project.id);
    return (
      <div className="mx-auto grid max-w-xl gap-4">
        <EmptyState
          icon={<Workflow />}
          title="No architecture map yet"
          description="Analyze the repository to see its pages, APIs, services and database as an interactive map."
        />
        <AnalyzePanel projectId={project.id} autoStart={false} hasAnalysis={Boolean(completed)} />
      </div>
    );
  }

  const repoUrl = project.github_repo_url ?? `https://github.com/${project.github_repo_full_name}`;
  // Maps made before file lists were kept get the full list for the file tree.
  const architecture = await withRepoFiles(saved, { userId: await currentUserId(), repo: project.github_repo_full_name });
  const fileUrlBase = architecture.commitSha ? `${repoUrl}/blob/${architecture.commitSha}/` : null;

  return (
    <div className="space-y-5">
      <div className="max-w-3xl space-y-2">
        {project.project_summary ? <p className="leading-relaxed">{project.project_summary}</p> : null}
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {architecture.commitSha ? (
            <span className="flex items-center gap-1">
              <GitCommitHorizontal className="size-3.5" />
              {architecture.commitSha.slice(0, 7)}
            </span>
          ) : null}
          <span>
            {architecture.nodes.length} components, {architecture.edges.length} connections
          </span>
          <span>Mapped {timeAgo(architecture.generatedAt)}</span>
          {architecture.source === "ai" ? (
            <span className="flex items-center gap-1">
              <Sparkles className="size-3.5" />
              Detailed map planned by AI, checked against your code
            </span>
          ) : architecture.source === "static+ai" ? (
            <span className="flex items-center gap-1">
              <Sparkles className="size-3.5" />
              Descriptions written by AI from your code
            </span>
          ) : (
            <span>Descriptions from code analysis</span>
          )}
          <Link href={`/projects/${project.id}`} className="hover:text-foreground underline underline-offset-4">
            Re-analyze
          </Link>
        </p>
      </div>
      <MapCost architecture={architecture} />
      {siteMapModel() && architecture.source === "ai" ? null : (
        <DetailedMapPanel target={{ kind: "project", projectId: project.id }} isDetailed={architecture.source === "ai"} />
      )}
      <ArchitectureMap
        projectId={project.id}
        architecture={architecture}
        fileUrlBase={fileUrlBase}
        history={{ kind: "project", projectId: project.id }}
      />
      <MapChat target={{ kind: "project", projectId: project.id }} siteAI={Boolean(siteMapModel())} fileUrlBase={fileUrlBase} />
    </div>
  );
}
