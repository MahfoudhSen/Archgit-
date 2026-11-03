"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const TABS = [
  { slug: "", label: "Overview" },
  { slug: "architecture", label: "Architecture" },
  { slug: "files", label: "Files" },
  { slug: "editor", label: "Editor" },
  { slug: "conversations", label: "Conversations" },
  { slug: "changes", label: "Changes" },
  { slug: "learning", label: "Learning" },
  { slug: "settings", label: "Settings" },
];

export function ProjectTabs({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const base = `/projects/${projectId}`;
  return (
    <nav aria-label="Project" className="-mb-px flex gap-1 overflow-x-auto border-b">
      {TABS.map((tab) => {
        const href = tab.slug ? `${base}/${tab.slug}` : base;
        const active = tab.slug ? pathname.startsWith(href) : pathname === base;
        return (
          <Link
            key={tab.label}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "text-muted-foreground hover:text-foreground shrink-0 border-b-2 border-transparent px-3 py-2 text-sm font-medium transition-colors",
              active && "border-primary text-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
