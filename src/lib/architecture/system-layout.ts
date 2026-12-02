import type { Box, Point } from "./layout";
import type { SystemArrow, SystemBox, SystemDiagram } from "./system";

/**
 * Places the System view like a whiteboard sketch: five columns, boxes stacked
 * in each, columns centred on each other. Arrows run left to right through the
 * gaps between columns. An arrow that skips a column runs through a free gap
 * between that column's boxes, or over the top of everything, so it never
 * crosses a box. Labels sit in the gaps and are nudged apart so none overlap.
 */

export const COLUMN_WIDTHS = [112, 236, 252, 224, 216];
export const COLUMN_GAP = 150;
const BOX_GAP = 34;
const TOP = 84;
export const COLUMN_TITLES = ["User", "Frontend", "API", "Backend", "Data & outside services"];

export const TEXT = { title: 22, meta: 17, line: 19, summary: 17, pad: 14, rule: 12 };
/** Characters per line of summary text in a box of this width. */
export const summaryChars = (width: number) => Math.floor((width - TEXT.pad * 2) / 7);

export function wrap(text: string, chars: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && (line + " " + word).length > chars) {
      out.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(line);
  return out;
}

export function boxHeight(box: SystemBox, width: number): number {
  if (box.kind === "person") return 118;
  const meta = (box.tech ? 1 : 0) + (box.where ? 1 : 0);
  const lines = box.lines.length;
  const summary = wrap(box.summary, summaryChars(width)).length;
  const cylinder = box.kind === "database" ? 18 : 0;
  const header = box.kind === "web" ? 16 : 6;
  return cylinder + header + TEXT.pad + TEXT.title + meta * TEXT.meta + (lines ? TEXT.rule + lines * TEXT.line : 0) + TEXT.rule + summary * TEXT.summary + TEXT.pad;
}

export type RoutedArrow = SystemArrow & { points: Point[]; labelAt: Point; labelLines: string[] };
export type SystemLayout = { boxes: Map<string, Box>; columns: Box[]; arrows: RoutedArrow[]; width: number; height: number };

const ORDER: Record<SystemBox["kind"], number> = { person: 0, web: 0, api: 0, service: 0, data: 0, database: 1, outside: 2 };

