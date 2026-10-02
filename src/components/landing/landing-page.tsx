"use client";

import "./landing.css";

import { Change } from "./change";
import { Features } from "./features";
import { Footer } from "./footer";
import { FrameRails } from "./frame";
import { Hero } from "./hero";
import { HowItWorks } from "./how-it-works";
import { Learn } from "./learn";
import { Nav } from "./nav";
import { Scale } from "./scale";
import { SmoothScroll } from "./smooth-scroll";

/**
 * Marketing landing page: a dark scroll-scrubbed hero, white framed chapters
 * pinned with CSS sticky and measured with ScrollTrigger, and a dark close.
 * Lenis smooths the scroll on GSAP's ticker; everything else is per-section.
 */
export function LandingPage({ fontClassName }: { fontClassName?: string }) {
  return (
    <SmoothScroll className={["vl", fontClassName].filter(Boolean).join(" ")}>
      <Nav />
      <main className="page" id="top">
        <FrameRails />
        <Hero />
        <HowItWorks />
        <Features />
        <Scale />
        <Change />
        <Learn />
        <Footer />
      </main>
    </SmoothScroll>
  );
}
