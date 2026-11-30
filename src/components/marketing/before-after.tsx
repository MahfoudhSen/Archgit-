"use client";

import { useState } from "react";
import Link from "next/link";
import { File, Folder } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * The same repository two ways: the folders you'd click through on GitHub, and
 * the map ArchGit draws of it. Pointing at a folder lights up the part of the
 * map it belongs to, and the other way round. The repository is the real
 * full-stack-fastapi-template; every part and arrow below matches its code.
 */

type PartId =
  | "screens"
  | "auth-hook"
  | "client"
  | "routes"
  | "deps"
  | "crud"
  | "emails"
  | "security"
  | "models"
  | "postgres"
  | "smtp";

type Row = { name: string; depth: number; folder?: boolean; part?: PartId };

/** What the repository looks like on GitHub, trimmed to fit. */
const TREE: Row[] = [
  { name: ".github", depth: 0, folder: true },
  { name: "backend", depth: 0, folder: true },
  { name: "app", depth: 1, folder: true },
  { name: "alembic", depth: 2, folder: true },
  { name: "api", depth: 2, folder: true },
  { name: "routes", depth: 3, folder: true, part: "routes" },
  { name: "deps.py", depth: 3, part: "deps" },
  { name: "core", depth: 2, folder: true },
  { name: "db.py", depth: 3, part: "postgres" },
  { name: "security.py", depth: 3, part: "security" },
  { name: "email-templates", depth: 2, folder: true, part: "emails" },
  { name: "crud.py", depth: 2, part: "crud" },
  { name: "models.py", depth: 2, part: "models" },
  { name: "utils.py", depth: 2, part: "emails" },
  { name: "frontend", depth: 0, folder: true },
  { name: "src", depth: 1, folder: true },
  { name: "client", depth: 2, folder: true, part: "client" },
  { name: "components", depth: 2, folder: true, part: "screens" },
  { name: "hooks", depth: 2, folder: true, part: "auth-hook" },
  { name: "routes", depth: 2, folder: true, part: "screens" },
  { name: "hooks", depth: 0, folder: true },
  { name: "scripts", depth: 0, folder: true },
  { name: "compose.yml", depth: 0 },
  { name: "pyproject.toml", depth: 0 },
  { name: "uv.lock", depth: 0 },
];

type Box = { id: PartId; x: number; y: number; title: string; path: string; tone: "front" | "back" | "out"; store?: boolean };

const BW = 170;
const BH = 54;
const BOXES: Box[] = [
  { id: "screens", x: 50, y: 66, title: "Screens", path: "src/routes/", tone: "front" },
  { id: "auth-hook", x: 285, y: 66, title: "Auth hook", path: "src/hooks/useAuth.ts", tone: "front" },
  { id: "client", x: 520, y: 66, title: "API client", path: "src/client/", tone: "front" },
  { id: "routes", x: 520, y: 222, title: "API routes", path: "app/api/routes/", tone: "back" },
  { id: "deps", x: 50, y: 222, title: "Dependencies", path: "app/api/deps.py", tone: "back" },
  { id: "crud", x: 285, y: 316, title: "CRUD", path: "app/crud.py", tone: "back" },
  { id: "emails", x: 520, y: 316, title: "Email helpers", path: "app/utils.py", tone: "back" },
  { id: "security", x: 50, y: 316, title: "Security", path: "app/core/security.py", tone: "back" },
  { id: "models", x: 285, y: 410, title: "Data models", path: "app/models.py", tone: "back" },
  { id: "postgres", x: 50, y: 530, title: "PostgreSQL", path: "via app/core/db.py", tone: "out", store: true },
  { id: "smtp", x: 520, y: 530, title: "Email (SMTP)", path: "Outside service", tone: "out" },
];
const box = new Map(BOXES.map((b) => [b.id, b]));

type Arrow = { from: PartId; to: PartId; label: string; route: [number, number][]; sideways?: boolean };

const top = (id: PartId) => [box.get(id)!.x + BW / 2, box.get(id)!.y] as [number, number];
const bottom = (id: PartId) => [box.get(id)!.x + BW / 2, box.get(id)!.y + BH] as [number, number];
const left = (id: PartId) => [box.get(id)!.x, box.get(id)!.y + BH / 2] as [number, number];
const right = (id: PartId) => [box.get(id)!.x + BW, box.get(id)!.y + BH / 2] as [number, number];

