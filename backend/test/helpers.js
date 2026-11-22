'use strict';

const { createApp } = require('../src/app');
const { openDatabase } = require('../src/db');
const { ensureAdmin } = require('../src/auth/bootstrap');
const { createSessionStore } = require('../src/auth/sessions');
const { createLoginRateLimiter } = require('../src/auth/ratelimit');

const silentLog = { info() {}, warn() {}, error() {} };

/** App real sobre base en memoria, con admin "admin"/"secreto-test". */
async function startTestApp({ rateLimit, deps = {} } = {}) {
  const db = openDatabase(':memory:');
  ensureAdmin(db, { username: 'admin', password: 'secreto-test' }, silentLog);
  const auth = {
    sessions: createSessionStore({ ttlMs: 60_000 }),
    limiter: createLoginRateLimiter(
      rateLimit || { maxAttempts: 5, windowMs: 60_000, blockMs: 60_000 },
    ),
    sessionTtlMs: 60_000,
    cookieSecure: false,
  };
  const app = createApp({ db, auth, ...deps });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    db,
    auth,
    base,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          db.close();
          resolve();
        });
      }),
  };
}

/** Extrae el par nombre=valor de la cookie de sesión de una respuesta. */
function sessionCookieFrom(res) {
  const raw = res.headers.get('set-cookie') || '';
  const m = raw.match(/wsm_session=([^;]*)/);
  return m ? `wsm_session=${m[1]}` : null;
}

module.exports = { startTestApp, sessionCookieFrom, silentLog };
