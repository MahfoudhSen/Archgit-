import type { Architecture, ArchitectureNode, NodeType } from "./types";

/**
 * Gives every file in the repository a place on the map, so nothing in the
 * file tree is left unexplained. Files the analysis already placed stay put.
 * The rest go, in order:
 *
 * 1. Tests, CI, docs, build and deploy, assets and data files: into a
 *    supporting part of that kind ("Tests", "Docs"…), wherever they live.
 * 2. Other files next to code (a migration beside the database schema, a
 *    stylesheet beside its components): into the part that owns their folder.
 * 3. Whatever is left (settings, lock files, editor config): "Config & tooling".
 *
 * Supporting parts are marked `support`, so the map gathers them into their
 * own "Project files" section. Running it twice changes nothing.
 */

type Kind = { id: string; name: string; type: NodeType; description: string; match: (path: string) => boolean };

const base = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export const SUPPORT_KINDS: Kind[] = [
  {
    id: "tests",
    name: "Tests",
    type: "service",
    description: "Automated tests that check the app's code works, the fixtures they use, and component stories.",
    match: (p) =>
      /(^|\/)(tests?|__tests__|__mocks__|specs?|e2e|cypress|playwright|fixtures|storybook|\.storybook)\//i.test(p) ||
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
    id: "docs",
    name: "Docs",
    type: "utility",
    description: "Written guides for the project: the README, how to contribute, licence and release notes.",
    match: (p) =>
      /(^|\/)docs?\//i.test(p) ||
      /\.(md|mdx|rst|adoc|txt)$/i.test(p) ||
      /^(LICEN[CS]E|COPYING|AUTHORS|NOTICE|CHANGELOG|CODEOWNERS)(\.[a-z]+)?$/i.test(base(p)),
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
      /(^|\/)(static|public|content|locales?|i18n|lang|languages|translations|themes|quotes|layouts|dictionaries|wordlists)\//i.test(p) &&
      !/\.(py|ts|tsx|js|jsx|mjs|cjs|go|rs|rb|java|kt|php|cs)$/i.test(p),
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

export function placeEveryFile(architecture: Architecture): Architecture {
  const repoFiles = architecture.repoFiles;
  if (!repoFiles?.length) return architecture;

  const owned = new Set(architecture.nodes.flatMap((n) => n.files));
  const unowned = repoFiles.filter((p) => !owned.has(p));
  if (!unowned.length) return architecture;

  // Which parts own files in each folder (only real parts, not supporting ones).
  const owners = new Map<string, Map<string, number>>();
  for (const node of architecture.nodes) {
    if (node.support) continue;
    for (const file of node.files) {
      const dir = file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : "";
      const counts = owners.get(dir) ?? new Map<string, number>();
      counts.set(node.id, (counts.get(node.id) ?? 0) + 1);
      owners.set(dir, counts);
    }
  }

  const additions = new Map<string, string[]>();
  const add = (id: string, path: string) => additions.set(id, [...(additions.get(id) ?? []), path]);
  for (const path of unowned) {
    const kind = SUPPORT_KINDS.find((k) => k.match(path));
    if (kind) {
      add(`${SUPPORT_PREFIX}${kind.id}`, path);
      continue;
    }
    const owner = NEAR_CODE.test(path) ? nearestOwner(path, owners) : null;
    add(owner ?? `${SUPPORT_PREFIX}${(STYLES.match(path) ? STYLES : CONFIG).id}`, path);
  }

  const nodes: ArchitectureNode[] = architecture.nodes.map((node) => {
    const extra = additions.get(node.id);
    if (!extra) return node;
    additions.delete(node.id);
    const files = [...node.files, ...extra];
    return { ...node, files, fileCount: Math.max(node.fileCount, files.length) };
  });
  for (const kind of [...SUPPORT_KINDS, STYLES, CONFIG]) {
    const id = `${SUPPORT_PREFIX}${kind.id}`;
    const files = additions.get(id);
    if (!files?.length) continue;
    nodes.push({
      id,
      name: kind.name,
      type: kind.type,
      layer: "backend",
      description: kind.description,
      files: files.sort(),
      fileCount: files.length,
      concepts: [],
      support: true,
    });
  }
  return { ...architecture, nodes };
}
