/**
 * Language, framework and dependency detection from file paths and manifest
 * files (spec 18). Pure functions so they are easy to test and reuse.
 */

const EXTENSION_LANGUAGES: Record<string, string> = {
  ts: "TypeScript",
  tsx: "TypeScript",
  mts: "TypeScript",
  cts: "TypeScript",
  js: "JavaScript",
  jsx: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  py: "Python",
  java: "Java",
  kt: "Kotlin",
  kts: "Kotlin",
  scala: "Scala",
  go: "Go",
  rs: "Rust",
  rb: "Ruby",
  php: "PHP",
  cs: "C#",
  fs: "F#",
  swift: "Swift",
  m: "Objective-C",
  c: "C",
  h: "C",
  cpp: "C++",
  cc: "C++",
  hpp: "C++",
  dart: "Dart",
  ex: "Elixir",
  exs: "Elixir",
  lua: "Lua",
  r: "R",
  vue: "Vue",
  svelte: "Svelte",
  html: "HTML",
  css: "CSS",
  scss: "SCSS",
  sass: "SCSS",
  sql: "SQL",
  sh: "Shell",
  bash: "Shell",
  json: "JSON",
  yaml: "YAML",
  yml: "YAML",
  toml: "TOML",
  md: "Markdown",
  mdx: "Markdown",
  graphql: "GraphQL",
  gql: "GraphQL",
  prisma: "Prisma",
  dockerfile: "Dockerfile",
};

/** Languages that describe the app itself (not config/docs), for the headline label. */
const PROGRAMMING_LANGUAGES = new Set([
  "TypeScript",
  "JavaScript",
  "Python",
  "Java",
  "Kotlin",
  "Scala",
  "Go",
  "Rust",
  "Ruby",
  "PHP",
  "C#",
  "F#",
  "Swift",
  "Objective-C",
  "C",
  "C++",
  "Dart",
  "Elixir",
  "Lua",
  "R",
  "Vue",
  "Svelte",
]);

export function languageForPath(path: string): string | null {
  const name = path.split("/").pop()!.toLowerCase();
  if (name === "dockerfile") return "Dockerfile";
  if (name === "makefile") return "Makefile";
  const ext = name.includes(".") ? name.split(".").pop()! : "";
  return EXTENSION_LANGUAGES[ext] ?? null;
}

export type LanguageStat = { language: string; files: number; bytes: number; share: number };

export function summarizeLanguages(files: { path: string; size: number }[]): LanguageStat[] {
  const totals = new Map<string, { files: number; bytes: number }>();
  for (const file of files) {
    const language = languageForPath(file.path);
    if (!language) continue;
    const entry = totals.get(language) ?? { files: 0, bytes: 0 };
    entry.files += 1;
    entry.bytes += file.size;
    totals.set(language, entry);
  }
  const totalBytes = [...totals.values()].reduce((sum, entry) => sum + entry.bytes, 0) || 1;
  return [...totals.entries()]
    .map(([language, entry]) => ({ language, ...entry, share: entry.bytes / totalBytes }))
    .sort((a, b) => b.bytes - a.bytes);
}

/** The main programming language by code size, ignoring config and docs. */
export function primaryLanguage(stats: LanguageStat[]): string | null {
  return stats.find((stat) => PROGRAMMING_LANGUAGES.has(stat.language))?.language ?? null;
}

// ---------------------------------------------------------------------------
// Manifests
// ---------------------------------------------------------------------------

/** Files whose contents we read to detect frameworks and dependencies. */
export const MANIFEST_FILES = [
  "package.json",
  "requirements.txt",
  "pyproject.toml",
  "Pipfile",
  "pom.xml",
  "build.gradle",
  "build.gradle.kts",
  "go.mod",
  "Cargo.toml",
  "Gemfile",
  "composer.json",
  "pubspec.yaml",
] as const;

export type ManifestName = (typeof MANIFEST_FILES)[number];

const MAX_MANIFESTS = 15;

/** Picks manifest files to read: root first, then shallow ones (monorepos, frontend/backend splits). */
export function selectManifestPaths(paths: string[]): string[] {
  const names = new Set<string>(MANIFEST_FILES);
  return paths
    .filter((path) => names.has(path.split("/").pop()!))
    .filter((path) => path.split("/").length <= 3)
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b))
    .slice(0, MAX_MANIFESTS);
}

