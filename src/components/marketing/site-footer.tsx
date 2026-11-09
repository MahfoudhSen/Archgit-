import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="text-muted-foreground mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 border-t px-4 py-8 text-sm sm:px-8">
      <p>© {new Date().getFullYear()} ArchGit</p>
      <nav aria-label="Site" className="flex flex-wrap gap-x-6 gap-y-2">
        <Link href="/explore" className="hover:text-foreground">
          Explore
        </Link>
        <Link href="/privacy" className="hover:text-foreground">
          Privacy
        </Link>
        <Link href="/terms" className="hover:text-foreground">
          Terms
        </Link>
      </nav>
    </footer>
  );
}
