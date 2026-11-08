import ts from "typescript";
import type { BlockKind, CfgBlock, CfgEdge } from "./types";

interface Pending {
  from: string;
  label?: string;
}

interface JumpTarget {
  label?: string;
  isLoop: boolean;
  breaks: Pending[];
  continues: Pending[];
}

interface TryFrame {
  /** Throws land on the catch clause when there is one. */
  throws: Pending[] | null;
  /** Returns (and uncaught throws) leave through finally when there is one. */
  leaving: Pending[] | null;
}

const MAX_LINES = 5;
const MAX_LINE_CHARS = 38;

export interface FlowGraph {
  blocks: CfgBlock[];
  edges: CfgEdge[];
  complexity: number;
}

export function buildFlow(
  sf: ts.SourceFile,
  entryLabel: string,
  body: readonly ts.Statement[] | ts.Expression | undefined,
  range: { start: number; end: number },
): FlowGraph {
  return new Builder(sf).build(entryLabel, body, range);
}

class Builder {
  private blocks: CfgBlock[] = [];
  private edges: CfgEdge[] = [];
  private targets: JumpTarget[] = [];
  private tries: TryFrame[] = [];
  /** The basic block that plain statements are still being appended to. */
  private open: CfgBlock | null = null;
  private exitId = "";

  constructor(private sf: ts.SourceFile) {}

  build(entryLabel: string, body: readonly ts.Statement[] | ts.Expression | undefined, range: { start: number; end: number }): FlowGraph {
    const entry = this.block("entry", [entryLabel], range.start, range.start);
    const exit = this.block("exit", ["exit"], range.end, range.end);
    this.exitId = exit.id;

    let pending: Pending[] = [{ from: entry.id }];
    if (body) {
      if (isExpression(body)) {
        const node = this.block("block", this.text(body), body.getStart(this.sf), body.end);
        this.connect(pending, node.id);
        pending = [{ from: node.id }];
      } else {
        pending = this.list(body, pending);
      }
    }
    this.connect(pending, exit.id);

    return { blocks: this.blocks, edges: this.edges, complexity: this.complexity() };
  }

  /** McCabe's E - N + 2 over the blocks that can actually run. */
  private complexity() {
    const dead = new Set(this.blocks.filter((b) => b.kind === "unreachable").map((b) => b.id));
    const reached = new Set<string>();
    const walk = (id: string) => {
      if (reached.has(id) || dead.has(id)) return;
      reached.add(id);
      this.edges.filter((e) => e.from === id).forEach((e) => walk(e.to));
    };
    walk(this.blocks[0].id);
    reached.add(this.exitId);
    const edges = this.edges.filter((e) => reached.has(e.from) && reached.has(e.to)).length;
    return Math.max(1, edges - reached.size + 2);
  }

  private block(kind: BlockKind, lines: string[], start: number, end: number): CfgBlock {
    const block: CfgBlock = { id: `b${this.blocks.length}`, kind, lines, start, end };
    this.blocks.push(block);
    return block;
  }

  private connect(pending: Pending[], to: string, back = false) {
    for (const p of pending) {
      this.edges.push({ from: p.from, to, label: p.label, ...(back ? { back } : {}) });
    }
  }

  private text(node: ts.Node, end = node.end): string[] {
    const source = this.sf.text.slice(node.getStart(this.sf), end).trim();
    const firstLine = source.split("\n")[0].trim().replace(/\s+/g, " ");
    return [clip(firstLine)];
  }

  private head(kind: BlockKind, node: ts.Node, headEnd: number, pending: Pending[], label?: string): CfgBlock {
    this.open = null;
    const lines = label ? [clip(label)] : this.text(node, headEnd);
    const block = this.block(pending.length ? kind : "unreachable", lines, node.getStart(this.sf), headEnd);
    this.connect(pending, block.id);
    return block;
  }

  private list(statements: readonly ts.Statement[], pending: Pending[]): Pending[] {
    let current = pending;
    for (const statement of statements) current = this.statement(statement, current);
    return current;
  }

  private plain(node: ts.Statement, pending: Pending[]): Pending[] {
    const last = this.open;
    if (last && pending.length === 1 && pending[0].from === last.id && !pending[0].label) {
      last.end = node.end;
      if (last.lines.length < MAX_LINES) last.lines.push(...this.text(node));
      else if (last.lines.length === MAX_LINES) last.lines.push("…");
      return pending;
    }
    const block = this.block(pending.length ? "block" : "unreachable", this.text(node), node.getStart(this.sf), node.end);
    this.connect(pending, block.id);
    this.open = block;
    return [{ from: block.id }];
  }

  /** Appends a statement that ends the path, and returns the block holding it. */
  private terminal(node: ts.Statement, pending: Pending[]): CfgBlock {
    const [{ from }] = this.plain(node, pending);
    this.open = null;
    return this.blocks.find((b) => b.id === from)!;
  }

