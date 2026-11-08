import ts from "typescript";
import { buildFlow } from "./cfg";
import { TOKEN_TYPES, type Analysis, type AstNode, type Declaration, type FunctionFlow, type SyntaxProblem, type TokenType } from "./types";

function scriptKind(path: string) {
  const lower = path.toLowerCase();
  if (lower.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (lower.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (/\.(js|mjs|cjs)$/.test(lower)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

export function analyze(path: string, code: string): Analysis {
  const started = performance.now();
  const sf = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, scriptKind(path));
  const counter = { count: 0 };
  const ast = toAst(sf, sf, "0", counter);
  const { flows, declarations } = collect(sf);
  const tokens = semanticTokens(sf);
  const raw = (sf as unknown as { parseDiagnostics: readonly ts.DiagnosticWithLocation[] }).parseDiagnostics ?? [];
  const problems: SyntaxProblem[] = raw.map((d) => ({
    start: d.start,
    end: d.start + d.length,
    message: ts.flattenDiagnosticMessageText(d.messageText, " "),
    line: sf.getLineAndCharacterOfPosition(d.start).line + 1,
  }));
  return {
    path,
    code,
    ast,
    nodeCount: counter.count,
    flows,
    declarations,
    problems,
    tokens,
    parseMs: performance.now() - started,
  };
}

// TypeScript's enum has aliases like FirstStatement, and reverse lookup returns
// those instead of the real name (VariableStatement), so build our own table.
const KIND_NAMES = new Map<number, string>();
for (const [name, value] of Object.entries(ts.SyntaxKind)) {
  if (typeof value === "number" && !/^(First|Last)/.test(name) && !KIND_NAMES.has(value)) KIND_NAMES.set(value, name);
}

function toAst(node: ts.Node, sf: ts.SourceFile, key: string, counter: { count: number }): AstNode {
  counter.count++;
  const children: AstNode[] = [];
  let index = 0;
  node.forEachChild((child) => {
    children.push(toAst(child, sf, `${key}.${index++}`, counter));
  });
  const kind = KIND_NAMES.get(node.kind) ?? ts.SyntaxKind[node.kind];
  return { key: `${key}:${kind}`, kind, label: nodeLabel(node), start: node.getStart(sf), end: node.end, children };
}

function nodeLabel(node: ts.Node): string | undefined {
  if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) return node.text;
  if (ts.isStringLiteralLike(node)) return JSON.stringify(node.text.slice(0, 30));
  if (ts.isNumericLiteral(node)) return node.text;
  if (ts.isBinaryExpression(node)) return node.operatorToken.getText();
  if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) return ts.tokenToString(node.operator);
  if (ts.isVariableDeclarationList(node)) {
    return node.flags & ts.NodeFlags.Const ? "const" : node.flags & ts.NodeFlags.Let ? "let" : "var";
  }
  return undefined;
}

type FunctionNode = ts.FunctionLikeDeclaration;

function functionName(node: FunctionNode, sf: ts.SourceFile): string {
  if (ts.isConstructorDeclaration(node)) return "constructor";
  if (node.name) return node.name.getText(sf);
  const parent = node.parent;
  if (ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent)) {
    return parent.name.getText(sf);
  }
  const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  return ts.isCallExpression(parent) ? `${parent.expression.getText(sf).slice(0, 24)} callback, line ${line}` : `anonymous, line ${line}`;
}

