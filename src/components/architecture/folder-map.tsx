"use client";

import "@xyflow/react/dist/style.css";

import { memo, type MouseEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  type EdgeTypes,
  Handle,
  MarkerType,
  MiniMap,
  type Node,
  type NodeProps,
  type NodeTypes,
  Position,
  ReactFlow,
  useReactFlow,
} from "@xyflow/react";
import { ArrowDownRight, ArrowUpLeft, ChevronDown, Cloud, Database, ExternalLink, File, FolderOpen, FolderTree, Maximize, Minimize, Route, X } from "lucide-react";

import { placeEveryFile } from "@/lib/architecture/all-files";
import {
  boxCurve,
  FILE_ROW,
  FOLDER_HEADER,
  FOLDER_WIDTH,
  type FolderLayout,
  type FolderRows,
  fileCurve,
  layoutFolders,
  ROWS_SHOWN,
  SERVICE_HEIGHT,
} from "@/lib/architecture/folder-layout";
import { buildFolderGraph, DIR_PREFIX, type FolderBox, folderIdOf, type LaneId, SERVICE_PREFIX, type ServiceBox } from "@/lib/architecture/folders";
import { bezierPoint } from "@/lib/architecture/layout";
import { folderSummary } from "@/lib/architecture/summary";
import { requestTour, type TourStep } from "@/lib/architecture/tour";
import type { Architecture, ArchitectureNode } from "@/lib/architecture/types";
import { cn } from "@/lib/utils";
import { FileTree } from "./file-tree";
import { RouteEdge, type RouteFlowEdge } from "./route-edge";

/**
 * The Folders view: the repository drawn as its folders, each box listing
 * every one of its files. Point at a file to see the files it imports (blue)
 * and the files that import it (green), with an arrow from row to row; click
 * it to keep that in view and see the list beside the map. The arrows between
 * folders count the imports between them.
 */

export type MapMode = "system" | "parts" | "folders";

const USES = "var(--layer-frontend)";
const USED_BY = "var(--layer-data)";
const SLATE = "var(--muted-foreground)";
const NARROW = "(max-width: 640px)";
const LANE_COLORS: Record<LaneId, string> = {
  frontend: "var(--layer-frontend)",
  api: "var(--layer-api)",
  backend: "var(--layer-backend)",
  external: "var(--layer-external)",
  docs: SLATE,
};