export function layoutSystem(diagram: SystemDiagram): SystemLayout {
  const columnX: number[] = [];
  let x = 0;
  for (const width of COLUMN_WIDTHS) {
    columnX.push(x);
    x += width + COLUMN_GAP;
  }
  const width = x - COLUMN_GAP;

  // How many arrows touch each box, to order boxes so arrows stay short.
  const touches = new Map<string, number>();
  for (const a of diagram.arrows) {
    touches.set(a.from, (touches.get(a.from) ?? 0) + a.count);
    touches.set(a.to, (touches.get(a.to) ?? 0) + a.count);
  }
  const columns = COLUMN_WIDTHS.map((_, i) =>
    diagram.boxes
      .filter((b) => b.column === i)
      .sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || (b.id === "svc:other" ? -1 : a.id === "svc:other" ? 1 : 0) || (touches.get(b.id) ?? 0) - (touches.get(a.id) ?? 0)),
  );
  const heights = columns.map((col, i) => col.reduce((sum, b) => sum + boxHeight(b, COLUMN_WIDTHS[i]!) + BOX_GAP, 0) - BOX_GAP);
  const tallest = Math.max(160, ...heights);

  const boxes = new Map<string, Box>();
  columns.forEach((col, i) => {
    let y = TOP + (tallest - heights[i]!) / 2;
    for (const b of col) {
      const h = boxHeight(b, COLUMN_WIDTHS[i]!);
      boxes.set(b.id, { x: columnX[i]!, y, width: COLUMN_WIDTHS[i]!, height: h });
      y += h + BOX_GAP;
    }
  });

  // Where arrows leave and enter each box, spread out so they don't bunch.
  const outOf = new Map<string, SystemArrow[]>();
  const into = new Map<string, SystemArrow[]>();
  for (const a of diagram.arrows) {
    outOf.set(a.from, [...(outOf.get(a.from) ?? []), a]);
    into.set(a.to, [...(into.get(a.to) ?? []), a]);
  }
  const centre = (id: string) => {
    const b = boxes.get(id)!;
    return b.y + b.height / 2;
  };
  const port = (id: string, list: SystemArrow[], arrow: SystemArrow, other: (a: SystemArrow) => string) => {
    const b = boxes.get(id)!;
    const sorted = [...list].sort((p, q) => centre(other(p)) - centre(other(q)));
    const i = sorted.indexOf(arrow);
    const top = b.y + Math.min(40, b.height * 0.3);
    const bottom = b.y + b.height - Math.min(24, b.height * 0.2);
    return sorted.length === 1 ? Math.min(b.y + b.height / 2, b.y + 90) : top + ((bottom - top) * (i + 0.5)) / sorted.length;
  };

  const routed: RoutedArrow[] = [];
  let over = 0;
  for (const arrow of diagram.arrows) {
    const a = boxes.get(arrow.from);
    const b = boxes.get(arrow.to);
    if (!a || !b) continue;
    const from = diagram.boxes.find((x) => x.id === arrow.from)!;
    const to = diagram.boxes.find((x) => x.id === arrow.to)!;
    const y0 = port(arrow.from, outOf.get(arrow.from)!, arrow, (q) => q.to);
    const y1 = port(arrow.to, into.get(arrow.to)!, arrow, (q) => q.from);
    let points: Point[];
    let labelAt: Point;
    if (to.column === from.column && Math.abs(b.y - (a.y + a.height + BOX_GAP)) < 1) {
      // The box right below (data access above its database): straight down.
      const cx = a.x + a.width / 2;
      points = [
        { x: cx, y: a.y + a.height },
        { x: cx, y: a.y + a.height + BOX_GAP / 3 },
        { x: cx, y: b.y - BOX_GAP / 3 },
        { x: cx, y: b.y },
      ];
      labelAt = { x: cx + 8, y: a.y + a.height + BOX_GAP / 2 };
    } else if (to.column === from.column) {
      // Within one column, further down: a bracket on the right.
      const side = a.x + a.width;
      const reach = 30 + Math.min(40, Math.abs(y1 - y0) / 6);
      points = [
        { x: side, y: y0 },
        { x: side + reach, y: y0 },
        { x: side + reach, y: y1 },
        { x: side, y: y1 },
      ];
      labelAt = { x: side + reach + 6, y: (y0 + y1) / 2 };
    } else if (to.column === from.column + 1) {
      const x0 = a.x + a.width;
      const x1 = b.x;
      const pull = (x1 - x0) / 2;
      points = [
        { x: x0, y: y0 },
        { x: x0 + pull, y: y0 },
        { x: x1 - pull, y: y1 },
        { x: x1, y: y1 },
      ];
      labelAt = { x: x0 + pull, y: (y0 + y1) / 2 };
    } else {
      // Skipping columns: through a free gap in the one between, or over the top.
      const between = columns[from.column + 1] ?? [];
      const gaps: number[] = [];
      if (to.column === from.column + 2) {
        const boxesBetween = between.map((x) => boxes.get(x.id)!).sort((p, q) => p.y - q.y);
        if (!boxesBetween.length) gaps.push((y0 + y1) / 2);
        for (let i = 0; i + 1 < boxesBetween.length; i++) gaps.push(boxesBetween[i]!.y + boxesBetween[i]!.height + BOX_GAP / 2);
        if (boxesBetween.length) gaps.push(boxesBetween[0]!.y - BOX_GAP / 2, boxesBetween.at(-1)!.y + boxesBetween.at(-1)!.height + BOX_GAP / 2);
      }
      const corridor = gaps.length ? gaps.sort((p, q) => Math.abs(p - (y0 + y1) / 2) - Math.abs(q - (y0 + y1) / 2))[0]! : TOP - 30 - over++ * 10;
      const x0 = a.x + a.width;
      const x1 = b.x;
      const gx0 = x0 + COLUMN_GAP / 2;
      const gx1 = x1 - COLUMN_GAP / 2;
      points = [
        { x: x0, y: y0 },
        { x: gx0, y: y0 },
        { x: gx0 - 10, y: corridor },
        { x: gx0 + 20, y: corridor },
        { x: gx1 - 20, y: corridor },
        { x: gx1 + 10, y: corridor },
        { x: gx1, y: y1 },
        { x: x1, y: y1 },
      ];
      labelAt = { x: gx0, y: (y0 + corridor) / 2 };
    }
    const labelLines = [arrow.label, ...(arrow.detail ? [arrow.detail.length > 24 ? `${arrow.detail.slice(0, 23)}…` : arrow.detail] : [])];
    // Beside a straight-down arrow, not on top of it.
    if (points[0]!.x === points[3]?.x && points.length === 4) labelAt = { x: labelAt.x + (arrow.label.length * 6.4 + 14) / 2 + 6, y: labelAt.y };
    routed.push({ ...arrow, points, labelAt, labelLines });
  }

  // Labels in the same gap are pushed apart so none overlap.
  const byGap = new Map<number, RoutedArrow[]>();
  for (const r of routed) {
    const key = Math.round(r.labelAt.x);
    byGap.set(key, [...(byGap.get(key) ?? []), r]);
  }
  for (const list of byGap.values()) {
    list.sort((p, q) => p.labelAt.y - q.labelAt.y);
    for (let i = 1; i < list.length; i++) {
      const previous = list[i - 1]!;
      const min = previous.labelAt.y + 10 + previous.labelLines.length * 13;
      if (list[i]!.labelAt.y < min) list[i]!.labelAt = { ...list[i]!.labelAt, y: min };
    }
  }

  const columnBoxes = COLUMN_WIDTHS.map((w, i) => ({ x: columnX[i]! - 16, y: 8, width: w + 32, height: TOP + tallest + 24 - 8 }));
  return { boxes, columns: columnBoxes, arrows: routed, width, height: TOP + tallest + 24 };
}

