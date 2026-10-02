import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";

import { decryptSecret, encryptSecret } from "./crypto";

describe("secret encryption", () => {
  const key = randomBytes(32);

  it("round-trips and uses a fresh IV each time", () => {
    const a = encryptSecret("gho_token", key);
    const b = encryptSecret("gho_token", key);
    expect(a).not.toBe(b);
    expect(a).not.toContain("gho_token");
    expect(decryptSecret(a, key)).toBe("gho_token");
  });

  it("rejects tampered ciphertext and the wrong key", () => {
    const sealed = encryptSecret("gho_token", key);
    const parts = sealed.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptSecret(parts.join("."), key)).toThrow();
    expect(() => decryptSecret(sealed, randomBytes(32))).toThrow();
  });
});
