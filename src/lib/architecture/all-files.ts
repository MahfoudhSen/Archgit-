import type { Architecture, ArchitectureNode, NodeType } from "./types";

type Kind = { id: string; name: string; type: NodeType; description: string; match: (path: string) => boolean };

const base = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export const SUPPORT_KINDS: Kind[] = [
  {
    id: "tests",
    name: "Tests",
    type: "service",
    description: "Automated tests that check the app's code works, the fixtures they use, and component stories.",
    match: (p) =>
      !/\.(md|mdx|rst|adoc|txt)$/i.test(p) &&
      /(^|\/)(tests?|__tests?__|__mocks__|specs?|e2e|cypress|playwright|fixtures|storybook|\.storybook)\//i.test(p) ||
      /\.stories\.[a-z0-9]+$/i.test(p) ||
      /\.(test|spec|e2e)\.[a-z0-9]+$/i.test(p) ||
      /(^|\/)(test_[^/]+\.py|[^/]+_test\.(py|go)|conftest\.py)$/i.test(p),
  },
  {
    id: "ci",
    name: "CI & automation",
    type: "worker",
    description: "Workflows that run on their own, such as tests on every push, releases and dependency updates.",
    match: (p) =>
      /^\.(github|gitlab|circleci|buildkite|husky)\//i.test(p) ||
      /(^|\/)(Jenkinsfile|\.gitlab-ci\.ya?ml|azure-pipelines\.ya?ml|\.pre-commit-config\.ya?ml|\.travis\.ya?ml|renovate\.json|\.releaserc[^/]*)$/i.test(p),
  },
  {
    id: "deploy",
    name: "Build & deploy",
    type: "worker",
    description: "How the app is built, packaged and shipped: containers, deploy settings and helper scripts.",
    match: (p) =>
      /(^|\/)(Dockerfile[^/]*|\.dockerignore|docker-compose[^/]*\.ya?ml|compose[^/]*\.ya?ml|Procfile|Makefile|vercel\.json|netlify\.toml|fly\.toml|render\.ya?ml|app\.ya?ml|nixpacks\.toml)$/i.test(p) ||
      /(^|\/)(scripts|deploy|deployment|k8s|kubernetes|helm|terraform|infra|\.devcontainer)\//i.test(p) ||
      /\.(tf|sh|bash|ps1)$/i.test(p),
  },
  {
    id: "assets",
    name: "Assets",
    type: "component",
    description: "Images, icons, fonts and other media the app shows or ships with.",
    match: (p) => /\.(png|jpe?g|gif|svg|ico|webp|avif|bmp|woff2?|ttf|otf|eot|mp4|webm|mov|mp3|wav|ogg|pdf)$/i.test(p),
  },
  {
    id: "content",
    name: "App content",
    type: "model",
    description: "Content the app loads as it runs: translations, word lists, themes, layouts and other bundled files.",
    match: (p) =>
      /(^|\/)(static|public|content|locales?|i18n|lang|languages|translations|themes|quotes|layouts|dictionaries|wordlists|templates|email-templates)\//i.test(p) &&
      !/\.(py|ts|tsx|js|jsx|mjs|cjs|go|rs|rb|java|kt|php|cs|sh|md|mdx|rst)$/i.test(p),
  },
  {
    id: "docs",
    name: "Docs",
    type: "utility",
    description: "Written guides for the project: the README, how to contribute, licence and release notes.",
    match: (p) =>
      (/(^|\/)docs?\//i.test(p) && !/\.(py|ts|tsx|js|jsx|mjs|cjs|go|rs|rb|java|kt|php|cs|vue|svelte)$/i.test(p)) ||
      /\.(md|mdx|rst|adoc|txt)$/i.test(p) ||
      /^(LICEN[CS]E|COPYING|AUTHORS|NOTICE|CHANGELOG|CODEOWNERS)(\.[a-z]+)?$/i.test(base(p)),
  },
  {
    id: "data",
    name: "Data files",
    type: "model",
    description: "Data stored in the repository, such as spreadsheets, datasets and database files.",
    match: (p) => /\.(csv|tsv|jsonl|ndjson|parquet|xlsx?|sqlite3?|db|geojson|feather|arrow)$/i.test(p),
  },
];

const STYLES: Kind = {
  id: "styles",
  name: "Styles",
  type: "component",
  description: "Stylesheets that set how the app looks: colours, spacing and layout.",
  match: (p) => /\.(css|scss|sass|less|styl)$/i.test(p),
};

const CONFIG: Kind = {
  id: "config",
  name: "Config & tooling",
  type: "utility",
  description: "Settings for the project's tools: package lists and lock files, language and linter settings, editor settings.",
  match: () => true,
};

const SUPPORT_PREFIX = "files:";

/** Folders for an editor or AI assistant's settings: always tooling, whatever the file. */
const TOOL_DIRS = /^\.(claude|vscode|idea|cursor|agents|zed|fleet|windsurf|continue|editorconfig)\//i;

/** Folders that hold several apps, so the app is the folder below. */
const CONTAINER_DIRS = new Set(["packages", "apps", "services", "libs", "modules", "projects"]);

/**
 * The app folder a file lives in ("backend", "packages/funbox"), or "" for the
 * top of the repository and its dot folders (.github, .claude).
 */
export function appFolder(path: string): string {
  const parts = path.split("/").slice(0, -1);
  if (!parts.length || parts[0]!.startsWith(".")) return "";
  return CONTAINER_DIRS.has(parts[0]!) && parts.length > 1 ? `${parts[0]}/${parts[1]}` : parts[0]!;
}

/** The app folder a supporting box stands for ("frontend"), or "" for the top of the repository. */
export function supportFolder(node: ArchitectureNode): string {
  const at = node.id.indexOf("@");
  return node.support && at >= 0 ? node.id.slice(at + 1) : "";
}

/** The kind of a file the analysis didn't place: tests, docs, config… */
function kindOf(path: string): Kind {
  if (TOOL_DIRS.test(path)) return CONFIG;
  return SUPPORT_KINDS.find((k) => k.match(path)) ?? (STYLES.match(path) ? STYLES : CONFIG);
}

/** Code-like files that belong with the code around them rather than in "Config & tooling". */
const NEAR_CODE = /\.(css|scss|sass|less|styl|html?|vue|svelte|astro|sql|graphql|gql|proto|prisma|mako|j2|jinja2?|hbs|ejs|pug|po|mo|ftl|xml|json|ya?ml|toml|ini|cfg)$|\.(py|ts|tsx|js|jsx|mjs|cjs|go|rs|rb|java|kt|swift|php|cs|c|h|cpp|hpp|ex|exs|dart|scala|lua)$/i;

/** The part owning the most files directly in a folder, looking up at most two levels. */
function nearestOwner(path: string, owners: Map<string, Map<string, number>>): string | null {
  const parts = path.split("/").slice(0, -1);
  for (let depth = parts.length; depth >= Math.max(1, parts.length - 2); depth--) {
    const dir = parts.slice(0, depth).join("/");
    const counts = owners.get(dir);
    if (!counts?.size) continue;
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
  }
  return null;
}

const ORDER = [...SUPPORT_KINDS, STYLES, CONFIG];

/**
 * Gives every file in the repository a place on the map, so nothing in the
 * file tree is left unexplained. Files the analysis already placed stay put.
 * Code-like files next to a part join that part. The rest are grouped by kind
 * (Tests, Docs, Config & tooling…) within the app folder they live in, so a
 * file in frontend/ always leads to a box for frontend/, never to one that
 * mixes in backend files. Running it twice changes nothing.
 */
export function placeEveryFile(architecture: Architecture): Architecture {
  const repoFiles = architecture.repoFiles;
  if (!repoFiles?.length) return architecture;

  const owned = new Set(architecture.nodes.flatMap((n) => n.files));
  const unowned = repoFiles.filter((p) => !owned.has(p));
  if (!unowned.length) return architecture;

  // Which parts own files in each folder (only real parts, not supporting ones),
  // and which side (frontend, backend…) each app folder mostly is.
  const owners = new Map<string, Map<string, number>>();
  const sides = new Map<string, Map<ArchitectureNode["layer"], number>>();
  for (const node of architecture.nodes) {
    if (node.support || node.layer === "external") continue;
    for (const file of node.files) {
      const dir = file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : "";
      const counts = owners.get(dir) ?? new Map<string, number>();
      counts.set(node.id, (counts.get(node.id) ?? 0) + 1);
      owners.set(dir, counts);
      const folder = appFolder(file);
      const side = sides.get(folder) ?? new Map();
      side.set(node.layer, (side.get(node.layer) ?? 0) + 1);
      sides.set(folder, side);
    }
  }

  const additions = new Map<string, string[]>();
  const supportKind = new Map<string, { kind: Kind; folder: string }>();
  for (const path of unowned) {
    const kind = kindOf(path);
    // Content, styles and settings next to a part's code belong to that part
    // (email templates beside the email code); tests, docs and the like never do.
    const supporting = kind !== CONFIG && kind !== STYLES && kind.id !== "content";
    const owner = !supporting && !TOOL_DIRS.test(path) && NEAR_CODE.test(path) ? nearestOwner(path, owners) : null;
    let id = owner;
    if (!id) {
      // Only folders holding the app's own code count; the rest sit at the top.
      const folder = sides.has(appFolder(path)) ? appFolder(path) : "";
      id = `${SUPPORT_PREFIX}${kind.id}${folder ? `@${folder}` : ""}`;
      supportKind.set(id, { kind, folder });
    }
    additions.set(id, [...(additions.get(id) ?? []), path]);
  }

  const nodes: ArchitectureNode[] = architecture.nodes.map((node) => {
    const extra = additions.get(node.id);
    if (!extra) return node;
    additions.delete(node.id);
    const files = [...node.files, ...extra];
    return { ...node, files, fileCount: Math.max(node.fileCount, files.length) };
  });
  const fresh = [...additions].map(([id, files]) => ({ id, files, ...supportKind.get(id)! }));
  fresh.sort((a, b) => a.folder.localeCompare(b.folder) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  for (const { id, files, kind, folder } of fresh) {
    const side = [...(sides.get(folder) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "backend";
    nodes.push({
      id,
      name: kind.name,
      type: kind.type,
      layer: side,
      description: `${kind.description} In ${folder ? `${folder}/` : "the top of the repository"}.`,
      files: files.sort(),
      fileCount: files.length,
      concepts: [],
      support: true,
    });
  }
  return { ...architecture, nodes };
}