const ARROWS: Arrow[] = [
  { from: "screens", to: "auth-hook", label: "signs in", route: [right("screens"), left("auth-hook")] },
  { from: "auth-hook", to: "client", label: "uses", route: [right("auth-hook"), left("client")] },
  { from: "client", to: "routes", label: "calls /api/v1", route: [bottom("client"), top("routes")] },
  { from: "routes", to: "deps", label: "checks users", route: [left("routes"), right("deps")] },
  { from: "routes", to: "crud", label: "saves", route: [bottom("routes"), [605, 296], [370, 296], top("crud")] },
  { from: "routes", to: "emails", label: "sends emails", route: [bottom("routes"), top("emails")] },
  { from: "deps", to: "security", label: "reads tokens", route: [bottom("deps"), top("security")] },
  { from: "crud", to: "security", label: "hashes", route: [left("crud"), right("security")] },
  { from: "crud", to: "models", label: "reads, writes", route: [bottom("crud"), top("models")] },
  { from: "deps", to: "postgres", label: "opens sessions", route: [left("deps"), [20, 249], [20, 557], left("postgres")], sideways: true },
  { from: "models", to: "postgres", label: "stored in", route: [bottom("models"), [370, 500], [135, 500], top("postgres")] },
  { from: "emails", to: "smtp", label: "sends via", route: [bottom("emails"), top("smtp")] },
];

const TONE = {
  front: "var(--layer-frontend)",
  back: "var(--layer-api)",
  out: "var(--layer-external)",
} as const;

function path(route: [number, number][]) {
  return route.map(([x, y], i) => `${i ? "L" : "M"}${x},${y}`).join(" ");
}

function labelPoint(route: [number, number][]): [number, number] {
  // Middle of the longest straight run, where a label has the most room.
  let best = 0;
  let at: [number, number] = route[0]!;
  for (let i = 1; i < route.length; i++) {
    const [x1, y1] = route[i - 1]!;
    const [x2, y2] = route[i]!;
    const length = Math.hypot(x2 - x1, y2 - y1);
    if (length > best) {
      best = length;
      at = [(x1 + x2) / 2, (y1 + y2) / 2];
    }
  }
  return at;
}

