import { describe, expect, it } from "vitest";
import { RateLimiter } from "../src/lib/rate-limit";

describe("rate limiter", () => {
  it("enforces a per-IP window", () => {
    const limiter = new RateLimiter({ ipLimit: 2, ipWindowMs: 1000, globalDailyCap: 100 });
    expect(limiter.consume("1.1.1.1", 0).ok).toBe(true);
    expect(limiter.consume("1.1.1.1", 10).ok).toBe(true);
    const blocked = limiter.consume("1.1.1.1", 20);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.reason).toBe("ip");
    expect(limiter.consume("1.1.1.1", 1200).ok).toBe(true);
  });

  it("enforces a global daily cap", () => {
    const limiter = new RateLimiter({ ipLimit: 50, ipWindowMs: 60_000, globalDailyCap: 2 });
    expect(limiter.consume("a", 0).ok).toBe(true);
    expect(limiter.consume("b", 1).ok).toBe(true);
    const blocked = limiter.consume("c", 2);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.reason).toBe("global");
  });

  it("resets the global cap on the next UTC day", () => {
    const limiter = new RateLimiter({ ipLimit: 50, ipWindowMs: 60_000, globalDailyCap: 1 });
    const day1 = Date.parse("2026-12-29T23:00:00.000Z");
    const day2 = Date.parse("2026-12-30T00:00:01.000Z");
    expect(limiter.consume("a", day1).ok).toBe(true);
    expect(limiter.consume("b", day1 + 10).ok).toBe(false);
    expect(limiter.consume("b", day2).ok).toBe(true);
  });
});
