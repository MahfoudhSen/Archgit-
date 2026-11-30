import type { Box, Point } from "./layout";
import type { FolderBox, FolderGraph } from "./folders";

/**
 * Places the Folders view as an architecture diagram: one lane per role, each
 * holding the repository's real folders. A folder box lists its files one per
 * row. Very long folders (hundreds of translation files) show their first rows
 * and a "more files" row that opens the rest.
 */

export const FOLDER_WIDTH = 264;
export const FOLDER_HEADER = 36;
export const FILE_ROW = 21;
const FOLDER_FOOT = 8;
/** Rows a long folder shows before its "more files" row. */
export const ROWS_SHOWN = 18;
const SECTION_HEADER = 40;
const SECTION_PAD = 22;
const LANE_GAP = 80;
const GRID_GAP = 26;
const EMPTY_LANE = 120;
export const SERVICE_HEIGHT = 64;

export type FolderRows = { shown: string[]; hidden: number };

export function rowsOf(folder: FolderBox, expanded: ReadonlySet<string>): FolderRows {
  if (expanded.has(folder.id) || folder.files.length <= ROWS_SHOWN + 2) return { shown: folder.files, hidden: 0 };
  return { shown: folder.files.slice(0, ROWS_SHOWN), hidden: folder.files.length - ROWS_SHOWN };
}

export function folderHeight(rows: FolderRows): number {
  return FOLDER_HEADER + (rows.shown.length + (rows.hidden ? 1 : 0)) * FILE_ROW + FOLDER_FOOT;
}

export type FolderLayout = {
  /** Folder boxes and outside-service boxes. */
  folders: Map<string, Box>;
  sections: Map<string, Box>;
  rows: Map<string, FolderRows>;
  width: number;
  height: number;
};

/**
 * The lanes stand side by side, left to right in the order a request travels:
 * Frontend, API, Backend, External services, then Docs & setup. Inside a lane,
 * folders sit in path order (siblings together, like the file list), filling
 * as many columns as it takes to keep every lane about the same height.
 */
export function layoutFolders(graph: FolderGraph, expanded: ReadonlySet<string> = new Set(), aspect = 1.6, stacked = false): FolderLayout {
  const rows = new Map(graph.folders.map((f) => [f.id, rowsOf(f, expanded)]));
  const byId = new Map(graph.folders.map((f) => [f.id, f]));
  const heightOf = (id: string) => (rows.has(id) ? folderHeight(rows.get(id)!) : SERVICE_HEIGHT);

  const itemsOf = (section: FolderGraph["sections"][number]) => [
    ...[...section.folderIds].sort((x, y) => byId.get(x)!.dir.localeCompare(byId.get(y)!.dir)),
    ...section.serviceIds,
  ];
  const total = graph.sections.reduce((sum, section) => sum + itemsOf(section).reduce((s, id) => s + heightOf(id) + GRID_GAP, 0), 0);
  // The height every lane aims for, so the whole diagram is about `aspect` times wider than tall.
  const target = Math.max(EMPTY_LANE, Math.sqrt((total * (FOLDER_WIDTH + GRID_GAP)) / aspect));

  const folders = new Map<string, Box>();
  const sections = new Map<string, Box>();
  let x = 0;
  // Stacked lanes go down the page instead of across it.
  let top = 0;
  let widest = 0;
  let tallest = EMPTY_LANE;
  const placed: { id: string; width: number; height: number }[] = [];
  for (const section of graph.sections) {
    const items = itemsOf(section);
    const laneTotal = items.reduce((s, id) => s + heightOf(id) + GRID_GAP, 0);
    // Stacked (on a phone): at most two columns, so a lane fits the screen's width.
    const columns = stacked ? (items.length > 6 ? 2 : 1) : Math.max(1, Math.ceil(laneTotal / target - 0.15));
    const perColumn = laneTotal / columns;
    let column = 0;
    let y = 0;
    let laneHeight = 0;
    for (const id of items) {
      const h = heightOf(id) + GRID_GAP;
      if (y > 0 && y + h / 2 > perColumn && column < columns - 1) {
        column += 1;
        y = 0;
      }
      folders.set(id, {
        x: x + SECTION_PAD + column * (FOLDER_WIDTH + GRID_GAP),
        y: top + SECTION_HEADER + y,
        width: FOLDER_WIDTH,
        height: heightOf(id),
      });
      y += h;
      laneHeight = Math.max(laneHeight, y - GRID_GAP);
    }
    const width = SECTION_PAD * 2 + (column + 1) * (FOLDER_WIDTH + GRID_GAP) - GRID_GAP;
    placed.push({ id: section.id, width, height: laneHeight });
    tallest = Math.max(tallest, laneHeight);
    if (stacked) {
      const height = SECTION_HEADER + Math.max(laneHeight, EMPTY_LANE / 2) + SECTION_PAD;
      sections.set(section.id, { x: 0, y: top, width, height });
      top += height + LANE_GAP / 2;
      widest = Math.max(widest, width);
      continue;
    }
    sections.set(section.id, { x, y: 0, width, height: 0 });
    x += width + LANE_GAP;
  }
  if (stacked) {
    // Every lane as wide as the widest.
    for (const lane of placed) sections.set(lane.id, { ...sections.get(lane.id)!, width: widest });
    return { folders, sections, rows, width: widest, height: top - LANE_GAP / 2 };
  }
  // Every lane as tall as the tallest, so they read as one diagram.
  const height = SECTION_HEADER + tallest + SECTION_PAD;
  for (const lane of placed) sections.set(lane.id, { ...sections.get(lane.id)!, height });

  return { folders, sections, rows, width: x - LANE_GAP, height };
}

