import type { FolderBox } from "./folders";
import type { LaneId } from "./folders";
import type { ArchitectureNode } from "./types";

/**
 * One sentence, for a beginner, saying what a folder is for. Common folder
 * names say it best ("components", "migrations"); otherwise the part of the
 * app the folder's files belong to; otherwise its lane.
 */

const BY_NAME: [RegExp, string | Partial<Record<LaneId | "any", string>>][] = [
  [/^\.github$/, "GitHub settings for this project: issue templates and automation."],
  [/^workflows$/, "Automated jobs that run on GitHub by themselves, like running the tests on every push."],
  [/^(\.husky|\.githooks)$/, "Checks that run on a developer's computer before each commit."],
  [/^(\.vscode|\.idea|\.claude|\.cursor|\.agents|\.devcontainer)$/, "Settings for the editors and AI assistants the developers use."],
  [/^(ui|primitives)$/, "The basic building blocks of the screen: buttons, inputs, dialogs and the like."],
  [/^components?$/, "Reusable pieces of the screen, like buttons, forms and menus, that pages are built from."],
  [/^(pages|screens|views)$/, { api: "Code that answers requests, one file per area of the app.", any: "The app's screens: each file is a page people can open." }],
  [/^routes?$/, { api: "The API's endpoints: each file answers the requests for one area of the app.", backend: "The API's endpoints: each file answers the requests for one area of the app.", any: "The app's screens: each file is a page at its own address." }],
  [/^(_?layouts?|_layout)$/, "The frame around the pages: header, sidebar and navigation."],
  [/^api$/, { frontend: "Code the screens use to talk to the server.", any: "Code that receives requests from the app and sends back answers." }],
  [/^(controllers|handlers|endpoints|resolvers)$/, "Code that receives each request and decides what to do with it."],
  [/^middlewares?$/, "Code that runs on every request before it reaches its route, for things like signing in."],
  [/^hooks$/, { frontend: "Small reusable pieces of screen logic (React hooks), like loading data or tracking a form.", any: "Scripts that run at set moments while the project is set up." }],
  [/^(lib|libs|utils?|helpers|common|shared)$/, "Helper code shared across the project, so it isn't written twice."],
  [/^(models?|schemas?|entities|dto)$/, "Describes the shape of the data the app keeps, like what a user or an item contains."],
  [/^(migrations|versions|alembic)$/, "Step-by-step changes to the database's structure, applied in order."],
  [/^prisma$/, "The database schema: its tables and how they connect."],
  [/^(db|database|dal|repositories|repository|data)$/, "Code that reads and saves data in the database."],
  [/^(tests?|__tests?__|specs?|e2e|cypress|playwright)$/, "Automated tests that check the code still works after changes."],
  [/^(fixtures|mocks|__mocks__)$/, "Sample data the tests use."],
  [/^core$/, "The central setup: settings, the database connection and security."],
  [/^(config|configs|settings|constants)$/, "Settings and fixed values the app reads when it runs."],
  [/^services?$/, "Where the backend does its main work, separate from the code that receives requests."],
  [/^(auth|authentication|session|sessions)$/, "Signing in, and checking who is allowed to do what."],
  [/^(client|sdk)$/, "Code the frontend uses to talk to the API."],
  [/^(store|stores|state|states|redux|context)$/, "Data the screen keeps in memory while the app is open."],
  [/^(types|typings|interfaces|@types)$/, "Type definitions: descriptions of the shape of the data, used to catch mistakes."],
  [/^(public|static|assets|images|img|icons|fonts|media)$/, "Images, fonts and other files the browser loads as they are."],
  [/^(styles?|css|scss|theme|themes)$/, "Stylesheets: the colours, spacing and layout of the screens."],
  [/^(locales?|i18n|lang|languages|translations)$/, "The app's text translated into other languages."],
  [/^(emails?|email-templates|templates|mail)$/, "Templates for the emails or pages the app sends."],
  [/^(content|posts|blog|articles)$/, "Written content the site shows, like articles or blog posts."],
  [/^(scripts?|bin|tools)$/, "Helper scripts for developers: setting up, building and testing the project."],
  [/^(docs?|documentation)$/, "Written documentation for the project."],
  [/^(docker|deploy|deployment|k8s|kubernetes|helm|infra|terraform)$/, "How the app is packaged and put online."],
  [/^(workers?|jobs|queues?|tasks|cron)$/, "Work that runs in the background, outside of a request."],
];

const LANE_DEFAULT: Record<LaneId, string> = {
  frontend: "Frontend code: part of what people see and click in their browser.",
  api: "API code: it receives the app's requests and sends back answers.",
  backend: "Backend code: the work the server does behind the scenes.",
  external: "A service outside this repository.",
  docs: "Project setup and documentation, not part of the running app.",
};

export function folderSummary(folder: FolderBox, lane: LaneId, partOf: ReadonlyMap<string, ArchitectureNode>): string {
  if (!folder.dir) return "The top of the repository: the README, licence and the settings for the whole project.";
  const last = folder.dir.slice(folder.dir.lastIndexOf("/") + 1);
  if (/^\[.+\]$/.test(last)) return "Handles addresses with a changing part, like /posts/123: the part in brackets is filled in from the address.";
  if (/^\(.+\)$/.test(last)) return `Groups the ${last.slice(1, -1)} pages together without adding to their address.`;
  const key = last.toLowerCase();
  for (const [pattern, text] of BY_NAME) {
    if (!pattern.test(key)) continue;
    if (typeof text === "string") return text;
    const pick = text[lane] ?? text.any;
    if (pick) return pick;
  }
  // The part of the app most of its files belong to.
  const counts = new Map<ArchitectureNode, number>();
  for (const file of folder.files) {
    const part = partOf.get(file);
    if (part && !part.support && part.description) counts.set(part, (counts.get(part) ?? 0) + 1);
  }
  const part = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (part) return `Part of ${part.name}: ${part.description.replace(/^./, (c) => c.toLowerCase()).replace(/\.?$/, ".")}`;
  return LANE_DEFAULT[lane];
}
