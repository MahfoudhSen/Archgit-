import Link from "next/link";
import { Compass } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 items-center px-4 py-16 sm:px-8">
      <EmptyState
        className="w-full"
        icon={<Compass />}
        title="Page not found"
        description="This page doesn't exist, or it belongs to someone else."
      >
        <Button asChild>
          <Link href="/dashboard">Go to dashboard</Link>
        </Button>
      </EmptyState>
    </div>
  );
}
