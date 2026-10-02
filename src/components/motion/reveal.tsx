"use client";

import { useRef } from "react";

import { cn } from "@/lib/utils";
import { gsap, MOTION_OK, useGSAP } from "./gsap";

/**
 * Fades and lifts its `[data-reveal]` descendants into place, staggered.
 * Content is fully visible without JavaScript or with reduced motion; GSAP
 * only animates from an offset state once it runs.
 */
export function Reveal({
  children,
  className,
  stagger = 0.06,
  delay = 0,
  as: Tag = "div",
}: {
  children: React.ReactNode;
  className?: string;
  stagger?: number;
  delay?: number;
  as?: "div" | "section" | "aside" | "ul";
}) {
  const scope = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const targets = gsap.utils.toArray<HTMLElement>("[data-reveal]", scope.current);
        if (!targets.length) return;
        gsap.from(targets, {
          autoAlpha: 0,
          y: 10,
          duration: 0.45,
          ease: "power2.out",
          stagger,
          delay,
          clearProps: "transform,opacity,visibility",
        });
      });
      return () => mm.revert();
    },
    { scope },
  );

  return (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    <Tag ref={scope as any} className={cn(className)}>
      {children}
    </Tag>
  );
}
