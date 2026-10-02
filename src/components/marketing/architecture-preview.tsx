"use client";

import { useRef } from "react";

import { gsap, MOTION_OK, useGSAP } from "@/components/motion/gsap";

const NODES = [
  { x: 170, y: 20, label: "React Frontend", layer: 0 },
  { x: 170, y: 100, label: "REST API", layer: 1 },
  { x: 60, y: 180, label: "Auth Service", layer: 2 },
  { x: 280, y: 180, label: "User Service", layer: 2 },
  { x: 170, y: 260, label: "PostgreSQL", layer: 3 },
];
const EDGES = [
  [0, 1],
  [1, 2],
  [1, 3],
  [2, 4],
  [3, 4],
] as const;
const W = 130;
const H = 40;
const SELECTED = 3;

/**
 * Example architecture map on the landing page. It assembles itself layer by
 * layer, the way Vilopran builds a map from a repository, then highlights the
 * component a student would click.
 */
export function ArchitecturePreview() {
  const svg = useRef<SVGSVGElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const tl = gsap.timeline({ defaults: { ease: "power2.out" }, delay: 0.2 });
        for (let layer = 0; layer <= 3; layer++) {
          tl.from(
            `[data-layer="${layer}"]`,
            { autoAlpha: 0, y: -6, duration: 0.4, stagger: 0.08, transformOrigin: "50% 50%" },
            layer === 0 ? 0 : "-=0.1",
          );
          if (layer < 3) {
            tl.fromTo(
              `[data-edge-from-layer="${layer}"]`,
              { strokeDashoffset: 1 },
              { strokeDashoffset: 0, duration: 0.35, ease: "power1.inOut" },
              "-=0.15",
            );
          }
        }
        tl.fromTo(
          "[data-selected-ring]",
          { autoAlpha: 0, scale: 0.96 },
          { autoAlpha: 1, scale: 1, duration: 0.4, transformOrigin: "50% 50%" },
          "+=0.15",
        );
      });
      return () => mm.revert();
    },
    { scope: svg },
  );

  return (
    <svg ref={svg} viewBox="0 0 470 310" className="w-full max-w-lg" role="img" aria-label="Example architecture map">
      {EDGES.map(([from, to]) => {
        const a = NODES[from]!;
        const b = NODES[to]!;
        return (
          <line
            key={`${from}-${to}`}
            data-edge-from-layer={a.layer}
            x1={a.x + W / 2}
            y1={a.y + H}
            x2={b.x + W / 2}
            y2={b.y}
            pathLength={1}
            strokeDasharray="1"
            className="stroke-primary/50"
            strokeWidth="1.5"
          />
        );
      })}
      {NODES.map((node, i) => (
        <g key={node.label} data-layer={node.layer}>
          <rect
            x={node.x}
            y={node.y}
            width={W}
            height={H}
            rx="8"
            className="fill-card stroke-border"
            strokeWidth="1.5"
          />
          {i === SELECTED ? (
            <rect
              data-selected-ring
              x={node.x}
              y={node.y}
              width={W}
              height={H}
              rx="8"
              className="fill-primary/20 stroke-primary"
              strokeWidth="1.5"
            />
          ) : null}
          <text
            x={node.x + W / 2}
            y={node.y + H / 2}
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
