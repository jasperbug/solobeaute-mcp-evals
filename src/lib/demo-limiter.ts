import { DEMO_LIMITS } from "./constants";
import { RateLimiter } from "./rate-limit";

const globalStore = globalThis as typeof globalThis & {
  __solobeauteLimiter?: RateLimiter;
};

export function getDemoLimiter(): RateLimiter {
  if (!globalStore.__solobeauteLimiter) {
    globalStore.__solobeauteLimiter = new RateLimiter({
      ipLimit: DEMO_LIMITS.ipLimit,
      ipWindowMs: DEMO_LIMITS.ipWindowMs,
      globalDailyCap: DEMO_LIMITS.globalDailyCap,
    });
  }
  return globalStore.__solobeauteLimiter;
}