/** A curve between two boxes, leaving and entering on the sides that face each other. */
export function boxCurve(a: Box, b: Box): Point[] {
  const ay = a.y + Math.min(a.height / 2, 60);
  const by = b.y + Math.min(b.height / 2, 60);
  if (b.x >= a.x + a.width) return sideCurve({ x: a.x + a.width, y: ay }, { x: b.x, y: by }, 1);
  if (b.x + b.width <= a.x) return sideCurve({ x: a.x, y: ay }, { x: b.x + b.width, y: by }, -1);
  const bulge = 40 + Math.min(120, Math.abs(by - ay) / 4);
  const start = { x: a.x + a.width, y: ay };
  const end = { x: b.x + b.width, y: by };
  return [start, { x: start.x + bulge, y: start.y }, { x: end.x + bulge, y: end.y }, end];
}

function sideCurve(start: Point, end: Point, dir: 1 | -1): Point[] {
  const pull = Math.max(50, Math.abs(end.x - start.x) / 2.2);
  return [start, { x: start.x + pull * dir, y: start.y }, { x: end.x - pull * dir, y: end.y }, end];
}

/** Where a file's row sits: the middle of its row, or of the "more files" row when it's folded away. */
export function rowPoint(layout: FolderLayout, folderId: string, file: string, side: "left" | "right"): Point | null {
  const box = layout.folders.get(folderId);
  const rows = layout.rows.get(folderId);
  if (!box || !rows) return null;
  let index = rows.shown.indexOf(file);
  if (index < 0) index = rows.shown.length;
  return { x: side === "left" ? box.x : box.x + box.width, y: box.y + FOLDER_HEADER + index * FILE_ROW + FILE_ROW / 2 };
}

/** A smooth curve from one file's row to another's, leaving and entering on the sides that face each other. */
export function fileCurve(layout: FolderLayout, fromFolder: string, from: string, toFolder: string, to: string): Point[] | null {
  const a = layout.folders.get(fromFolder);
  const b = layout.folders.get(toFolder);
  if (!a || !b) return null;
  const sameColumn = Math.abs(a.x - b.x) < FOLDER_WIDTH / 2;
  const rightward = b.x > a.x;
  const start = rowPoint(layout, fromFolder, from, sameColumn || rightward ? "right" : "left");
  const end = rowPoint(layout, toFolder, to, sameColumn ? "right" : rightward ? "left" : "right");
  if (!start || !end) return null;
  if (sameColumn) {
    const bulge = 50 + Math.min(140, Math.abs(end.y - start.y) / 4);
    return [start, { x: start.x + bulge, y: start.y }, { x: end.x + bulge, y: end.y }, end];
  }
  const pull = Math.max(50, Math.abs(end.x - start.x) / 2.2);
  const dir = rightward ? 1 : -1;
  return [start, { x: start.x + pull * dir, y: start.y }, { x: end.x - pull * dir, y: end.y }, end];
}
