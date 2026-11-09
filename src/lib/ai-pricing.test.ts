import { describe, expect, it } from "vitest";

import { formatUsd, mapCostUsd } from "./ai-pricing";

describe("map cost", () => {
  it("prices dated model names by their family", () => {
    expect(mapCostUsd("gpt-6-luna-2026-10-01", { inputTokens: 35_000, outputTokens: 10_000 })).toBeCloseTo(0.0085, 6);
    expect(mapCostUsd("gpt-6-sol", { inputTokens: 1_000_000, outputTokens: 0 })).toBe(2);
    expect(mapCostUsd("claude-haiku-5-5", { inputTokens: 40_000, outputTokens: 6_000 })).toBeCloseTo(0.007, 6);
    expect(mapCostUsd("claude-haiku-5-5", { inputTokens: 200_000, outputTokens: 0 })).toBeCloseTo(0.1, 6);
    expect(mapCostUsd("claude-sonnet-5-5", { inputTokens: 35_000, outputTokens: 10_000 })).toBeCloseTo(0.17, 6);
    expect(mapCostUsd("some-other-model", { inputTokens: 1, outputTokens: 1 })).toBeNull();
  });
  it("formats small and large amounts", () => {
    expect(formatUsd(0.0085)).toBe("$0.0085");
    expect(formatUsd(0.01)).toBe("$0.01");
    expect(formatUsd(1.234)).toBe("$1.23");
    expect(formatUsd(0.00001)).toBe("less than $0.0001");
  });
});
