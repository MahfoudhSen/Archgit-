import { describe, expect, it } from "vitest";

import { endpoints, exportedNames, importedNames, leadingComment } from "./code-facts";

describe("code facts", () => {
  it("reads named imports, skipping type-only ones", () => {
    const names = importedNames("a.ts", 'import Foo, { bar, type Baz, qux as q } from "./x";\nimport type { T } from "./t";');
    expect(names.get("./x")).toEqual(["Foo", "bar", "qux"]);
    expect(names.has("./t")).toBe(false);
    expect(importedNames("a.py", "from app.db import (get_user, save_user)\nfrom . import views").get("app.db")).toEqual(["get_user", "save_user"]);
  });

  it("lists exports and skips framework settings", () => {
    expect(exportedNames("p.tsx", "export const dynamic = 'force-dynamic';\nexport default async function Page() {}\nexport type X = 1;")).toEqual(["Page"]);
    expect(exportedNames("m.py", "def load():\n    pass\nclass Store:\n    pass\ndef _private(): pass")).toEqual(["load", "Store"]);
  });

  it("finds endpoints across frameworks, ignoring comments", () => {
    expect(endpoints("route.ts", "export async function GET() {}\nexport const POST = handler;", "/api/items")).toEqual(["GET /api/items", "POST /api/items"]);
    expect(endpoints("s.js", '// app.get("/example")\nrouter.post("/orders", create);')).toEqual(["POST /orders"]);
    expect(endpoints("api.py", '@app.get("/users")\ndef users(): ...\n@bp.route("/save", methods=["POST"])\ndef save(): ...')).toEqual(["GET /users", "POST /save"]);
  });

  it("uses an opening comment only when it explains the file", () => {
    expect(leadingComment("a.ts", "/**\n * Sends invoices to Stripe. Retries twice.\n */\nexport function send() {}")).toBe("Sends invoices to Stripe. Retries twice.");
    expect(leadingComment("a.ts", "// Copyright 2024 Acme. MIT License.\nexport const x = 1;")).toBeNull();
    expect(leadingComment("a.py", '"""Loads the model from wrangler.jsonc config."""\nimport os')).toBe("Loads the model from wrangler.jsonc config.");
    const helper = 'import x from "y";\n\n/** Formats a number. */\nexport function format() {}';
    expect(leadingComment("a.ts", helper)).toBe("Formats a number.");
    expect(leadingComment("a.ts", helper, { nearExport: false })).toBeNull();
  });
});
