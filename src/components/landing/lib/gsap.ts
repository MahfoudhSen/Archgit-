"use client";

import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export { gsap, ScrollTrigger, useGSAP };

/**
 * Progress of a tall track whose stage is `position: sticky`: 0 when the
 * track's top reaches the viewport top, 1 when its bottom reaches the bottom.
 * Pinning stays in CSS (like the reference site); ScrollTrigger only measures.
 */
export const TRACK = { start: "top top", end: "bottom bottom" } as const;
