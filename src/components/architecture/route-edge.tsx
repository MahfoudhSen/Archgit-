"use client";

import { memo } from "react";
import { BaseEdge, type Edge, EdgeLabelRenderer, type EdgeProps } from "@xyflow/react";

import { type Point, routePath } from "@/lib/architecture/layout";
import { cn } from "@/lib/utils";

/**
 * An arrow that follows the route the layout planned for it, bending around
 * boxes instead of cutting through them, with a short label in a pill.
 */

export type RouteData = {
  points: Point[];
  /** Points are a cubic curve rather than a polyline. */
  curve?: boolean;
  label: string;
  /** Where the label sits; null hides it. */
  labelAt: Point | null;
  dashed: boolean;
  active: boolean;
  faded: boolean;
  hidden: boolean;
  /** How many connections this arrow stands for. */
  count: number;
  /** A colour of its own while active, instead of the primary colour. */
  tone?: string;
};
export type RouteFlowEdge = Edge<RouteData, "route">;

/** The point halfway along a route, for labels the layout didn't place. */
export function midpoint(points: Point[]): Point {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i]!.x, p.y - points[i]!.y));
  let half = lengths.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < lengths.length; i++) {
    if (half <= lengths[i]!) {
      const t = lengths[i] ? half / lengths[i]! : 0;
      return { x: points[i]!.x + (points[i + 1]!.x - points[i]!.x) * t, y: points[i]!.y + (points[i + 1]!.y - points[i]!.y) * t };
    }
    half -= lengths[i]!;
  }
  return points[points.length - 1]!;
}

export const RouteEdge = memo(function RouteEdge({ id, data, markerEnd }: EdgeProps<RouteFlowEdge>) {
  if (!data || data.points.length < 2) return null;
  const { points, curve, label, labelAt, dashed, active, faded, hidden, count, tone } = data;
  const stroke = active ? (tone ?? "var(--primary)") : "color-mix(in oklch, var(--foreground) 48%, transparent)";
  return (
    <>
      <BaseEdge
        id={id}
        path={routePath(points, curve)}
        markerEnd={markerEnd}
        style={{
          stroke,
          strokeWidth: active ? 2 : Math.min(1.25 + (count - 1) * 0.15, 2),
          strokeDasharray: dashed ? "5 5" : undefined,
          opacity: hidden ? 0 : faded ? 0.18 : 1,
          transition: "opacity 300ms, stroke 200ms",
        }}
      />
      {labelAt && label && !hidden ? (
        <EdgeLabelRenderer>
          <div
            className={cn(
              "nodrag nopan pointer-events-none absolute rounded-full border px-2 py-[1px] text-[10.5px] leading-4 whitespace-nowrap transition-opacity duration-300",
              active ? "bg-primary text-primary-foreground border-primary" : "bg-card text-muted-foreground",
              faded && "opacity-20",
            )}
            style={{ transform: `translate(-50%, -50%) translate(${labelAt.x}px, ${labelAt.y}px)` }}
          >
            {label}
            {count > 1 ? <span className="opacity-70"> ×{count}</span> : null}
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
});
