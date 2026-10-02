"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { CTA, NAV_LINKS } from "./content";
import { gsap, useGSAP } from "./lib/gsap";
import { smoothstep } from "./lib/math";
import { Logo } from "./logo";

const BLEND = 160; // px band around the header midline over which section themes mix

/**
 * Fixed nav whose ink follows the section underneath: every section carries
 * data-nav-theme (dark | light | scrub). Each tick the themes overlapping a
 * band around the header's midline are mixed into --nav-ink on the page root.
 */
export function Nav() {
  const header = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);

  useGSAP(() => {
    const el = header.current!;
    const root = el.closest<HTMLElement>(".vl")!;
    const sections = Array.from(root.querySelectorAll<HTMLElement>("[data-nav-theme]"));
    let last = -1;
    const update = () => {
      const mid = el.offsetHeight / 2;
      let ink = 0;
      let weight = 0;
      for (const s of sections) {
        const r = s.getBoundingClientRect();
        const overlap = Math.max(0, Math.min(r.bottom, mid + BLEND / 2) - Math.max(r.top, mid - BLEND / 2));
        if (!overlap) continue;
        const theme = s.dataset.navTheme;
        const v = theme === "light" ? 1 : theme === "dark" ? 0 : Number(s.dataset.veil ?? 0);
        ink += v * overlap;
        weight += overlap;
      }
      const next = Math.round(smoothstep(weight ? ink / weight : 0) * 1000) / 1000;
      if (next !== last) root.style.setProperty("--nav-ink", String((last = next)));
    };
    gsap.ticker.add(update);
    return () => gsap.ticker.remove(update);
  });

  const close = () => setOpen(false);

  return (
    <>
      <header ref={header} className={open ? "nav open" : "nav"}>
        <div className="wrap">
          <Logo />
          <nav className="links" aria-label="Primary">
            {NAV_LINKS.map((l) => (
              <a key={l.href} href={l.href}>
                {l.label}
              </a>
            ))}
            <Link className="btn" href={CTA.href}>
              Start free <span className="arr">→</span>
            </Link>
          </nav>
          <button className="burger" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <i />
            <i />
          </button>
        </div>
      </header>
      <div className="sheet">
        {NAV_LINKS.map((l) => (
          <a key={l.href} href={l.href} onClick={close}>
            {l.label}
          </a>
        ))}
        <Link className="btn" href={CTA.href}>
          Start free <span className="arr">→</span>
        </Link>
      </div>
    </>
  );
}
