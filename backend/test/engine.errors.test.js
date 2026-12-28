'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/db');
const { ensureAdmin } = require('../src/auth/bootstrap');
const { createFetcher } = require('../src/net/fetcher');
const { executeRun } = require('../src/engine/runner');
const { createScrap } = require('../src/scraps/repo');
const { validateScrap } = require('../src/scraps/validate');
const { startSite } = require('./site');
const { silentLog } = require('./helpers');

let db;
let site;
const noSleep = async () => {};
const hang = () => new Promise(() => {}); // respuesta que nunca llega

before(async () => {
  site = await startSite({
    '/500': (req, res) => { res.writeHead(500); res.end('boom'); },
    '/403': (req, res) => { res.writeHead(403); res.end('denegado'); },
    '/colgado': (req, res) => { hang(); },
    '/vacio': '<html><body><p>sin productos</p></body></html>',
    '/ok': '<html><body><span class="sku">A</span><span class="price">1,00 €</span></body></html>',
  });
  db = openDatabase(':memory:');
  ensureAdmin(db, { username: 'admin', password: 'clave-de-prueba' }, silentLog);
});
after(async () => {
  db.close();
  await site.close();
});

function defFor(url, extra = {}) {
  const v = validateScrap({
    name: 'Prueba errores',
    start_url: url,
    request_delay_ms: 0,
    fields: [{ name: 'sku', selector: '.sku', is_item_key: true }, { name: 'precio', selector: '.price', value_type: 'price' }],
    ...extra,
  });
  assert.ok(v.ok, JSON.stringify(v.errors));
  return v.data;
}

async function runFor(url, fetcher, extra) {
  const id = createScrap(db, 1, defFor(url, extra), new Date().toISOString());
  return executeRun({ db, scrapId: id, trigger: 'manual', fetcher, sleep: noSleep, log: silentLog });
}

const fetcher = createFetcher({ userAgent: 'test', timeoutMs: 300 });

test('HTTP 500 deja la ejecución en error con mensaje y no tumba el proceso', async () => {
  const r = await runFor(`${site.base}/500`, fetcher);
  assert.equal(r.status, 'error');
  assert.match(r.errorMessage, /HTTP 500/);
  const row = db.prepare('SELECT status, error_message, finished_at FROM scrap_runs WHERE id = ?').get(r.runId);
  assert.equal(row.status, 'error');
  assert.match(row.error_message, /HTTP 500/);
  assert.ok(row.finished_at);
});

test('HTTP 403 deja la ejecución en error con la denegación del sitio, sin items', async () => {
  const r = await runFor(`${site.base}/403`, fetcher);
  assert.equal(r.status, 'error');
  assert.equal(r.itemsCount, 0);
  assert.match(r.errorMessage, /acceso denegado por el sitio \(HTTP 403\)/);
  const row = db.prepare('SELECT status, items_count, error_message FROM scrap_runs WHERE id = ?').get(r.runId);
  assert.equal(row.status, 'error');
  assert.equal(row.items_count, 0);
  assert.match(row.error_message, /HTTP 403/);
});

test('timeout deja la ejecución en error con mensaje', async () => {
  const r = await runFor(`${site.base}/colgado`, fetcher);
  assert.equal(r.status, 'error');
  assert.ok(r.errorMessage && r.errorMessage.length > 0);
});

test('error de red (puerto cerrado) deja la ejecución en error', async () => {
  const r = await runFor('http://127.0.0.1:1/', fetcher);
  assert.equal(r.status, 'error');
  assert.ok(r.errorMessage);
});

test('selector sin resultados deja la ejecución en error explicativo', async () => {
  const r = await runFor(`${site.base}/vacio`, fetcher);
  assert.equal(r.status, 'error');
  assert.match(r.errorMessage, /ningún selector devolvió resultados/);
});

test('una ejecución correcta tras un fallo sigue funcionando', async () => {
  const r = await runFor(`${site.base}/ok`, fetcher);
  assert.equal(r.status, 'ok');
  assert.equal(r.itemsCount, 1);
});
