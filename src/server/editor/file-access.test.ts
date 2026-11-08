import { describe, expect, it } from "vitest";

import { checkFileAccess, MAX_EDITOR_FILE_BYTES } from "./file-access";

describe("checkFileAccess", () => {
  it("allows a listed source file", () => {
    expect(checkFileAccess("src/a.ts", { size_bytes: 10 }, [])).toEqual({ ok: true });
  });
  it("refuses secret files even if somehow listed", () => {
    expect(checkFileAccess(".env", { size_bytes: 10 }, [])).toMatchObject({ ok: false, status: 403 });
    expect(checkFileAccess("config/server.pem", { size_bytes: 10 }, [])).toMatchObject({ ok: false, status: 403 });
  });
  it("refuses paths the analysis did not list", () => {
    expect(checkFileAccess("src/other.ts", null, [])).toMatchObject({ ok: false, status: 404 });
  });
  it("applies the project's ignore rules", () => {
    expect(checkFileAccess("docs/a.ts", { size_bytes: 10 }, ["docs/**"])).toMatchObject({ ok: false, status: 404 });
  });
  it("refuses oversized files", () => {
    expect(checkFileAccess("src/a.ts", { size_bytes: MAX_EDITOR_FILE_BYTES + 1 }, [])).toMatchObject({ ok: false, status: 413 });
  });
});
