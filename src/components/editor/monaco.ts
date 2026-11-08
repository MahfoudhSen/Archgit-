import loader from "@monaco-editor/loader";
import type * as Monaco from "monaco-editor";

import { requestAnalysis } from "@/lib/code-analysis/client";
import { isAnalyzable, TOKEN_TYPES } from "@/lib/code-analysis/types";

export type { Monaco };
export const THEME = "vilopran";

// Pinned to the version in package.json, whose types this code compiles against.
const MONACO_CDN = "https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs";

let ready: Promise<typeof Monaco> | null = null;

export const uriPath = (uri: Monaco.Uri) => uri.path.replace(/^\//, "");

/** Turns a theme token such as an oklch() colour into the hex Monaco requires. */
function tokenHex(name: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d");
  if (!context) return "#111318";
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

const bare = (hex: string) => hex.slice(1);

function configure(monaco: typeof Monaco) {
  const primary = tokenHex("--primary");
  const success = tokenHex("--success");
  const danger = tokenHex("--destructive");
  const warning = tokenHex("--warning");
  const violet = tokenHex("--layer-api");
  const blue = tokenHex("--layer-frontend");
  const foreground = tokenHex("--foreground");
  const muted = tokenHex("--muted-foreground");
  monaco.editor.defineTheme(THEME, {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: bare(muted), fontStyle: "italic" },
      { token: "keyword", foreground: bare(violet) },
      { token: "string", foreground: bare(warning) },
      { token: "number", foreground: bare(danger) },
      { token: "type", foreground: bare(violet) },
      { token: "delimiter", foreground: bare(muted) },
      // Semantic tokens, supplied from our own AST.
      { token: "function", foreground: bare(blue) },
      { token: "parameter", foreground: bare(warning), fontStyle: "italic" },
      { token: "variable", foreground: bare(foreground) },
      { token: "constant", foreground: bare(success) },
      { token: "property", foreground: bare(foreground) },
      { token: "enumMember", foreground: bare(success) },
      { token: "jsxTag", foreground: bare(danger) },
    ],
    colors: {
      "editor.background": tokenHex("--background"),
      "editor.foreground": foreground,
      "editor.lineHighlightBackground": tokenHex("--card"),
      "editorLineNumber.foreground": muted,
      "editorLineNumber.activeForeground": primary,
      "editorCursor.foreground": primary,
      "editorWidget.background": tokenHex("--popover"),
    },
  });

  const { typescriptDefaults, javascriptDefaults, ScriptTarget, ModuleKind, ModuleResolutionKind, JsxEmit } = monaco.languages.typescript;
  for (const defaults of [typescriptDefaults, javascriptDefaults]) {
    defaults.setCompilerOptions({
      target: ScriptTarget.ESNext,
      module: ModuleKind.ESNext,
      moduleResolution: ModuleResolutionKind.NodeJs,
      jsx: JsxEmit.Preserve,
      allowJs: true,
      allowNonTsExtensions: true,
    });
    // Only some files of a repository are loaded and its packages aren't, so
    // type errors would mostly be false alarms. Syntax errors are always real.
    defaults.setDiagnosticsOptions({ noSemanticValidation: true, noSuggestionDiagnostics: true });
  }

  const provider: Monaco.languages.DocumentSemanticTokensProvider = {
    getLegend: () => ({ tokenTypes: [...TOKEN_TYPES], tokenModifiers: [] }),
    async provideDocumentSemanticTokens(model) {
      const path = uriPath(model.uri);
      if (!isAnalyzable(path)) return null;
      const { tokens } = await requestAnalysis(path, model.getValue());
      return { data: new Uint32Array(tokens) };
    },
    releaseDocumentSemanticTokens() {},
  };
  monaco.languages.registerDocumentSemanticTokensProvider("typescript", provider);
  monaco.languages.registerDocumentSemanticTokensProvider("javascript", provider);
}

export function loadMonaco(): Promise<typeof Monaco> {
  ready ??= (async () => {
    loader.config({ paths: { vs: MONACO_CDN } });
    const monaco = (await loader.init()) as unknown as typeof Monaco;
    configure(monaco);
    return monaco;
  })();
  return ready;
}
