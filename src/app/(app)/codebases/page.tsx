import type { Metadata } from "next";
import { Telescope } from "lucide-react";

import { addExternalCodebase } from "@/app/(app)/projects/actions";
import { EmptyState } from "@/components/app/empty-state";
import { PageContainer, PageHeader } from "@/components/app/page-header";
import { ProjectCard, type ProjectSummary } from "@/components/dashboard/project-card";
import { AddCodebaseForm } from "@/components/project/add-codebase-form";
import { ConnectGitHubButton } from "@/components/project/github-connect";
import { createClient } from "@/lib/supabase/server";
import { getConnectionInfo } from "@/server/github/connection";
import { isGitHubConfigured } from "@/server/github/oauth";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Other codebases" };

export default async function CodebasesPage() {
  const viewer = await requireViewer();
  const supabase = await createClient();
  const [{ data, error }, connection] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, description, language, framework, github_repo_url, last_analyzed_at, updated_at")
      .eq("is_external", true)
      .order("updated_at", { ascending: false }),
    getConnectionInfo(supabase, viewer.id),
  ]);
  if (error) throw error;
  const codebases: ProjectSummary[] = data;

  return (
    <PageContainer>
      <PageHeader
        title="Other codebases"
        description="Paste a link to any GitHub repository your account can see, public or private, and ArchGit maps it the same way."
      />
      <div className="max-w-2xl">
        {connection ? (
          <AddCodebaseForm action={addExternalCodebase} />
        ) : (
          <ConnectGitHubButton next="/codebases" configured={isGitHubConfigured()} variant="outline" />
        )}
      </div>
      {codebases.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {codebases.map((codebase) => (
            <ProjectCard key={codebase.id} project={codebase} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Telescope />}
          title="No other codebases yet"
          description="Map a repository you want to learn from, like an open-source app or a teammate's project."
        />
      )}
    </PageContainer>
  );
}
