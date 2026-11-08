import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("siteMapModel", () => {
  it("uses the owner's OpenAI key first", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-proj-abcdefghijklmnopqrstuvwxyz");
    vi.stubEnv("AI_PROVIDER_KEY", "anthropic-key");
    const { siteMapModel } = await import("./index");
    expect(siteMapModel()).toMatchObject({ id: "openai" });
  });

  it("is off when no key is set", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("AI_PROVIDER_KEY", "");
    const { siteMapModel } = await import("./index");
    expect(siteMapModel()).toBeNull();
  });
});
