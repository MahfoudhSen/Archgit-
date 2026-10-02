import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

import { extractTarGz, TarLimitError } from "./tar";

const LONG = `src/${"deeply-nested-folder/".repeat(6)}component.tsx`;

function makeArchive(format: "gnu" | "pax", files: Record<string, string>): Buffer {
  const dir = mkdtempSync(join(tmpdir(), "vp-tar-"));
  const root = join(dir, "student-shop-abc123");
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return execFileSync("tar", [`--format=${format}`, "-czf", "-", "-C", dir, "student-shop-abc123"]);
}

async function* chunks(buffer: Buffer, size = 700) {
  for (let i = 0; i < buffer.length; i += size) yield buffer.subarray(i, i + size);
}

const files = {
  "package.json": '{"name":"shop"}',
  "src/app/page.tsx": "export default function Page() { return null }",
  [LONG]: "export const Deep = 1",
  ".env": "SECRET=do-not-read",
  "empty.ts": "",
};

describe("extractTarGz", () => {
  for (const format of ["gnu", "pax"] as const) {
    it(`keeps only wanted files, across chunk boundaries (${format})`, async () => {
      const archive = makeArchive(format, files);
      const wanted = new Set(["src/app/page.tsx", LONG, "empty.ts"]);
      const out = await extractTarGz(chunks(archive), {
        want: (path) => wanted.has(path),
        maxUnpackedBytes: 10_000_000,
        maxFileBytes: 10_000,
      });
      expect([...out.keys()].sort()).toEqual([...wanted].sort());
      expect(out.get(LONG)).toBe("export const Deep = 1");
      expect(out.get("empty.ts")).toBe("");
      expect(out.has(".env")).toBe(false);
    });
  }

  it("cuts files at maxFileBytes", async () => {
    const archive = makeArchive("gnu", { "big.ts": "x".repeat(5000) });
    const out = await extractTarGz(chunks(archive), { want: () => true, maxUnpackedBytes: 10_000_000, maxFileBytes: 100 });
    expect(out.get("big.ts")).toHaveLength(100);
  });

  it("stops when the unpacked archive is too large", async () => {
    const archive = makeArchive("gnu", { "big.ts": "x".repeat(200_000) });
    await expect(
      extractTarGz(chunks(archive), { want: () => true, maxUnpackedBytes: 50_000, maxFileBytes: 1_000_000 }),
    ).rejects.toBeInstanceOf(TarLimitError);
  });
});
