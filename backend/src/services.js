'use strict';

const path = require('node:path');
const { createLogger } = require('./log');
const { openDatabase } = require('./db');
const { ensureAdmin } = require('./auth/bootstrap');
const { createSessionStore } = require('./auth/sessions');
const { createLoginRateLimiter } = require('./auth/ratelimit');
const { createFetcher } = require('./net/fetcher');
const { createGuardedFetcher, proxyResolver, publicLookup } = require('./net/guard');
const { createDeniedFallbackFetcher } = require('./net/denied');
const { createRunCoordinator, closeInterruptedRuns } = require('./engine/runner');
const { createScheduler } = require('./scheduler');
const { createAlertService } = require('./alerts/service');
const { createTelegramClient } = require('./telegram/client');
const { createRetention, startRetentionJob } = require('./retention');

const PENDING_ALERTS_EVERY_MS = 10 * 60 * 1000;

/**
 * Punto de composición: construye las dependencias reales a partir de la
 * configuración. Los tests construyen las suyas con dobles.
 */
function buildServices(config, log = createLogger({ level: config.logLevel })) {
  const db = openDatabase(path.join(config.dataDir, 'web-scrapper-manager.db'));
  ensureAdmin(db, config.admin, log, { passwordFile: path.join(config.dataDir, 'admin-password') });

  const fetchDirect = createFetcher({ userAgent: config.userAgent, timeoutMs: config.requestTimeoutMs });
  const fetchProxied = createFetcher({
    proxyUrl: config.httpProxy,
    userAgent: config.userAgent,
    timeoutMs: config.requestTimeoutMs,
  });

  // Telegram sale también por el proxy (gluetun). Sin token, no hay cliente.
  const telegram = config.telegram.token
    ? createTelegramClient({
      token: config.telegram.token,
      fetcher: fetchProxied,
      apiBase: config.telegram.apiBase,
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    })
    : null;
  if (!telegram) log.warn('[telegram] TELEGRAM_BOT_TOKEN no configurado: los avisos se registran pero no se envían');

  // Los scraps sólo pueden leer destinos públicos (protección SSRF, ver net/guard.js).
  let scrapeFetcher = config.httpProxy
    ? createGuardedFetcher(fetchProxied, { resolve: proxyResolver(config.httpProxy) })
    : createGuardedFetcher(createFetcher({ userAgent: config.userAgent, timeoutMs: config.requestTimeoutMs, lookup: publicLookup }));
  if (config.scraperAllowPrivate) {
    log.warn('[seguridad] SCRAPER_ALLOW_PRIVATE_TARGETS=1: los scraps pueden leer redes privadas (sólo pruebas)');
    scrapeFetcher = fetchProxied;
  }
  if (config.browserFallback) {
    scrapeFetcher = createDeniedFallbackFetcher(scrapeFetcher, { userAgent: config.browserUserAgent, log });
  }

  const alerts = createAlertService({ db, telegram, log });
  const coordinator = createRunCoordinator();
  const scheduler = createScheduler({
    db,
    coordinator,
    fetcher: scrapeFetcher,
    log,
    timezone: config.timezone,
    onRunFinished: alerts.afterRun,
  });
  const retention = createRetention({ db, log });

  return {
    db,
    fetchDirect,
    fetchProxied,
    scrapeFetcher,
    telegram,
    tokenConfigured: Boolean(config.telegram.token),
    coordinator,
    scheduler,
    retention,
    hooks: {
      onChanged: (scrapId) => scheduler.sync(scrapId),
      onRunFinished: alerts.afterRun,
    },
    auth: {
      sessions: createSessionStore({ ttlMs: config.sessionTtlMs, db }),
      limiter: createLoginRateLimiter(config.loginRateLimit),
      sessionTtlMs: config.sessionTtlMs,
      cookieSecure: false, // acceso sólo por red local (HTTP)
    },
    startBackground() {
      const interrupted = closeInterruptedRuns(db);
      scheduler.start();
      const job = startRetentionJob({ retention, expr: config.retentionJobCron, log });
      (async () => {
        for (const run of interrupted) {
          log.warn(`[engine] ejecución ${run.runId} del scrap ${run.scrapId} interrumpida por un reinicio`);
          await alerts.afterRun(run);
        }
      })().catch((err) => log.error(`[alerts] ${err.message}`));
      const timer = setInterval(() => {
        alerts.retryPending().catch((err) => log.error(`[alerts] fallo al reenviar avisos: ${err.message}`));
      }, PENDING_ALERTS_EVERY_MS);
      timer.unref();
      return {
        stop() {
          clearInterval(timer);
          job.stop();
        },
      };
    },
    stopBackground(job) {
      if (job) job.stop();
      scheduler.stop();
    },
  };
}

module.exports = { buildServices };