export function BeforeAfter() {
  const [active, setActive] = useState<PartId | null>(null);
  const lit = (id: PartId | undefined) => active !== null && id === active;
  const linked = (arrow: Arrow) => active !== null && (arrow.from === active || arrow.to === active);
  const point = (id: PartId | null) => ({
    onMouseEnter: () => setActive(id),
    onMouseLeave: () => setActive(null),
    onFocus: () => setActive(id),
    onBlur: () => setActive(null),
  });

  return (
    <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <figure className="bg-card flex min-w-0 flex-col rounded-xl border">
        <figcaption className="flex items-baseline justify-between gap-3 border-b px-4 py-3">
          <span className="text-sm font-medium">On GitHub</span>
          <span className="text-muted-foreground text-xs">252 files in 49 folders</span>
        </figcaption>
        <ul className="flex-1 py-2 font-mono text-[12.5px] leading-6" aria-label="The repository's folders">
          {TREE.map((row, i) => {
            const Icon = row.folder ? Folder : File;
            return (
              <li key={`${row.name}-${i}`}>
                <button
                  type="button"
                  disabled={!row.part}
                  {...(row.part ? point(row.part) : {})}
                  onClick={() => row.part && setActive((current) => (current === row.part ? null : row.part!))}
                  className={cn(
                    "flex w-full items-center gap-1.5 px-4 text-left transition-colors duration-150",
                    row.part ? "hover:bg-accent/60 cursor-default" : "text-muted-foreground/60",
                    lit(row.part) && "bg-accent text-foreground",
                    active !== null && !lit(row.part) && row.part && "text-muted-foreground",
                  )}
                  style={{ paddingLeft: `${16 + row.depth * 16}px` }}
                >
                  <Icon className={cn("size-3.5 shrink-0", row.folder ? "text-[var(--layer-frontend)]/70" : "opacity-60")} aria-hidden />
                  <span className="truncate">{row.name}</span>
                </button>
              </li>
            );
          })}
          <li className="text-muted-foreground px-4 pt-1 font-sans text-xs">and 243 more files</li>
        </ul>
      </figure>

      <figure className="bg-card flex min-w-0 flex-col rounded-xl border">
        <figcaption className="flex items-baseline justify-between gap-3 border-b px-4 py-3">
          <span className="text-sm font-medium">On ArchGit</span>
          <Link href="/explore/fastapi/full-stack-fastapi-template" className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline">
            Open the full map
          </Link>
        </figcaption>
        <p className="text-muted-foreground px-4 pt-3 text-xs sm:hidden">Swipe sideways to see the whole map.</p>
        <div className="flex-1 overflow-x-auto p-2 sm:p-4">
          <svg
            viewBox="0 0 720 600"
            className="mx-auto block h-auto w-full min-w-[560px] max-w-[720px]"
            role="img"
            aria-label="ArchGit's map of the same repository: a frontend section with screens, an auth hook and an API client, which calls a backend section with API routes, dependencies, CRUD, security, data models and email helpers, using PostgreSQL and an email service."
          >
            <defs>
              <marker id="ba-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill="context-stroke" />
              </marker>
            </defs>

            {/* Sections */}
            {[
              { x: 34, y: 18, w: 672, h: 122, tone: TONE.front, title: "Frontend", folder: "frontend/" },
              { x: 34, y: 174, w: 672, h: 312, tone: TONE.back, title: "Backend", folder: "backend/" },
            ].map((s) => (
              <g key={s.title}>
                <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={16} fill={`color-mix(in oklch, ${s.tone} 5%, transparent)`} stroke={`color-mix(in oklch, ${s.tone} 32%, transparent)`} />
                <circle cx={s.x + 18} cy={s.y + 20} r={4} fill={s.tone} />
                <text x={s.x + 30} y={s.y + 24} fontSize={13} fontWeight={600} fill={s.tone}>
                  {s.title}
                </text>
                <text x={s.x + 30 + s.title.length * 8 + 8} y={s.y + 24} fontSize={11} className="fill-muted-foreground font-mono">
                  {s.folder}
                </text>
              </g>
            ))}

            {/* Arrows */}
            {ARROWS.map((arrow) => {
              const on = linked(arrow);
              const [lx, ly] = labelPoint(arrow.route);
              const width = arrow.label.length * 6 + 14;
              return (
                <g key={`${arrow.from}-${arrow.to}`} style={{ opacity: active !== null && !on ? 0.18 : 1, transition: "opacity 200ms" }}>
                  <path
                    d={path(arrow.route)}
                    fill="none"
                    stroke={on ? "var(--primary)" : "color-mix(in oklch, var(--foreground) 45%, transparent)"}
                    strokeWidth={on ? 2 : 1.3}
                    markerEnd="url(#ba-arrow)"
                    strokeLinejoin="round"
                  />
                  {/* A label along a narrow side corridor runs with the line. */}
                  <g transform={arrow.sideways ? `rotate(-90 ${lx} ${ly})` : undefined}>
                    <rect x={lx - width / 2} y={ly - 9} width={width} height={18} rx={9} fill={on ? "var(--primary)" : "var(--card)"} stroke="var(--border)" />
                    <text x={lx} y={ly + 4} fontSize={10.5} textAnchor="middle" fill={on ? "var(--primary-foreground)" : "var(--muted-foreground)"}>
                      {arrow.label}
                    </text>
                  </g>
                </g>
              );
            })}

            {/* Parts */}
            {BOXES.map((b) => {
              const tone = TONE[b.tone];
              const on = lit(b.id);
              const near = active !== null && ARROWS.some((a) => (a.from === active && a.to === b.id) || (a.to === active && a.from === b.id));
              return (
                <g
                  key={b.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`${b.title}, ${b.path}`}
                  aria-pressed={on}
                  {...point(b.id)}
                  onClick={() => setActive((current) => (current === b.id ? null : b.id))}
                  style={{ opacity: active !== null && !on && !near ? 0.35 : 1, transition: "opacity 200ms", outline: "none" }}
                  className="cursor-default"
                >
                  <rect
                    x={b.x}
                    y={b.y}
                    width={BW}
                    height={BH}
                    rx={b.store ? 14 : 10}
                    fill={`color-mix(in oklch, ${tone} ${b.tone === "out" ? 5 : 11}%, var(--card))`}
                    stroke={on ? "var(--primary)" : `color-mix(in oklch, ${tone} ${b.tone === "out" ? 60 : 45}%, transparent)`}
                    strokeWidth={on ? 2 : 1}
                    strokeDasharray={b.tone === "out" && !b.store ? "5 4" : undefined}
                  />
                  {b.store ? (
                    <ellipse cx={b.x + BW / 2} cy={b.y + 1} rx={BW / 2 - 1} ry={6} fill="none" stroke={`color-mix(in oklch, ${tone} 60%, transparent)`} />
                  ) : null}
                  <text x={b.x + 14} y={b.y + 24} fontSize={13.5} fontWeight={500} className="fill-foreground">
                    {b.title}
                  </text>
                  <text x={b.x + 14} y={b.y + 41} fontSize={10.5} className="fill-muted-foreground font-mono">
                    {b.path}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </figure>
    </div>
  );
}
