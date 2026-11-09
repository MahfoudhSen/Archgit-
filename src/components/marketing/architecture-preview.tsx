"use client";

import { useEffect, useRef, useState } from "react";

import { gsap, MOTION_OK, useGSAP } from "@/components/motion/gsap";
import { cn } from "@/lib/utils";

type Layer = 0 | 1 | 2 | 3;

const NODES = [
  { id: "home", x: 40, y: 34, label: "Home page", kind: "Page", files: 3, layer: 0, about: "The first screen shoppers see." },
  { id: "checkout", x: 330, y: 34, label: "Checkout page", kind: "Page", files: 4, layer: 0, about: "Where shoppers pay for their order." },
  { id: "auth-api", x: 40, y: 118, label: "Auth API", kind: "API", files: 2, layer: 1, about: "Endpoints for signing in and out." },
  { id: "orders-api", x: 330, y: 118, label: "Orders API", kind: "API", files: 3, layer: 1, about: "Endpoints that create and list orders." },
  { id: "auth", x: 10, y: 202, label: "Auth service", kind: "Service", files: 5, layer: 2, about: "Checks who someone is and what they may do." },
  { id: "orders", x: 185, y: 202, label: "Order service", kind: "Service", files: 6, layer: 2, about: "The rules for building and saving an order." },
  { id: "payments", x: 360, y: 202, label: "Payment service", kind: "Service", files: 3, layer: 2, about: "Charges cards through Stripe." },
  { id: "db", x: 97, y: 286, label: "PostgreSQL", kind: "Database", files: 4, layer: 3, about: "Where users and orders are stored." },
  { id: "stripe", x: 360, y: 286, label: "Stripe", kind: "External service", files: 0, layer: 3, about: "The payment company that moves the money." },
] as const satisfies readonly { id: string; x: number; y: number; label: string; kind: string; files: number; layer: Layer; about: string }[];

type NodeId = (typeof NODES)[number]["id"];

const EDGES: readonly [NodeId, NodeId][] = [
  ["home", "auth-api"],
  ["checkout", "auth-api"],
  ["checkout", "orders-api"],
  ["auth-api", "auth"],
  ["orders-api", "orders"],
  ["orders-api", "payments"],
  ["auth", "db"],
  ["orders", "db"],
  ["payments", "stripe"],
];

const BANDS = [
  { y: 22, label: "FRONTEND", tone: "fill-[var(--layer-frontend)]" },
  { y: 106, label: "API", tone: "fill-[var(--layer-api)]" },
  { y: 190, label: "BACKEND", tone: "fill-[var(--layer-backend)]" },
  { y: 274, label: "DATA AND SERVICES", tone: "fill-[var(--layer-data)]" },
];

const W = 140;
const H = 40;
const byId = new Map(NODES.map((n) => [n.id, n]));
const CYCLE: NodeId[] = ["checkout", "orders-api", "auth", "payments", "home", "orders"];

function edgePath(from: NodeId, to: NodeId): string {
  const a = byId.get(from)!;
  const b = byId.get(to)!;
  const x1 = a.x + W / 2;
  const y1 = a.y + H;
  const x2 = b.x + W / 2;
  const y2 = b.y;
  const mid = (y1 + y2) / 2;
  return `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`;
}

const names = (ids: NodeId[]) => ids.map((id) => byId.get(id)!.label);

function listOf(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/**
 * A small, live example of an ArchGit map on the landing page. It builds
 * itself layer by layer, then walks through a few parts on its own. Pointing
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
        tl.from("[data-band]", { autoAlpha: 0, duration: 0.4, stagger: 0.08 }, 0);
        for (let layer = 0; layer <= 3; layer++) {
          tl.from(`[data-layer="${layer}"]`, { autoAlpha: 0, y: -6, duration: 0.4, stagger: 0.08 }, layer === 0 ? 0.1 : "-=0.1");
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
      <div className="bg-card/60 rounded-xl border p-3 shadow-2xl shadow-black/30 backdrop-blur-sm">
        <svg
          ref={svg}
          viewBox="0 0 510 340"
          className="w-full select-none"
          role="group"
          aria-label="Example architecture map of an online shop. Choose a part to see what it connects to."
          onMouseLeave={() => touched && setActive(null)}
        >
          {BANDS.map((band) => (
            <g key={band.label} data-band>
              <rect x="2" y={band.y} width="506" height={H + 24} rx="8" className="fill-muted/40 stroke-border/60" strokeWidth="1" />
              <text x="10" y={band.y + 10} className={cn("text-[7px] font-semibold tracking-wider opacity-80", band.tone)}>
                {band.label}
              </text>
            </g>
          ))}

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
                <path key={`flow-${from}-${to}`} d={edgePath(from, to)} fill="none" strokeWidth="2.5" className="vp-flow stroke-primary" />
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
                  x={n.x + 12}
                  y={n.y + 15}
                  className={cn("fill-muted-foreground text-[7px] tracking-wider uppercase transition-opacity", dim && "opacity-40")}
                >
                  {n.kind}
                </text>
                <text x={n.x + 12} y={n.y + 29} className={cn("fill-foreground text-[11px] font-medium transition-opacity", dim && "opacity-40")}>
                  {n.label}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="border-t px-1 pt-3 pb-1 text-sm" aria-live="polite">
          {node ? (
            <div className="space-y-0.5">
              <p className="font-medium">
                {node.label} <span className="text-muted-foreground font-normal">· {node.files ? `${node.files} files` : node.kind}</span>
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
