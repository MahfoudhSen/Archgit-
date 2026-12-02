import { clamp, lerp, smoothstep } from "../lib/math";

type Pt = readonly [number, number];

const BASE_NODES: Pt[] = [[.08, .3], [.08, .7], [.27, .22], [.27, .5], [.27, .78], [.47, .35], [.47, .65], [.66, .5], [.85, .32], [.85, .68]];
const BASE_EDGES: Pt[] = [[0, 2], [0, 3], [1, 4], [2, 5], [3, 5], [4, 6], [5, 7], [6, 7], [7, 8], [7, 9]];
const NEW_NODES: Pt[] = [[.47, .12], [.66, .2], [.66, .8], [.92, .5]];
const NEW_EDGES: Pt[] = [[0, 10], [10, 11], [11, 7], [6, 12], [12, 9], [11, 13], [8, 13]];
const ALL = BASE_NODES.concat(NEW_NODES);
const CELL = 7;

/**
 * Before/after architecture map, drawn small to an offscreen canvas and then
 * re-drawn as a block halftone (one sample per 7px cell, 5 levels).
 */
export function createChangeMap(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const off = document.createElement("canvas");
  const octx = off.getContext("2d", { willReadFrequently: true })!;

  return (k: number) => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    off.width = Math.round(w / 3);
    off.height = Math.round(h / 3);
    const W = off.width;
    const H = off.height;
    const P = ([x, y]: Pt): Pt => [x * W, y * H];

    octx.fillStyle = "#fff";
    octx.fillRect(0, 0, W, H);
    // soft shading so the halftone has some tone to work with
    const g = octx.createRadialGradient(W * 0.4, H * 0.5, 0, W * 0.4, H * 0.5, W * 0.6);
    g.addColorStop(0, "rgba(11,16,20,.14)");
    g.addColorStop(1, "rgba(11,16,20,0)");
    octx.fillStyle = g;
    octx.fillRect(0, 0, W, H);

    octx.lineWidth = Math.max(1.4, W / 260);
    octx.strokeStyle = "#555c68";
    for (const [a, b] of BASE_EDGES) {
      const [x1, y1] = P(ALL[a]);
      const [x2, y2] = P(ALL[b]);
      octx.beginPath();
      octx.moveTo(x1, y1);
      octx.lineTo(x1 + (x2 - x1) / 2, y1);
      octx.lineTo(x1 + (x2 - x1) / 2, y2);
      octx.lineTo(x2, y2);
      octx.stroke();
    }
    octx.strokeStyle = "rgb(44,99,255)";
    NEW_EDGES.forEach(([a, b], i) => {
      const t = clamp(k * 1.6 - i * 0.08);
      if (t <= 0) return;
      const [x1, y1] = P(ALL[a]);
      const [x2, y2] = P(ALL[b]);
      octx.beginPath();
      octx.moveTo(x1, y1);
      octx.lineTo(lerp(x1, x2, t), lerp(y1, y2, t));
      octx.stroke();
    });

    const nw = W * 0.075;
    const nh = H * 0.1;
    BASE_NODES.forEach((n, i) => {
      const [x, y] = P(n);
      octx.fillStyle = (i === 5 || i === 7) && k > 0.5 ? "rgb(44,99,255)" : "#1e1e24";
      octx.fillRect(x - nw / 2, y - nh / 2, nw, nh);
    });
    NEW_NODES.forEach((n, i) => {
      const t = smoothstep(k * 1.5 - 0.2 - i * 0.12);
      if (t <= 0) return;
      const [x, y] = P(n);
      octx.fillStyle = "rgb(44,99,255)";
      octx.fillRect(x - (nw * t) / 2, y - (nh * t) / 2, nw * t, nh * t);
    });

    const img = octx.getImageData(0, 0, W, H).data;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    for (let y = CELL / 2; y < h; y += CELL) {
      for (let x = CELL / 2; x < w; x += CELL) {
        const o = (Math.min(H - 1, Math.floor(y / 3)) * W + Math.min(W - 1, Math.floor(x / 3))) * 4;
        const R = img[o];
        const G = img[o + 1];
        const B = img[o + 2];
        const blue = B > R + 60;
        const l = clamp((1 - (0.299 * R + 0.587 * G + 0.114 * B) / 255 - 0.04) / 0.7);
        if (l < 0.03) continue;
        const level = Math.floor(l * 4.999) / 4;
        const half = blue ? Math.max(0.3, lerp(0.06, 0.36, level)) : lerp(0.06, 0.36, level);
        const s = half * CELL * 2;
        ctx.fillStyle = blue ? "#2C63FF" : "#0B1014";
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }
    }
  };
}
