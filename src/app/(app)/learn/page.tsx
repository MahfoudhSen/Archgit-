import type { Metadata } from "next";
import { GraduationCap } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { PageContainer, PageHeader } from "@/components/app/page-header";

export const metadata: Metadata = { title: "Learn" };

export default function LearnPage() {
  return (
    <PageContainer>
      <PageHeader title="Your development journey" description="Concepts you've worked with, backed by real project activity." />
      <EmptyState
        icon={<GraduationCap />}
        title="Nothing recorded yet"
        description="As you build, Vilopran records the concepts you actually work with, like REST APIs, SQL or authentication, and which projects you used them in. No scores, just evidence."
      />
    </PageContainer>
  );
}
