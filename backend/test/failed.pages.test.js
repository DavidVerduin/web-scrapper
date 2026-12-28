'use strict';

// La página de una ejecución sin resultados se guarda para poder ver qué respondió el sitio (#9).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, sessionCookieFrom, silentLog } = require('./helpers');
const { executeRun } = require('../src/engine/runner');
const { createScrap } = require('../src/scraps/repo');
const { validateScrap } = require('../src/scraps/validate');

const EMPTY = '<html><body><script>alert(1)</script><p>Sin disponibilidad: añadido ñ €</p></body></html>';

let app;
let cookie;
before(async () => {
  app = await startTestApp();
  const login = await fetch(`${app.base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'secreto-test' }),
  });
  cookie = sessionCookieFrom(login);
});
after(() => app.close());

const newScrap = (userId = 1) => createScrap(app.db, userId, validateScrap({
  name: 'Prueba', start_url: 'https://example.com/', request_delay_ms: 0,
  fields: [{ name: 'precio', selector: '.price', value_type: 'price' }],
}).data, new Date().toISOString());

const run = (scrapId, fetcher) =>
  executeRun({ db: app.db, scrapId, trigger: 'cron', fetcher, sleep: async () => {}, log: silentLog });
const serve = (body, status = 200) => async () => new Response(body, { status });
const get = (path, headers = { cookie }) => fetch(`${app.base}/api/scraps/${path}`, { headers });
const pages = (scrapId) => app.db.prepare('SELECT run_id FROM failed_pages WHERE scrap_id = ? ORDER BY run_id').all(scrapId).map((r) => r.run_id);

test('sin resultados se guarda la página de la última lectura y se descarga tal como llegó', async () => {
  const id = newScrap();
  let n = 0;
  const { runId } = await run(id, async () => new Response(++n === 1 ? '<p>primera</p>' : EMPTY));
  const res = await get(`${id}/runs/${runId}/page`);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), EMPTY);

  const { runs } = await (await get(`${id}/runs`)).json();
  assert.equal(runs[0].has_page, true);
});

test('se sirve como texto adjunto, nunca como HTML', async () => {
  const id = newScrap();
  const { runId } = await run(id, serve(EMPTY));
  const { headers } = await get(`${id}/runs/${runId}/page`);
  assert.match(headers.get('content-type'), /^text\/plain/);
  assert.match(headers.get('content-disposition'), /^attachment; filename="[\w-]+\.txt"$/);
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
});

test('sólo la descarga su dueño, con sesión, y desde el scrap al que pertenece', async () => {
  const id = newScrap();
  const { runId } = await run(id, serve(EMPTY));
  assert.equal((await get(`${id}/runs/${runId}/page`, {})).status, 401);
  assert.equal((await get(`${newScrap()}/runs/${runId}/page`)).status, 404);
  assert.equal((await get(`${id}/runs/abc/page`)).status, 404);

  app.db.prepare("INSERT OR IGNORE INTO users (id, username, password_hash) VALUES (2, 'otra', 'x')").run();
  const foreign = newScrap(2);
  const other = await run(foreign, serve(EMPTY));
  assert.equal((await get(`${foreign}/runs/${other.runId}/page`)).status, 404);
});

test('una ejecución correcta o con otro error no guarda nada', async () => {
  const id = newScrap();
  await run(id, serve('<b class="price">10 €</b>'));
  await run(id, serve('boom', 500));
  assert.deepEqual(pages(id), []);
  const { runs } = await (await get(`${id}/runs`)).json();
  assert.deepEqual(runs.map((r) => r.has_page), [false, false]);
});

test('sólo se conservan las 3 últimas de cada scrap, y se van con su historial', async () => {
  const id = newScrap();
  const other = newScrap();
  await run(other, serve(EMPTY));
  const ids = [];
  for (let i = 0; i < 4; i += 1) ids.push((await run(id, serve(EMPTY))).runId);
  assert.deepEqual(pages(id), ids.slice(1));
  assert.equal(pages(other).length, 1);

  app.db.prepare('DELETE FROM scrap_runs WHERE scrap_id = ?').run(id);
  assert.deepEqual(pages(id), []);
});