  private leave(pending: Pending[]) {
    for (let i = this.tries.length - 1; i >= 0; i--) {
      const leaving = this.tries[i].leaving;
      if (leaving) {
        leaving.push(...pending);
        return;
      }
    }
    this.connect(pending, this.exitId);
  }

  private statement(node: ts.Statement, pending: Pending[], label?: string): Pending[] {
    if (ts.isBlock(node)) return this.list(node.statements, pending);
    if (ts.isIfStatement(node)) return this.ifStatement(node, pending);
    if (ts.isWhileStatement(node)) return this.whileLoop(node, pending, label);
    if (ts.isDoStatement(node)) return this.doLoop(node, pending, label);
    if (ts.isForStatement(node)) return this.forLoop(node, pending, label);
    if (ts.isForOfStatement(node) || ts.isForInStatement(node)) return this.forEachLoop(node, pending, label);
    if (ts.isSwitchStatement(node)) return this.switchStatement(node, pending, label);
    if (ts.isTryStatement(node)) return this.tryStatement(node, pending);

    if (ts.isLabeledStatement(node)) {
      const name = node.label.text;
      if (isLoop(node.statement) || ts.isSwitchStatement(node.statement)) {
        return this.statement(node.statement, pending, name);
      }
      const target: JumpTarget = { label: name, isLoop: false, breaks: [], continues: [] };
      this.targets.push(target);
      const exits = this.statement(node.statement, pending);
      this.targets.pop();
      this.open = null;
      return [...exits, ...target.breaks];
    }

    if (ts.isReturnStatement(node)) {
      const block = this.terminal(node, pending);
      this.leave([{ from: block.id, label: "return" }]);
      return [];
    }

    if (ts.isThrowStatement(node)) {
      const block = this.terminal(node, pending);
      const edge = { from: block.id, label: "throw" };
      for (let i = this.tries.length - 1; i >= 0; i--) {
        const frame = this.tries[i];
        if (frame.throws) {
          frame.throws.push(edge);
          return [];
        }
        if (frame.leaving) {
          frame.leaving.push(edge);
          return [];
        }
      }
      this.connect([edge], this.exitId);
      return [];
    }

    if (ts.isBreakStatement(node) || ts.isContinueStatement(node)) {
      const block = this.terminal(node, pending);
      const name = node.label?.text;
      const isBreak = ts.isBreakStatement(node);
      for (let i = this.targets.length - 1; i >= 0; i--) {
        const target = this.targets[i];
        const matches = name ? target.label === name : isBreak ? true : target.isLoop;
        if (matches && (name || target.isLoop || isBreak)) {
          (isBreak ? target.breaks : target.continues).push({ from: block.id, label: isBreak ? "break" : "continue" });
          break;
        }
      }
      return [];
    }

    if (ts.isEmptyStatement(node)) return pending;
    return this.plain(node, pending);
  }

  private ifStatement(node: ts.IfStatement, pending: Pending[]): Pending[] {
    const head = this.head("branch", node, node.expression.end + 1, pending);
    const thenExits = this.statement(node.thenStatement, [{ from: head.id, label: "true" }]);
    this.open = null;
    const elseExits = node.elseStatement
      ? this.statement(node.elseStatement, [{ from: head.id, label: "false" }])
      : [{ from: head.id, label: "false" }];
    this.open = null;
    return [...thenExits, ...elseExits];
  }

  private loopBody(body: ts.Statement, entry: Pending[], label?: string) {
    const target: JumpTarget = { label, isLoop: true, breaks: [], continues: [] };
    this.targets.push(target);
    const exits = this.statement(body, entry);
    this.targets.pop();
    this.open = null;
    return { exits, target };
  }

  private whileLoop(node: ts.WhileStatement, pending: Pending[], label?: string): Pending[] {
    const head = this.head("loop", node, node.expression.end + 1, pending);
    const { exits, target } = this.loopBody(node.statement, [{ from: head.id, label: "true" }], label);
    this.connect([...exits, ...target.continues], head.id, true);
    const infinite = node.expression.kind === ts.SyntaxKind.TrueKeyword;
    return [...(infinite ? [] : [{ from: head.id, label: "false" }]), ...target.breaks];
  }

  private doLoop(node: ts.DoStatement, pending: Pending[], label?: string): Pending[] {
    const start = node.getStart(this.sf);
    const entry = this.head("block", node, start + 2, pending, "do");
    const { exits, target } = this.loopBody(node.statement, [{ from: entry.id }], label);
    const condStart = node.expression.getStart(this.sf);
    const cond = this.block(
      exits.length + target.continues.length ? "loop" : "unreachable",
      [clip(`while (${this.sf.text.slice(condStart, node.expression.end).split("\n")[0]})`)],
      condStart,
      node.expression.end,
    );
    this.connect([...exits, ...target.continues], cond.id);
    this.connect([{ from: cond.id, label: "true" }], entry.id, true);
    return [{ from: cond.id, label: "false" }, ...target.breaks];
  }

