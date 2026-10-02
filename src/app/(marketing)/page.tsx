import Link from "next/link";

import { Brand } from "@/components/brand";
import { ArchitecturePreview } from "@/components/marketing/architecture-preview";
import { Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";

export default function LandingPage() {
  return (
    <div className="bg-blueprint flex min-h-svh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-8">
        <Brand />
        <nav className="flex items-center gap-2">
          <Button variant="ghost" asChild>
            <Link href="/login">Sign in</Link>
          </Button>
          <Button asChild>
            <Link href="/signup">Start Building Free</Link>
          </Button>
        </nav>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-4 py-16 sm:px-8 lg:grid-cols-2">
        <Reveal className="space-y-6" stagger={0.1}>
          <h1 data-reveal className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            Build with AI. Understand what you built.
          </h1>
          <p data-reveal className="text-muted-foreground max-w-xl text-lg text-pretty">
            A visual development environment that turns your codebase into an interactive map so you can see how your
            application actually works.
          </p>
          <div data-reveal className="flex flex-wrap gap-3">
            <Button size="lg" asChild>
              <Link href="/signup">Start Building Free</Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <a href="#how-it-works">See How It Works</a>
            </Button>
          </div>
        </Reveal>
        <div className="flex justify-center">
          <ArchitecturePreview />
        </div>
      </main>

      <section id="how-it-works" className="mx-auto w-full max-w-6xl px-4 pb-24 sm:px-8">
        <Reveal as="ul" className="grid gap-4 sm:grid-cols-3" delay={0.6}>
          {[
            ["Connect", "Bring a GitHub repository or start a new project."],
            ["See it", "Get an interactive map of your frontend, API, services and database."],
            ["Understand it", "Click any part and ask why it exists, what it depends on and how to change it."],
          ].map(([title, body], i) => (
            <li key={title} data-reveal className="bg-card rounded-xl border p-5">
              <p className="text-primary font-mono text-xs">0{i + 1}</p>
              <h2 className="mt-2 font-medium">{title}</h2>
              <p className="text-muted-foreground mt-1 text-sm">{body}</p>
            </li>
          ))}
        </Reveal>
      </section>
    </div>
  );
}
