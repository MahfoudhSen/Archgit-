/**
 * How a file runs, from its extension. JavaScript, TypeScript and Python run in
 * the browser. Everything else needs the compile server (CODE_RUNNER_URL).
 */
export type RunTarget =
  | { label: string; where: "browser"; engine: "javascript" | "python" }
  | { label: string; where: "server"; language: string };

const server = (label: string, language: string): RunTarget => ({ label, where: "server", language });
const javascript = (label: string): RunTarget => ({ label, where: "browser", engine: "javascript" });

const TARGETS: Record<string, RunTarget> = {
  js: javascript("JavaScript"),
  mjs: javascript("JavaScript"),
  cjs: javascript("JavaScript"),
  ts: javascript("TypeScript"),
  py: { label: "Python", where: "browser", engine: "python" },
  c: server("C", "c"),
  cpp: server("C++", "c++"),
  cc: server("C++", "c++"),
  cxx: server("C++", "c++"),
  java: server("Java", "java"),
  go: server("Go", "go"),
  rs: server("Rust", "rust"),
  cs: server("C#", "csharp"),
  rb: server("Ruby", "ruby"),
  php: server("PHP", "php"),
  kt: server("Kotlin", "kotlin"),
  swift: server("Swift", "swift"),
  sh: server("Bash", "bash"),
  lua: server("Lua", "lua"),
  pl: server("Perl", "perl"),
  r: server("R", "rscript"),
  dart: server("Dart", "dart"),
  scala: server("Scala", "scala"),
};

export function runTargetFor(path: string): RunTarget | null {
  const dot = path.lastIndexOf(".");
  if (dot < 0 || dot < path.lastIndexOf("/")) return null;
  return TARGETS[path.slice(dot + 1).toLowerCase()] ?? null;
}

export type OutputKind = "stdout" | "stderr" | "info";
export type OutputLine = { kind: OutputKind; text: string };
