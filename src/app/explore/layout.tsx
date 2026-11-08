import type { Metadata } from "next";
import Link from "next/link";

import { Brand, GitHubIcon } from "@/components/brand";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Explore any GitHub repository",
  description: "Paste a link to a public GitHub repository and get its architecture map. No account needed.",
  alternates: { canonical: "/explore" },
};

/** The whole guest experience: mapping codebases, with no account and no settings. */
export default function ExploreLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-8">
        <Brand href="/explore" />
        <nav className="flex items-center gap-2" aria-label="Guest">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/explore">Other codebases</Link>
          </Button>
          <Button size="sm" asChild>
            <Link href="/login">
              <GitHubIcon />
              Sign in
            </Link>
          </Button>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-[100rem] flex-1 space-y-5 px-4 py-6 sm:px-8">{children}</main>
    </div>
  );
}
