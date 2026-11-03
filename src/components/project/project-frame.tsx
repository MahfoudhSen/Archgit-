"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Project pages read best at a fixed width, but the editor needs the whole window. */
export function ProjectFrame({ children }: { children: ReactNode }) {
  const wide = usePathname().endsWith("/editor");
  return <div className={cn("mx-auto w-full space-y-6 px-4 py-8 sm:px-8", !wide && "max-w-6xl")}>{children}</div>;
}