/** An SVG path through the routed points: smooth curves, two control points per segment. */
export function arrowPath(points: Point[]): string {
  if (points.length === 4) {
    const [a, c1, c2, b] = points as [Point, Point, Point, Point];
    return `M${a.x},${a.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${b.x},${b.y}`;
  }
  // Skipping columns: right angles through the corridor, with rounded corners.
  const [a, b, , d, , , g, h] = points as [Point, Point, Point, Point, Point, Point, Point, Point];
  return rounded([a, { x: b.x, y: a.y }, { x: b.x, y: d.y }, { x: g.x, y: d.y }, { x: g.x, y: h.y }, h]);
}

function rounded(corners: Point[], radius = 14): string {
  let path = `M${corners[0]!.x},${corners[0]!.y}`;
  for (let i = 1; i < corners.length - 1; i++) {
    const prev = corners[i - 1]!;
    const here = corners[i]!;
    const next = corners[i + 1]!;
    const r = Math.min(radius, Math.hypot(here.x - prev.x, here.y - prev.y) / 2, Math.hypot(next.x - here.x, next.y - here.y) / 2);
    const inX = here.x - Math.sign(here.x - prev.x) * r;
    const inY = here.y - Math.sign(here.y - prev.y) * r;
    const outX = here.x + Math.sign(next.x - here.x) * r;
    const outY = here.y + Math.sign(next.y - here.y) * r;
    path += ` L${inX},${inY} Q${here.x},${here.y} ${outX},${outY}`;
  }
  const last = corners.at(-1)!;
  return `${path} L${last.x},${last.y}`;
}
