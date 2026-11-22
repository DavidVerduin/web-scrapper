'use strict';

/**
 * Límite simple de intentos de login por IP. Tras `maxAttempts` fallos dentro
 * de `windowMs`, la IP queda bloqueada `blockMs`. Un login correcto la limpia.
 */
function createLoginRateLimiter({ maxAttempts, windowMs, blockMs, now = () => Date.now() }) {
  const entries = new Map(); // ip -> { failures: number[], blockedUntil: number }

  function entryFor(ip) {
    let e = entries.get(ip);
    if (!e) {
      e = { failures: [], blockedUntil: 0 };
      entries.set(ip, e);
    }
    return e;
  }

  return {
    /** Devuelve { allowed, retryAfterMs }. */
    check(ip) {
      const e = entries.get(ip);
      if (!e) return { allowed: true, retryAfterMs: 0 };
      const t = now();
      if (e.blockedUntil > t) {
        return { allowed: false, retryAfterMs: e.blockedUntil - t };
      }
      return { allowed: true, retryAfterMs: 0 };
    },
    fail(ip) {
      const e = entryFor(ip);
      const t = now();
      e.failures = e.failures.filter((ts) => ts > t - windowMs);
      e.failures.push(t);
      if (e.failures.length >= maxAttempts) {
        e.blockedUntil = t + blockMs;
        e.failures = [];
      }
    },
    reset(ip) {
      entries.delete(ip);
    },
  };
}

module.exports = { createLoginRateLimiter };
