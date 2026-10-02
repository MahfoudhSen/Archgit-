"use client";

import { TriangleAlert } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-8">
      <EmptyState
        icon={<TriangleAlert />}
        title="Something went wrong loading this page"
        description={error.digest ? `Reference: ${error.digest}` : "Try again in a moment."}
      >
        <Button onClick={reset}>Try again</Button>
      </EmptyState>
    </div>
  );
}
