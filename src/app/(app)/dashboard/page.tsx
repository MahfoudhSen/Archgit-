import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck, Plus, Workflow } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { Reveal } from "@/components/motion/reveal";
import { PageContainer, PageHeader } from "@/components/app/page-header";
import { Greeting } from "@/components/dashboard/greeting";
import { ConnectGitHubButton } from "@/components/project/github-connect";
import { ProjectCard, type ProjectSummary } from "@/components/dashboard/project-card";
import { RecentChanges } from "@/components/dashboard/recent-lists";
import { GitHubCard } from "@/components/dashboard/side-cards";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { getConnectionInfo } from "@/server/github/connection";
import { isGitHubConfigured } from "@/server/github/oauth";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Dashboard" };

const NOTICES: Record<string, string> = {
  "project=created": "Project created.",
  "password=updated": "Your password has been updated.",
};

function projectName(relation: { name: string } | { name: string }[] | null): string | null {
  if (!relation) return null;
  return Array.isArray(relation) ? (relation[0]?.name ?? null) : relation.name;
}

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const viewer = await requireViewer();
  const supabase = await createClient();
  const params = await searchParams;
  const notice = Object.entries(NOTICES).find(([key]) => {
    const [param, value] = key.split("=");
    return params[param!] === value;
  })?.[1];

  const [projects, changes, github] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, description, language, framework, github_repo_url, last_analyzed_at, updated_at")
      .eq("is_external", false)
      .order("updated_at", { ascending: false })
      .limit(6),
    supabase
      .from("code_changes")
      .select("id, file_path, change_type, created_at, projects(name)")
      .order("created_at", { ascending: false })
      .limit(5),
    getConnectionInfo(supabase, viewer.id),
  ]);

  for (const result of [projects, changes]) {
    if (result.error) throw result.error;
  }

  const projectList: ProjectSummary[] = projects.data ?? [];
  const changeList = (changes.data ?? []).map(({ projects: p, ...rest }) => ({ ...rest, projectName: projectName(p) }));

  const firstName = (viewer.profile.display_name || viewer.email?.split("@")[0] || "there").split(/\s+/)[0]!;

  return (
    <PageContainer>
      <PageHeader
        title={<Greeting name={firstName} />}
        description="Pick up where you left off."
        actions={
          projectList.length > 0 ? (
            <Button asChild>
              <Link href="/projects/new">
                <Plus />
                New project
              </Link>
            </Button>
          ) : null
        }
      />

      {notice ? (
        <Alert>
          <CircleCheck className="text-success" />
          <AlertDescription className="text-foreground">{notice}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <section className="min-w-0 space-y-6">
          <div className="space-y-3">
            <h2 className="text-muted-foreground text-xs font-medium tracking-wider uppercase">Your projects</h2>
            {projectList.length === 0 ? (
              <EmptyState
                icon={<Workflow />}
                title="Your development environment is empty."
                description="Connect a GitHub project to see your application come to life."
              >
                {github ? (
                  <Button variant="outline" asChild>
                    <Link href="/projects/new">Choose a repository</Link>
                  </Button>
                ) : (
                  <ConnectGitHubButton next="/projects/new" configured={isGitHubConfigured()} variant="outline" />
                )}
                <span className="text-muted-foreground text-sm">or</span>
                <Button asChild>
                  <Link href="/projects/new">
                    <Plus />
                    Create New Project
                  </Link>
                </Button>
              </EmptyState>
            ) : (
              <Reveal className="grid gap-4 sm:grid-cols-2">
                {projectList.map((project) => (
                  <div key={project.id} data-reveal className="grid">
                    <ProjectCard project={project} />
                  </div>
                ))}
              </Reveal>
            )}
          </div>

          {changeList.length > 0 ? <RecentChanges items={changeList} /> : null}
        </section>

        <Reveal as="aside" className="space-y-4" delay={0.1}>
          <div data-reveal>
            <GitHubCard connection={github} configured={isGitHubConfigured()} />
          </div>
        </Reveal>
      </div>
    </PageContainer>
  );
}
