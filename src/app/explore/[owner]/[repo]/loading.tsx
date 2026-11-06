import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="space-y-4" role="status" aria-label="Mapping this codebase">
      <p className="text-muted-foreground text-sm">Reading the code and drawing the map. Larger repositories can take a minute.</p>
      <Skeleton className="h-[min(72vh,760px)] min-h-[480px] w-full rounded-xl" />
    </div>
  );
}
