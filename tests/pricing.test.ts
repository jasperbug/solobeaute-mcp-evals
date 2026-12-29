import { describe, expect, it } from "vitest";
import { estimateCostUsd, percentile } from "../src/lib/pricing";

describe("pricing and latency helpers", () => {
  it("estimates gpt-6-luna cost from published rates", () => {
    const cost = estimateCostUsd("gpt-6-luna", {
      inputTokens: 1_000_000,
      cachedInputTokens: 0,
      outputTokens: 1_000_000,
    });
    expect(cost).toBeCloseTo(0.6, 6);
  });

  it("computes p50 and p95", () => {
    expect(percentile([10, 20, 30, 40, 50], 50)).toBe(30);
    expect(percentile([10, 20, 30, 40, 50], 95)).toBe(50);
  });
});
