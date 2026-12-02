"use client";

import { useRef } from "react";

import { CONCEPTS } from "./content";
import { Tracer } from "./frame";
import { gsap, ScrollTrigger, TRACK, useGSAP } from "./lib/gsap";
import { DESKTOP_QUERY, PHONE_QUERY, REDUCED_QUERY, smoothstep } from "./lib/math";
import { createConceptSphere } from "./scenes/concept-sphere";

/** Dark pinned chapter: a scroll-driven count-up beside a draggable sphere of concepts. */
export function Scale() {
  const trackRef = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLParagraphElement>(null);
  const sphereHost = useRef<HTMLDivElement>(null);
  const sphereCanvas = useRef<HTMLCanvasElement>(null);

  useGSAP(() => {
    const setCount = (p: number) => (count.current!.textContent = `${Math.round(100 * smoothstep(p / 0.6))}%`);
    const mm = gsap.matchMedia();
    mm.add(DESKTOP_QUERY, () => {
      ScrollTrigger.create({ trigger: trackRef.current, ...TRACK, onUpdate: (s) => setCount(s.progress), onRefresh: (s) => setCount(s.progress) });
    });
    mm.add(PHONE_QUERY, () => setCount(1));

    // The sphere only ticks while its section is on screen.
    const sphere = createConceptSphere(sphereHost.current!, sphereCanvas.current!, CONCEPTS, !window.matchMedia(REDUCED_QUERY).matches);
    sphere.draw();
    const tick = (_t: number, dt: number) => sphere.tick(dt);
    ScrollTrigger.create({
      trigger: trackRef.current,
      start: "top bottom",
      end: "bottom top",
      onToggle: (s) => (s.isActive ? gsap.ticker.add(tick) : gsap.ticker.remove(tick)),
    });
    return () => {
      gsap.ticker.remove(tick);
      sphere.dispose();
      mm.revert();
    };
  });

  return (
    <section className="chapter on-ink" id="scale" data-nav-theme="dark" data-rail>
      <div ref={trackRef} className="track" data-track="scale">
        <div className="pin wrap">
          <div className="scale-grid">
            <div>
              <p className="eyebrow">Whole-project view</p>
              <p ref={count} className="big">
                0%
              </p>
              <h2 className="claim">of your files placed on one map, each with a plain-language job.</h2>
              <div className="rule" />
              <p className="eyebrow">Drag the sphere: every point is a concept you will meet</p>
            </div>
            <div ref={sphereHost} className="sphere">
              <canvas ref={sphereCanvas} aria-label="Rotating sphere of web development concepts" role="img" />
            </div>
          </div>
          <Tracer side="left" />
        </div>
      </div>
    </section>
  );
}