export function MapModeSwitch({ mode, onMode }: { mode: MapMode; onMode: (mode: MapMode) => void }) {
  return (
    <div className="bg-muted/60 flex rounded-full border p-0.5" role="radiogroup" aria-label="Draw the map as">
      {(
        [
          ["system", "System", "The architecture at a glance: app, API, backend and data"],
          ["parts", "Parts", "What the app is made of"],
          ["folders", "Folders", "Every folder and file, and which file uses which"],
        ] as const
      ).map(([value, label, hint]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={mode === value}
          onClick={() => onMode(value)}
          title={hint}
          className={cn(
            "rounded-full px-3 py-[3px] text-xs transition-colors",
            mode === value ? "bg-background text-foreground font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

type Mark = "active" | "uses" | "used-by";

type FolderData = {
  folder: FolderBox;
  rows: FolderRows;
  color: string;
  /** Rows to colour: the active file and the files linked to it. */
  marks?: ReadonlyMap<string, Mark>;
  /** Linked files folded away in "more files". */
  hiddenMarks?: number;
  active: boolean;
  dimmed: boolean;
  open: boolean;
};
type FolderFlowNode = Node<FolderData, "folder">;

const HIDDEN_HANDLE = "!size-1 !min-h-0 !min-w-0 !border-0 !bg-transparent";

const name = (path: string) => path.slice(path.lastIndexOf("/") + 1);

const FolderNode = memo(function FolderNode({ data }: NodeProps<FolderFlowNode>) {
  const { folder, rows, color, marks, hiddenMarks, active, dimmed, open } = data;
  return (
    <div
      data-folder={folder.id}
      style={{ width: FOLDER_WIDTH, ["--tone" as string]: color }}
      className={cn(
        "bg-card overflow-hidden rounded-xl border transition-[opacity,border-color,box-shadow] duration-200",
        "[border-color:color-mix(in_oklch,var(--tone)_40%,transparent)]",
        active && "[border-color:var(--tone)] shadow-[0_0_0_3px_color-mix(in_oklch,var(--tone)_18%,transparent)]",
        dimmed && "opacity-35",
      )}
    >
      {/* Arrows are drawn from the layout's own points; React Flow still needs a handle on each side. */}
      <Handle type="target" position={Position.Top} className={HIDDEN_HANDLE} isConnectable={false} />
      <Handle type="source" position={Position.Bottom} className={HIDDEN_HANDLE} isConnectable={false} />
      <div
        data-folder-head
        className="flex cursor-pointer items-center gap-2 border-b px-3"
        style={{ height: FOLDER_HEADER, background: "color-mix(in oklch, var(--tone) 12%, transparent)" }}
        title={`${folder.dir || "Top of the repository"}: ${folder.files.length} file${folder.files.length === 1 ? "" : "s"}`}
      >
        <FolderOpen className="size-4 shrink-0" style={{ color: "var(--tone)" }} aria-hidden />
        <span className="min-w-0 flex-1 truncate text-left font-mono text-[12px] font-medium" dir="rtl">
          {/* Long paths keep their end visible. */}
          <bdi>{folder.dir ? `${folder.dir}/` : "/ (top level)"}</bdi>
        </span>
        <span className="text-muted-foreground shrink-0 text-[11px] tabular-nums">{folder.files.length}</span>
      </div>
      <ul className="py-0.5 font-mono text-[11.5px]">
        {rows.shown.map((file) => {
          const mark = marks?.get(file);
          return (
            <li
              key={file}
              data-row={file}
              title={file}
              style={{ height: FILE_ROW }}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 px-3",
                !mark && "hover:bg-accent/70",
                mark === "active" && "bg-primary text-primary-foreground",
                mark === "uses" && "bg-[color-mix(in_oklch,var(--layer-frontend)_22%,transparent)]",
                mark === "used-by" && "bg-[color-mix(in_oklch,var(--layer-data)_22%,transparent)]",
              )}
            >
              <File className={cn("size-3 shrink-0", mark === "active" ? "opacity-90" : "opacity-50")} aria-hidden />
              <span className="truncate">{name(file)}</span>
            </li>
          );
        })}
        {rows.hidden || open ? (
          <li
            data-more
            style={{ height: FILE_ROW }}
            className="text-muted-foreground hover:text-foreground hover:bg-accent/70 flex cursor-pointer items-center gap-1.5 px-3 font-sans text-[11px]"
          >
            <ChevronDown className={cn("size-3 shrink-0", open && "rotate-180")} aria-hidden />
            {open ? "Show fewer files" : `${rows.hidden} more file${rows.hidden === 1 ? "" : "s"}`}
            {hiddenMarks ? <span className="text-primary ml-auto font-medium">{hiddenMarks} linked</span> : null}
          </li>
        ) : null}
      </ul>
    </div>
  );
});

type SectionData = { title: string; folders: number; files: number; services: number; width: number; height: number; color: string };
type SectionFlowNode = Node<SectionData, "folderSection">;

const FolderSectionNode = memo(function FolderSectionNode({ data }: NodeProps<SectionFlowNode>) {
  return (
    <div
      style={{
        width: data.width,
        height: data.height,
        ["--tone" as string]: data.color,
        background: "color-mix(in oklch, var(--tone) 4%, transparent)",
        borderColor: "color-mix(in oklch, var(--tone) 28%, transparent)",
      }}
      className="pointer-events-none rounded-2xl border"
    >
      <div className="flex h-10 items-center gap-2 px-5">
        <span className="size-2 rounded-full" style={{ background: "var(--tone)" }} aria-hidden />
        <span className="text-[14px] font-semibold" style={{ color: "var(--tone)" }}>
          {data.title}
        </span>
        <span className="text-muted-foreground text-[12px]">
          {data.services
            ? `${data.services} service${data.services === 1 ? "" : "s"}`
            : `${data.folders} folder${data.folders === 1 ? "" : "s"}, ${data.files.toLocaleString()} file${data.files === 1 ? "" : "s"}`}
        </span>
      </div>
      {!data.folders && !data.services ? <p className="text-muted-foreground px-5 pt-2 text-[12px]">None in this repository.</p> : null}
    </div>
  );
});

type ServiceData = { service: ServiceBox; active: boolean; dimmed: boolean };
type ServiceFlowNode = Node<ServiceData, "service">;

/** An outside service the code talks to, drawn dashed like on the Parts map. */
const ServiceNode = memo(function ServiceNode({ data }: NodeProps<ServiceFlowNode>) {
  const { service, active, dimmed } = data;
  const Icon = service.store ? Database : Cloud;
  return (
    <div
      data-service={service.id}
      style={{ width: FOLDER_WIDTH, height: SERVICE_HEIGHT, ["--tone" as string]: "var(--layer-external)" }}
      className={cn(
        "flex cursor-pointer items-center gap-3 border border-dashed bg-[color-mix(in_oklch,var(--tone)_6%,var(--card))] px-3.5 transition-[opacity,border-color] duration-200 [border-color:color-mix(in_oklch,var(--tone)_55%,transparent)]",
        service.store ? "rounded-[18px/12px]" : "rounded-xl",
        active && "border-solid [border-color:var(--tone)]",
        dimmed && "opacity-35",
      )}
      title={service.description}
    >
      <Handle type="target" position={Position.Top} className={HIDDEN_HANDLE} isConnectable={false} />
      <Handle type="source" position={Position.Bottom} className={HIDDEN_HANDLE} isConnectable={false} />
      <span className="grid size-9 shrink-0 place-items-center rounded-lg" style={{ background: "color-mix(in oklch, var(--tone) 20%, transparent)", color: "var(--tone)" }}>
        <Icon className="size-[18px]" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="truncate text-[13.5px] font-medium">{service.name}</p>
        <p className="text-muted-foreground text-[11px]">{service.store ? "Database" : "Outside service"}</p>
      </div>
    </div>
  );
});

const nodeTypes: NodeTypes = { folder: FolderNode, folderSection: FolderSectionNode, service: ServiceNode };
const edgeTypes: EdgeTypes = { route: RouteEdge };

type Props = {
  architecture: Architecture;
  fileUrlBase: string | null;
  onMode: (mode: MapMode) => void;
  /** Files to show first, when opened from a box in the System view. */
  focus?: string[] | null;
};

export function FolderMap({ architecture: given, fileUrlBase, onMode, focus }: Props) {
  const placed = useMemo(() => placeEveryFile(given), [given]);
  const graph = useMemo(() => buildFolderGraph(placed), [placed]);
  const tour = useMemo(() => requestTour(placed, graph), [placed, graph]);
  const [step, setStep] = useState<number | null>(null);
  const touring = step !== null && tour.length > 0;
  const folderById = useMemo(() => new Map(graph.folders.map((f) => [f.id, f])), [graph]);
  const { fitView, fitBounds, setCenter, getZoom } = useReactFlow();
  const scope = useRef<HTMLDivElement>(null);

  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  // Opened from a box in the System view: start on the folder holding most of its files.
  const focusFolder = useMemo(() => {
    if (!focus?.length) return null;
    const counts = new Map<string, number>();
    for (const file of focus) counts.set(folderIdOf(file), (counts.get(folderIdOf(file)) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }, [focus]);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(focusFolder);
  const [hoverFile, setHoverFile] = useState<string | null>(null);
  const [hoverFolder, setHoverFolder] = useState<string | null>(null);
  const [showFiles, setShowFiles] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [centerOn, setCenterOn] = useState<string | null>(null);

  // On a phone the lanes stack top to bottom.
  const narrow = useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(NARROW);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
  const layout: FolderLayout = useMemo(
    () => layoutFolders(graph, expanded, fullscreen ? 1.9 : 1.5, narrow),
    [graph, expanded, fullscreen, narrow],
  );

  const colors = useMemo(() => new Map(graph.sections.map((section) => [section.id, LANE_COLORS[section.lane]])), [graph.sections]);

  // What's lit: a file (pointed at, or else clicked), or else a folder.
  // While following a request, the tour decides what's lit.
  const activeFile = touring ? null : (hoverFile ?? (hoverFolder ? null : selectedFile));
  const activeFolder = touring || activeFile ? null : (hoverFolder ?? selectedFolder);
  const tourMarks = useMemo(() => {
    const map = new Map<string, Mark>();
    if (!touring) return map;
    tour.slice(0, step! + 1).forEach((s, i) => map.set(s.key, i === step ? "active" : "uses"));
    return map;
  }, [touring, tour, step]);
  const marks = useMemo(() => {
    const map = new Map<string, Mark>();
    if (!activeFile) return map;
    for (const file of graph.imports.get(activeFile) ?? []) map.set(file, "uses");
    for (const file of graph.usedBy.get(activeFile) ?? []) if (!map.has(file)) map.set(file, "used-by");
    map.set(activeFile, "active");
    return map;
  }, [activeFile, graph]);
  const litFolders = useMemo(() => {
    const set = new Set<string>();
    for (const key of tourMarks.keys()) set.add(key.startsWith(SERVICE_PREFIX) ? key : folderIdOf(key));
    if (activeFile) for (const file of marks.keys()) set.add(folderIdOf(file));
    if (activeFolder) {
      set.add(activeFolder);
      for (const edge of graph.edges) {
        if (edge.source === activeFolder) set.add(edge.target);
        if (edge.target === activeFolder) set.add(edge.source);
      }
    }
    return set;
  }, [activeFile, activeFolder, marks, graph.edges, tourMarks]);
  const anyLit = litFolders.size > 0;

  const nodes = useMemo(() => {
    const out: (FolderFlowNode | SectionFlowNode | ServiceFlowNode)[] = [];
    for (const section of graph.sections) {
      const box = layout.sections.get(section.id);
      if (!box) continue;
      out.push({
        id: section.id,
        type: "folderSection",
        position: { x: box.x, y: box.y },
        data: {
          title: section.title,
          folders: section.folderIds.length,
          files: section.folderIds.reduce((sum, id) => sum + (folderById.get(id)?.files.length ?? 0), 0),
          services: section.serviceIds.length,
          width: box.width,
          height: box.height,
          color: colors.get(section.id)!,
        },
        draggable: false,
        selectable: false,
        zIndex: -1,
      });
    }
    for (const folder of graph.folders) {
      const box = layout.folders.get(folder.id);
      const rows = layout.rows.get(folder.id);
      if (!box || !rows) continue;
      const lit = litFolders.has(folder.id);
      let folderMarks: Map<string, Mark> | undefined;
      let hiddenMarks = 0;
      if ((activeFile || touring) && lit) {
        folderMarks = new Map();
        const shown = new Set(rows.shown);
        for (const file of folder.files) {
          const mark = (touring ? tourMarks : marks).get(file);
          if (!mark) continue;
          if (shown.has(file)) folderMarks.set(file, mark);
          else hiddenMarks += 1;
        }
      }
      out.push({
        id: folder.id,
        type: "folder",
        position: { x: box.x, y: box.y },
        data: {
          folder,
          rows,
          color: colors.get(folder.sectionId) ?? SLATE,
          marks: folderMarks,
          hiddenMarks,
          active: folder.id === activeFolder || (activeFile !== null && folderIdOf(activeFile) === folder.id),
          dimmed: anyLit && !lit,
          open: expanded.has(folder.id),
        },
        draggable: false,
        selectable: false,
        width: box.width,
        height: box.height,
      });
    }
    for (const service of graph.services) {
      const box = layout.folders.get(service.id);
      if (!box) continue;
      out.push({
        id: service.id,
        type: "service",
        position: { x: box.x, y: box.y },
        data: { service, active: service.id === activeFolder || tourMarks.get(service.id) === "active", dimmed: anyLit && !litFolders.has(service.id) },
        draggable: false,
        selectable: false,
        width: box.width,
        height: box.height,
      });
    }
    return out;
  }, [graph, layout, colors, folderById, litFolders, marks, activeFile, activeFolder, anyLit, expanded, touring, tourMarks]);

  const edges = useMemo(() => {
    const out: RouteFlowEdge[] = [];
    // Calm by default: a faint overview, and only what's pointed at in full.
    for (const edge of graph.edges) {
      const a = layout.folders.get(edge.source);
      const b = layout.folders.get(edge.target);
      if (!a || !b) continue;
      const touching = activeFolder !== null && (edge.source === activeFolder || edge.target === activeFolder);
      const points = boxCurve(a, b);
      out.push({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: "route",
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: touching ? "var(--primary)" : "color-mix(in oklch, var(--foreground) 45%, transparent)" },
        data: {
          points,
          curve: true,
          label: `${edge.count} import${edge.count === 1 ? "" : "s"}`,
          labelAt: touching ? bezierPoint(points, 0.5) : null,
          dashed: false,
          active: touching,
          faded: !touching,
          hidden: activeFile !== null || touring,
          // The label already says how many.
          count: 1,
        },
        zIndex: touching ? 5 : 0,
      });
    }
    // A file's own arrows, from its row to each file it imports and from each file that imports it.
    if (activeFile) {
      const add = (source: string, target: string, tone: string, kind: string) => {
        const points = fileCurve(layout, folderIdOf(source), source, folderIdOf(target), target);
        if (!points) return;
        out.push({
          id: `file:${kind}:${source}->${target}`,
          source: folderIdOf(source),
          target: folderIdOf(target),
          type: "route",
          markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: tone },
          data: { points, curve: true, label: "", labelAt: null, dashed: false, active: true, faded: false, hidden: false, count: 1, tone },
          zIndex: 10,
        });
      };
      for (const target of graph.imports.get(activeFile) ?? []) add(activeFile, target, USES, "uses");
      for (const source of graph.usedBy.get(activeFile) ?? []) add(source, activeFile, USED_BY, "used-by");
    }
    // Following a request: one arrow per step so far.
    if (touring) {
      tour.slice(1, step! + 1).forEach((s, i) => {
        const from = s.from!;
        const fromBox = from.startsWith(SERVICE_PREFIX) ? from : folderIdOf(from);
        const toBox = s.key.startsWith(SERVICE_PREFIX) ? s.key : folderIdOf(s.key);
        const a = layout.folders.get(fromBox);
        const b = layout.folders.get(toBox);
        if (!a || !b) return;
        const points =
          (!from.startsWith(SERVICE_PREFIX) && !s.key.startsWith(SERVICE_PREFIX) ? fileCurve(layout, fromBox, from, toBox, s.key) : null) ?? boxCurve(a, b);
        const current = i + 1 === step;
        out.push({
          id: `tour:${i}`,
          source: fromBox,
          target: toBox,
          type: "route",
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: "var(--primary)" },
          data: { points, curve: true, label: `${i + 1} → ${i + 2}`, labelAt: current ? bezierPoint(points, 0.5) : null, dashed: !current, active: true, faded: false, hidden: false, count: 1 },
          zIndex: 20,
        });
      });
    }
    return out;
  }, [graph, layout, activeFile, activeFolder, touring, tour, step]);

  // Pointing and clicking inside a folder box: rows, the header, "more files".
  const target = (event: MouseEvent) => {
    const element = event.target as HTMLElement;
    const row = element.closest<HTMLElement>("[data-row]");
    if (row) return { kind: "file" as const, value: row.dataset.row! };
    if (element.closest("[data-more]")) return { kind: "more" as const, value: element.closest<HTMLElement>("[data-folder]")!.dataset.folder! };
    if (element.closest("[data-folder-head]")) return { kind: "folder" as const, value: element.closest<HTMLElement>("[data-folder]")!.dataset.folder! };
    return null;
  };

  const selectFile = useCallback((file: string) => {
    setSelectedFile(file);
    setSelectedFolder(null);
    setHoverFile(null);
    setHoverFolder(null);
  }, []);
  const selectFolder = useCallback((id: string) => {
    setSelectedFolder(id);
    setSelectedFile(null);
    setHoverFile(null);
    setHoverFolder(null);
  }, []);
  const toggleFolder = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Opening a file from the list or the side panel: unfold its folder if needed, then bring its row into view.
  const goTo = useCallback(
    (key: string) => {
      if (key.startsWith(SERVICE_PREFIX)) {
        selectFolder(key);
      } else if (key.startsWith(DIR_PREFIX)) {
        if (!folderById.has(key)) return;
        selectFolder(key);
      } else {
        const folder = folderById.get(folderIdOf(key));
        if (!folder) return;
        selectFile(key);
        const rows = layout.rows.get(folder.id);
        if (rows && !rows.shown.includes(key)) setExpanded((current) => new Set(current).add(folder.id));
      }
      setCenterOn(key);
    },
    [folderById, layout.rows, selectFile, selectFolder],
  );
  useEffect(() => {
    if (!centerOn) return;
    const whole = centerOn.startsWith(DIR_PREFIX) || centerOn.startsWith(SERVICE_PREFIX);
    const folderId = whole ? centerOn : folderIdOf(centerOn);
    const box = layout.folders.get(folderId);
    const rows = layout.rows.get(folderId) ?? { shown: [], hidden: 0 };
    if (!box) return;
    const frame = requestAnimationFrame(() => {
      const zoom = Math.max(getZoom(), 0.9);
      if (whole) void fitBounds(box, { padding: 0.6, duration: 500 });
      else {
        const index = Math.max(0, rows.shown.indexOf(centerOn));
        void setCenter(box.x + box.width / 2, box.y + FOLDER_HEADER + index * FILE_ROW, { zoom, duration: 500 });
      }
      setCenterOn(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [centerOn, layout, fitBounds, setCenter, getZoom]);

  // The file list beside the map.
  const paths = useMemo(() => graph.folders.flatMap((f) => f.files).sort((a, b) => a.localeCompare(b)), [graph]);
  const selfMap = useMemo(() => new Map(paths.map((p) => [p, p])), [paths]);
  const folderPart = useCallback((path: string) => (folderById.has(`${DIR_PREFIX}${path}`) ? `${DIR_PREFIX}${path}` : undefined), [folderById]);
  const treeMarks = useMemo(() => {
    const map = new Map<string, "uses" | "used-by">();
    for (const [file, mark] of marks) if (mark !== "active") map.set(file, mark);
    return map;
  }, [marks]);
  const pointFromTree = useCallback((key: string | null) => {
    if (key?.startsWith(DIR_PREFIX)) {
      setHoverFolder(key);
      setHoverFile(null);
    } else {
      setHoverFile(key);
      setHoverFolder(null);
    }
  }, []);
  const fileTree = (
    <FileTree
      paths={paths}
      partOf={selfMap}
      activePart={activeFile ?? activeFolder}
      onPoint={pointFromTree}
      onOpen={goTo}
      folderPart={folderPart}
      marks={treeMarks}
      partial={!given.repoFiles}
      hidden={given.hiddenFiles}
      className="h-full"
    />
  );

  const enterFullscreen = () => {
    setFullscreen(true);
    scope.current?.requestFullscreen?.().catch(() => {});
  };
  const exitFullscreen = useCallback(() => {
    setFullscreen(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, []);
  useEffect(() => {
    if (!fullscreen) return;
    const onChange = () => {
      if (!document.fullscreenElement) setFullscreen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") exitFullscreen();
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("keydown", onKey);
    };
  }, [fullscreen, exitFullscreen]);
  // The map opens on the Frontend lane (or the first lane with something in
  // it), close enough to read the file names; a small repository fits whole.
  const small = layout.width < 1700 && layout.height < 1100;
  const firstLane = graph.sections.find((s) => s.folderIds.length || s.serviceIds.length);
  const firstBox = layout.sections.get(firstLane?.id ?? "");
  const opening = useCallback(() => {
    const focused = focusFolder ? layout.folders.get(focusFolder) : undefined;
    if (focused) {
      void fitBounds(focused, { padding: 0.5, duration: 0 });
      return;
    }
    if (!small && firstBox) {
      const box = { x: firstBox.x, y: firstBox.y, width: Math.min(firstBox.width, narrow ? 330 : 1300), height: Math.min(firstBox.height, narrow ? 600 : 760) };
      void fitBounds(box, { padding: 0.02, duration: 0 });
    } else void fitView({ padding: 0.06, duration: 0 });
  }, [small, firstBox, narrow, fitBounds, fitView, focusFolder, layout.folders]);
  const openedFor = useRef<string | null>(null);
  useEffect(() => {
    const key = `${fullscreen}:${narrow}`;
    if (openedFor.current === key) return;
    openedFor.current = key;
    const frame = requestAnimationFrame(opening);
    return () => cancelAnimationFrame(frame);
  }, [fullscreen, narrow, opening]);

  // Following a request: open the folders its files are folded in, and bring each step into view.
  const startTour = useCallback(() => {
    if (!tour.length) return;
    setSelectedFile(null);
    setSelectedFolder(null);
    setExpanded((current) => {
      const next = new Set(current);
      for (const s of tour) {
        if (s.key.startsWith(SERVICE_PREFIX)) continue;
        const folder = folderById.get(folderIdOf(s.key));
        if (folder && folder.files.indexOf(s.key) >= ROWS_SHOWN) next.add(folder.id);
      }
      return next;
    });
    setStep(0);
  }, [tour, folderById]);
  useEffect(() => {
    if (!touring) return;
    const boxOf = (key: string) => layout.folders.get(key.startsWith(SERVICE_PREFIX) ? key : folderIdOf(key));
    const here = tour[step!]!;
    const boxes = [boxOf(here.key), here.from ? boxOf(here.from) : undefined].filter((b): b is NonNullable<typeof b> => Boolean(b));
    if (!boxes.length) return;
    const x = Math.min(...boxes.map((b) => b.x));
    const y = Math.min(...boxes.map((b) => b.y));
    const bounds = { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.min(Math.max(...boxes.map((b) => b.y + b.height)) - y, 1400) };
    const frame = requestAnimationFrame(() => void fitBounds(bounds, { padding: 0.25, duration: 600 }));
    return () => cancelAnimationFrame(frame);
  }, [touring, step, tour, layout, fitBounds]);
  useEffect(() => {
    if (!touring) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") setStep((i) => (i === null ? i : Math.min(i + 1, tour.length - 1)));
      else if (event.key === "ArrowLeft") setStep((i) => (i === null ? i : Math.max(i - 1, 0)));
      else if (event.key === "Escape") setStep(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [touring, tour.length]);

  const partOf = useMemo(() => {
    const map = new Map<string, ArchitectureNode>();
    for (const node of placed.nodes) for (const file of node.files) if (!map.has(file)) map.set(file, node);
    return map;
  }, [placed]);
  const laneOfFolder = useMemo(() => new Map(graph.sections.flatMap((section) => section.folderIds.map((id) => [id, section.lane] as const))), [graph.sections]);

  const panel = (
    <FolderPanel
      graph={graph}
      file={selectedFile}
      folder={selectedFolder}
      fileUrl={(path) => (fileUrlBase ? `${fileUrlBase}${path.split("/").map(encodeURIComponent).join("/")}` : null)}
      onGo={goTo}
      summary={(box) => folderSummary(box, laneOfFolder.get(box.id) ?? "docs", partOf)}
      onClose={() => {
        setSelectedFile(null);
        setSelectedFolder(null);
      }}
    />
  );

  return (
    <div className={cn("grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]", showFiles && "xl:grid-cols-[17rem_minmax(0,1fr)_20rem]")}>
      {showFiles && !fullscreen ? (
        <div className="order-last h-[420px] min-w-0 lg:col-span-2 xl:order-first xl:col-span-1 xl:mt-10 xl:h-[min(74vh,800px)] xl:self-start">{fileTree}</div>
      ) : null}
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Sections">
          <MapModeSwitch mode="folders" onMode={onMode} />
          {graph.sections.map((section) => (
            <button
              key={section.id}
              type="button"
              onClick={() => {
                const box = layout.sections.get(section.id);
                if (box) void fitBounds(box, { padding: 0.05, duration: 500 });
              }}
              title={`Go to ${section.title}`}
              className="hover:bg-accent flex items-center gap-2 rounded-full border px-3 py-1 text-xs transition-colors"
            >
              <span className="size-2 rounded-full" style={{ background: colors.get(section.id) }} />
              {section.title}
              <span className="text-muted-foreground tabular-nums">{section.folderIds.length + section.serviceIds.length}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={touring ? () => setStep(null) : startTour}
            disabled={!tour.length}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:opacity-40",
              touring ? "bg-primary text-primary-foreground border-primary" : "border-primary/50 text-primary hover:bg-primary/10",
            )}
            title={tour.length ? "Walk through one request, from a screen to the database" : "No request path was found in this code"}
          >
            <Route className="size-3.5" />
            {touring ? "Stop following" : "Follow a request"}
          </button>
          <button
            type="button"
            aria-pressed={showFiles}
            onClick={() => setShowFiles((v) => !v)}
            className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors", showFiles ? "bg-accent font-medium" : "hover:bg-accent")}
            title={showFiles ? "Hide the file tree" : "Show the file tree"}
          >
            <FolderTree className="size-3.5" />
            Files
          </button>
        </div>
        <div
          ref={scope}
          className={cn(
            "vp-flow overflow-hidden",
            fullscreen ? "bg-background fixed inset-0 z-50 h-svh w-screen" : "bg-card/40 relative h-[min(74vh,800px)] min-h-[500px] rounded-xl border",
          )}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodeClick={(event, node) => {
              if (node.type === "service") return selectFolder(node.id);
              if (node.type !== "folder") return;
              const hit = target(event);
              if (!hit) return;
              if (hit.kind === "file") selectFile(hit.value);
              else if (hit.kind === "folder") selectFolder(hit.value);
              else toggleFolder(hit.value);
            }}
            onNodeMouseMove={(event, node) => {
              if (node.type === "service") {
                setHoverFile(null);
                setHoverFolder((current) => (current === node.id ? current : node.id));
                return;
              }
              if (node.type !== "folder") return;
              const hit = target(event);
              const file = hit?.kind === "file" ? hit.value : null;
              const folder = hit?.kind === "folder" ? hit.value : null;
              setHoverFile((current) => (current === file ? current : file));
              setHoverFolder((current) => (current === folder ? current : folder));
            }}
            onNodeMouseLeave={() => {
              setHoverFile(null);
              setHoverFolder(null);
            }}
            onPaneClick={() => {
              setSelectedFile(null);
              setSelectedFolder(null);
            }}
            nodesDraggable={false}
            nodesConnectable={false}
            edgesFocusable={false}
            elementsSelectable={false}
            onlyRenderVisibleElements
            onInit={opening}
            minZoom={0.05}
            maxZoom={2}
            attributionPosition="bottom-left"
            colorMode="dark"
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--grid-dot)" />
            <Controls showInteractive={false} position="bottom-left" />
            <MiniMap
              pannable
              zoomable
              position="bottom-right"
              nodeColor={(node) =>
                node.type === "folderSection" ? "color-mix(in oklch, var(--foreground) 6%, transparent)" : ((node as FolderFlowNode).data.color ?? SLATE)
              }
              nodeStrokeWidth={0}
              maskColor="color-mix(in oklch, var(--background) 70%, transparent)"
              className="hidden sm:block"
              style={{ width: 160, height: 110 }}
            />
          </ReactFlow>
          <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fitView({ padding: 0.04, duration: 500 })}
              className="bg-card hover:bg-accent flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium"
            >
              Show everything
            </button>
            <button
              type="button"
              onClick={fullscreen ? exitFullscreen : enterFullscreen}
              className="bg-card hover:bg-accent flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium"
            >
              {fullscreen ? <Minimize className="size-3.5" /> : <Maximize className="size-3.5" />}
              {fullscreen ? "Exit full screen" : "Full screen"}
            </button>
          </div>
          {touring ? <TourCard steps={tour} step={step!} onStep={setStep} /> : null}
          <p className="text-muted-foreground bg-card/85 pointer-events-none absolute top-3 left-3 hidden items-center gap-3 rounded-md border px-2.5 py-1 text-xs backdrop-blur sm:flex">
            <span>Point at a file to see its links</span>
            <span className="flex items-center gap-1">
              <span className="size-2 rounded-full" style={{ background: USES }} aria-hidden />
              uses
            </span>
            <span className="flex items-center gap-1">
              <span className="size-2 rounded-full" style={{ background: USED_BY }} aria-hidden />
              used by
            </span>
          </p>
          {fullscreen && showFiles ? <div className="absolute top-14 bottom-3 left-3 z-10 w-72 max-w-[calc(100vw-1.5rem)]">{fileTree}</div> : null}
          {fullscreen && (selectedFile || selectedFolder) ? (
            <div className="absolute top-14 right-3 bottom-3 z-10 w-80 max-w-[calc(100vw-1.5rem)]">{panel}</div>
          ) : null}
        </div>
      </div>
      <div className="lg:pt-10">{panel}</div>
    </div>
  );
}

export function TourCard({ steps, step, onStep }: { steps: TourStep[]; step: number; onStep: (step: number | null) => void }) {
  const here = steps[step]!;
  const last = step === steps.length - 1;
  const where = here.key.startsWith(SERVICE_PREFIX) ? null : here.key;
  return (
    <div
      className="bg-card absolute bottom-4 left-1/2 z-20 w-[min(36rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-xl border p-4 shadow-xl"
      role="dialog"
      aria-label="Follow a request"
    >
      <div className="flex items-center gap-2 text-xs">
        <span className="bg-primary text-primary-foreground rounded-full px-2 py-0.5 font-semibold tabular-nums">
          {step + 1} / {steps.length}
        </span>
        <span className="text-primary font-medium">{here.role}</span>
        <div className="ml-auto flex gap-1" aria-hidden>
          {steps.map((s, i) => (
            <span key={s.key + i} className={cn("h-1.5 w-5 rounded-full", i <= step ? "bg-primary" : "bg-muted")} />
          ))}
        </div>
        <button type="button" onClick={() => onStep(null)} className="text-muted-foreground hover:text-foreground -mr-1 grid size-7 place-items-center rounded-md" aria-label="Stop following">
          <X className="size-4" />
        </button>
      </div>
      <p className="mt-2.5 text-[15px] leading-relaxed">{here.sentence}</p>
      {where ? <p className="text-muted-foreground mt-1 truncate text-left font-mono text-[11px]" dir="rtl"><bdi>{where}</bdi></p> : null}
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onStep(step - 1)}
          disabled={step === 0}
          className="hover:bg-accent rounded-md border px-3 py-1.5 text-xs font-medium disabled:opacity-40"
        >
          Back
        </button>
        <button
          type="button"
          onClick={() => onStep(last ? null : step + 1)}
          className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-md px-3 py-1.5 text-xs font-medium"
          autoFocus
        >
          {last ? "Done" : "Next"}
        </button>
        <span className="text-muted-foreground ml-auto hidden text-[11px] sm:inline">← → to move, Esc to stop</span>
      </div>
    </div>
  );
}

function FolderPanel({
  graph,
  file,
  folder,
  fileUrl,
  onGo,
  onClose,
  summary,
}: {
  graph: ReturnType<typeof buildFolderGraph>;
  summary: (box: FolderBox) => string;
  file: string | null;
  folder: string | null;
  fileUrl: (path: string) => string | null;
  onGo: (key: string) => void;
  onClose: () => void;
}) {
  const shell = (title: string, subtitle: string, body: ReactNode) => (
    <aside className="bg-card flex max-h-[min(74vh,800px)] flex-col rounded-xl border" aria-label="Details">
      <div className="flex items-start gap-3 border-b p-4">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-mono text-[14px] leading-6 font-semibold" title={title}>
            {title}
          </h2>
          <p className="text-muted-foreground truncate font-mono text-xs" title={subtitle}>
            {subtitle}
          </p>
        </div>
        <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground -mt-1 -mr-1 grid size-8 place-items-center rounded-md" aria-label="Close details">
          <X className="size-4" />
        </button>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto p-4 text-sm">{body}</div>
    </aside>
  );

  if (file) {
    const uses = graph.imports.get(file) ?? [];
    const users = graph.usedBy.get(file) ?? [];
    const url = fileUrl(file);
    return shell(
      name(file),
      file,
      <>
        {url ? (
          <a href={url} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1.5 text-xs hover:underline">
            <ExternalLink className="size-3.5" />
            Open on GitHub
          </a>
        ) : null}
        {graph.exact ? (
          <>
            <FileList title="Uses" icon={<ArrowDownRight className="size-3.5" style={{ color: USES }} />} files={uses} empty="Imports no other file in the repository." onGo={onGo} />
            <FileList title="Used by" icon={<ArrowUpLeft className="size-3.5" style={{ color: USED_BY }} />} files={users} empty="No other file imports it." onGo={onGo} />
          </>
        ) : (
          <p className="text-muted-foreground text-xs">This map was made before ArchGit kept which file imports which. Re-analyze the project to see this file&rsquo;s links.</p>
        )}
      </>,
    );
  }

  if (folder) {
    const service = graph.services.find((x) => x.id === folder);
    const box = graph.folders.find((f) => f.id === folder);
    if (!box && !service) return null;
    const out = graph.edges.filter((e) => e.source === folder).sort((a, b) => b.count - a.count);
    const into = graph.edges.filter((e) => e.target === folder).sort((a, b) => b.count - a.count);
    const label = (id: string) =>
      id.startsWith(SERVICE_PREFIX)
        ? (graph.services.find((x) => x.id === id)?.name ?? id)
        : `${id.slice(DIR_PREFIX.length) || "/ (top level)"}/`.replace(/\/\/$/, "/");
    const list = (title: string, edges: typeof out, key: "source" | "target", empty: string) => (
      <section>
        <h3 className="text-muted-foreground mb-2 text-xs font-medium">
          {title} ({edges.length})
        </h3>
        {edges.length ? (
          <ul className="space-y-1">
            {edges.map((edge) => (
              <li key={edge.id}>
                <button type="button" onClick={() => onGo(edge[key])} className="hover:bg-accent flex w-full items-center gap-2 rounded px-1.5 py-1 text-left font-mono text-xs">
                  <FolderOpen className="text-muted-foreground size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{label(edge[key])}</span>
                  <span className="text-muted-foreground shrink-0 font-sans tabular-nums">×{edge.count}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-xs">{empty}</p>
        )}
      </section>
    );
    if (service) {
      return shell(
        service.name,
        service.store ? "Database" : "Outside service",
        <>
          <p className="text-muted-foreground text-xs leading-relaxed">{service.description}</p>
          {list("Used by folders", into, "source", "No folder was found talking to it.")}
        </>,
      );
    }
    if (!box) return null;
    return shell(
      box.dir ? `${box.dir}/` : "/ (top level)",
      `${box.files.length} file${box.files.length === 1 ? "" : "s"}`,
      <>
        <p className="text-[13px] leading-relaxed">{summary(box)}</p>
        {list("Uses folders", out, "target", "Its files import nothing from other folders.")}
        {list("Used by folders", into, "source", "No other folder imports its files.")}
        <FileList title="Files" files={box.files} empty="" onGo={onGo} />
      </>,
    );
  }

  return (
    <div className="bg-card space-y-3 rounded-xl border p-4 text-sm">
      <p className="font-medium">Reading the folders</p>
      <ul className="text-muted-foreground space-y-2.5 text-xs leading-relaxed">
        <li>
          <span className="text-foreground font-medium">Every box is a real folder</span> of the repository, listing each
          of its files, exactly as on GitHub. Each sits in its lane: Frontend, API, Backend, External services, or Docs
          &amp; setup.
        </li>
        <li>
          <span className="text-foreground font-medium">Point at a file</span> to see the files it uses (blue) and the files
          that use it (green), with an arrow from row to row. Click it to keep them and list them here.
        </li>
        <li>
          <span className="text-foreground font-medium">Arrows between folders</span> show that files in one import files in
          the other. Click a folder&rsquo;s name to see how many.
        </li>
        <li>Long folders show their first files; click &ldquo;more files&rdquo; to see the rest.</li>
      </ul>
      {!graph.exact ? (
        <p className="text-muted-foreground border-t pt-3 text-xs">
          This map was made before ArchGit kept which file imports which, so arrows are approximate. Re-analyze to see every
          file&rsquo;s links.
        </p>
      ) : null}
    </div>
  );
}

function FileList({ title, icon, files, empty, onGo }: { title: string; icon?: ReactNode; files: string[]; empty: string; onGo: (key: string) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? files : files.slice(0, 40);
  return (
    <section>
      <h3 className="text-muted-foreground mb-2 flex items-center gap-1.5 text-xs font-medium">
        {icon}
        {title} ({files.length})
      </h3>
      {files.length ? (
        <ul className="space-y-0.5">
          {shown.map((file) => (
            <li key={file}>
              <button
                type="button"
                onClick={() => onGo(file)}
                className="hover:bg-accent flex w-full items-center gap-2 rounded px-1.5 py-1 text-left font-mono text-xs"
                title={file}
              >
                <File className="text-muted-foreground size-3.5 shrink-0" />
                <span className="min-w-0 flex-1 truncate text-left" dir="rtl">
                  <bdi>{file}</bdi>
                </span>
              </button>
            </li>
          ))}
          {files.length > shown.length ? (
            <li>
              <button type="button" onClick={() => setAll(true)} className="text-primary px-1.5 py-1 text-xs hover:underline">
                Show all {files.length}
              </button>
            </li>
          ) : null}
        </ul>
      ) : empty ? (
        <p className="text-muted-foreground text-xs">{empty}</p>
      ) : null}
    </section>
  );
}
