"use client";

import { useRef } from "react";

import { gsap, useGSAP } from "./lib/gsap";
import { REDUCED_QUERY } from "./lib/math";
import { Mark } from "./logo";

/** Learning record: the app tile rises and untilts into place as it enters. */
export function Learn() {
  const tile = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(`not all and ${REDUCED_QUERY}`, () => {
      gsap.fromTo(
        tile.current,
        { y: 60, rotate: 9, opacity: 0.3 },
        { y: 0, rotate: 0, opacity: 1, ease: "sine.inOut", scrollTrigger: { trigger: tile.current, start: "top 95%", end: "top 45%", scrub: true } },
      );
    });
    return () => mm.revert();
  });

  return (
    <section className="chapter" id="learn" data-nav-theme="light" data-rail>
      <div className="wrap device-grid">
        <div>
          <p className="eyebrow">Learning record</p>
          <h2 className="claim" style={{ marginTop: "1rem" }}>
            Keep a record of <em>everything you understood</em>, on any device.
          </h2>
          <p className="deck" style={{ marginTop: "1.25rem" }}>
            Every explanation you read and every change you reviewed adds to a timeline of what you built and what you learned along the way.
          </p>
        </div>
        <div ref={tile} className="tile">
          <Mark />
        </div>
      </div>
    </section>
  );
}
