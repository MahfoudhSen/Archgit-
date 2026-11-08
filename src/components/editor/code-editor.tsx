"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";

import type { Range } from "@/lib/code-analysis/types";
import { loadMonaco, THEME, uriPath, type Monaco } from "./monaco";

export type EditorHandle = {
  /** Selects a range and scrolls to it, as when a graph block is clicked. */
  select(range: Range): void;
  /** Moves the cursor without selecting, as when jumping to a function. */
  jump(offset: number): void;
  /** Tints a range while a tree row or graph block is hovered. */
  highlight(range: Range | null): void;
};

type Props = {
  ref?: Ref<EditorHandle>;
  /** Every file whose text is in memory. */
  files: Record<string, string>;
  active: string | null;
  onChange(path: string, value: string): void;
  onCursor(offset: number, line: number, column: number): void;
};

export function CodeEditor({ ref, files, active, onChange, onCursor }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [monaco, setMonaco] = useState<typeof Monaco | null>(null);
  const [failed, setFailed] = useState(false);
  const editor = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const decorations = useRef<Monaco.editor.IEditorDecorationsCollection | null>(null);
  const viewStates = useRef(new Map<string, Monaco.editor.ICodeEditorViewState | null>());
  const callbacks = useRef({ onChange, onCursor });

  useEffect(() => {
    callbacks.current = { onChange, onCursor };
  });

  useEffect(() => {
    let cancelled = false;
    loadMonaco().then(
      (loaded) => {
        if (!cancelled) setMonaco(loaded);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!monaco || !host.current) return;
    const instance = monaco.editor.create(host.current, {
      theme: THEME,
      model: null,
      automaticLayout: true,
      fontFamily: getComputedStyle(document.documentElement).getPropertyValue("--font-geist-mono").trim() || "monospace",
      fontSize: 13,
      lineHeight: 21,
      minimap: { enabled: false },
      "semanticHighlighting.enabled": true,
      scrollBeyondLastLine: false,
      padding: { top: 10, bottom: 10 },
      tabSize: 2,
    });
    editor.current = instance;
    decorations.current = instance.createDecorationsCollection();
    const cursor = instance.onDidChangeCursorSelection(() => {
      const model = instance.getModel();
      const selection = instance.getSelection();
      if (!model || !selection) return;
      const start = selection.getStartPosition();
      callbacks.current.onCursor(model.getOffsetAt(start), start.lineNumber, start.column);
    });
    return () => {
      cursor.dispose();
      instance.dispose();
      editor.current = null;
      for (const model of monaco.editor.getModels()) {
        if (model.uri.scheme === "file") model.dispose();
      }
    };
  }, [monaco]);

  // One model per loaded file, so each keeps its own undo history.
  useEffect(() => {
    if (!monaco) return;
    const wanted = new Set(Object.keys(files));
    for (const model of monaco.editor.getModels()) {
      if (model.uri.scheme === "file" && !wanted.has(uriPath(model.uri))) model.dispose();
    }
    for (const [path, value] of Object.entries(files)) {
      const uri = monaco.Uri.file(`/${path}`);
      const model = monaco.editor.getModel(uri);
      if (!model) {
        const created = monaco.editor.createModel(value, undefined, uri);
        created.onDidChangeContent(() => callbacks.current.onChange(path, created.getValue()));
      } else if (model.getValue() !== value) {
        model.setValue(value);
      }
    }
  }, [monaco, files]);

  const hasActiveText = active !== null && files[active] !== undefined;
  useEffect(() => {
    const instance = editor.current;
    if (!monaco || !instance) return;
    const current = instance.getModel();
    if (current) viewStates.current.set(uriPath(current.uri), instance.saveViewState());
    const model = active && hasActiveText ? monaco.editor.getModel(monaco.Uri.file(`/${active}`)) : null;
    if (model === current) return;
    instance.setModel(model);
    if (active && model) {
      const saved = viewStates.current.get(active);
      if (saved) instance.restoreViewState(saved);
      const position = instance.getPosition();
      if (position) callbacks.current.onCursor(model.getOffsetAt(position), position.lineNumber, position.column);
      instance.focus();
    }
  }, [monaco, active, hasActiveText]);

  useImperativeHandle(ref, () => ({
    select(range) {
      const instance = editor.current;
      const model = instance?.getModel();
      if (!instance || !model || !monaco) return;
      const start = model.getPositionAt(range.start);
      const end = model.getPositionAt(range.end);
      const selection = new monaco.Selection(start.lineNumber, start.column, end.lineNumber, end.column);
      instance.setSelection(selection);
      instance.revealRangeInCenterIfOutsideViewport(selection);
    },
    jump(offset) {
      const instance = editor.current;
      const model = instance?.getModel();
      if (!instance || !model) return;
      const position = model.getPositionAt(offset);
      instance.setPosition(position);
      instance.revealPositionInCenterIfOutsideViewport(position);
      instance.focus();
    },
    highlight(range) {
      const model = editor.current?.getModel();
      if (!model || !decorations.current || !monaco) return;
      if (!range) {
        decorations.current.clear();
        return;
      }
      const start = model.getPositionAt(range.start);
      const end = model.getPositionAt(range.end);
      decorations.current.set([
        {
          range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column),
          options: { className: "vp-editor-range", linesDecorationsClassName: "vp-editor-line" },
        },
      ]);
    },
  }), [monaco]);

  if (failed) {
    return <p className="text-muted-foreground p-6 text-sm">The editor couldn&apos;t load. Check your connection and reload the page.</p>;
  }
  return <div ref={host} className="h-full w-full" data-testid="editor" />;
}
