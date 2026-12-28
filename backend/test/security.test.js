'use strict';

// Un test por cada hallazgo de la revisión de seguridad de diciembre de 2026.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { openDatabase } = require('../src/db');
const { ensureAdmin, changePassword } = require('../src/auth/bootstrap');
const { createSessionStore } = require('../src/auth/sessions');
const { createLoginRateLimiter } = require('../src/auth/ratelimit');
const { createFetcher } = require('../src/net/fetcher');
const { createGuardedFetcher, isPrivateAddress, publicLookup, proxyResolver, DisallowedTargetError } = require('../src/net/guard');
const { crawlScrap } = require('../src/engine/crawl');
const { startTestApp, sessionCookieFrom, silentLog } = require('./helpers');

const ROOT = path.join(__dirname, '..', '..');
const tmp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsm-sec-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const login = (base, password, headers = {}) =>
  fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ username: 'admin', password }) });

test('no se crea un administrador con una contraseña corta', () => {
  const db = openDatabase(':memory:');
  for (const password of ['12345', 'once-letras', 'ñ'.repeat(40)]) {
    assert.throws(() => ensureAdmin(db, { username: 'admin', password }, silentLog), /12 caracteres|72 bytes/, password);
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 0);
  db.close();
});

test('la contraseña generada va a un fichero privado y no al log', (t) => {
  const db = openDatabase(':memory:');
  const lines = [];
  const log = { info: (m) => lines.push(m), warn: (m) => lines.push(m) };
  const passwordFile = path.join(tmp(t), 'admin-password');
  ensureAdmin(db, { username: 'admin', password: null }, log, { passwordFile });
  const password = fs.readFileSync(passwordFile, 'utf8').trim();
  assert.ok(password.length >= 12);
  assert.equal(fs.statSync(passwordFile).mode & 0o777, 0o600);
  assert.ok(lines.length > 0 && !lines.join('\n').includes(password));
  db.close();
});

test('cambiar la contraseña por la orden cierra las sesiones y deja fuera la anterior', async (t) => {
  const dir = tmp(t);
  const file = path.join(dir, 'web-scrapper-manager.db');
  const db = openDatabase(file);
  ensureAdmin(db, { username: 'admin', password: 'clave-de-prueba' }, silentLog);
  const sessions = createSessionStore({ ttlMs: 60_000, db });
  const token = sessions.create(1);
  const run = (input, ...args) => spawnSync(process.execPath, ['src/auth/set-password.js', ...args], { cwd: path.join(__dirname, '..'), input, encoding: 'utf8', env: { ...process.env, DATA_DIR: dir, ADMIN_USERNAME: '' } });

  assert.equal(run('corta').status, 1);
  assert.equal(run('otra-clave-larga', 'nadie').status, 1);
  assert.ok(sessions.get(token), 'si falla, no cambia nada');

  const ok = run('otra-clave-larga\n');
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(!`${ok.stdout}${ok.stderr}`.includes('otra-clave-larga'));
  assert.equal(sessions.get(token), null);
  const { verifyPassword } = require('../src/auth/password');
  const { password_hash: hash } = db.prepare('SELECT password_hash FROM users').get();
  assert.equal(verifyPassword('otra-clave-larga', hash), true);
  assert.equal(verifyPassword('clave-de-prueba', hash), false);
  assert.throws(() => changePassword(db, 'admin', 'corta'), /12 caracteres/);
  db.close();
});

test('otra web no puede escribir con la sesión de quien la visita', async () => {
  const app = await startTestApp();
  try {
    assert.equal((await login(app.base, 'secreto-test', { origin: 'http://otra.example' })).status, 403);
    assert.equal((await login(app.base, 'secreto-test', { origin: 'null' })).status, 403);
    const { port } = new URL(app.base);
    assert.equal((await login(app.base, 'secreto-test', { origin: `http://127.0.0.1:${Number(port) + 1}` })).status, 403, 'otro puerto del mismo servidor es otra aplicación');
    const res = await login(app.base, 'secreto-test', { origin: app.base });
    assert.equal(res.status, 200);
    assert.ok(sessionCookieFrom(res));
  } finally {
    await app.close();
  }
});

test('todas las respuestas llevan protecciones del navegador', async () => {
  const app = await startTestApp();
  try {
    for (const p of ['/api/health', '/api/auth/me', '/api/no-existe']) {
      const { headers } = await fetch(app.base + p);
      assert.match(headers.get('content-security-policy'), /default-src 'self'.*frame-ancestors 'none'/, p);
      assert.equal(headers.get('x-content-type-options'), 'nosniff', p);
    }
  } finally {
    await app.close();
  }
});

