import type { Metadata } from "next";
import { Sparkles } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { getProjectOr404 } from "@/server/projects";

export const metadata: Metadata = { title: "Architecture" };

export default async function ProjectArchitecturePage({ params }: PageProps<"/projects/[id]/architecture">) {
  await getProjectOr404((await params).id);
  return <EmptyState icon={<Sparkles />} title="Coming soon" description="The interactive architecture map is coming soon. You'll be able to zoom, pan and click any component to see what it does." />;
}
