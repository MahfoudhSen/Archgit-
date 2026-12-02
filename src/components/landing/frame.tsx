"use client";

import { useRef } from "react";

import { gsap, ScrollTrigger, TRACK, useGSAP } from "./lib/gsap";
import { DESKTOP_QUERY, REDUCED_QUERY } from "./lib/math";

/**
 * The continuous 1px blueprint frame: both rails of every [data-rail] section
 * plus a top rule, drawn as one SVG over the page. Rebuilt on every
 * ScrollTrigger refresh, which covers resizes and late layout changes.
 */
export function FrameRails() {
  const svg = useRef<SVGSVGElement>(null);
  const path = useRef<SVGPathElement>(null);

  useGSAP(() => {
    const el = svg.current!;
    const page = el.parentElement!;
    const build = () => {
      const pr = page.getBoundingClientRect();
      const W = pr.width;
      const H = page.offsetHeight;
      el.setAttribute("viewBox", `0 0 ${W} ${H}`);
      el.setAttribute("width", String(W));
      el.setAttribute("height", String(H));
      const wrap = page.querySelector<HTMLElement>("[data-rail] .wrap");
      if (!wrap) return;
      const cs = getComputedStyle(wrap);
      const wr = wrap.getBoundingClientRect();
      const L = wr.left - pr.left + parseFloat(cs.paddingLeft) - 0.5;
      const R = wr.right - pr.left - parseFloat(cs.paddingRight) + 0.5;
      const d = Array.from(page.querySelectorAll<HTMLElement>("[data-rail]"))
        .map((s) => {
          const r = s.getBoundingClientRect();
          const a = r.top - pr.top;
          const b = r.bottom - pr.top;
          return `M${L} ${a} V${b} M${R} ${a} V${b} M${L} ${a} H${R}`;
        })
        .join(" ");
      path.current!.setAttribute("d", d);
    };
    build();
    ScrollTrigger.addEventListener("refresh", build);
    return () => ScrollTrigger.removeEventListener("refresh", build);
  });

  return (
    <svg ref={svg} className="rails" aria-hidden="true">
      <path ref={path} d="" />
    </svg>
  );
}

/**
 * A square that runs down one rail of a pinned chapter as you scroll through
 * it, with a line tracing the distance covered. The stage is sticky, so the
 * rail holds still on screen and the square visibly travels. `scrub` adds a
 * short catch-up so it glides rather than steps.
 */
export function Tracer({ side }: { side: "left" | "right" }) {
  const box = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const el = box.current!;
    const pin = el.parentElement!;
    const track = el.closest<HTMLElement>("[data-track]")!;
    const mm = gsap.matchMedia();
    mm.add({ desktop: DESKTOP_QUERY, reduced: REDUCED_QUERY }, (ctx) => {
      if (!ctx.conditions?.desktop) return;
      gsap
        .timeline({
          defaults: { ease: "none" },
          scrollTrigger: { trigger: track, ...TRACK, scrub: ctx.conditions.reduced ? true : 0.6, invalidateOnRefresh: true },
        })
        .fromTo(el.firstElementChild, { scaleY: 0 }, { scaleY: 1 }, 0)
        .fromTo(el.lastElementChild, { y: 0 }, { y: () => pin.clientHeight }, 0);
    });
    return () => mm.revert();
  });

  return (
    <div ref={box} className={side === "right" ? "tracer r" : "tracer"} aria-hidden="true">
      <i />
      <b />
    </div>
  );
}
