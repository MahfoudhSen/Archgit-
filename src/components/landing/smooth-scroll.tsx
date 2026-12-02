"use client";

import Lenis from "lenis";
import { createContext, useContext, useEffect, useRef, type RefObject } from "react";

import { gsap, ScrollTrigger } from "./lib/gsap";
import { REDUCED_QUERY } from "./lib/math";

const LenisContext = createContext<RefObject<Lenis | null>>({ current: null });

/** Ref to the page's Lenis instance; `.current` is null when smooth scrolling is off (reduced motion). */
export const useLenis = () => useContext(LenisContext);

/** Scroll to an element or a page offset, smoothly when Lenis is running. */
export function scrollToTarget(lenis: Lenis | null, target: HTMLElement | number) {
  if (lenis) lenis.scrollTo(target);
  else if (typeof target === "number") window.scrollTo({ top: target });
  else target.scrollIntoView();
}

/**
 * Lenis smooth scrolling, driven by GSAP's ticker so ScrollTrigger always reads
 * the same scroll position Lenis just rendered (one loop, no lag, no jitter).
 * Also routes in-page #anchor links through it.
 */
export function SmoothScroll({ children, className }: { children: React.ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const lenis = useRef<Lenis | null>(null);

  useEffect(() => {
    if (window.matchMedia(REDUCED_QUERY).matches) return;
    const instance = new Lenis({ lerp: 0.075, smoothWheel: true, syncTouch: true, autoRaf: false });
    instance.on("scroll", ScrollTrigger.update);
    const raf = (time: number) => instance.raf(time * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);
    lenis.current = instance;
    return () => {
      gsap.ticker.remove(raf);
      instance.destroy();
      lenis.current = null;
    };
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
      if (!a) return;
      const id = a.getAttribute("href")!;
      const target = id === "#top" ? 0 : el.querySelector<HTMLElement>(id);
      if (target === null) return;
      e.preventDefault();
      scrollToTarget(lenis.current, target);
    };
    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
  }, []);

  return (
    <LenisContext.Provider value={lenis}>
      <div ref={root} className={className}>
        {children}
      </div>
    </LenisContext.Provider>
  );
}