test('cambiar de IP no da intentos sin límite, y la lista de IP no crece para siempre', () => {
  let t = 0;
  const lim = createLoginRateLimiter({ maxAttempts: 3, windowMs: 60_000, blockMs: 60_000, maxTotal: 20, now: () => t });
  for (let i = 0; i < 20; i += 1) {
    assert.equal(lim.check(`ip-${i}`).allowed, true, `fallo ${i}`);
    lim.fail(`ip-${i}`);
  }
  assert.equal(lim.check('ip-nueva').allowed, false);
  t = 60_001;
  assert.equal(lim.check('ip-nueva').allowed, true);
  assert.equal(lim.size(), 0);
});

test('reconoce las direcciones privadas, también las IPv6 que esconden una IPv4', () => {
  for (const a of ['127.0.0.1', '10.1.2.3', '172.18.0.4', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fd00::1', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:c0a8:101', '64:ff9b::7f00:1', '2002:7f00:1::', 'no-es-una-ip']) assert.equal(isPrivateAddress(a), true, a);
  for (const a of ['93.184.216.34', '172.32.0.1', '1.1.1.1', '2606:4700:4700::1111']) assert.equal(isPrivateAddress(a), false, a);
});

test('por el proxy: un nombre público que apunta dentro se rechaza, también tras una redirección', async () => {
  const names = { 'bueno.example': ['93.184.216.34'], 'malo.example': ['172.18.0.4'], 'mixto.example': ['93.184.216.34', '::1'], 'nada.example': [] };
  const asked = [];
  const inner = async (url) => {
    asked.push(url);
    return url.endsWith('/salta') ? new Response(null, { status: 302, headers: { location: 'http://malo.example/' } }) : new Response('ok');
  };
  const guarded = createGuardedFetcher(inner, { resolve: async (h) => names[h] });
  assert.equal(await (await guarded('http://bueno.example/')).text(), 'ok');
  for (const h of ['malo', 'mixto', 'nada']) await assert.rejects(guarded(`http://${h}.example/`), DisallowedTargetError, h);
  await assert.rejects(guarded('http://bueno.example/salta'), DisallowedTargetError);
  assert.deepEqual(asked, ['http://bueno.example/', 'http://bueno.example/salta'], 'a lo rechazado ni se llega');
});

test('por el proxy: los nombres se preguntan al DNS del proxy, no fuera de la VPN', async () => {
  const used = [];
  class Resolver {
    setServers(s) { used.push(...s); }
    async resolve4() { return ['93.184.216.34']; }
    async resolve6() { throw new Error('ENODATA'); }
  }
  const resolve = proxyResolver('http://u:p@gluetun:8888', { Resolver, lookup: async (h) => { assert.equal(h, 'gluetun'); return { address: '172.30.0.2' }; } });
  assert.deepEqual(await resolve('tienda.example'), ['93.184.216.34']);
  assert.deepEqual(used, ['172.30.0.2']);
});

test('sin proxy: se comprueba la misma IP a la que se conecta', async (t) => {
  let hits = 0;
  const server = http.createServer((_q, r) => { hits += 1; r.end('interno'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  // «localhost» hace de nombre que apunta dentro; se pide sin la comprobación previa de la URL.
  const fetcher = createFetcher({ userAgent: 'test', timeoutMs: 2000, lookup: publicLookup });
  await assert.rejects(fetcher(`http://localhost:${server.address().port}/`), (e) => e.cause instanceof DisallowedTargetError);
  assert.equal(hits, 0);
});

test('una página enorme se corta antes de analizarla', async () => {
  let sent = 0;
  const body = () => new ReadableStream({ pull(c) { sent += 1; c.enqueue(new Uint8Array(1024 * 1024).fill(60)); } });
  const scrap = { start_url: 'https://example.com/', steps: [], fields: [{ selector: 'p', attribute: 'textContent' }], request_delay_ms: 0 };
  await assert.rejects(crawlScrap(scrap, { fetcher: async () => new Response(body()) }), /pasa de 15 MB/);
  assert.ok(sent < 20, `se leyeron ${sent} MB`);
});

test('el contenedor va sin privilegios, con límites y solo en IPv4', () => {
  const compose = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8');
  for (const s of ['read_only: true', 'cap_drop: [ALL]', 'no-new-privileges:true', 'mem_limit:', 'pids_limit:', '"0.0.0.0:4100:4100"']) assert.ok(compose.includes(s), s);
});

test('las acciones de terceros van fijadas a su commit', () => {
  const dir = path.join(ROOT, '.github', 'workflows');
  for (const f of fs.readdirSync(dir)) {
    for (const [, name, ref] of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/uses:\s*([\w./-]+)@(\S+)/g)) {
      if (!name.startsWith('DavidVerduin/')) assert.match(ref, /^[0-9a-f]{40}$/, `${f}: ${name}@${ref}`);
    }
  }
});
