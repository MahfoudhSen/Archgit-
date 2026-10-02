import type { Metadata } from "next";
import { Sparkles } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { getProjectOr404 } from "@/server/projects";

export const metadata: Metadata = { title: "Conversations" };

export default async function ProjectConversationsPage({ params }: PageProps<"/projects/[id]/conversations">) {
  await getProjectOr404((await params).id);
  return <EmptyState icon={<Sparkles />} title="Coming soon" description="Conversations about this project will appear here, saved across devices." />;
}
