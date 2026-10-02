import type { Metadata } from "next";
import { Sparkles } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { getProjectOr404 } from "@/server/projects";

export const metadata: Metadata = { title: "Learning" };

export default async function ProjectLearningPage({ params }: PageProps<"/projects/[id]/learning">) {
  await getProjectOr404((await params).id);
  return <EmptyState icon={<Sparkles />} title="Coming soon" description="Concepts you work with in this project will be recorded here as you build." />;
}
