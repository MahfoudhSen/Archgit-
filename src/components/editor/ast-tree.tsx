"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import type { AstNode, Range } from "@/lib/code-analysis/types";

const MAX_FILTER_RESULTS = 400;

function kindColor(kind: string) {
  if (kind === "Identifier" || kind === "PrivateIdentifier") return "text-success";
  if (kind.endsWith("Literal") || kind.includes("Keyword")) return "text-destructive";
  if (kind.endsWith("Declaration") || kind.endsWith("DeclarationList")) return "text-primary";
  if (kind.endsWith("Statement") || kind === "Block" || kind.endsWith("Clause")) return "text-[var(--layer-frontend)]";
  if (kind.endsWith("Type") || kind.endsWith("TypeNode") || kind === "TypeReference") return "text-[var(--layer-api)]";
  return "text-foreground";
}

/** The chain of nodes from the root down to the tightest one around the offset. */
export function pathAt(root: AstNode, offset: number): AstNode[] {
  const path = [root];
  let node = root;
  for (;;) {
    const next = node.children.find((child) => offset >= child.start && offset <= child.end);
    if (!next) return path;
    path.push(next);
    node = next;
  }
}

interface Props {
  root: AstNode;
  offset: number;
  onSelect(range: Range): void;
  onHover(range: Range | null): void;
}

interface Row {
  node: AstNode;
  depth: number;
}

export function AstTree({ root, offset, onSelect, onHover }: Props) {
  const [opened, setOpened] = useState(new Set<string>());
  const [closed, setClosed] = useState(new Set<string>());
  const [query, setQuery] = useState("");
  const activeRow = useRef<HTMLDivElement>(null);

  const path = useMemo(() => pathAt(root, offset), [root, offset]);
  const onPath = useMemo(() => new Set(path.map((node) => node.key)), [path]);
  const activeKey = path[path.length - 1].key;

  const isOpen = useCallback(
    (node: AstNode, depth: number) => {
      if (closed.has(node.key)) return false;
      return opened.has(node.key) || depth < 2 || onPath.has(node.key);
    },
    [opened, closed, onPath],
  );

  const rows = useMemo(() => {
    const out: Row[] = [];
    const q = query.trim().toLowerCase();
    if (q) {
      const walk = (node: AstNode) => {
        if (out.length >= MAX_FILTER_RESULTS) return;
        if (node.kind.toLowerCase().includes(q) || node.label?.toLowerCase().includes(q)) out.push({ node, depth: 0 });
        node.children.forEach(walk);
      };
      walk(root);
      return out;
    }
    const walk = (node: AstNode, depth: number) => {
      out.push({ node, depth });
      if (isOpen(node, depth)) node.children.forEach((child) => walk(child, depth + 1));
    };
    walk(root, 0);
    return out;
  }, [root, isOpen, query]);

  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: "nearest" });
  }, [activeKey]);

  const toggle = (node: AstNode, depth: number) => {
    const open = isOpen(node, depth);
    const nextOpened = new Set(opened);
    const nextClosed = new Set(closed);
    if (open) {
      nextOpened.delete(node.key);
      nextClosed.add(node.key);
    } else {
      nextClosed.delete(node.key);
      nextOpened.add(node.key);
    }
    setOpened(nextOpened);
    setClosed(nextClosed);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <label className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3 text-muted-foreground focus-within:text-foreground">
        <Search size={14} aria-hidden />
        <span className="sr-only">Find a node by kind or name</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a node, like IfStatement or subtotal"
          className="h-full min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground"
        />
      </label>
      <div className="min-h-0 flex-1 overflow-auto py-1 font-mono text-xs" role="tree" aria-label="Syntax tree" data-testid="ast-tree">
        {rows.length === 0 && <p className="px-3 py-2 font-sans text-[13px] text-muted-foreground">No nodes match &ldquo;{query}&rdquo;.</p>}
        {rows.map(({ node, depth }) => {
          const isActive = node.key === activeKey;
          const open = isOpen(node, depth);
          return (
            <div
              key={node.key}
              ref={isActive ? activeRow : undefined}
              role="treeitem"
              aria-selected={isActive}
              aria-expanded={node.children.length ? open : undefined}
              data-kind={node.kind}
              data-active={isActive || undefined}
              style={{ paddingLeft: 6 + depth * 13 }}
              className={`flex h-[23px] w-max min-w-full items-center whitespace-nowrap pr-3 ${isActive ? "bg-primary/15" : "hover:bg-muted"}`}
              onPointerEnter={() => onHover(node)}
              onPointerLeave={() => onHover(null)}
            >
              {node.children.length > 0 && !query ? (
                <button aria-label={`${open ? "Collapse" : "Expand"} ${node.kind}`} className="grid size-5 shrink-0 place-items-center text-muted-foreground hover:text-foreground" onClick={() => toggle(node, depth)}>
                  {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </button>
              ) : (
                <span className="size-5 shrink-0" />
              )}
              <button className="flex items-baseline gap-2 text-left" onClick={() => onSelect(node)}>
                <span className={kindColor(node.kind)}>{node.kind}</span>
                {node.label && <span className="text-muted-foreground">{node.label}</span>}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
