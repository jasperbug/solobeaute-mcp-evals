export type RateLimitConfig = {
  ipLimit: number;
  ipWindowMs: number;
  globalDailyCap: number;
};

export type RateLimitDecision =
  | { ok: true; remainingIp: number; remainingGlobal: number }
  | {
      ok: false;
      reason: "ip" | "global";
      retryAfterMs: number;
      message: string;
    };

type IpBucket = { timestamps: number[] };

export class RateLimiter {
  private ipBuckets = new Map<string, IpBucket>();
  private globalCount = 0;
  private globalDay = utcDay(Date.now());

  constructor(private readonly config: RateLimitConfig) {}

  check(ip: string, now = Date.now()): RateLimitDecision {
    this.rollDay(now);
    this.pruneIp(ip, now);

    if (this.globalCount >= this.config.globalDailyCap) {
      return {
        ok: false,
        reason: "global",
        retryAfterMs: msUntilNextUtcDay(now),
        message:
          "The public demo has reached today's request cap. Please try again tomorrow (UTC).",
      };
    }

    const bucket = this.ipBuckets.get(ip) ?? { timestamps: [] };
    if (bucket.timestamps.length >= this.config.ipLimit) {
      const oldest = bucket.timestamps[0] ?? now;
      return {
        ok: false,
        reason: "ip",
        retryAfterMs: Math.max(0, oldest + this.config.ipWindowMs - now),
        message: `Too many requests from this network. Limit is ${this.config.ipLimit} messages per ${Math.round(this.config.ipWindowMs / 60000)} minutes.`,
      };
    }

    return {
      ok: true,
      remainingIp: this.config.ipLimit - bucket.timestamps.length,
      remainingGlobal: this.config.globalDailyCap - this.globalCount,
    };
  }

  consume(ip: string, now = Date.now()): RateLimitDecision {
    const decision = this.check(ip, now);
    if (!decision.ok) return decision;
    const bucket = this.ipBuckets.get(ip) ?? { timestamps: [] };
    bucket.timestamps.push(now);
    this.ipBuckets.set(ip, bucket);
    this.globalCount += 1;
    return {
      ok: true,
      remainingIp: this.config.ipLimit - bucket.timestamps.length,
      remainingGlobal: this.config.globalDailyCap - this.globalCount,
    };
  }

  snapshot(now = Date.now()) {
    this.rollDay(now);
    return {
      globalCount: this.globalCount,
      globalDay: this.globalDay,
      ipCount: this.ipBuckets.size,
    };
  }

  private rollDay(now: number) {
    const day = utcDay(now);
    if (day !== this.globalDay) {
      this.globalDay = day;
      this.globalCount = 0;
    }
  }

  private pruneIp(ip: string, now: number) {
    const bucket = this.ipBuckets.get(ip);
    if (!bucket) return;
    bucket.timestamps = bucket.timestamps.filter(
      (ts) => now - ts < this.config.ipWindowMs,
    );
    if (bucket.timestamps.length === 0) this.ipBuckets.delete(ip);
  }
}

export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function msUntilNextUtcDay(now: number): number {
  const next = Date.parse(`${utcDay(now)}T00:00:00.000Z`) + 86_400_000;
  return Math.max(0, next - now);
}

export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "unknown";
}
