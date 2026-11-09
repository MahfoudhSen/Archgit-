import Link from "next/link";

import { Brand } from "@/components/brand";
import { SiteFooter } from "@/components/marketing/site-footer";

/** Shared frame for the Privacy and Terms pages. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-4 py-5 sm:px-8">
        <Brand />
        <Link href="/explore" className="text-muted-foreground hover:text-foreground text-sm">
          Explore as a guest
        </Link>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-8">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="text-muted-foreground mt-2 text-sm">Last updated {updated}</p>
        <div className="mt-8 space-y-6 leading-relaxed [&_h2]:mt-10 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:mt-1 [&_p]:text-pretty [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_a]:underline [&_a]:underline-offset-4">
          {children}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

/** How to reach the site owner, if an address is configured. */
export function ContactLine() {
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  if (!email) return null;
  return (
    <p>
      Questions? Email <a href={`mailto:${email}`}>{email}</a>.
    </p>
  );
}
