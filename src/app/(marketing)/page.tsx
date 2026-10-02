import Link from "next/link";

import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";

/** Static preview of the architecture map: the product's core idea at a glance. */
function ArchitecturePreview() {
  const nodes = [
    { x: 170, y: 20, label: "React Frontend" },
    { x: 170, y: 100, label: "REST API" },
    { x: 60, y: 180, label: "Auth Service" },
    { x: 280, y: 180, label: "User Service" },
    { x: 170, y: 260, label: "PostgreSQL" },
  ];
  const edges = [
    [0, 1],
    [1, 2],
    [1, 3],
    [2, 4],
    [3, 4],
  ] as const;
  const w = 130;
  const h = 40;
  return (
    <svg viewBox="0 0 470 310" className="w-full max-w-lg" role="img" aria-label="Example architecture map">
      {edges.map(([from, to]) => {
        const a = nodes[from]!;
        const b = nodes[to]!;
        return (
          <line
            key={`${from}-${to}`}
            x1={a.x + w / 2}
            y1={a.y + h}
            x2={b.x + w / 2}
            y2={b.y}
            className="stroke-primary/50"
            strokeWidth="1.5"
          />
        );
      })}
      {nodes.map((node, i) => (
        <g key={node.label}>
          <rect
            x={node.x}
            y={node.y}
            width={w}
            height={h}
            rx="8"
            className={i === 3 ? "fill-primary/20 stroke-primary" : "fill-card stroke-border"}
            strokeWidth="1.5"
          />
          <text
            x={node.x + w / 2}
            y={node.y + h / 2}
            dominantBaseline="central"
            textAnchor="middle"
            className="fill-foreground text-[12px] font-medium"
          >
            {node.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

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
        <div className="space-y-6">
          <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            Build with AI. Understand what you built.
          </h1>
          <p className="text-muted-foreground max-w-xl text-lg text-pretty">
            A visual development environment that turns your codebase into an interactive map so you can see how your
            application actually works.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" asChild>
              <Link href="/signup">Start Building Free</Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <a href="#how-it-works">See How It Works</a>
            </Button>
          </div>
        </div>
        <div className="flex justify-center">
          <ArchitecturePreview />
        </div>
      </main>

      <section id="how-it-works" className="mx-auto w-full max-w-6xl px-4 pb-24 sm:px-8">
        <ol className="grid gap-4 sm:grid-cols-3">
          {[
            ["Connect", "Bring a GitHub repository or start a new project."],
            ["See it", "Get an interactive map of your frontend, API, services and database."],
            ["Understand it", "Click any part and ask why it exists, what it depends on and how to change it."],
          ].map(([title, body], i) => (
            <li key={title} className="bg-card rounded-xl border p-5">
              <p className="text-primary font-mono text-xs">0{i + 1}</p>
              <h2 className="mt-2 font-medium">{title}</h2>
              <p className="text-muted-foreground mt-1 text-sm">{body}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
