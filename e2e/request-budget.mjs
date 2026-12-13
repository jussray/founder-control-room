import { setTimeout as defaultSleep } from 'node:timers/promises';

// Browser-proof pacing only. The real server limiter remains enabled.
export function createBrowserRequestBudget({ now = Date.now, sleep = defaultSleep } = {}) {
  let observed = null;
  return {
    observe(headers) {
      const limit = Number(headers['ratelimit-limit']);
      const remaining = Number(headers['ratelimit-remaining']);
      const resetMs = Number(headers['ratelimit-reset']) * 1000;
      const time = now();
      // FCR's global limiter uses 120 requests and an absolute Unix reset time.
      if (limit !== 120 || !Number.isInteger(remaining) || remaining < 0 || remaining > limit
        || !Number.isSafeInteger(resetMs) || resetMs <= time || resetMs > time + 61_000
        || typeof headers['ratelimit-remaining'] !== 'string' || !headers['ratelimit-remaining'].trim()) return;
      if (!observed || resetMs > observed.resetMs) observed = { remaining, resetMs };
      else if (resetMs === observed.resetMs) observed.remaining = Math.min(observed.remaining, remaining);
    },
    async beforeFullNavigation() {
      if (!observed) throw new Error('No valid global request-budget headers observed before full navigation');
      const remainingMs = observed.resetMs - now();
      if (remainingMs > 0) await sleep(remainingMs + 250);
    },
    async beforeBurst(reserve = 40) {
      const current = observed;
      if (current && current.remaining < reserve && current.resetMs > now()) {
        await sleep(Math.max(0, current.resetMs - now()) + 250);
      }
    },
  };
}
