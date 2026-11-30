import picomatch from "picomatch";

/**
 * Which repository files ArchGit may look at (spec 19).
 *
 * Three layers, checked in order:
 *  1. Secret files are always excluded and cannot be re-enabled.
 *  2. Default ignore rules skip dependencies, build output and binaries.
 *  3. Each project can add its own ignore patterns (gitignore-style globs).
 */

/** Never ingested, whatever the project settings say. */
export const SECRET_PATTERNS = [
  "**/.env",
  "**/.env.*",
  "**/*.env",
  "**/.envrc",
  "**/*.pem",
  "**/*.key",
  "**/*.p12",
  "**/*.pfx",
  "**/*.jks",
  "**/*.keystore",
  "**/*.kdbx",
  "**/*.tfstate",
  "**/*.tfstate.*",
  "**/*.tfvars",
  "**/id_rsa*",
  "**/id_dsa*",
  "**/id_ecdsa*",
  "**/id_ed25519*",
  "**/.ssh/**",
  "**/.aws/**",
  "**/.gnupg/**",
  "**/.docker/config.json",
  "**/.npmrc",
  "**/.pypirc",
  "**/.netrc",
  "**/.git-credentials",
  "**/credentials",
  "**/credentials.*",
  "**/*credentials*.json",
  "**/*service-account*.json",
  "**/*serviceaccount*.json",
  "**/secrets.*",
  "**/secret.*",
  "**/*.secret",
  "**/*.secrets",
  "**/htpasswd",
  "**/.htpasswd",
];

/** Example env files document variable names and are useful context. */
const SECRET_ALLOWLIST = ["**/.env.example", "**/.env.sample", "**/.env.template", "**/*.env.example"];

export const DEFAULT_IGNORE_PATTERNS = [
  // Dependencies and environments
  "**/node_modules/**",
  "**/bower_components/**",
  "**/vendor/**",
  "**/venv/**",
  "**/.venv/**",
  "**/__pycache__/**",
  "**/.tox/**",
  "**/.gradle/**",
  "**/.m2/**",
  "**/Pods/**",
  // VCS and tooling
  "**/.git/**",
  "**/.idea/**",
  "**/.vscode/**",
  "**/.DS_Store",
  // Build output and caches
  "**/dist/**",
  "**/build/**",
  "**/out/**",
  "**/.next/**",
  "**/.nuxt/**",
  "**/.svelte-kit/**",
  "**/.turbo/**",
  "**/.vercel/**",
  "**/.cache/**",
  "**/target/**",
  "**/obj/**",
  "**/coverage/**",
  "**/*.min.js",
  "**/*.min.css",
  "**/*.map",
  // Lockfiles: large and not useful for understanding architecture
  "**/package-lock.json",
  "**/yarn.lock",
  "**/pnpm-lock.yaml",
  "**/bun.lockb",
  "**/Cargo.lock",
  "**/poetry.lock",
  "**/Gemfile.lock",
  "**/composer.lock",
  // Binary and media files
  "**/*.{png,jpg,jpeg,gif,webp,avif,ico,bmp,tiff,psd,svgz}",
  "**/*.{mp3,mp4,mov,avi,wav,ogg,webm,flac}",
  "**/*.{woff,woff2,ttf,otf,eot}",
  "**/*.{zip,tar,gz,tgz,bz2,xz,7z,rar,jar,war,ear}",
  "**/*.{exe,dll,so,dylib,a,o,class,pyc,pyo,wasm}",
  "**/*.{pdf,doc,docx,xls,xlsx,ppt,pptx}",
  "**/*.{sqlite,sqlite3,db}",
];

export const MAX_CUSTOM_PATTERNS = 100;
const MAX_PATTERN_LENGTH = 200;

const matchOptions = { dot: true, nocase: true } as const;

