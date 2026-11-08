import { describe, expect, it } from "vitest";

import { archiveByteLimit, checkoutBytes, megabytes } from "./checkout-size";

describe("checkoutBytes", () => {
  it("adds up files only, ignoring folders and submodules", () => {
    expect(
      checkoutBytes([
        { type: "blob", size: 1000 },
        { type: "tree" },
        { type: "commit" },
        { type: "blob", size: 500 },
        { type: "blob" },
      ]),
    ).toBe(1500);
  });
  it("reports at least 1 MB and rounds", () => {
    expect(megabytes(10)).toBe(1);
    expect(megabytes(428 * 1024 * 1024)).toBe(428);
  });
  it("leaves room for archive overhead", () => {
    expect(archiveByteLimit(300)).toBeGreaterThan(300 * 1024 * 1024);
  });
});
