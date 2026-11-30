import dagre from "@dagrejs/dagre";

import type { Box, Point } from "./layout";
import type { FolderBox, FolderGraph } from "./folders";

/**
 * Places the Folders view. Each section (top folder) is laid out on its own:
 * folders that import each other flow top to bottom from user to used, and
 * folders with no imports inside the section wrap into tidy rows below. Then
 * the sections are packed into rows, the ones that use others first.
 *
 * A folder box lists its files one per row. Very long folders (hundreds of
 * translation files) show their first rows and a "more files" row that opens
 * the rest.
 */

export const FOLDER_WIDTH = 264;
export const FOLDER_HEADER = 36;
export const FILE_ROW = 21;
const FOLDER_FOOT = 8;
/** Rows a long folder shows before its "more files" row. */
export const ROWS_SHOWN = 18;
const SECTION_HEADER = 40;
const SECTION_PAD = 22;
const SECTION_GAP = 90;
const GRID_GAP = 26;
/** Sections with more folders than this sit in columns instead of flowing by their imports. */
const FLOW_MAX = 24;

export type FolderRows = { shown: string[]; hidden: number };

export function rowsOf(folder: FolderBox, expanded: ReadonlySet<string>): FolderRows {
  if (expanded.has(folder.id) || folder.files.length <= ROWS_SHOWN + 2) return { shown: folder.files, hidden: 0 };
  return { shown: folder.files.slice(0, ROWS_SHOWN), hidden: folder.files.length - ROWS_SHOWN };
}

export function folderHeight(rows: FolderRows): number {
  return FOLDER_HEADER + (rows.shown.length + (rows.hidden ? 1 : 0)) * FILE_ROW + FOLDER_FOOT;
}

export type FolderLayout = {
  folders: Map<string, Box>;
  sections: Map<string, Box>;
  rows: Map<string, FolderRows>;
  width: number;
  height: number;
};

export function layoutFolders(graph: FolderGraph, expanded: ReadonlySet<string> = new Set(), aspect = 1.6): FolderLayout {
  const rows = new Map(graph.folders.map((f) => [f.id, rowsOf(f, expanded)]));
  const byId = new Map(graph.folders.map((f) => [f.id, f]));

  // 1. Each section on its own, at (0, 0).
  const blocks = graph.sections.map((section) => {
    const ids = new Set(section.folderIds);
    const inner = graph.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
    const connected = new Set(inner.flatMap((e) => [e.source, e.target]));
    const local = new Map<string, Point>();
    let width = 0;
    let height = 0;

    // Small sections flow from user to used; big ones (dozens of folders)
    // would sprawl that way, so their folders sit in columns in path order,
    // siblings next to each other, like the file list.
    const flow = connected.size > 0 && section.folderIds.length <= FLOW_MAX;
    const flowing = flow ? connected : new Set<string>();
    if (flow) {
      const g = new dagre.graphlib.Graph();
      g.setGraph({ rankdir: "TB", nodesep: 30, ranksep: 64, marginx: 0, marginy: 0 });
      g.setDefaultEdgeLabel(() => ({}));
      for (const id of flowing) g.setNode(id, { width: FOLDER_WIDTH, height: folderHeight(rows.get(id)!) });
      for (const edge of inner) g.setEdge(edge.source, edge.target, { weight: edge.count });
      dagre.layout(g);
      for (const id of flowing) {
        const node = g.node(id);
        local.set(id, { x: node.x - node.width / 2, y: node.y - node.height / 2 });
        width = Math.max(width, node.x + node.width / 2);
        height = Math.max(height, node.y + node.height / 2);
      }
    }

    const rest = section.folderIds.filter((id) => !flowing.has(id)).sort((x, y) => byId.get(x)!.dir.localeCompare(byId.get(y)!.dir));
    if (rest.length) {
      const top = flowing.size ? height + GRID_GAP * 2 : 0;
      const heights = rest.map((id) => folderHeight(rows.get(id)!) + GRID_GAP);
      const total = heights.reduce((sum, h) => sum + h, 0);
      const minColumns = flowing.size ? Math.max(1, Math.round((width + GRID_GAP) / (FOLDER_WIDTH + GRID_GAP))) : 1;
      const columns = Math.min(rest.length, Math.max(minColumns, Math.round(Math.sqrt((total * aspect) / (FOLDER_WIDTH + GRID_GAP)))));
      const target = total / columns;
      let column = 0;
      let y = 0;
      let tallest = 0;
      rest.forEach((id, i) => {
        if (y > 0 && y + heights[i]! / 2 > target && column < columns - 1) {
          column += 1;
          y = 0;
        }
        local.set(id, { x: column * (FOLDER_WIDTH + GRID_GAP), y: top + y });
        y += heights[i]!;
        tallest = Math.max(tallest, y);
      });
      width = Math.max(width, (column + 1) * (FOLDER_WIDTH + GRID_GAP) - GRID_GAP);
      height = Math.max(height, top + tallest - GRID_GAP);
    }

    return {
      id: section.id,
      local,
      width: width + SECTION_PAD * 2,
      height: height + SECTION_HEADER + SECTION_PAD,
    };
  });

  // 2. Sections packed into rows, about `aspect` times wider than tall.
  const area = blocks.reduce((sum, b) => sum + (b.width + SECTION_GAP) * (b.height + SECTION_GAP), 0);
  const rowWidth = Math.max(Math.sqrt(area * aspect), ...blocks.map((b) => b.width));
  const folders = new Map<string, Box>();
  const sections = new Map<string, Box>();
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  let totalWidth = 0;
  for (const block of blocks) {
    if (x > 0 && x + block.width > rowWidth) {
      x = 0;
      y += rowHeight + SECTION_GAP;
      rowHeight = 0;
    }
    sections.set(block.id, { x, y, width: block.width, height: block.height });
    for (const [id, point] of block.local) {
      const folder = byId.get(id)!;
      folders.set(id, {
        x: x + SECTION_PAD + point.x,
        y: y + SECTION_HEADER + point.y,
        width: FOLDER_WIDTH,
        height: folderHeight(rows.get(folder.id)!),
      });
    }
    x += block.width + SECTION_GAP;
    rowHeight = Math.max(rowHeight, block.height);
    totalWidth = Math.max(totalWidth, x - SECTION_GAP);
  }

  return { folders, sections, rows, width: totalWidth, height: y + rowHeight };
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
