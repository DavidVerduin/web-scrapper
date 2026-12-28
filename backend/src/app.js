'use strict';

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { checkEgress } = require('./net/egress');
const { createAuthRouter, requireAuth } = require('./auth/routes');
const { createScrapsRouter } = require('./scraps/routes');
const { createAlertsRouter, createTelegramRouter } = require('./alerts/routes');
const { createRetention } = require('./retention');
const { createRunCoordinator } = require('./engine/runner');

// Angular pone los estilos de cada componente en la página; el código, siempre en ficheros propios.
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

/** Otra web (o la de otro puerto de este servidor) no puede escribir con la sesión de quien la visita. */
function sameOrigin(req) {
  const { origin } = req.headers;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

const VERSION = require('../package.json').version;

/**
 * Construye la aplicación Express. Todas sus dependencias llegan por
 * parámetro para poder probarla con una base en memoria y dobles de red.
 *
 * deps:
 *   db                         : conexión SQLite (openDatabase)
 *   hooks                      : { onChanged(scrapId), onRunFinished(evento) }
 *   telegram, tokenConfigured  : cliente de Telegram (o null) y si hay token
 *   auth                       : { sessions, limiter, sessionTtlMs, cookieSecure }
 *   fetchDirect, fetchProxied  : funciones fetch (con y sin proxy)
 *   scrapeFetcher              : fetch para los scraps (por defecto, con proxy)
 *   coordinator, scheduler, sleep, log, hooks : colaboradores opcionales
 *   staticDir                  : carpeta con el build de Angular (opcional)
 */
function createApp({ db, auth, fetchDirect, fetchProxied, scrapeFetcher, coordinator, sleep, log = console, hooks = {}, telegram = null, tokenConfigured = false, staticDir = null } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set(HEADERS);
    if (!['GET', 'HEAD'].includes(req.method) && !sameOrigin(req)) return res.status(403).json({ error: 'origen no permitido' });
    return next();
  });
  app.use(express.json({ limit: '256kb' }));

  // Públicas: estado del servicio y autenticación.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', version: VERSION });
  });

  if (db && auth) {
    app.use('/api/auth', createAuthRouter({ db, ...auth }));
    // Todo lo demás de /api exige sesión.
    app.use('/api', requireAuth({ db, sessions: auth.sessions }));
    app.use(
      '/api/scraps',
      createScrapsRouter({
        db,
        scrapeFetcher: scrapeFetcher || fetchProxied,
        coordinator: coordinator || createRunCoordinator(),
        sleep,
        log,
        hooks,
        retention: createRetention({ db, log }),
      }),
    );
    app.use('/api/alerts', createAlertsRouter({ db, log }));
    app.use('/api/telegram', createTelegramRouter({ db, telegram, tokenConfigured }));
  }

  app.get('/api/diagnostics/egress', async (_req, res) => {
    if (!fetchDirect || !fetchProxied) {
      return res.status(503).json({ error: 'egress no configurado' });
    }
    const result = await checkEgress({ directFetch: fetchDirect, proxiedFetch: fetchProxied });
    res.status(result.error ? 502 : 200).json(result);
  });

  // Build de Angular servido desde el propio backend.
  if (staticDir && fs.existsSync(staticDir)) {
    app.use(express.static(staticDir, { index: 'index.html' }));
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.use('/api', (_req, res) => res.status(404).json({ error: 'no encontrado' }));

  // Errores no controlados: nunca tumban el proceso.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'JSON inválido' });
    }
    console.error('[http] error no controlado:', err);
    return res.status(500).json({ error: 'error interno' });
  });

  return app;
}

module.exports = { createApp, VERSION };
