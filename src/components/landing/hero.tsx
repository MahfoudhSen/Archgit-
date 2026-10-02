"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { CTA } from "./content";
import { HalftoneRenderer, TONES, webglAvailable } from "./lib/halftone";
import { ScrollTrigger, TRACK, useGSAP } from "./lib/gsap";
import { PHONE_QUERY, smoothstep } from "./lib/math";
import { Mark } from "./logo";
import { buildCodeCity } from "./scenes/code-city";
import { scrollToTarget, useLenis } from "./smooth-scroll";

const SNAP_FROM = 0.75; // past this, finish the fly-through for the reader

/**
 * 450vh track with a sticky stage. Scroll progress drives the camera through
 * the code city, then a white veil rises while the copy fades, handing off to
 * the first white chapter. Curves match the reference's video scrub.
 */
export function Hero() {
  const track = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const lenis = useLenis();

  useEffect(() => {
    let cancelled = false;
    const done = () => !cancelled && setReady(true);
    const fallback = window.setTimeout(done, 2500);
    document.fonts?.ready.then(() => window.setTimeout(done, 250));
    return () => {
      cancelled = true;
      window.clearTimeout(fallback);
    };
  }, []);

  useGSAP(() => {
    const section = track.current!;
    const st = stage.current!;
    const phone = window.matchMedia(PHONE_QUERY);
    let ht: HalftoneRenderer | null = null;
    let fly: ((t: number, phone: boolean) => void) | null = null;
    if (webglAvailable()) {
      ht = new HalftoneRenderer(canvas.current!, { fg: TONES.dot, bg: TONES.ink });
      fly = buildCodeCity(ht);
    }

    let lastFrame = -1;
    const apply = (p: number) => {
      const t = smoothstep(p);
      const frame = smoothstep(t / 0.7467);
      const veil = smoothstep((t - 0.6533) / 0.1022);
      const copy = 1 - smoothstep((t - 0.5222) / 0.1311);
      st.style.setProperty("--veil", veil.toFixed(4));
      st.style.setProperty("--copy", copy.toFixed(4));
      section.dataset.veil = veil.toFixed(4);
      if (fly && Math.abs(frame - lastFrame) > 1e-4) {
        lastFrame = frame;
        fly(frame, phone.matches);
      }
    };

    const trigger = ScrollTrigger.create({
      trigger: section,
      ...TRACK,
      onUpdate: (self) => apply(self.progress),
      onRefresh: (self) => {
        lastFrame = -1;
        apply(self.progress);
      },
    });
    apply(trigger.progress);

    // Snap assist: once most of the fly-through is done, carry the reader to the hand-off.
    const onScrollEnd = () => {
      const l = lenis.current;
      if (l && trigger.progress > SNAP_FROM && trigger.progress < 0.985) scrollToTarget(l, trigger.end + 2);
    };
    ScrollTrigger.addEventListener("scrollEnd", onScrollEnd);

    return () => {
      ScrollTrigger.removeEventListener("scrollEnd", onScrollEnd);
      ht?.dispose();
    };
  });

  return (
    <section ref={track} className="hero" id="hero" data-nav-theme="scrub" aria-label="Introduction">
      <div ref={stage} className="stage">
        <canvas ref={canvas} aria-hidden="true" />
        <div className="vignette" />
        <div className="veil" />
        <div className="hero-copy">
          <div className="wrap hero-mid">
            <h1>
              Build with AI.
              <br />
              Understand what you built.
            </h1>
          </div>
          <div className="wrap hero-foot">
            <div>
              <p>Vilopran turns your codebase into a live map of how your app works, so every file the AI writes comes with a reason you can read.</p>
              <Link className="btn" href={CTA.href}>
                {CTA.label} <span className="arr">→</span>
              </Link>
            </div>
            <div className="caption">
              <p className="eyebrow">Your repo, one block per file</p>
            </div>
          </div>
        </div>
        <div className={ready ? "loader done" : "loader"}>
          <Mark />
        </div>
      </div>
    </section>
  );
}
