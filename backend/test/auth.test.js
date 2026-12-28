'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, sessionCookieFrom } = require('./helpers');

let app;
before(async () => {
  app = await startTestApp();
});
after(() => app.close());

const post = (path, body, headers = {}) =>
  fetch(`${app.base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

test('sin cookie, /api/* responde 401', async () => {
  const res = await fetch(`${app.base}/api/diagnostics/egress`);
  assert.equal(res.status, 401);
  const res2 = await fetch(`${app.base}/api/algo-que-no-existe`);
  assert.equal(res2.status, 401);
});

test('/api/health sigue siendo público', async () => {
  const res = await fetch(`${app.base}/api/health`);
  assert.equal(res.status, 200);
});

test('login con credenciales incorrectas responde 401', async () => {
  const res = await post('/api/auth/login', { username: 'admin', password: 'mal' });
  assert.equal(res.status, 401);
  const res2 = await post('/api/auth/login', { username: 'nadie', password: 'clave-de-prueba' });
  assert.equal(res2.status, 401);
});

test('login correcto emite cookie HttpOnly + SameSite=Strict y permite acceder', async () => {
  const res = await post('/api/auth/login', { username: 'admin', password: 'secreto-test' });
  assert.equal(res.status, 200);
  const setCookie = res.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  const cookie = sessionCookieFrom(res);
  const body = await res.json();
  assert.deepEqual(body, { user: { id: 1, username: 'admin' } });

  const me = await fetch(`${app.base}/api/auth/me`, { headers: { cookie } });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.username, 'admin');
});

test('logout invalida la sesión en el servidor', async () => {
  const login = await post('/api/auth/login', { username: 'admin', password: 'secreto-test' });
  const cookie = sessionCookieFrom(login);
  const out = await fetch(`${app.base}/api/auth/logout`, { method: 'POST', headers: { cookie } });
  assert.equal(out.status, 204);
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  // La cookie antigua ya no sirve aunque el navegador la conserve.
  const me = await fetch(`${app.base}/api/auth/me`, { headers: { cookie } });
  assert.equal(me.status, 401);
  const api = await fetch(`${app.base}/api/diagnostics/egress`, { headers: { cookie } });
  assert.equal(api.status, 401);
});

test('la contraseña nunca aparece en claro en la base ni en las respuestas', async () => {
  const row = app.db.prepare('SELECT password_hash FROM users WHERE username = ?').get('admin');
  assert.notEqual(row.password_hash, 'secreto-test');
  assert.match(row.password_hash, /^\$2[aby]\$/, 'debe ser un hash bcrypt');

  const res = await post('/api/auth/login', { username: 'admin', password: 'secreto-test' });
  const text = await res.text();
  assert.ok(!text.includes('secreto-test'));
  assert.ok(!text.includes(row.password_hash));
  assert.ok(!/password/i.test(text), 'la respuesta no debe mencionar el campo password');
});

test('login sin campos obligatorios responde 400', async () => {
  const res = await post('/api/auth/login', { username: 'admin' });
  assert.equal(res.status, 400);
});
