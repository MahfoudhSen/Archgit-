"use client";

import { useRef, useState } from "react";

import { HOW_STEPS } from "./content";
import { Tracer } from "./frame";
import { HalftoneRenderer, TONES, webglAvailable } from "./lib/halftone";
import { gsap, ScrollTrigger, TRACK, useGSAP } from "./lib/gsap";
import { DESKTOP_QUERY, PHONE_QUERY } from "./lib/math";
import { buildLayerStack } from "./scenes/layer-stack";
import { scrollToTarget, useLenis } from "./smooth-scroll";

const COUNT = HOW_STEPS.length;

/**
 * Pinned ~360vh chapter. On desktop the active step is floor(4 · progress)
 * and the scene animates continuously with progress; clicking a step scrolls
 * to its middle. On phones the track collapses and steps act as tabs.
 */
export function HowItWorks() {
  const trackRef = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const draw = useRef<((step: number) => void) | null>(null);
  const [active, setActive] = useState(0);
  const lenis = useLenis();

  useGSAP(() => {
    let ht: HalftoneRenderer | null = null;
    if (webglAvailable()) {
      ht = new HalftoneRenderer(canvas.current!, { fg: TONES.ink, bg: TONES.white, invert: true });
      draw.current = buildLayerStack(ht);
    }
    const mm = gsap.matchMedia();
    mm.add(DESKTOP_QUERY, () => {
      let last = -1;
      const apply = (p: number) => {
        const step = p * COUNT;
        setActive(Math.min(COUNT - 1, Math.floor(step)));
        if (Math.abs(step - last) > 1e-4) draw.current?.((last = step));
      };
      const st = ScrollTrigger.create({
        trigger: trackRef.current,
        ...TRACK,
        onUpdate: (self) => apply(self.progress),
        onRefresh: (self) => {
          last = -1;
          apply(self.progress);
        },
      });
      apply(st.progress);
    });
    mm.add(PHONE_QUERY, () => {
      setActive(COUNT - 1);
      draw.current?.(COUNT - 0.1);
    });
    return () => {
      mm.revert();
      draw.current = null;
      ht?.dispose();
    };
  });

  const select = (i: number) => {
    const el = trackRef.current!;
    if (window.matchMedia(PHONE_QUERY).matches) {
      setActive(i);
      draw.current?.(i + 0.9);
      return;
    }
    const top = el.getBoundingClientRect().top + window.scrollY;
    scrollToTarget(lenis.current, top + ((el.offsetHeight - window.innerHeight) * (i + 0.5)) / COUNT);
  };

  return (
    <section className="chapter" id="how" data-nav-theme="light" data-rail>
      <div ref={trackRef} className="track" data-track="how">
        <div className="pin wrap">
          <div className="head">
            <div className="left">
              <p className="eyebrow">How it works</p>
              <h2 className="claim">We map your project, then we explain it.</h2>
            </div>
            <p className="deck">
              Connect a repository or start fresh. Vilopran reads every file, lays out the frontend, API, services and database, and answers questions about the code you actually have.
            </p>
          </div>
          <div className="how-grid">
            <ol className="steps">
              {HOW_STEPS.map((s, i) => (
                <li
                  key={s.title}
                  className={i === active ? "step on" : "step"}
                  tabIndex={0}
                  aria-current={i === active ? "step" : undefined}
                  onClick={() => select(i)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      select(i);
                    }
                  }}
                >
                  <span className="sq" />
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </li>
              ))}
            </ol>
            <div className="scene">
              <canvas ref={canvas} aria-hidden="true" />
              <div className="tag">
                <i />
                <p className="eyebrow">{HOW_STEPS[active].tag}</p>
              </div>
            </div>
          </div>
          <Tracer side="left" />
        </div>
      </div>
    </section>
  );
}
