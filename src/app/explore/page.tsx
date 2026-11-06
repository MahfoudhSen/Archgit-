import { AddCodebaseForm } from "@/components/project/add-codebase-form";
import { RecentCodebases } from "@/components/explore/recent-codebases";
import { openCodebase } from "./actions";

export default function ExplorePage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-10">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">See how any public codebase works</h1>
        <p className="text-muted-foreground text-pretty">Paste a GitHub link to get its architecture map. You don&apos;t need an account.</p>
      </div>
      <AddCodebaseForm action={openCodebase} />
      <RecentCodebases />
    </div>
  );
}
