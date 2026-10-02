import type { Metadata } from "next";
import { Sparkles } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { getProjectOr404 } from "@/server/projects";

export const metadata: Metadata = { title: "Changes" };

export default async function ProjectChangesPage({ params }: PageProps<"/projects/[id]/changes">) {
  await getProjectOr404((await params).id);
  return <EmptyState icon={<Sparkles />} title="Coming soon" description="Changes you review and apply will appear here with their diffs and reasons." />;
}
