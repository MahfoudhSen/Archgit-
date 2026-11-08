export interface Range {
  start: number;
  end: number;
}

export interface AstNode extends Range {
  /** Stable across re-parses while the tree shape is unchanged; keeps rows expanded as you type. */
  key: string;
  kind: string;
  /** Short source hint: an identifier name, literal value or operator. */
  label?: string;
  children: AstNode[];
}

export type BlockKind = "entry" | "exit" | "block" | "branch" | "loop" | "try" | "unreachable";

export interface CfgBlock extends Range {
  id: string;
  kind: BlockKind;
  lines: string[];
}

export interface CfgEdge {
  from: string;
  to: string;
  label?: string;
  /** Jumps back to a loop head; drawn dashed and ignored when ranking the layout. */
  back?: boolean;
}

export interface FunctionFlow extends Range {
  id: string;
  name: string;
  /** Nesting depth, used to indent the outline. */
  depth: number;
  line: number;
  blocks: CfgBlock[];
  edges: CfgEdge[];
  complexity: number;
}

export interface Declaration extends Range {
  name: string;
  kind: "class" | "interface" | "type" | "enum";
  line: number;
}

export interface SyntaxProblem extends Range {
  message: string;
  line: number;
}

export interface Analysis {
  path: string;
  code: string;
  ast: AstNode;
  nodeCount: number;
  flows: FunctionFlow[];
  declarations: Declaration[];
  problems: SyntaxProblem[];
  /** Monaco semantic token data: deltaLine, deltaStart, length, type, modifiers. */
  tokens: number[];
  parseMs: number;
}

export const TOKEN_TYPES = [
  "function",
  "type",
  "parameter",
  "variable",
  "constant",
  "property",
  "enumMember",
  "jsxTag",
] as const;
export type TokenType = (typeof TOKEN_TYPES)[number];

export const isAnalyzable = (path: string) => /\.(tsx?|jsx?|mjs|cjs)$/i.test(path);
