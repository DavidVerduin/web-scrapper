'use strict';

/**
 * Límite de intentos de login. Tras `maxAttempts` fallos dentro de `windowMs`,
 * la IP queda bloqueada `blockMs`. Un login correcto la limpia.
 *
 * Además hay un tope de fallos entre todas las IP (`maxTotal`): sin él, quien
 * cambie de dirección (con IPv6 es gratis) tendría intentos sin límite.
 */
function createLoginRateLimiter({ maxAttempts, windowMs, blockMs, maxTotal = maxAttempts * 10, now = () => Date.now() }) {
  const entries = new Map(); // ip -> { failures: number[], blockedUntil: number }
  let all = []; // fallos recientes de cualquier IP; como mucho maxTotal

  function prune(t) {
    all = all.filter((ts) => ts > t - windowMs);
    for (const [ip, e] of entries) {
      if (e.blockedUntil <= t && !e.failures.some((ts) => ts > t - windowMs)) entries.delete(ip);
    }
  }

  return {
    /** Devuelve { allowed, retryAfterMs }. */
    check(ip) {
      const t = now();
      prune(t);
      const wait = Math.max(
        (entries.get(ip)?.blockedUntil ?? 0) - t,
        all.length >= maxTotal ? all[0] + windowMs - t : 0,
      );
      return wait > 0 ? { allowed: false, retryAfterMs: wait } : { allowed: true, retryAfterMs: 0 };
    },
    fail(ip) {
      const t = now();
      prune(t);
      all.push(t);
      const e = entries.get(ip) ?? { failures: [], blockedUntil: 0 };
      entries.set(ip, e);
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
    size: () => entries.size,
  };
}

module.exports = { createLoginRateLimiter };
