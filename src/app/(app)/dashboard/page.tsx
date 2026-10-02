import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck, Plus, Workflow } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { Reveal } from "@/components/motion/reveal";
import { PageContainer, PageHeader } from "@/components/app/page-header";
import { Greeting } from "@/components/dashboard/greeting";
import { ConnectGitHubButton } from "@/components/project/github-connect";
import { ProjectCard, type ProjectSummary } from "@/components/dashboard/project-card";
import { RecentChanges, RecentConversations } from "@/components/dashboard/recent-lists";
import { GitHubCard, LearningCard, UsageCard } from "@/components/dashboard/side-cards";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { getConnectionInfo } from "@/server/github/connection";
import { isGitHubConfigured } from "@/server/github/oauth";
import { getMonthlyUsage } from "@/server/usage";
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

  const [projects, conversations, changes, learning, usage, github] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, description, language, framework, github_repo_url, last_analyzed_at, updated_at, conversations(count)")
      .order("updated_at", { ascending: false })
      .limit(6),
    supabase
      .from("conversations")
      .select("id, title, updated_at, projects(name)")
      .order("updated_at", { ascending: false })
      .limit(5),
    supabase
      .from("code_changes")
      .select("id, file_path, change_type, created_at, projects(name)")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("learning_events")
      .select("id, concept, created_at, projects(name)")
      .order("created_at", { ascending: false })
      .limit(5),
    getMonthlyUsage(supabase, viewer.id, viewer.profile.plan),
    getConnectionInfo(supabase, viewer.id),
  ]);

  for (const result of [projects, conversations, changes, learning]) {
    if (result.error) throw result.error;
  }

  const projectList: ProjectSummary[] = (projects.data ?? []).map(({ conversations: counts, ...project }) => ({
    ...project,
    conversationCount: counts?.[0]?.count ?? 0,
  }));
  const conversationList = (conversations.data ?? []).map(({ projects: p, ...rest }) => ({
    ...rest,
    projectName: projectName(p),
  }));
  const changeList = (changes.data ?? []).map(({ projects: p, ...rest }) => ({ ...rest, projectName: projectName(p) }));
  const learningList = (learning.data ?? []).map(({ projects: p, ...rest }) => ({
    ...rest,
    projectName: projectName(p),
  }));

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

          {conversationList.length > 0 || changeList.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2">
              {conversationList.length > 0 ? <RecentConversations items={conversationList} /> : null}
              {changeList.length > 0 ? <RecentChanges items={changeList} /> : null}
            </div>
          ) : null}
        </section>

        <Reveal as="aside" className="space-y-4" delay={0.1}>
          <div data-reveal>
            <UsageCard used={usage.used} limit={usage.limit} resetsAt={usage.resetsAt} />
          </div>
          <div data-reveal>
            <GitHubCard connection={github} configured={isGitHubConfigured()} />
          </div>
          <div data-reveal>
            <LearningCard items={learningList} />
          </div>
        </Reveal>
      </div>
    </PageContainer>
  );
}