/** Turns a user-written pattern into globs that also match nested paths, gitignore-style. */
export function normalizePattern(raw: string): string[] | null {
  let pattern = raw.trim();
  if (!pattern || pattern.startsWith("#") || pattern.startsWith("!")) return null;
  if (pattern.length > MAX_PATTERN_LENGTH) return null;
  const anchored = pattern.startsWith("/");
  pattern = pattern.replace(/^\/+/, "");
  const directoryOnly = pattern.endsWith("/");
  pattern = pattern.replace(/\/+$/, "");
  if (!pattern) return null;
  // "docs", "docs/" or "*.log" (no inner slash) match at any depth, like .gitignore.
  if (!anchored && !pattern.includes("/")) pattern = `**/${pattern}`;
  if (directoryOnly) return [`${pattern}/**`];
  // A bare directory name should also match everything inside it.
  if (!pattern.endsWith("**") && !/[*?[\]{}.]/.test(pattern.split("/").pop() ?? "")) {
    return [pattern, `${pattern}/**`];
  }
  return [pattern];
}

/** Validates and normalises the project's custom ignore rules from a textarea. */
export function parseIgnoreRules(text: string): { patterns: string[]; invalid: string[] } {
  const patterns: string[] = [];
  const invalid: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (trimmed.startsWith("!") || trimmed.length > MAX_PATTERN_LENGTH || !normalizePattern(trimmed)) {
      invalid.push(trimmed);
      continue;
    }
    if (!patterns.includes(trimmed)) patterns.push(trimmed);
  }
  return { patterns: patterns.slice(0, MAX_CUSTOM_PATTERNS), invalid };
}

export type FileVerdict = "include" | "secret" | "ignored";

/**
 * Folders of downloaded dependencies, which are other people's code and can
 * hold tens of thousands of files. Everything else in a repository is listed.
 */
const DEPENDENCY_FOLDERS = ["**/node_modules/**", "**/bower_components/**", "**/venv/**", "**/.venv/**", "**/__pycache__/**", "**/.git/**"];

/**
 * Every file in the repository for the file tree beside the map, as on
 * GitHub: all folders, including build output, lock files and editor
 * settings, except secret files (their names aren't shown) and downloaded
 * dependency folders.
 */
export function listedFiles(tree: { path: string; type: string }[]): string[] {
  const isSecret = picomatch(SECRET_PATTERNS, matchOptions);
  const isAllowedExample = picomatch(SECRET_ALLOWLIST, matchOptions);
  const isDependency = picomatch(DEPENDENCY_FOLDERS, matchOptions);
  return tree
    .filter((entry) => entry.type === "blob" && !(isSecret(entry.path) && !isAllowedExample(entry.path)) && !isDependency(entry.path))
    .map((entry) => entry.path);
}

/** How many secret files (.env and the like) the file list leaves out. */
export function hiddenSecretCount(tree: { path: string; type: string }[]): number {
  const isSecret = picomatch(SECRET_PATTERNS, matchOptions);
  const isAllowedExample = picomatch(SECRET_ALLOWLIST, matchOptions);
  const isDependency = picomatch(DEPENDENCY_FOLDERS, matchOptions);
  return tree.filter((entry) => entry.type === "blob" && isSecret(entry.path) && !isAllowedExample(entry.path) && !isDependency(entry.path)).length;
}

export function createFileFilter(customPatterns: string[] = []) {
  const isSecret = picomatch(SECRET_PATTERNS, matchOptions);
  const isAllowedExample = picomatch(SECRET_ALLOWLIST, matchOptions);
  const isIgnoredByDefault = picomatch(DEFAULT_IGNORE_PATTERNS, matchOptions);
  const custom = customPatterns.flatMap((pattern) => normalizePattern(pattern) ?? []);
  const isIgnoredByProject = custom.length ? picomatch(custom, matchOptions) : () => false;

  return function classify(path: string): FileVerdict {
    if (isSecret(path) && !isAllowedExample(path)) return "secret";
    if (isIgnoredByDefault(path) || isIgnoredByProject(path)) return "ignored";
    return "include";
  };
}