export type Dependency = {
  name: string;
  version?: string;
  ecosystem: "npm" | "pypi" | "maven" | "go" | "cargo" | "rubygems" | "composer" | "pub";
  dev?: boolean;
  manifest: string;
};

function safeJson(text: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function entries(value: unknown): [string, string][] {
  if (!value || typeof value !== "object") return [];
  return Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, typeof v === "string" ? v : ""]);
}

export function parseManifest(path: string, text: string): Dependency[] {
  const name = path.split("/").pop() as ManifestName;
  const deps: Dependency[] = [];
  const add = (dep: Omit<Dependency, "manifest">) => deps.push({ ...dep, manifest: path });

  switch (name) {
    case "package.json":
    case "composer.json": {
      const json = safeJson(text);
      if (!json) break;
      const ecosystem = name === "package.json" ? "npm" : "composer";
      const prodKey = name === "package.json" ? "dependencies" : "require";
      const devKey = name === "package.json" ? "devDependencies" : "require-dev";
      for (const [dep, version] of entries(json[prodKey])) add({ name: dep, version, ecosystem });
      for (const [dep, version] of entries(json[devKey])) add({ name: dep, version, ecosystem, dev: true });
      break;
    }
    case "requirements.txt":
      for (const line of text.split(/\r?\n/)) {
        const clean = line.split("#")[0]!.trim();
        if (!clean || clean.startsWith("-")) continue;
        const match = clean.match(/^([A-Za-z0-9_.\-[\]]+)\s*([<>=!~].*)?$/);
        if (match) add({ name: match[1]!.replace(/\[.*\]$/, "").toLowerCase(), version: match[2]?.trim(), ecosystem: "pypi" });
      }
      break;
    case "pyproject.toml":
    case "Pipfile": {
      // Lightweight scan: quoted requirement strings and `name = "version"` lines in dependency tables.
      for (const match of text.matchAll(/^\s*"([A-Za-z0-9_.\-]+)(?:\[[^\]]*\])?\s*([<>=!~][^"]*)?"/gm)) {
        add({ name: match[1]!.toLowerCase(), version: match[2]?.trim(), ecosystem: "pypi" });
      }
      let inDeps = false;
      for (const line of text.split(/\r?\n/)) {
        const section = line.match(/^\s*\[([^\]]+)\]/);
        if (section) {
          inDeps = /dependencies|packages/i.test(section[1]!);
          continue;
        }
        const kv = line.match(/^\s*([A-Za-z0-9_.\-]+)\s*=\s*["{]/);
        if (inDeps && kv && kv[1] !== "python") add({ name: kv[1]!.toLowerCase(), ecosystem: "pypi" });
      }
      break;
    }
    case "pom.xml":
      for (const match of text.matchAll(
        /<dependency>\s*<groupId>([^<]+)<\/groupId>\s*<artifactId>([^<]+)<\/artifactId>(?:\s*<version>([^<]+)<\/version>)?/g,
      )) {
        add({ name: `${match[1]!.trim()}:${match[2]!.trim()}`, version: match[3]?.trim(), ecosystem: "maven" });
      }
      for (const match of text.matchAll(/<parent>\s*<groupId>([^<]+)<\/groupId>\s*<artifactId>([^<]+)<\/artifactId>/g)) {
        add({ name: `${match[1]!.trim()}:${match[2]!.trim()}`, ecosystem: "maven" });
      }
      break;
    case "build.gradle":
    case "build.gradle.kts":
      for (const match of text.matchAll(
        /\b(?:implementation|api|compileOnly|runtimeOnly|testImplementation|kapt|annotationProcessor)\s*\(?\s*["']([^:"']+):([^:"']+)(?::([^"']+))?["']/g,
      )) {
        add({ name: `${match[1]}:${match[2]}`, version: match[3], ecosystem: "maven" });
      }
      for (const match of text.matchAll(/id\s*\(?\s*["'](org\.springframework\.boot)["']/g)) {
        add({ name: `${match[1]}:spring-boot`, ecosystem: "maven" });
      }
      break;
    case "go.mod":
      for (const match of text.matchAll(/^\s*(?:require\s+)?([a-z0-9.\-]+\.[a-z]+\/[^\s]+)\s+(v[^\s]+)/gim)) {
        add({ name: match[1]!, version: match[2], ecosystem: "go" });
      }
      break;
    case "Cargo.toml": {
      let inDeps = false;
      for (const line of text.split(/\r?\n/)) {
        const section = line.match(/^\s*\[([^\]]+)\]/);
        if (section) {
          inDeps = /dependencies$/.test(section[1]!);
          continue;
        }
        const kv = line.match(/^\s*([A-Za-z0-9_\-]+)\s*=/);
        if (inDeps && kv) add({ name: kv[1]!, ecosystem: "cargo" });
      }
      break;
    }
    case "Gemfile":
      for (const match of text.matchAll(/^\s*gem\s+["']([^"']+)["']/gm)) add({ name: match[1]!, ecosystem: "rubygems" });
      break;
    case "pubspec.yaml": {
      let inDeps = false;
      for (const line of text.split(/\r?\n/)) {
        if (/^(dependencies|dev_dependencies):/.test(line)) {
          inDeps = true;
          continue;
        }
        if (/^\S/.test(line)) inDeps = false;
        const kv = line.match(/^\s{2}([a-z0-9_]+):/);
        if (inDeps && kv) add({ name: kv[1]!, ecosystem: "pub" });
      }
      break;
    }
  }
  return deps;
}

// ---------------------------------------------------------------------------
// Frameworks
// ---------------------------------------------------------------------------

export type FrameworkCategory = "frontend" | "backend" | "fullstack" | "database" | "auth" | "mobile" | "testing" | "styling";

export type DetectedFramework = { name: string; category: FrameworkCategory; evidence: string };

type Rule = {
  name: string;
  category: FrameworkCategory;
  dependency?: RegExp;
  file?: RegExp;
};

// Order matters only for display; more specific frameworks come first.
const FRAMEWORK_RULES: Rule[] = [
  { name: "Next.js", category: "fullstack", dependency: /^next$/, file: /(^|\/)next\.config\.(js|mjs|ts)$/ },
  { name: "Nuxt", category: "fullstack", dependency: /^nuxt$/ },
  { name: "SvelteKit", category: "fullstack", dependency: /^@sveltejs\/kit$/ },
  { name: "Remix", category: "fullstack", dependency: /^@remix-run\// },
  { name: "Astro", category: "fullstack", dependency: /^astro$/ },
  { name: "Streamlit", category: "fullstack", dependency: /^streamlit$/ },
  { name: "React", category: "frontend", dependency: /^react$/ },
  { name: "Vue", category: "frontend", dependency: /^vue$/ },
  { name: "Svelte", category: "frontend", dependency: /^svelte$/ },
  { name: "Angular", category: "frontend", dependency: /^@angular\/core$/ },
  { name: "Vite", category: "frontend", dependency: /^vite$/ },
  { name: "React Native", category: "mobile", dependency: /^react-native$/ },
  { name: "Expo", category: "mobile", dependency: /^expo$/ },
  { name: "Flutter", category: "mobile", file: /(^|\/)pubspec\.yaml$/ },
  { name: "Express", category: "backend", dependency: /^express$/ },
  { name: "NestJS", category: "backend", dependency: /^@nestjs\/core$/ },
  { name: "Fastify", category: "backend", dependency: /^fastify$/ },
  { name: "Hono", category: "backend", dependency: /^hono$/ },
  { name: "Spring Boot", category: "backend", dependency: /^org\.springframework\.boot:/ },
  { name: "Django", category: "backend", dependency: /^django$/ },
  { name: "Flask", category: "backend", dependency: /^flask$/ },
  { name: "FastAPI", category: "backend", dependency: /^fastapi$/ },
  { name: "Ruby on Rails", category: "fullstack", dependency: /^rails$/ },
  { name: "Laravel", category: "fullstack", dependency: /^laravel\/framework$/ },
  { name: "Gin", category: "backend", dependency: /^github\.com\/gin-gonic\/gin$/ },
  { name: "Echo", category: "backend", dependency: /^github\.com\/labstack\/echo/ },
  { name: "Actix Web", category: "backend", dependency: /^actix-web$/ },
  { name: "Axum", category: "backend", dependency: /^axum$/ },
  { name: "ASP.NET Core", category: "backend", file: /\.csproj$/ },
  { name: "Supabase", category: "database", dependency: /^@supabase\/supabase-js$|^supabase$/, file: /(^|\/)supabase\/config\.toml$/ },
  { name: "Firebase", category: "database", dependency: /^firebase$|^firebase-admin$/ },
  { name: "Prisma", category: "database", dependency: /^@?prisma(\/client)?$/, file: /\.prisma$/ },
  { name: "Drizzle", category: "database", dependency: /^drizzle-orm$/ },
  { name: "Mongoose", category: "database", dependency: /^mongoose$/ },
  { name: "PostgreSQL", category: "database", dependency: /^(pg|postgres|psycopg2(-binary)?|psycopg|asyncpg|org\.postgresql:postgresql|github\.com\/lib\/pq|github\.com\/jackc\/pgx.*)$/ },
  { name: "MySQL", category: "database", dependency: /^(mysql2?|pymysql|mysqlclient|com\.mysql:mysql-connector-j|mysql:mysql-connector-java)$/ },
  { name: "MongoDB", category: "database", dependency: /^(mongodb|pymongo|motor|org\.mongodb:.*)$/ },
  { name: "SQLAlchemy", category: "database", dependency: /^sqlalchemy$/ },
  { name: "Spring Data JPA", category: "database", dependency: /^org\.springframework\.boot:spring-boot-starter-data-jpa$/ },
  { name: "Spring Security", category: "auth", dependency: /^org\.springframework\.boot:spring-boot-starter-security$/ },
  { name: "NextAuth.js", category: "auth", dependency: /^(next-auth|@auth\/core)$/ },
  { name: "Clerk", category: "auth", dependency: /^@clerk\// },
  { name: "Passport", category: "auth", dependency: /^passport$/ },
  { name: "JWT", category: "auth", dependency: /^(jsonwebtoken|jose|pyjwt|io\.jsonwebtoken:.*)$/ },
  { name: "Tailwind CSS", category: "styling", dependency: /^tailwindcss$/ },
  { name: "Jest", category: "testing", dependency: /^jest$/ },
  { name: "Vitest", category: "testing", dependency: /^vitest$/ },
  { name: "Playwright", category: "testing", dependency: /^@playwright\/test$/ },
  { name: "pytest", category: "testing", dependency: /^pytest$/ },
  { name: "JUnit", category: "testing", dependency: /^(org\.junit.*|junit:junit)$/ },
];

export function detectFrameworks(paths: string[], dependencies: Dependency[]): DetectedFramework[] {
  const found = new Map<string, DetectedFramework>();
  for (const rule of FRAMEWORK_RULES) {
    if (found.has(rule.name)) continue;
    const dep = rule.dependency ? dependencies.find((d) => rule.dependency!.test(d.name)) : undefined;
    if (dep) {
      found.set(rule.name, { name: rule.name, category: rule.category, evidence: `${dep.name} in ${dep.manifest}` });
      continue;
    }
    const file = rule.file ? paths.find((p) => rule.file!.test(p)) : undefined;
    if (file) found.set(rule.name, { name: rule.name, category: rule.category, evidence: file });
  }
  return [...found.values()];
}

/** A short stack label for cards, e.g. "Next.js + Supabase" or "React + Spring Boot + PostgreSQL". */
export function stackSummary(frameworks: DetectedFramework[]): string | null {
  const pick = (categories: FrameworkCategory[]) => frameworks.find((f) => categories.includes(f.category));
  const fullstack = pick(["fullstack"]);
  const parts = fullstack
    ? [fullstack, pick(["database"])]
    : [pick(["frontend", "mobile"]), pick(["backend"]), pick(["database"])];
  const names = parts.filter((p): p is DetectedFramework => Boolean(p)).map((p) => p.name);
  return names.length ? names.join(" + ") : null;
}
