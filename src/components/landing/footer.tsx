"use client";

import Link from "next/link";
import { useRef } from "react";

import { CTA, FOOTER_COLUMNS, START_STEPS } from "./content";
import { HalftoneRenderer, TONES, webglAvailable } from "./lib/halftone";
import { gsap, ScrollTrigger, useGSAP } from "./lib/gsap";
import { REDUCED_QUERY } from "./lib/math";
import { Logo } from "./logo";
import { buildLogoMark } from "./scenes/logo-mark";

const TURN_MS = 15000; // one full rotation of the mark

/** Dark close: getting-started steps beside the rotating halftone mark, the blue band, then links. */
export function Footer() {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useGSAP(
    () => {
      const reduced = window.matchMedia(REDUCED_QUERY).matches;
      const mm = gsap.matchMedia();
      mm.add(`not all and ${REDUCED_QUERY}`, () => {
        gsap.utils.toArray<HTMLElement>(".fd li").forEach((li) =>
          gsap.fromTo(li, { opacity: 0.2 }, { opacity: 1, ease: "none", scrollTrigger: { trigger: li, start: "top 85%", end: "top 60%", scrub: true } }),
        );
      });

      if (!webglAvailable()) return () => mm.revert();
      const ht = new HalftoneRenderer(canvas.current!, { fg: TONES.dot, bg: TONES.ink });
      const turn = buildLogoMark(ht);
      let angle = 0;
      turn(angle);
      const tick = (_t: number, dt: number) => turn((angle += (dt / TURN_MS) * Math.PI * 2));
      const onResize = () => turn(angle);
      ScrollTrigger.addEventListener("refresh", onResize);
      ScrollTrigger.create({
        trigger: canvas.current,
        start: "top bottom",
        end: "bottom top",
        onToggle: (s) => {
          if (reduced) return;
          if (s.isActive) gsap.ticker.add(tick);
          else gsap.ticker.remove(tick);
        },
      });
      return () => {
        gsap.ticker.remove(tick);
        ScrollTrigger.removeEventListener("refresh", onResize);
        mm.revert();
        ht.dispose();
      };
    },
    { scope: root },
  );

  return (
    <footer ref={root} className="on-ink" id="start" data-nav-theme="dark">
      <div className="wrap fd">
        <div>
          <p className="eyebrow">Getting started</p>
          <h2 className="claim" style={{ marginTop: "1rem" }}>
            Four steps from repo to understanding.
          </h2>
          <ol>
            {START_STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="num">{i + 1}</span>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                  {"cta" in s && (
                    <Link className="btn" href={CTA.href}>
                      {CTA.label} <span className="arr">→</span>
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="mark">
          <canvas ref={canvas} aria-hidden="true" />
        </div>
      </div>
      <div className="band">
        <div className="wrap">
          <h2>Ship it, and know why it works.</h2>
          <Link className="btn white" href={CTA.href}>
            {CTA.label} <span className="arr">→</span>
          </Link>
        </div>
      </div>
      <div className="wrap">
        <div className="foot-links">
          <Logo style={{ alignSelf: "start", color: "#fff" }} />
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title}>
              <h4>{col.title}</h4>
              <ul>
                {col.links.map(([href, label]) => (
                  <li key={label}>{href.startsWith("/") ? <Link href={href}>{label}</Link> : <a href={href}>{label}</a>}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="legal">
          <span>© 2026 Vilopran</span>
        </div>
      </div>
    </footer>
  );
}
