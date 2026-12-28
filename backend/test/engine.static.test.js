'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/db');
const { ensureAdmin } = require('../src/auth/bootstrap');
const { createFetcher } = require('../src/net/fetcher');
const { crawlScrap } = require('../src/engine/crawl');
const { executeRun } = require('../src/engine/runner');
const { createScrap, loadScrap } = require('../src/scraps/repo');
const { validateScrap } = require('../src/scraps/validate');
const { startSite, catalogRoutes, indexRoutes } = require('./site');
const { silentLog } = require('./helpers');

let site;
let fetcher;
let db;
let userId;
const noSleep = async () => {};

before(async () => {
  site = await startSite({ ...catalogRoutes(), ...indexRoutes() });
  fetcher = createFetcher({ userAgent: 'test', timeoutMs: 2000 });
  db = openDatabase(':memory:');
  ensureAdmin(db, { username: 'admin', password: 'clave-de-prueba' }, silentLog);
  userId = 1;
});
after(async () => {
  db.close();
  await site.close();
});

function catalogDef(overrides = {}) {
  const v = validateScrap({
    name: 'Catálogo',
    start_url: `${site.base}/catalogo?p=1`,
    request_delay_ms: 0,
    price_decimal_separator: ',',
    steps: [{ action: 'paginate', selector: 'a.next', max_pages: 3 }],
    fields: [
      { name: 'sku', selector: '.sku', is_item_key: true },
      { name: 'nombre', selector: '.name' },
      { name: 'precio', selector: '.price', value_type: 'price', is_price_of_interest: true },
    ],
    ...overrides,
  });
  assert.ok(v.ok, JSON.stringify(v.errors));
  return v.data;
}

test('paginación: recorre las 3 páginas y extrae los 7 items', async () => {
  const scrap = { ...catalogDef(), id: 0, fields: catalogDef().fields.map((f, i) => ({ ...f, id: i + 1 })) };
  const out = await crawlScrap(scrap, { fetcher, sleep: noSleep });
  assert.equal(out.items.length, 7);
  assert.equal(out.pagesFetched, 3);
  assert.deepEqual(out.items.map((i) => i.itemKey), ['SKU-1', 'SKU-2', 'SKU-3', 'SKU-4', 'SKU-5', 'SKU-6', 'SKU-7']);
});

test('max_pages limita la paginación', async () => {
  const def = catalogDef({ steps: [{ action: 'paginate', selector: 'a.next', max_pages: 2 }] });
  const scrap = { ...def, fields: def.fields.map((f, i) => ({ ...f, id: i + 1 })) };
  const out = await crawlScrap(scrap, { fetcher, sleep: noSleep });
  assert.equal(out.pagesFetched, 2);
  assert.equal(out.items.length, 5);
});

test('follow sigue como máximo max_pages enlaces por página de origen', async () => {
  const def = validateScrap({
    name: 'Índice',
    start_url: `${site.base}/indice`,
    request_delay_ms: 0,
    steps: [{ action: 'follow', selector: 'a.detail', max_pages: 2 }],
    fields: [{ name: 'sku', selector: '.sku', is_item_key: true }, { name: 'precio', selector: '.price', value_type: 'price' }],
  }).data;
  const scrap = { ...def, fields: def.fields.map((f, i) => ({ ...f, id: i + 1 })) };
  const out = await crawlScrap(scrap, { fetcher, sleep: noSleep });
  assert.equal(out.items.length, 2);
  assert.deepEqual(out.items.map((i) => i.itemKey), ['D-1', 'D-2']);
});

test('ejecución completa: guarda run, items y valores con precio normalizado y texto original', async () => {
  const id = createScrap(db, userId, catalogDef(), new Date().toISOString());
  const result = await executeRun({ db, scrapId: id, trigger: 'manual', fetcher, sleep: noSleep, log: silentLog });
  assert.equal(result.status, 'ok');
  assert.equal(result.itemsCount, 7);

  const run = db.prepare('SELECT status, items_count, finished_at FROM scrap_runs WHERE id = ?').get(result.runId);
  assert.equal(run.status, 'ok');
  assert.equal(run.items_count, 7);
  assert.ok(run.finished_at);

  const scrap = loadScrap(db, id);
  const priceField = scrap.fields.find((f) => f.name === 'precio');
  const first = db
    .prepare(
      `SELECT v.raw_text, v.numeric_value FROM item_values v
         JOIN scraped_items i ON i.id = v.item_id
        WHERE i.run_id = ? AND v.field_id = ? ORDER BY i.id LIMIT 1`,
    )
    .get(result.runId, priceField.id);
  assert.equal(first.raw_text, '1.234,56 €');
  assert.equal(first.numeric_value, 1234.56);
});
