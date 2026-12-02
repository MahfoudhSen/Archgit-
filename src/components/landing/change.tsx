"use client";

import { useRef } from "react";

import { CHANGE_STATS } from "./content";
import { Tracer } from "./frame";
import { gsap, ScrollTrigger, TRACK, useGSAP } from "./lib/gsap";
import { DESKTOP_QUERY, lerp, PHONE_QUERY, smoothstep } from "./lib/math";
import { createChangeMap } from "./scenes/change-map";

/** Pinned chapter: one prompt applied to an example project; the map and the numbers move together. */
export function Change() {
  const trackRef = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const values = useRef<(HTMLElement | null)[]>([]);

  useGSAP(() => {
    const draw = createChangeMap(canvas.current!);
    let last = -1;
    const apply = (k: number, force = false) => {
      CHANGE_STATS.forEach((s, i) => {
        const el = values.current[i];
        if (el) el.textContent = String(Math.round(lerp(s.from, s.to, k)));
      });
      if (force || Math.abs(k - last) > 0.002) draw((last = k));
    };
    const fromProgress = (p: number) => smoothstep((p - 0.12) / 0.7);

    const mm = gsap.matchMedia();
    mm.add(DESKTOP_QUERY, () => {
      ScrollTrigger.create({
        trigger: trackRef.current,
        ...TRACK,
        onUpdate: (s) => apply(fromProgress(s.progress)),
        onRefresh: (s) => apply(fromProgress(s.progress), true),
      });
    });
    mm.add(PHONE_QUERY, () => {
      const redraw = () => apply(1, true);
      redraw();
      ScrollTrigger.addEventListener("refresh", redraw);
      return () => ScrollTrigger.removeEventListener("refresh", redraw);
    });
    return () => mm.revert();
  });

  return (
    <section className="chapter" id="change" data-nav-theme="light" data-rail>
      <div ref={trackRef} className="track" data-track="change">
        <div className="pin wrap">
          <div className="head">
            <div className="left">
              <p className="eyebrow">Change tracking</p>
              <h2 className="claim">The AI made a change. You saw exactly what moved.</h2>
            </div>
            <p className="deck">Scroll to apply one prompt, &quot;add sign-in&quot;, to a small class project and watch the map and the numbers update.</p>
          </div>
          <div className="change-art">
            <canvas ref={canvas} aria-hidden="true" />
            <div className="flag l">
              <i />
              <p className="eyebrow">Before</p>
            </div>
            <div className="flag r">
              <i />
              <p className="eyebrow">After &quot;add sign-in&quot;</p>
            </div>
          </div>
          <div className="stats">
            {CHANGE_STATS.map((s, i) => (
              <div key={s.label} className="stat">
                <p className="eyebrow">
                  <i />
                  {s.label}
                </p>
                <b
                  ref={(el) => {
                    values.current[i] = el;
                  }}
                >
                  {s.from}
                </b>
              </div>
            ))}
          </div>
          <p className="eyebrow example">Example project. Figures are illustrative.</p>
          <Tracer side="right" />
        </div>
      </div>
    </section>
  );
}
