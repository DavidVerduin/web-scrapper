'use strict';

const path = require('node:path');

/**
 * Configuración leída del entorno. Nada de secretos en el repositorio:
 * el token de Telegram y la contraseña inicial llegan por `.env`.
 */
function loadConfig(env = process.env) {
  const port = Number(env.PORT || 4100);
  return {
    port,
    host: env.HOST || '0.0.0.0',
    dataDir: path.resolve(env.DATA_DIR || path.join(__dirname, '..', 'data')),
    staticDir: path.resolve(env.STATIC_DIR || path.join(__dirname, '..', '..', 'frontend', 'dist', 'wsm-frontend', 'browser')),
    // Proxy HTTP de gluetun: toda la salida a Internet pasa por aquí.
    httpProxy: env.HTTP_PROXY || env.http_proxy || null,
    logLevel: env.LOG_LEVEL || 'info',
    userAgent: env.SCRAPER_USER_AGENT || 'web-scrapper-manager/0.1 (+uso personal)',
    // Ante un 403 se reintenta una vez con cabeceras de navegador (net/denied.js). '0' lo desactiva.
    browserFallback: env.SCRAPER_BROWSER_FALLBACK !== '0',
    browserUserAgent: env.SCRAPER_BROWSER_USER_AGENT || undefined,
    requestTimeoutMs: Number(env.REQUEST_TIMEOUT_MS || 30000),
    admin: {
      username: env.ADMIN_USERNAME || 'admin',
      password: env.ADMIN_PASSWORD || null,
    },
    telegram: {
      token: env.TELEGRAM_BOT_TOKEN || null,
      apiBase: env.TELEGRAM_API_BASE || 'https://api.telegram.org',
    },
    timezone: env.TZ || undefined,
    // Sólo para pruebas e2e locales: permite scraps contra 127.0.0.1 o la LAN.
    scraperAllowPrivate: env.SCRAPER_ALLOW_PRIVATE_TARGETS === '1',
    retentionJobCron: env.RETENTION_JOB_CRON || '15 3 * * *',
    sessionTtlMs: Number(env.SESSION_TTL_MS || 12 * 60 * 60 * 1000),
    loginRateLimit: {
      maxAttempts: Number(env.LOGIN_MAX_ATTEMPTS || 5),
      windowMs: Number(env.LOGIN_WINDOW_MS || 15 * 60 * 1000),
      blockMs: Number(env.LOGIN_BLOCK_MS || 15 * 60 * 1000),
    },
  };
}

module.exports = { loadConfig };
