"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";

// Monaco and the analyzer need the browser, and they are heavy, so they load only on this tab.
export const EditorLoader = dynamic(() => import("./workspace").then((mod) => mod.EditorWorkspace), {
  ssr: false,
  loading: () => <Skeleton className="h-[calc(100svh-13rem)] min-h-[32rem] w-full rounded-xl" />,
});
