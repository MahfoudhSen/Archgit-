import { GitBranch } from "lucide-react";

import { GitHubIcon } from "@/components/brand";
import { ProjectFrame } from "@/components/project/project-frame";
import { ProjectTabs } from "@/components/project/project-tabs";
import { getProjectOr404 } from "@/server/projects";

export default async function ProjectLayout({ children, params }: LayoutProps<"/projects/[id]">) {
  const { id } = await params;
  const project = await getProjectOr404(id);

  return (
    <ProjectFrame>
      <div className="space-y-4">
        <div className="space-y-1">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{project.name}</h1>
          {project.github_repo_full_name ? (
            <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <a
                href={project.github_repo_url ?? `https://github.com/${project.github_repo_full_name}`}
                target="_blank"
                rel="noreferrer"
                className="hover:text-foreground flex items-center gap-1.5"
              >
                <GitHubIcon className="size-3.5" />
                {project.github_repo_full_name}
              </a>
              {project.default_branch ? (
                <span className="flex items-center gap-1.5">
                  <GitBranch className="size-3.5" />
                  {project.default_branch}
                </span>
              ) : null}
            </p>
          ) : project.description ? (
            <p className="text-muted-foreground text-sm">{project.description}</p>
          ) : null}
        </div>
        <ProjectTabs projectId={project.id} />
      </div>
      {children}
    </ProjectFrame>
  );
}
