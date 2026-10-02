import type { Metadata } from "next";
import { Activity } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { PageContainer, PageHeader } from "@/components/app/page-header";

export const metadata: Metadata = { title: "Activity" };

export default function ActivityPage() {
  return (
    <PageContainer>
      <PageHeader title="Activity" description="Conversations, changes and decisions across your projects." />
      <EmptyState
        icon={<Activity />}
        title="No activity yet"
        description="Once you start asking questions and reviewing changes in a project, the history shows up here."
      />
    </PageContainer>
  );
}
