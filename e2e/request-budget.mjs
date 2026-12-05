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
    async beforeBurst(reserve = 40) {
      const current = observed;
      if (current && current.remaining < reserve && current.resetMs > now()) {
        await sleep(Math.max(0, current.resetMs - now()) + 250);
      }
    },
    async beforeNavigation() {
      // A full authenticated Control Room reload can fan out into substantially
      // more requests than an in-page tab switch. Preserve 80 requests so the
      // shell JS and founder API reads do not cross the real 120/minute limit
      // mid-navigation and leave a partially loaded proof surface.
      await this.beforeBurst(80);
    },
  };
}