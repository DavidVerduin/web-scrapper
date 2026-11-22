'use strict';

const path = require('node:path');
const { openDatabase } = require('./db');
const { ensureAdmin } = require('./auth/bootstrap');
const { createSessionStore } = require('./auth/sessions');
const { createLoginRateLimiter } = require('./auth/ratelimit');
const { createFetcher } = require('./net/fetcher');
const { createRunCoordinator } = require('./engine/runner');
const { createScheduler } = require('./scheduler');

/**
 * Punto de composición: construye las dependencias reales a partir de la
 * configuración. Los tests construyen las suyas con dobles.
 */
function buildServices(config, log = console) {
  const db = openDatabase(path.join(config.dataDir, 'web-scrapper-manager.db'));
  ensureAdmin(db, config.admin, log);

  const fetchDirect = createFetcher({ userAgent: config.userAgent, timeoutMs: config.requestTimeoutMs });
  const fetchProxied = createFetcher({
    proxyUrl: config.httpProxy,
    userAgent: config.userAgent,
    timeoutMs: config.requestTimeoutMs,
  });

  const coordinator = createRunCoordinator();
  const scheduler = createScheduler({
    db,
    coordinator,
    fetcher: fetchProxied,
    sleep: undefined,
    log,
    timezone: config.timezone,
  });

  return {
    db,
    fetchDirect,
    fetchProxied,
    scrapeFetcher: fetchProxied,
    coordinator,
    scheduler,
    auth: {
      sessions: createSessionStore({ ttlMs: config.sessionTtlMs }),
      limiter: createLoginRateLimiter(config.loginRateLimit),
      sessionTtlMs: config.sessionTtlMs,
      cookieSecure: false, // acceso sólo por red local (HTTP)
    },
  };
}

module.exports = { buildServices };
