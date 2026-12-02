import { appFolder } from "./all-files";
import type { FolderGraph, LaneId } from "./folders";
import { isService } from "./folders";
import type { Architecture, ArchitectureNode } from "./types";

/**
 * The System view: the codebase drawn the way an engineer sketches a system on
 * a whiteboard. Five columns, left to right in the order a request travels: the
 * person using it, the frontend apps, the API, the backend code, and the
 * databases and outside services (with the code that talks to the database). A handful of boxes, each with what it's
 * built with, where it lives, its real screens, routes or data, and one plain
 * sentence; arrows that say what happens.
 *
 * Everything comes from the analysis of the code. A box or arrow the code
 * doesn't show is not drawn.
 */

export type SystemKind = "person" | "web" | "api" | "service" | "data" | "database" | "outside";

export type SystemLine = { text: string; muted?: boolean };

export type SystemBox = {
  id: string;
  kind: SystemKind;
  /** 0 person, 1 frontend, 2 API, 3 backend, 4 data and outside services. */
  column: number;
  title: string;
  /** What it's built with: "React · Vite", "FastAPI". */
  tech: string | null;
  /** The folder it lives in, like "frontend/". */
  where: string | null;
  /** Its screens, routes, data or parts, ready to show. */
  lines: SystemLine[];
  summary: string;
  /** The real files inside, for opening it in the Folders view. */
  files: string[];
  /** The map's parts it stands for. */
  partIds: string[];
};

export type SystemArrow = {
  id: string;
  from: string;
  to: string;
  /** What happens, in a few words: "sends requests", "reads & writes". */
  label: string;
  /** A real example from the code, like "/api/v1/items". */
  detail: string | null;
  /** How many connections in the code it stands for. */
  count: number;
};

export type SystemDiagram = {
  boxes: SystemBox[];
  arrows: SystemArrow[];
  /** Plain notes about what isn't there: "No frontend was found in this repository." */
  notes: string[];
};

// Data access is code, but it sits beside the databases it talks to.
const COLUMN: Record<SystemKind, number> = { person: 0, web: 1, api: 2, service: 3, data: 4, database: 4, outside: 4 };
const MAX_SERVICE_BOXES = 4;
const MAX_LINES = 11;
const MAX_ARROWS_PER_BOX = 4;
const ROUTE = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\S/;
/** Shapes of data that aren't stored: inputs and outputs of the API. */
const NOT_STORED = /(Create|Update|Public|Base|Register|Input|Output|Request|Response|Schema|Payload|Message|Token|Dto|DTO|Props|Params)s?$/;

const isStore = (node: ArchitectureNode) =>
  node.type === "database" || /\b(db|database|sql|postgres|postgresql|mysql|mongo|mongodb|redis|firestore|firebase|dynamo|sqlite|supabase)\b/i.test(node.name);
const isDataAccess = (node: ArchitectureNode) => node.layer === "data" || node.type === "model";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const firstSentence = (text: string) => (text.match(/^.*?[.!?](\s|$)/)?.[0] ?? text).trim().replace(/([^.!?])$/, "$1.");

