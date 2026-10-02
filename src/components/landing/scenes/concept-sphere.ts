import { clamp, lerp } from "../lib/math";

const IDLE_SPIN = 0.0035; // radians per 60fps frame
const MAX_SPIN = 0.2; // ≈ 720°/s at 60fps

/** Dot-matrix sphere with labelled concept markers; drag to spin with inertia, pauses on hover. */
export function createConceptSphere(host: HTMLElement, canvas: HTMLCanvasElement, concepts: readonly string[], animate: boolean) {
  const ctx = canvas.getContext("2d")!;
  const points: [number, number, number][] = [];
  const n = 1100;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    points.push([Math.cos(golden * i) * r, y, Math.sin(golden * i) * r]);
  }
  const marks = concepts.map((name, i) => ({
    name: name.toUpperCase(),
    p: points[Math.floor(((i + 0.5) / concepts.length) * n * 0.93) + 30],
  }));

  let rotY = 0.4;
  let rotX = -0.25;
  let vel = IDLE_SPIN;
  let hover = false;
  let drag: { x: number; y: number; t: number } | null = null;

  const onEnter = () => (hover = true);
  const onLeave = () => {
    hover = false;
    drag = null;
  };
  const onDown = (e: PointerEvent) => {
    drag = { x: e.clientX, y: e.clientY, t: performance.now() };
    host.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    const now = performance.now();
    const dx = e.clientX - drag.x;
    rotY += dx * 0.006;
    rotX = clamp(rotX + (e.clientY - drag.y) * 0.004, -1, 1);
    vel = clamp(((dx * 0.006) / Math.max(1, now - drag.t)) * 16, -MAX_SPIN, MAX_SPIN);
    drag = { x: e.clientX, y: e.clientY, t: now };
  };
  const onUp = () => (drag = null);
  host.addEventListener("pointerenter", onEnter);
  host.addEventListener("pointerleave", onLeave);
  host.addEventListener("pointerdown", onDown);
  host.addEventListener("pointermove", onMove);
  host.addEventListener("pointerup", onUp);

  function draw() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== w * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const R = Math.min(w, h) * 0.4;
    const cx = w / 2;
    const cy = h / 2;
    ctx.strokeStyle = "rgba(255,255,255,.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.08, 0, Math.PI * 2);
    ctx.stroke();

    const cY = Math.cos(rotY);
    const sY = Math.sin(rotY);
    const cX = Math.cos(rotX);
    const sX = Math.sin(rotX);
    const project = ([px, py, pz]: [number, number, number]) => {
      const x = px * cY - pz * sY;
      const z0 = px * sY + pz * cY;
      return [cx + x * R, cy + (py * cX - z0 * sX) * R, py * sX + z0 * cX] as const;
    };

    ctx.fillStyle = "#D2D6E1";
    for (const p of points) {
      const [x, y, z] = project(p);
      if (z < -0.15) continue;
      const s = 1 + 1.6 * (z + 0.15);
      ctx.globalAlpha = 0.25 + 0.75 * clamp(z + 0.3);
      ctx.fillRect(x - s / 2, y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace';
    for (const m of marks) {
      const [x, y, z] = project(m.p);
      if (z < 0.05) continue;
      ctx.fillStyle = "#2C63FF";
      ctx.fillRect(x - 4, y - 4, 8, 8);
      ctx.fillStyle = `rgba(255,255,255,${(0.35 + 0.65 * z).toFixed(2)})`;
      ctx.fillText(m.name, x + 8, y + 3.5);
    }
  }

  return {
    /** Advance by dt milliseconds and redraw. */
    tick(dt: number) {
      if (!drag) {
        if (hover) vel *= 0.92;
        else if (animate) vel = lerp(vel, IDLE_SPIN, 0.02);
        if (animate || hover) rotY += (vel * dt) / 16;
      }
      draw();
    },
    draw,
    dispose() {
      host.removeEventListener("pointerenter", onEnter);
      host.removeEventListener("pointerleave", onLeave);
      host.removeEventListener("pointerdown", onDown);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerup", onUp);
    },
  };
}
