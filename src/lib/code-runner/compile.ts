import ts from "typescript";

export type CompileResult = {
  /** Workspace path to CommonJS source. */
  modules: Record<string, string>;
  errors: string[];
};

const COMPILABLE = /\.(tsx?|jsx?|mjs|cjs)$/i;

export function compileWorkspace(files: Record<string, string>): CompileResult {
  const modules: Record<string, string> = {};
  const errors: string[] = [];
  for (const [path, source] of Object.entries(files)) {
    if (!COMPILABLE.test(path)) continue;
    const output = ts.transpileModule(source, {
      fileName: path,
      reportDiagnostics: true,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.React,
        allowJs: true,
        esModuleInterop: true,
      },
    });
    modules[path] = output.outputText;
    for (const diagnostic of output.diagnostics ?? []) {
      const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, " ");
      if (diagnostic.file && diagnostic.start !== undefined) {
        const { line, character } = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
        errors.push(`${path}:${line + 1}:${character + 1} ${message}`);
      } else {
        errors.push(`${path} ${message}`);
      }
    }
  }
  return { modules, errors };
}

/** Finds a relative import among workspace files, the way Node would. */
export function resolveImport(from: string, specifier: string, known: Set<string>): string | null {
  if (!specifier.startsWith(".")) return null;
  const parts = from.split("/").slice(0, -1);
  for (const part of specifier.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== ".") parts.push(part);
  }
  const base = parts.join("/");
  const candidates = [base, base.replace(/\.m?js$/, ".ts")];
  for (const ext of ["ts", "tsx", "js", "jsx", "mjs", "cjs"]) candidates.push(`${base}.${ext}`, `${base}/index.${ext}`);
  return candidates.find((candidate) => known.has(candidate)) ?? null;
}

/** The workspace files a compiled module imports. */
export function localImports(path: string, compiled: string, known: Set<string>): string[] {
  const found = new Set<string>();
  for (const match of compiled.matchAll(/\brequire\(\s*["'](\.[^"']+)["']\s*\)/g)) {
    const target = resolveImport(path, match[1], known);
    if (target) found.add(target);
  }
  return [...found];
}
