'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp } = require('./helpers');

const login = (base, password) =>
  fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password }),
  });

test('tras N intentos fallidos por HTTP, el login responde 429 con Retry-After', async () => {
  const app = await startTestApp({ rateLimit: { maxAttempts: 3, windowMs: 60_000, blockMs: 30_000 } });
  try {
    for (let i = 0; i < 2; i++) {
      assert.equal((await login(app.base, 'mal')).status, 401);
    }
    assert.equal((await login(app.base, 'mal')).status, 401, 'el tercer fallo ya bloquea la IP');
    const blocked = await login(app.base, 'secreto-test');
    assert.equal(blocked.status, 429, 'incluso la contraseña correcta queda bloqueada');
    const retryAfter = Number(blocked.headers.get('retry-after'));
    assert.ok(retryAfter > 0 && retryAfter <= 30, `Retry-After inválido: ${retryAfter}`);
  } finally {
    await app.close();
  }
});

test('un login correcto antes del límite reinicia el contador', async () => {
  const app = await startTestApp({ rateLimit: { maxAttempts: 2, windowMs: 60_000, blockMs: 30_000 } });
  try {
    assert.equal((await login(app.base, 'mal')).status, 401);
    assert.equal((await login(app.base, 'secreto-test')).status, 200);
    assert.equal((await login(app.base, 'mal')).status, 401, 'tras el éxito, el contador volvió a cero');
    assert.equal((await login(app.base, 'secreto-test')).status, 200);
  } finally {
    await app.close();
  }
});
