import type { Metadata } from "next";
import Link from "next/link";

import { Brand } from "@/components/brand";
import { ArchitecturePreview } from "@/components/marketing/architecture-preview";
import { BeforeAfter } from "@/components/marketing/before-after";
import { HeroVideo } from "@/components/marketing/hero-video";
import { SiteFooter } from "@/components/marketing/site-footer";
import { TryIt } from "@/components/marketing/try-it";
import { Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = { alternates: { canonical: "/" } };

// Tells Google the site's name, so results show "ArchGit" instead of the address.
const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", name: SITE_NAME, alternateName: ["Arch Git", "archgit.com"], url: SITE_URL },
    { "@type": "Organization", name: SITE_NAME, url: SITE_URL, logo: `${SITE_URL}/logo-512.png` },
    {
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      url: SITE_URL,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Web",
      description: SITE_DESCRIPTION,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
  ],
};

export default function LandingPage() {
  return (
    <div className="bg-blueprint flex min-h-svh flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} />
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-8">
        <Brand />
        <nav className="flex items-center gap-2">
          <Button variant="ghost" asChild className="hidden sm:inline-flex">
            <Link href="/explore">Explore as a guest</Link>
          </Button>
          <Button asChild>
            <Link href="/login">Sign in with GitHub</Link>
          </Button>
        </nav>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-4 py-16 sm:px-8 lg:grid-cols-2">
        <Reveal className="space-y-6" stagger={0.1}>
          <h1 data-reveal className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            See how any codebase works.
          </h1>
          <p data-reveal className="text-muted-foreground max-w-xl text-lg text-pretty">
            ArchGit turns a GitHub repository into an interactive map, so you can see how the parts of an application
            connect.
          </p>
          <div data-reveal className="flex flex-wrap gap-3">
            <Button size="lg" asChild>
              <Link href="/login">Sign in with GitHub</Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href="/explore">Try it without an account</Link>
            </Button>
          </div>
        </Reveal>
        <div className="flex min-w-0 justify-center">
          <ArchitecturePreview />
        </div>
      </main>

      <section aria-labelledby="real-map" className="mx-auto w-full max-w-6xl space-y-8 px-4 pb-24 sm:px-8">
        <div className="mx-auto max-w-2xl space-y-3 text-center">
          <h2 id="real-map" className="text-3xl font-semibold tracking-tight text-balance">
            Here it is on a real app.
          </h2>
          <p className="text-muted-foreground text-pretty">
            Point at any part to light up what it connects to, open it to see its files, and write notes as you learn that
            go straight to your GitHub repository.
          </p>
        </div>
        <HeroVideo />
      </section>

      <section aria-labelledby="before-after" className="mx-auto w-full max-w-6xl space-y-8 px-4 pb-24 sm:px-8">
        <div className="mx-auto max-w-2xl space-y-3 text-center">
          <h2 id="before-after" className="text-3xl font-semibold tracking-tight text-balance">
            Same code, two ways to read it.
          </h2>
          <p className="text-muted-foreground text-pretty">
            This is full-stack-fastapi-template. On GitHub it&apos;s 252 files in 49 folders. ArchGit reads the same code
            and draws the parts that matter and how they connect. Point at a folder to find it on the map.
          </p>
        </div>
        <BeforeAfter />
      </section>

      <section aria-labelledby="try-it" className="mx-auto w-full max-w-6xl px-4 pb-24 sm:px-8">
        <TryIt />
      </section>

      <section id="how-it-works" className="mx-auto w-full max-w-6xl px-4 pb-24 sm:px-8">
        <Reveal as="ul" className="grid gap-4 sm:grid-cols-3" delay={0.6}>
          {[
            ["Connect", "Sign in with GitHub, or paste a link to any public repository."],
            ["See it", "Get an interactive map of your frontend, API, services and database."],
            ["Understand it", "Click any part to see its files and what it connects to, then keep notes as you learn."],
          ].map(([title, body]) => (
            <li key={title} data-reveal className="bg-card rounded-xl border p-5">
              <h2 className="font-medium">{title}</h2>
              <p className="text-muted-foreground mt-1 text-sm">{body}</p>
            </li>
          ))}
        </Reveal>
      </section>
      <SiteFooter />
    </div>
  );
}
