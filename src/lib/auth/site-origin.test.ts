import { describe, expect, it } from "vitest";

import { callbackOrigin, withoutWww } from "./site-origin";

describe("callbackOrigin", () => {
  const configured = "https://archgit.com";
  it("uses the configured address on the main site", () => {
    expect(callbackOrigin({ configured, host: "archgit.com", proto: "https", fallback: "x" })).toBe("https://archgit.com");
  });
  it("finishes sign-in on the address it started on", () => {
    expect(callbackOrigin({ configured, host: "archgit-abc.vercel.app", proto: "https", fallback: "x" })).toBe("https://archgit-abc.vercel.app");
    expect(callbackOrigin({ configured: null, host: "localhost:3000", proto: "http", fallback: "x" })).toBe("http://localhost:3000");
  });
  it("ignores a malformed host", () => {
    expect(callbackOrigin({ configured, host: "evil.com/path", proto: "https", fallback: "x" })).toBe("https://archgit.com");
    expect(callbackOrigin({ configured: null, host: null, proto: null, fallback: "https://fallback.dev" })).toBe("https://fallback.dev");
  });
});

describe("withoutWww", () => {
  it("drops a leading www", () => {
    expect(withoutWww("www.archgit.com")).toBe("archgit.com");
    expect(withoutWww("archgit.com")).toBeNull();
  });
});