function collect(sf: ts.SourceFile) {
  const flows: FunctionFlow[] = [
    {
      id: "module",
      name: "Top-level code",
      depth: 0,
      line: 1,
      start: 0,
      end: sf.end,
      ...buildFlow(sf, "module start", sf.statements, { start: 0, end: sf.end }),
    },
  ];
  const declarations: Declaration[] = [];
  const lineOf = (node: ts.Node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

  const visit = (node: ts.Node, depth: number) => {
    let next = depth;
    if (ts.isFunctionLike(node) && "body" in node && node.body) {
      const fn = node as FunctionNode;
      const body = fn.body!;
      const name = functionName(fn, sf);
      const range = { start: fn.getStart(sf), end: fn.end };
      flows.push({
        id: `f${range.start}`,
        name,
        depth: depth + 1,
        line: lineOf(fn),
        ...range,
        ...buildFlow(sf, name, ts.isBlock(body) ? body.statements : (body as ts.Expression), range),
      });
      next = depth + 1;
    }
    const declared = declarationOf(node);
    if (declared) declarations.push({ ...declared, start: node.getStart(sf), end: node.end, line: lineOf(node) });
    node.forEachChild((child) => visit(child, next));
  };
  sf.forEachChild((child) => visit(child, 0));
  return { flows, declarations };
}

function declarationOf(node: ts.Node): Pick<Declaration, "name" | "kind"> | null {
  if (ts.isClassDeclaration(node)) return { name: node.name?.text ?? "default class", kind: "class" };
  if (ts.isInterfaceDeclaration(node)) return { name: node.name.text, kind: "interface" };
  if (ts.isTypeAliasDeclaration(node)) return { name: node.name.text, kind: "type" };
  if (ts.isEnumDeclaration(node)) return { name: node.name.text, kind: "enum" };
  return null;
}

// ---------------------------------------------------------------------------
// Semantic highlighting: colours come from what a name means in the tree, not
// from what it looks like, so a parameter stays a parameter wherever it is used.
// ---------------------------------------------------------------------------

type Scope = Map<string, TokenType>;

function bindNames(name: ts.BindingName, type: TokenType, scope: Scope) {
  if (ts.isIdentifier(name)) {
    scope.set(name.text, type);
    return;
  }
  for (const element of name.elements) {
    if (ts.isBindingElement(element)) bindNames(element.name, type, scope);
  }
}

function semanticTokens(sf: ts.SourceFile): number[] {
  const found: { start: number; length: number; type: TokenType }[] = [];

  const lookup = (name: string, scopes: Scope[]) => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      const hit = scopes[i].get(name);
      if (hit) return hit;
    }
    return undefined;
  };

  const classify = (id: ts.Identifier, scopes: Scope[]): TokenType | undefined => {
    const parent = id.parent;
    if (
      (ts.isFunctionDeclaration(parent) || ts.isFunctionExpression(parent) || ts.isMethodDeclaration(parent) || ts.isMethodSignature(parent)) &&
      parent.name === id
    ) {
      return "function";
    }
    if (ts.isCallExpression(parent) && parent.expression === id) return "function";
    if (ts.isPropertyAccessExpression(parent) && parent.name === id) {
      return ts.isCallExpression(parent.parent) && parent.parent.expression === parent ? "function" : "property";
    }
    if (
      (ts.isClassLike(parent) || ts.isInterfaceDeclaration(parent) || ts.isTypeAliasDeclaration(parent) || ts.isEnumDeclaration(parent) || ts.isTypeParameterDeclaration(parent)) &&
      parent.name === id
    ) {
      return "type";
    }
    if (ts.isTypeReferenceNode(parent) || ts.isExpressionWithTypeArguments(parent) || ts.isNewExpression(parent)) return "type";
    if (ts.isEnumMember(parent)) return "enumMember";
    if ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isPropertyDeclaration(parent) || ts.isShorthandPropertyAssignment(parent)) && parent.name === id) {
      return ts.isShorthandPropertyAssignment(parent) ? (lookup(id.text, scopes) ?? "property") : "property";
    }
    if (ts.isJsxOpeningElement(parent) || ts.isJsxClosingElement(parent) || ts.isJsxSelfClosingElement(parent)) return "jsxTag";
    if (ts.isJsxAttribute(parent)) return "property";
    if (ts.isVariableDeclaration(parent) && parent.name === id && parent.initializer && (ts.isArrowFunction(parent.initializer) || ts.isFunctionExpression(parent.initializer))) {
      return "function";
    }
    return lookup(id.text, scopes);
  };

  const visit = (node: ts.Node, scopes: Scope[]) => {
    if (ts.isIdentifier(node)) {
      const type = classify(node, scopes);
      if (type) found.push({ start: node.getStart(sf), length: node.end - node.getStart(sf), type });
      return;
    }
    let inner = scopes;
    if (ts.isFunctionLike(node)) {
      const scope: Scope = new Map();
      for (const parameter of node.parameters) bindNames(parameter.name, "parameter", scope);
      inner = [...scopes, scope];
    } else if (ts.isBlock(node) || ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node) || ts.isCatchClause(node)) {
      inner = [...scopes, new Map()];
    }
    if (ts.isVariableDeclarationList(node)) {
      const type: TokenType = node.flags & ts.NodeFlags.Const ? "constant" : "variable";
      for (const declaration of node.declarations) bindNames(declaration.name, type, scopes[scopes.length - 1]);
    }
    if (ts.isCatchClause(node) && node.variableDeclaration) {
      bindNames(node.variableDeclaration.name, "variable", inner[inner.length - 1]);
    }
    node.forEachChild((child) => visit(child, inner));
  };
  visit(sf, [new Map()]);

  found.sort((a, b) => a.start - b.start);
  const data: number[] = [];
  let lastLine = 0;
  let lastChar = 0;
  for (const token of found) {
    const { line, character } = sf.getLineAndCharacterOfPosition(token.start);
    data.push(line - lastLine, line === lastLine ? character - lastChar : character, token.length, TOKEN_TYPES.indexOf(token.type), 0);
    lastLine = line;
    lastChar = character;
  }
  return data;
}
