"use client";

import { useEffect, useRef, useState } from "react";

import { gsap, MOTION_OK, useGSAP } from "@/components/motion/gsap";
import { cn } from "@/lib/utils";

type Layer = 0 | 1 | 2 | 3;

const NODES = [
  { id: "frontend", x: 170, y: 20, label: "React Frontend", kind: "Frontend", files: 24, layer: 0, about: "The screens people click through." },
  { id: "api", x: 170, y: 100, label: "REST API", kind: "API", files: 8, layer: 1, about: "Takes requests from the screens and passes them on." },
  { id: "auth", x: 60, y: 180, label: "Auth Service", kind: "Service", files: 5, layer: 2, about: "Checks who someone is and what they may do." },
  { id: "users", x: 280, y: 180, label: "User Service", kind: "Service", files: 6, layer: 2, about: "Creates and updates user profiles." },
  { id: "db", x: 170, y: 260, label: "PostgreSQL", kind: "Database", files: 4, layer: 3, about: "Where all the data is stored." },
] as const satisfies readonly { id: string; x: number; y: number; label: string; kind: string; files: number; layer: Layer; about: string }[];

type NodeId = (typeof NODES)[number]["id"];

const EDGES: readonly [NodeId, NodeId][] = [
  ["frontend", "api"],
  ["api", "auth"],
  ["api", "users"],
  ["auth", "db"],
  ["users", "db"],
];

const W = 130;
const H = 40;
const byId = new Map(NODES.map((n) => [n.id, n]));
const CYCLE: NodeId[] = ["users", "api", "auth", "db", "frontend"];

function edgePath(from: NodeId, to: NodeId): string {
  const a = byId.get(from)!;
  const b = byId.get(to)!;
  return `M ${a.x + W / 2} ${a.y + H} L ${b.x + W / 2} ${b.y}`;
}

const names = (ids: NodeId[]) => ids.map((id) => byId.get(id)!.label);

function listOf(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/**
 * Example architecture map on the landing page. It assembles itself layer by
 * layer, the way ArchGit builds a map from a repository, then walks through a
 * few parts on its own. Pointing
 * at, tapping or tabbing to a part lights up what it connects to, with data
 * flowing along the arrows, the way the real map works.
 */
export function ArchitecturePreview() {
  const svg = useRef<SVGSVGElement>(null);
  const [active, setActive] = useState<NodeId | null>(null);
  const [touched, setTouched] = useState(false);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const tl = gsap.timeline({ defaults: { ease: "power2.out" }, delay: 0.2 });
        for (let layer = 0; layer <= 3; layer++) {
          tl.from(`[data-layer="${layer}"]`, { autoAlpha: 0, y: -6, duration: 0.4, stagger: 0.08 }, layer === 0 ? 0 : "-=0.1");
          if (layer < 3) {
            tl.fromTo(
              `[data-edge-from-layer="${layer}"]`,
              { strokeDashoffset: 1 },
              { strokeDashoffset: 0, duration: 0.35, ease: "power1.inOut" },
              "-=0.15",
            );
          }
        }
      });
      return () => mm.revert();
    },
    { scope: svg },
  );

  // Walk through a few parts until the visitor takes over. Skipped for reduced motion.
  useEffect(() => {
    if (touched) return;
    if (!window.matchMedia(MOTION_OK).matches) return;
    let step = 0;
    let timer: number | undefined;
    const start = window.setTimeout(() => {
      setActive(CYCLE[0]!);
      timer = window.setInterval(() => {
        step = (step + 1) % CYCLE.length;
        setActive(CYCLE[step]!);
      }, 2400);
    }, 2600);
    return () => {
      window.clearTimeout(start);
      if (timer) window.clearInterval(timer);
    };
  }, [touched]);

  function choose(id: NodeId | null) {
    setTouched(true);
    setActive(id);
  }

  const node = active ? byId.get(active)! : null;
  const uses = active ? EDGES.filter(([from]) => from === active).map(([, to]) => to) : [];
  const usedBy = active ? EDGES.filter(([, to]) => to === active).map(([from]) => from) : [];
  const lit = new Set<NodeId>(active ? [active, ...uses, ...usedBy] : []);

  return (
    <div className="w-full max-w-lg">
      <div>
        <svg
          ref={svg}
          viewBox="0 0 470 310"
          className="w-full select-none"
          role="group"
          aria-label="Example architecture map. Choose a part to see what it connects to."
          onMouseLeave={() => touched && setActive(null)}
        >
          {EDGES.map(([from, to]) => {
            const on = active !== null && (from === active || to === active);
            return (
              <path
                key={`${from}-${to}`}
                data-edge-from-layer={byId.get(from)!.layer}
                d={edgePath(from, to)}
                pathLength={1}
                strokeDasharray="1"
                fill="none"
                strokeWidth={on ? 2 : 1.25}
                className={cn(
                  "transition-[stroke,opacity] duration-300",
                  on ? "stroke-primary" : "stroke-primary/40",
                  active && !on && "opacity-25",
                )}
              />
            );
          })}
          {/* Data flowing along the lit arrows. */}
          {active
            ? EDGES.filter(([from, to]) => from === active || to === active).map(([from, to]) => (
                <path key={`flow-${from}-${to}`} d={edgePath(from, to)} fill="none" strokeWidth="2.5" className="vp-flow-dots stroke-primary" />
              ))
            : null}

          {NODES.map((n) => {
            const on = active === n.id;
            const dim = active !== null && !lit.has(n.id);
            return (
              <g
                key={n.id}
                data-layer={n.layer}
                role="button"
                tabIndex={0}
                aria-pressed={on}
                aria-label={`${n.label}, ${n.kind}`}
                className="cursor-pointer outline-none [&:focus-visible>rect:first-child]:stroke-ring"
                onMouseEnter={() => choose(n.id)}
                onFocus={() => choose(n.id)}
                onClick={() => choose(n.id)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") choose(null);
                }}
              >
                <rect
                  x={n.x}
                  y={n.y}
                  width={W}
                  height={H}
                  rx="8"
                  strokeWidth="1.5"
                  className={cn(
                    "transition-[fill,stroke,opacity] duration-300",
                    on ? "fill-primary/20 stroke-primary" : lit.has(n.id) ? "fill-card stroke-primary/70" : "fill-card stroke-border",
                    dim && "opacity-40",
                  )}
                />
                <text
                  x={n.x + W / 2}
                  y={n.y + H / 2}
                  dominantBaseline="central"
                  textAnchor="middle"
                  className={cn("fill-foreground text-[12px] font-medium transition-opacity", dim && "opacity-40")}
                >
                  {n.label}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="min-h-[3.5rem] px-1 pt-2 text-center text-sm" aria-live="polite">
          {node ? (
            <div className="space-y-0.5">
              <p className="font-medium">
                {node.label} <span className="text-muted-foreground font-normal">· {node.kind}, {node.files} files</span>
              </p>
              <p className="text-muted-foreground">
                {node.about}
                {uses.length ? ` Uses ${listOf(names(uses))}.` : ""}
                {usedBy.length ? ` Used by ${listOf(names(usedBy))}.` : ""}
              </p>
            </div>
          ) : (
            <p className="text-muted-foreground">Point at or tap any part to see what it connects to.</p>
          )}
        </div>
      </div>
    </div>
  );
}
