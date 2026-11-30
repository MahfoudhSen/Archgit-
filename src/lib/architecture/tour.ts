import type { FolderGraph } from "./folders";
import { SERVICE_PREFIX } from "./folders";
import type { Architecture, ArchitectureEdge, ArchitectureNode } from "./types";

/**
 * "Follow a request": one trip through the app, told step by step. It starts
 * on a screen in the frontend, goes to the API code that answers it, through
 * the backend code that does the work, and ends at the database (or the
 * outside service) where the data lives.
 *
 * Each step names one real file (or the outside service), chosen so that
 * consecutive steps are joined by a real import wherever the code has one.
 */

export type TourStep = {
  /** A file path, or a service id ("ext:…"). */
  key: string;
  /** Where the arrow into this step starts: the previous step's key. */
  from: string | null;
  /** Short name for the step: "Screen", "API", "Backend", "Database". */
  role: string;
  sentence: string;
};

const name = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const GENERIC = new Set("app api apis src lib libs routes route router backend frontend server client components component pages page index main core common shared utils util other ts tsx py js".split(" "));
/** The meaningful words of a name or path, singular: "Items API" and "items.tsx" share "item". */
const words = (text: string) =>
  new Set((text.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((w) => !GENERIC.has(w)).map((w) => w.replace(/(ies)$/, "y").replace(/s$/, "")));
const isStore = (node: ArchitectureNode) =>
  node.type === "database" || (node.layer === "external" && /\b(db|database|sql|postgres|postgresql|mysql|mongo|mongodb|redis|firestore|dynamo|sqlite|supabase)\b/i.test(node.name));
const isDataAccess = (node: ArchitectureNode) => node.layer === "data" || node.type === "model" || node.type === "database";

/** The route an edge names, like "/api/posts", when the analysis found one. */
const routeOf = (edge: ArchitectureEdge | undefined) => edge?.symbols?.find((s) => s.startsWith("/")) ?? null;

export function requestTour(architecture: Architecture, graph: FolderGraph): TourStep[] {
  const nodes = architecture.nodes.filter((n) => !n.support);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out = new Map<string, ArchitectureEdge[]>();
  for (const edge of architecture.edges) {
    if (!byId.has(edge.source) || !byId.has(edge.target)) continue;
    out.set(edge.source, [...(out.get(edge.source) ?? []), edge]);
  }
  // Screens and APIs as the Folders view shows them: by the lane their files sit in.
  const laneOfFile = new Map<string, string>();
  for (const section of graph.sections) for (const id of section.folderIds) for (const file of graph.folders.find((f) => f.id === id)?.files ?? []) laneOfFile.set(file, section.lane);
  const mostlyIn = (node: ArchitectureNode, lane: string) => node.files.filter((f) => laneOfFile.get(f) === lane).length > node.files.length / 2;
  const screens = nodes.filter((n) => n.layer === "frontend" && n.files.length && mostlyIn(n, "frontend"));
  const apis = nodes.filter((n) => n.layer === "api" && n.files.length && mostlyIn(n, "api"));
  if (!apis.length) return [];

  // From an API part, the best way down to where the data lives: ending in a
  // database if possible, through real work (a service) if possible, short.
  const downFrom = (start: ArchitectureNode): ArchitectureNode[] | null => {
    let best: { path: ArchitectureNode[]; score: number } | null = null;
    const walk = (path: ArchitectureNode[]) => {
      const last = path.at(-1)!;
      if (path.length > 1 && (isStore(last) || isDataAccess(last))) {
        const score = (isStore(last) ? 6 : 0) + (path.some((n) => n.type === "service" || n.type === "auth") ? 3 : 0) - path.length;
        if (!best || score > best.score) best = { path, score };
        if (isStore(last)) return;
      }
      if (path.length >= 5) return;
      for (const edge of out.get(last.id) ?? []) {
        const node = byId.get(edge.target)!;
        // Downward only: no screens, no second API, and past data access only to the database itself.
        if (node.layer === "frontend" || node.layer === "api" || path.includes(node)) continue;
        if (path.length > 1 && isDataAccess(last) && !isStore(node)) continue;
        walk([...path, node]);
      }
    };
    walk([start]);
    return (best as { path: ArchitectureNode[] } | null)?.path ?? null;
  };

  // A screen and the API it calls: a real call when the analysis found one, else
  // the screen and API whose names have the most in common ("Items" and "Items API").
  type Pick = { screen: ArchitectureNode | null; api: ArchitectureNode; edge?: ArchitectureEdge; down: ArchitectureNode[]; match?: number };
  const picks: Pick[] = [];
  for (const screen of screens) {
    for (const edge of out.get(screen.id) ?? []) {
      const api = byId.get(edge.target)!;
      if (api.layer !== "api") continue;
      const down = downFrom(api);
      if (down) picks.push({ screen, api, edge, down });
    }
  }
  if (!picks.length) {
    for (const api of apis) {
      const down = downFrom(api);
      if (!down) continue;
      const apiWords = words(`${api.name} ${api.files.join(" ")}`);
      const scored = screens
        .map((s) => ({ s, score: [...words(`${s.name} ${s.files.join(" ")}`)].filter((w) => apiWords.has(w)).length + (s.type === "page" ? 0.5 : 0) }))
        .sort((a, b) => b.score - a.score)[0];
      picks.push({ screen: scored?.s ?? null, api, down, match: scored?.score ?? 0 });
    }
  }
  if (!picks.length) return [];
  // The best trip reaches a database through real work, starting from a screen.
  const best = picks.sort(
    (a, b) =>
      Number(isStore(b.down.at(-1)!)) - Number(isStore(a.down.at(-1)!)) ||
      Number(Boolean(b.screen)) - Number(Boolean(a.screen)) ||
      Number(Boolean(b.edge)) - Number(Boolean(a.edge)) ||
      (b.match ?? 0) - (a.match ?? 0) ||
      Number(b.down.some((n) => n.type === "service")) - Number(a.down.some((n) => n.type === "service")) ||
      a.down.length - b.down.length,
  )[0]!;

  // One file per step, joined by real imports where the code has them.
  const imports = graph.imports;
  const linked = (from: string, files: string[]) => files.find((f) => imports.get(from)?.includes(f));
  const chain: ArchitectureNode[] = [...(best.screen ? [best.screen] : []), ...best.down];
  const keys: string[] = [];
  const route = routeOf(best.edge);
  for (let i = 0; i < chain.length; i++) {
    const node = chain[i]!;
    if (node.layer === "external" || !node.files.length) {
      keys.push(`${SERVICE_PREFIX}${node.id}`);
      continue;
    }
    const previous = keys.at(-1);
    const next = chain[i + 1];
    const fromPrevious = previous && !previous.startsWith(SERVICE_PREFIX) ? linked(previous, node.files) : undefined;
    const towardNext = next ? node.files.find((f) => next.files.some((g) => imports.get(f)?.includes(g))) : undefined;
    const byRoute = route && node.layer === "api" ? node.files.find((f) => words(f).has(route.split("/").filter(Boolean).at(-1)?.replace(/[^a-z]/gi, "").toLowerCase() ?? "")) : undefined;
    const target = words(`${route ?? ""} ${best.api.name} ${best.api.files.join(" ")}`);
    const screenFiles = node === best.screen ? node.files.filter((f) => /\.(tsx|jsx|vue|svelte|astro|html)$/.test(f)) : [];
    const screenFile = screenFiles.find((f) => [...words(name(f))].some((w) => target.has(w))) ?? screenFiles[0];
    keys.push(screenFile ?? fromPrevious ?? byRoute ?? towardNext ?? node.files[0]!);
  }

  return chain.map((node, i) => {
    const key = keys[i]!;
    const file = key.startsWith(SERVICE_PREFIX) ? null : name(key);
    let role: string;
    let sentence: string;
    if (i === 0 && node === best.screen) {
      role = "Screen";
      sentence =
        node.type === "page"
          ? `Someone opens the ${node.name.replace(/\s+pages?$/i, "")} page in their browser. What they see is drawn by ${file}.`
          : `Someone clicks something in the app. That part of the screen is drawn by ${file}.`;
    } else if (node.layer === "api") {
      role = "API";
      sentence = best.screen && i === 1
        ? `The screen asks the server for something${route ? ` at ${route}` : ""}. ${file} is the API code that receives that request.`
        : `Next, ${file} is API code that receives the request and decides what to do with it.`;
    } else if (isStore(node)) {
      role = "Database";
      sentence = `Last stop: the data is read from or saved in ${node.name}. Then the answer travels back the same way to the screen.`;
    } else if (node.layer === "external") {
      role = "Outside service";
      sentence = `${node.name}, a service outside this repository, is called to finish the job.`;
    } else if (node.type === "auth") {
      role = "Backend";
      sentence = `Next, ${file} checks who is asking, so only people who are allowed get through.`;
    } else if (isDataAccess(node)) {
      role = "Data";
      sentence = `Then ${file} describes the data and turns the request into a database query.`;
    } else {
      role = "Backend";
      sentence = `Then ${file} does the actual work: ${node.description.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())}.`;
    }
    if (i === chain.length - 1 && role !== "Database") sentence += " From here the answer travels back the same way to the screen.";
    return { key, from: i ? keys[i - 1]! : null, role, sentence };
  });
}