  private forLoop(node: ts.ForStatement, pending: Pending[], label?: string): Pending[] {
    const headEnd = node.statement.getFullStart();
    const head = this.head("loop", node, headEnd, pending);
    const { exits, target } = this.loopBody(node.statement, [{ from: head.id, label: node.condition ? "true" : undefined }], label);
    this.connect([...exits, ...target.continues], head.id, true);
    return [...(node.condition ? [{ from: head.id, label: "false" }] : []), ...target.breaks];
  }

  private forEachLoop(node: ts.ForOfStatement | ts.ForInStatement, pending: Pending[], label?: string): Pending[] {
    const head = this.head("loop", node, node.statement.getFullStart(), pending);
    const { exits, target } = this.loopBody(node.statement, [{ from: head.id, label: "next" }], label);
    this.connect([...exits, ...target.continues], head.id, true);
    return [{ from: head.id, label: "done" }, ...target.breaks];
  }

  private switchStatement(node: ts.SwitchStatement, pending: Pending[], label?: string): Pending[] {
    const head = this.head("branch", node, node.expression.end + 1, pending);
    const target: JumpTarget = { label, isLoop: false, breaks: [], continues: [] };
    this.targets.push(target);

    let fallthrough: Pending[] = [];
    let hasDefault = false;
    for (const clause of node.caseBlock.clauses) {
      const isDefault = ts.isDefaultClause(clause);
      hasDefault ||= isDefault;
      const caseLabel = isDefault ? "default" : `case ${clip(clause.expression.getText(this.sf), 16)}`;
      this.open = null;
      fallthrough = this.list(clause.statements, [...fallthrough, { from: head.id, label: caseLabel }]);
    }
    this.targets.pop();
    this.open = null;
    return [...fallthrough, ...target.breaks, ...(hasDefault ? [] : [{ from: head.id, label: "no match" }])];
  }

  private tryStatement(node: ts.TryStatement, pending: Pending[]): Pending[] {
    const head = this.head("try", node, node.tryBlock.getStart(this.sf) + 1, pending, "try");
    const frame: TryFrame = {
      throws: node.catchClause ? [] : null,
      leaving: node.finallyBlock ? [] : null,
    };

    this.tries.push(frame);
    const bodyExits = this.list(node.tryBlock.statements, [{ from: head.id }]);
    this.open = null;

    let catchExits: Pending[] = [];
    if (node.catchClause) {
      // The catch clause runs under the finally of this try, but no longer under its own catch.
      const explicit = frame.throws ?? [];
      frame.throws = null;
      const clause = node.catchClause;
      const thrown = [{ from: head.id, label: "throws" }, ...explicit];
      const catchHead = this.block("block", [clip(`catch${clause.variableDeclaration ? ` (${clause.variableDeclaration.getText(this.sf)})` : ""}`)], clause.getStart(this.sf), clause.block.getStart(this.sf) + 1);
      this.connect(thrown, catchHead.id);
      this.open = catchHead;
      catchExits = this.list(clause.block.statements, [{ from: catchHead.id }]);
      this.open = null;
    }
    this.tries.pop();

    if (!node.finallyBlock) return [...bodyExits, ...catchExits];

    const leaving = frame.leaving ?? [];
    const uncaught = node.catchClause ? [] : [{ from: head.id, label: "throws" }];
    const start = node.finallyBlock.getStart(this.sf);
    const finallyHead = this.block("block", ["finally"], start, start + 1);
    this.connect([...bodyExits, ...catchExits, ...uncaught, ...leaving], finallyHead.id);
    this.open = finallyHead;
    const exits = this.list(node.finallyBlock.statements, [{ from: finallyHead.id }]);
    this.open = null;

    if (leaving.length || uncaught.length) {
      // Paths that entered finally to leave the function keep leaving afterwards.
      this.leave(exits.map((e) => ({ from: e.from, label: "leaves" })));
      return bodyExits.length || catchExits.length ? exits : [];
    }
    return exits;
  }

}

function isLoop(node: ts.Statement) {
  return (
    ts.isWhileStatement(node) ||
    ts.isDoStatement(node) ||
    ts.isForStatement(node) ||
    ts.isForOfStatement(node) ||
    ts.isForInStatement(node)
  );
}

function isExpression(body: readonly ts.Statement[] | ts.Expression): body is ts.Expression {
  return !Array.isArray(body);
}

function clip(text: string, max = MAX_LINE_CHARS) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}
