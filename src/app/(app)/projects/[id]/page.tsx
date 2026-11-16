import type { Metadata } from "next";
import { needsReconnect, ReconnectGitHubButton } from "@/components/project/github-problem";
import Link from "next/link";
import { ArrowRight, FileCode2, ShieldCheck, TriangleAlert, Workflow } from "lucide-react";

import { connectRepository } from "@/app/(app)/projects/actions";
import { EmptyState } from "@/components/app/empty-state";
import { AnalyzePanel } from "@/components/project/analyze-panel";
import { ConnectGitHubButton, GitHubNotice } from "@/components/project/github-connect";
import { RepoPicker } from "@/components/project/repo-picker";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { parseArchitecture } from "@/lib/architecture/types";
import { timeAgo } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { DetectedFramework, LanguageStat } from "@/server/ingestion/detect";
import { getConnectionInfo } from "@/server/github/connection";
import { isGitHubConfigured } from "@/server/github/oauth";
import { getLatestCompletedSnapshot, getLatestSnapshot, getProjectOr404 } from "@/server/projects";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Project" };

// Analysis runs as a server action from this page (repository download plus AI descriptions).
export const maxDuration = 300;

const CATEGORY_LABELS: Record<string, string> = {
  fullstack: "Full-stack framework",
  frontend: "Frontend",
  backend: "Backend",
  database: "Data",
  auth: "Authentication",
  mobile: "Mobile",
  testing: "Testing",
  styling: "Styling",
};

function LanguageBar({ languages }: { languages: LanguageStat[] }) {
  const top = languages.slice(0, 6);
  return (
    <div className="space-y-2">
      <div className="flex h-2 overflow-hidden rounded-full">
        {top.map((lang, i) => (
          <div
            key={lang.language}
            className="h-full"
            style={{ width: `${Math.max(lang.share * 100, 1)}%`, opacity: 1 - i * 0.14 }}
            title={`${lang.language} ${(lang.share * 100).toFixed(1)}%`}
          >
            <div className="bg-primary h-full w-full" />
          </div>
        ))}
      </div>
      <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {top.map((lang) => (
          <li key={lang.language}>
            <span className="text-foreground">{lang.language}</span> {(lang.share * 100).toFixed(1)}%
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function ProjectOverviewPage({ params, searchParams }: PageProps<"/projects/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const viewer = await requireViewer();
  const project = await getProjectOr404(id);

  if (!project.github_repo_full_name) {
    const supabase = await createClient();
    const connection = await getConnectionInfo(supabase, viewer.id);
    return (
      <div className="space-y-4">
        <GitHubNotice status={query.github} />
        <Card>
          <CardHeader>
            <CardTitle>Connect a repository</CardTitle>
            <CardDescription>
              ArchGit maps your repository into an architecture you can click through and ask questions about.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {connection ? (
              <RepoPicker action={connectRepository} projectId={project.id} submitLabel="Connect and analyze" />
            ) : (
              <ConnectGitHubButton next={`/projects/${project.id}`} configured={isGitHubConfigured()} />
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  const [latest, completed] = await Promise.all([getLatestSnapshot(project.id), getLatestCompletedSnapshot(project.id)]);
  const languages = (completed?.languages ?? []) as unknown as LanguageStat[];
  const frameworks = (completed?.frameworks ?? []) as unknown as DetectedFramework[];
  const dependencyCount = Array.isArray(completed?.dependencies) ? completed.dependencies.length : 0;
  const autoStart = query.analyze === "1" && !completed;
  const architecture = parseArchitecture(project.architecture_state);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="min-w-0 space-y-6">
        {latest?.status === "failed" && latest.id !== completed?.id ? (
          <Alert variant="destructive">
            <TriangleAlert />
            <AlertDescription>
              The last analysis failed: {latest.error}
              {needsReconnect(latest.error) ? (
                <div className="mt-2">
                  <ReconnectGitHubButton next={`/projects/${project.id}`} />
                </div>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}

        {completed ? (
          <Card>
            <CardHeader>
              <CardTitle>Stack</CardTitle>
              <CardDescription>
                Detected from {completed.file_count} files on {completed.branch}
                {completed.commit_sha ? ` at ${completed.commit_sha.slice(0, 7)}` : ""}, analyzed{" "}
                {timeAgo(completed.completed_at ?? completed.created_at)}.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {languages.length ? <LanguageBar languages={languages} /> : null}
              {frameworks.length ? (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {frameworks.map((framework) => (
                    <li key={framework.name} className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
                      <span className="text-sm font-medium">{framework.name}</span>
                      <Badge variant="secondary" className="font-normal">
                        {CATEGORY_LABELS[framework.category] ?? framework.category}
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground text-sm">No known frameworks detected.</p>
              )}
            </CardContent>
          </Card>
        ) : null}

        {architecture ? (
          <Card>
            <CardHeader>
              <CardTitle>Architecture</CardTitle>
              <CardDescription>
                {architecture.nodes.length} components and {architecture.edges.length} connections, mapped{" "}
                {timeAgo(architecture.generatedAt)}.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {project.project_summary ? <p className="text-sm leading-relaxed">{project.project_summary}</p> : null}
              <ul className="flex flex-wrap gap-1.5">
                {architecture.layers.map((layer) => (
                  <li key={layer.id}>
                    <Badge variant="secondary" className="font-normal">
                      {layer.name}: {architecture.nodes.filter((n) => n.layer === layer.id).length}
                    </Badge>
                  </li>
                ))}
              </ul>
              <Button asChild size="sm">
                <Link href={`/projects/${project.id}/architecture`}>
                  Open architecture map
                  <ArrowRight />
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <EmptyState
            icon={<Workflow />}
            title="Architecture map"
            description={
              completed
                ? "Re-analyze the repository to build its interactive architecture map."
                : "Analyze the repository to start building its architecture map."
            }
          />
        )}
      </div>

      <aside className="space-y-4">
        <AnalyzePanel projectId={project.id} autoStart={autoStart} hasAnalysis={Boolean(completed)} />
        {completed ? (
          <Card className="gap-3 py-5">
            <CardContent className="space-y-3 px-5 text-sm">
              <p className="flex items-center gap-2">
                <FileCode2 className="text-muted-foreground size-4" />
                {completed.file_count} files analyzed, {dependencyCount} dependencies
              </p>
              <p className="flex items-center gap-2">
                <ShieldCheck className="text-success size-4" />
                {completed.skipped_secret_count
                  ? `${completed.skipped_secret_count} secret files never read`
                  : "No secret files found"}
              </p>
              {completed.truncated ? (
                <p className="text-muted-foreground text-xs">
                  Large repository: only part of it was analyzed on your plan. Add ignore rules in Settings to focus
                  on what matters.
                </p>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </aside>
    </div>
  );
}