/** What a frontend or API is built with, from the files the repository has. */
function techOf(files: string[], all: ReadonlySet<string>, kind: "web" | "api"): string | null {
  const has = (re: RegExp) => files.some((f) => re.test(f));
  const repoHas = (re: RegExp) => [...all].some((f) => re.test(f));
  const parts: string[] = [];
  if (kind === "web") {
    if (repoHas(/(^|\/)next\.config\.\w+$/)) parts.push("Next.js");
    else if (has(/\.tsx$|\.jsx$/)) parts.push("React");
    if (has(/\.vue$/)) parts.push("Vue");
    if (has(/\.svelte$/)) parts.push("Svelte");
    if (has(/\.astro$/)) parts.push("Astro");
    if (repoHas(/(^|\/)vite\.config\.\w+$/) && !parts.includes("Next.js")) parts.push("Vite");
    if (!parts.length && has(/\.ts$/)) parts.push("TypeScript");
  } else {
    if (repoHas(/(^|\/)next\.config\.\w+$/) && has(/(^|\/)(app|pages)\/api\//)) parts.push("Next.js API routes");
    else if (has(/\.py$/)) parts.push("Python");
    else if (has(/\.go$/)) parts.push("Go");
    else if (has(/\.(ts|js|mjs)$/)) parts.push("Node.js");
    else if (has(/\.(java|kt)$/)) parts.push("JVM");
  }
  return parts.length ? parts.join(" · ") : null;
}

/** The folder most of these files sit under, shown as "frontend/" or "backend/app/api/". */
function mainFolder(files: string[]): string | null {
  if (!files.length) return null;
  const dirs = files.map((f) => f.split("/").slice(0, -1));
  let common = dirs[0]!;
  for (const dir of dirs) {
    let i = 0;
    while (i < common.length && i < dir.length && common[i] === dir[i]) i++;
    common = common.slice(0, i);
  }
  if (common.length) return `${common.join("/")}/`;
  // Mostly in one top folder (a few shared files elsewhere): name that folder.
  const tops = new Map<string, number>();
  for (const dir of dirs) if (dir[0]) tops.set(dir[0], (tops.get(dir[0]) ?? 0) + 1);
  const top = [...tops].sort((a, b) => b[1] - a[1])[0];
  return top && top[1] >= files.length * 0.7 ? `${top[0]}/` : null;
}

/** What an arrow means, from the kinds of box it joins. */
function verbFor(from: SystemBox, to: SystemBox, relationships: Set<string>): string {
  if (to.kind === "api") return "sends requests";
  if (to.kind === "database") return "reads & writes";
  if (to.kind === "data") return "uses the data";
  if (to.kind === "outside") {
    const name = to.title.toLowerCase();
    if (/stripe|paypal|lemon|paddle|payment/.test(name)) return "takes payments";
    if (/mail|smtp|postmark|resend|sendgrid|mailgun|ses\b/.test(name)) return "sends emails";
    if (/auth|clerk|auth0|okta|cognito/.test(name)) return "signs people in";
    if (/openai|anthropic|claude|gemini|\bai\b|llm/.test(name)) return "asks AI";
    if (/s3|storage|cloudinary|upload|blob/.test(name)) return "stores files";
    if (/github/.test(name)) return "calls GitHub";
    if (/sentry|posthog|analytics|datadog|log/.test(name)) return "reports events";
    return "calls";
  }
  if (to.kind === "service") {
    if (/auth|security|session|login/i.test(to.title)) return "checks sign-in";
    if (relationships.has("authenticates") && to.partIds.length === 1) return "checks sign-in";
    return from.kind === "web" ? "uses" : "hands work to";
  }
  return "uses";
}

const DETAIL_ROUTE = /^\/[\w\-/{}:.[\]]+$/;

export function buildSystem(architecture: Architecture, graph: FolderGraph): SystemDiagram {
  const allFiles = new Set(architecture.repoFiles ?? architecture.nodes.flatMap((n) => n.files));
  const laneOfFile = new Map<string, LaneId>();
  for (const section of graph.sections) {
    for (const id of section.folderIds) for (const file of graph.folders.find((f) => f.id === id)?.files ?? []) laneOfFile.set(file, section.lane);
  }
  const laneOf = (node: ArchitectureNode): LaneId => {
    const counts = new Map<LaneId, number>();
    for (const file of node.files) {
      const lane = laneOfFile.get(file);
      if (lane) counts.set(lane, (counts.get(lane) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "docs";
  };

  const parts = architecture.nodes.filter((n) => !n.support);
  const degree = new Map<string, number>();
  for (const edge of architecture.edges) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
  }
  const weight = (n: ArchitectureNode) => (degree.get(n.id) ?? 0) * 2 + Math.log2(1 + n.files.length);

  // Which box each part goes in.
  const boxOfPart = new Map<string, string>();
  const groups = new Map<string, { kind: SystemKind; app: string; nodes: ArchitectureNode[] }>();
  const put = (key: string, kind: SystemKind, app: string, node: ArchitectureNode) => {
    const group = groups.get(key) ?? { kind, app, nodes: [] };
    group.nodes.push(node);
    groups.set(key, group);
    boxOfPart.set(node.id, key);
  };
  const backend: ArchitectureNode[] = [];
  for (const node of parts) {
    if (isService(node)) {
      put(`box:${node.id}`, isStore(node) ? "database" : "outside", "", node);
      continue;
    }
    if (!node.files.length) continue;
    const lane = laneOf(node);
    const app = appFolder(node.files[0]!);
    if (lane === "frontend") put(`web:${app}`, "web", app, node);
    else if (lane === "api") put(`api:${app}`, "api", app, node);
    else if (lane === "backend") {
      if (isDataAccess(node)) put("data", "data", "", node);
      else backend.push(node);
    }
  }
  // The few backend parts that matter most get their own box; the rest share one.
  // Real work (services, auth, background jobs) before shared helpers and setup.
  const kindRank = (n: ArchitectureNode) => (n.type === "service" || n.type === "auth" || n.type === "worker" ? 0 : 1);
  const ranked = [...backend]
    .filter((n) => !/^(app entry|configuration|config)$/i.test(n.name) || backend.length <= MAX_SERVICE_BOXES)
    .sort((a, b) => kindRank(a) - kindRank(b) || weight(b) - weight(a) || a.name.localeCompare(b.name));
  for (const node of backend) if (!ranked.includes(node)) ranked.push(node);
  for (const node of ranked.slice(0, MAX_SERVICE_BOXES)) put(`svc:${node.id}`, "service", appFolder(node.files[0]!), node);
  for (const node of ranked.slice(MAX_SERVICE_BOXES)) put("svc:other", "service", "", node);

  // Small frontend folders without screens of their own (shared components,
  // hooks, an email template package) belong to the main web app.
  const webGroups = [...groups].filter(([, g]) => g.kind === "web");
  const size = (g: { nodes: ArchitectureNode[] }) => g.nodes.reduce((n, node) => n + node.files.length, 0);
  const mainWeb = [...webGroups].sort((a, b) => Number(b[1].nodes.some((n) => n.type === "page")) - Number(a[1].nodes.some((n) => n.type === "page")) || size(b[1]) - size(a[1]))[0];
  if (mainWeb) {
    for (const [key, group] of webGroups) {
      if (key === mainWeb[0]) continue;
      const ownScreens = group.nodes.filter((n) => n.type === "page").length >= 2;
      if (ownScreens && size(group) >= size(mainWeb[1]) / 4) continue;
      // A separate package (packages/emails) stays its own box; loose folders of one app join it.
      if (/^(packages|apps|libs|modules|projects)\//.test(group.app)) continue;
      mainWeb[1].nodes.push(...group.nodes);
      for (const node of group.nodes) boxOfPart.set(node.id, mainWeb[0]);
      groups.delete(key);
    }
  }
  const webApps = [...groups.values()].filter((g) => g.kind === "web" && g.nodes.some((n) => n.type === "page")).length;
  const apiApps = [...groups.values()].filter((g) => g.kind === "api").length;

  const boxes: SystemBox[] = [];
  for (const [id, group] of groups) {
    const files = group.nodes.flatMap((n) => n.files);
    const lines: SystemLine[] = [];
    let title: string;
    let summary: string;
    let tech: string | null = null;
    const appLabel = group.app ? group.app.split("/").at(-1)! : "";
    switch (group.kind) {
      case "web": {
        // The main web app is the one with screens, or else the biggest frontend.
        const hasScreens = group.nodes.some((n) => n.type === "page") || (mainWeb !== undefined && id === mainWeb[0]);
        title = !hasScreens && appLabel ? appLabel : webApps > 1 && appLabel ? `${appLabel} app` : "Web app";
        tech = techOf(files, allFiles, "web");
        const screens = group.nodes.filter((n) => n.type === "page").sort((a, b) => weight(b) - weight(a));
        if (screens.length) {
          lines.push({ text: plural(screens.length, "screen"), muted: true });
          for (const screen of screens.slice(0, 7)) lines.push({ text: screen.name.replace(/\s+pages?$/i, "") });
          if (screens.length > 7) lines.push({ text: `+ ${screens.length - 7} more`, muted: true });
        } else {
          lines.push({ text: plural(group.nodes.length, "part"), muted: true });
          for (const node of group.nodes.slice(0, 6)) lines.push({ text: node.name });
        }
        summary = hasScreens ? "What people see and click in their browser." : "Frontend code shared by the app.";
        break;
      }
      case "api": {
        title = apiApps > 1 && appLabel ? `${appLabel} API` : "API server";
        tech = techOf(files, allFiles, "api");
        const areas = group.nodes
          .map((n) => ({ name: n.name.replace(/\s+(API|endpoints)$/i, ""), routes: (n.highlights ?? []).filter((h) => ROUTE.test(h)), node: n }))
          .sort((a, b) => b.routes.length - a.routes.length || weight(b.node) - weight(a.node));
        const total = areas.reduce((sum, a) => sum + a.routes.length, 0);
        lines.push({ text: total >= areas.length / 2 ? `${plural(total, "route")} in ${plural(areas.length, "area")}` : plural(areas.length, "area"), muted: true });
        let shown = 0;
        for (const area of areas) {
          if (lines.length >= MAX_LINES) break;
          shown += 1;
          if (!area.routes.length) {
            lines.push({ text: area.name });
            continue;
          }
          lines.push({ text: area.name.toLowerCase(), muted: true });
          for (const route of area.routes.slice(0, 2)) lines.push({ text: route });
          if (area.routes.length > 2) lines.push({ text: `+ ${area.routes.length - 2} more`, muted: true });
        }
        if (areas.length > shown) lines.push({ text: `+ ${areas.length - shown} more areas`, muted: true });
        summary = "Receives the app's requests and sends back answers.";
        break;
      }
      case "data": {
        title = "Data access";
        const models = [...new Set(group.nodes.flatMap((n) => n.highlights ?? []).filter((h) => /^[A-Z][A-Za-z0-9]+$/.test(h) && !NOT_STORED.test(h)))];
        if (models.length) {
          lines.push({ text: "models", muted: true });
          lines.push({ text: models.slice(0, 6).join(" · ") });
          if (models.length > 6) lines.push({ text: `+ ${models.length - 6} more`, muted: true });
        } else {
          for (const node of group.nodes.slice(0, 3)) lines.push({ text: node.name });
        }
        summary = "Describes the app's data and talks to the database.";
        break;
      }
      case "service": {
        if (id === "svc:other") {
          title = "Other backend code";
          lines.push({ text: plural(group.nodes.length, "part"), muted: true });
          for (const node of group.nodes.slice(0, 5)) lines.push({ text: node.name });
          if (group.nodes.length > 5) lines.push({ text: `+ ${group.nodes.length - 5} more`, muted: true });
          summary = "Shared helpers and smaller pieces of the backend.";
        } else {
          const node = group.nodes[0]!;
          title = node.name;
          const names = (node.highlights ?? []).filter((h) => !ROUTE.test(h)).slice(0, 3);
          if (names.length) lines.push({ text: names.join(" · ") });
          summary = node.description ? firstSentence(node.description) : "Backend code.";
        }
        break;
      }
      default: {
        const node = group.nodes[0]!;
        title = node.name;
        summary = node.description ? firstSentence(node.description) : group.kind === "database" ? "Stores the app's data." : "A service outside this repository.";
      }
    }
    boxes.push({
      id,
      kind: group.kind,
      column: COLUMN[group.kind],
      title,
      tech,
      where: mainFolder(files),
      lines,
      summary,
      files,
      partIds: group.nodes.map((n) => n.id),
    });
  }

  // Arrows: the code's connections between parts, gathered between boxes, only
  // ever left to right, the way a request travels.
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const gathered = new Map<string, { from: string; to: string; count: number; relationships: Set<string>; details: string[] }>();
  for (const edge of architecture.edges) {
    const from = boxOfPart.get(edge.source);
    const to = boxOfPart.get(edge.target);
    if (!from || !to || from === to) continue;
    const a = byId.get(from)!;
    const b = byId.get(to)!;
    if (b.column < a.column) continue;
    if (b.column === a.column && !(a.kind === "data" && b.kind === "database")) continue;
    const key = `${from}->${to}`;
    const entry = gathered.get(key) ?? { from, to, count: 0, relationships: new Set<string>(), details: [] };
    entry.count += edge.weight ?? 1;
    entry.relationships.add(edge.relationship);
    for (const symbol of edge.symbols ?? []) if (DETAIL_ROUTE.test(symbol) && !entry.details.includes(symbol)) entry.details.push(symbol);
    gathered.set(key, entry);
  }
  // A calm diagram: the arrows that tell the story first, a few per box.
  const priority = (from: SystemBox, to: SystemBox) => {
    if (from.kind === "web" && to.kind === "api") return 0;
    if (from.kind === "api") return 1;
    if (to.kind === "database" || to.kind === "outside") return from.kind === "web" ? 4 : 2;
    if (to.kind === "data") return 3;
    return 5;
  };
  const sendsRequests = new Set([...gathered.values()].filter((g) => byId.get(g.from)!.kind === "web" && byId.get(g.to)!.kind === "api").map((g) => g.from));
  const perBox = new Map<string, number>();
  const arrows: SystemArrow[] = [];
  for (const g of [...gathered.values()].sort((a, b) => priority(byId.get(a.from)!, byId.get(a.to)!) - priority(byId.get(b.from)!, byId.get(b.to)!) || b.count - a.count)) {
    const from = byId.get(g.from)!;
    const to = byId.get(g.to)!;
    // A web app that calls the API reaches the backend through it, not around it.
    if (from.kind === "web" && to.kind === "service" && sendsRequests.has(from.id)) continue;
    // Long jumps across the whole diagram only when a box has no other way to connect.
    if (to.column - from.column >= 2 && !(from.kind === "api" && to.column === 4) && (perBox.get(g.from) ?? 0) > 0) continue;
    if ((perBox.get(g.from) ?? 0) >= MAX_ARROWS_PER_BOX) continue;
    perBox.set(g.from, (perBox.get(g.from) ?? 0) + 1);
    arrows.push({ id: `${g.from}->${g.to}`, from: g.from, to: g.to, label: verbFor(from, to, g.relationships), detail: g.details[0] ?? null, count: g.count });
  }

  // Backend boxes nothing connects to say little on their own: they join the rest.
  const connected = new Set(arrows.flatMap((a) => [a.from, a.to]));
  const lonely = boxes.filter((b) => b.kind === "service" && b.id !== "svc:other" && !connected.has(b.id));
  if (lonely.length) {
    let other = boxes.find((b) => b.id === "svc:other");
    if (!other) {
      other = { id: "svc:other", kind: "service", column: 3, title: "Other backend code", tech: null, where: null, lines: [], summary: "Shared helpers and smaller pieces of the backend.", files: [], partIds: [] };
      boxes.push(other);
    }
    for (const box of lonely) {
      other.files.push(...box.files);
      other.partIds.push(...box.partIds);
      boxes.splice(boxes.indexOf(box), 1);
    }
    const names = other.partIds.map((id) => parts.find((p) => p.id === id)?.name).filter((n): n is string => Boolean(n));
    other.where = mainFolder(other.files);
    other.lines = [{ text: plural(names.length, "part"), muted: true }, ...names.slice(0, 5).map((text) => ({ text })), ...(names.length > 5 ? [{ text: `+ ${names.length - 5} more`, muted: true }] : [])];
  }

  // The person at the start of every story, when there's something to use.
  const webs = boxes.filter((b) => b.kind === "web" && b.summary.startsWith("What people"));
  if (webs.length) {
    boxes.unshift({
      id: "person",
      kind: "person",
      column: 0,
      title: "Person",
      tech: null,
      where: null,
      lines: [{ text: "in a browser", muted: true }],
      summary: "Someone using the app.",
      files: [],
      partIds: [],
    });
    for (const web of webs) arrows.unshift({ id: `person->${web.id}`, from: "person", to: web.id, label: "uses", detail: null, count: 1 });
  }

  const notes: string[] = [];
  if (!boxes.some((b) => b.kind === "web")) notes.push("No frontend was found: this looks like a library, a command-line tool or a backend on its own.");
  if (!boxes.some((b) => b.kind === "api")) notes.push("No API routes were found.");
  if (!boxes.some((b) => b.kind === "database")) notes.push("No database was found in the code or its dependencies.");
  return { boxes, arrows, notes };
}
