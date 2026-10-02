export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** Hermite smoothstep on 0..1 (input is clamped). */
export const smoothstep = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Small deterministic PRNG so generated scenes look the same on every load. */
export function seeded(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export const PHONE_QUERY = "(max-width: 860px)";
export const DESKTOP_QUERY = "(min-width: 861px)";
export const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
