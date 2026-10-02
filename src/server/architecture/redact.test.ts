import { describe, expect, it } from "vitest";

import { redactSecrets } from "./redact";

describe("redactSecrets", () => {
  it("removes hard-coded credentials", () => {
    const source = [
      'const stripe = new Stripe("sk_live_51Habcdefghijklmnop");',
      'const openai = "sk-proj-abcdefghijklmnopqrstuvwxyz123456";',
      'const gh = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";',
      "const aws = 'AKIAABCDEFGHIJKLMNOP';",
      'const anon = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.c2lnbmF0dXJlc2lnbmF0dXJl";',
      'const password = "hunter2hunter2";',
      'db: "postgres://admin:s3cretpass@db.example.com/app"',
      "-----BEGIN RSA PRIVATE KEY-----\nMIIabc\n-----END RSA PRIVATE KEY-----",
    ].join("\n");
    const out = redactSecrets(source);
    for (const secret of ["sk_live_51H", "sk-proj-", "ghp_", "AKIAABCD", "eyJhbGci", "hunter2", "s3cretpass", "MIIabc"]) {
      expect(out).not.toContain(secret);
    }
  });

  it("leaves ordinary code and env lookups alone", () => {
    const source = 'const key = process.env.STRIPE_KEY;\nconst token = "process.env.X";\nconst label = "Sign in";';
    expect(redactSecrets(source)).toBe(source);
  });
});
