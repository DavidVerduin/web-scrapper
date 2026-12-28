'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/db');
const { ensureAdmin } = require('../src/auth/bootstrap');
const { createFetcher } = require('../src/net/fetcher');
const { crawlScrap } = require('../src/engine/crawl');
const { executeRun } = require('../src/engine/runner');
const { createScrap } = require('../src/scraps/repo');
const { validateScrap } = require('../src/scraps/validate');
const { startSite } = require('./site');

const HTML = `<html><body>
  <span class="sku">A-1</span><span class="name">Uno</span>
  <span class="name">Dos</span></body></html>`;
let site;
const fetcher = createFetcher({ userAgent: 'test', timeoutMs: 2000 });
before(async () => { site = await startSite({ '/p': HTML }); });
after(() => site.close());

function def(fields) {
  const v = validateScrap({ name: 'w', start_url: `${site.base}/p`, request_delay_ms: 0, fields });
  assert.ok(v.ok, JSON.stringify(v.errors));
  return v.data;
}
const withIds = (d) => ({ ...d, fields: d.fields.map((f, i) => ({ ...f, id: i + 1 })) });

test('sin campo clave, la ejecución avisa de identidad inestable', async () => {
  const out = await crawlScrap(withIds(def([{ name: 'n', selector: '.name' }])), { fetcher, sleep: async () => {} });
  assert.equal(out.warnings.length, 1);
  assert.match(out.warnings[0], /sin campo clave/);
});

test('con campo clave con valor en todos los items, no hay avisos', async () => {
  const out = await crawlScrap(
    withIds(def([{ name: 'sku', selector: '.sku', is_item_key: true }, { name: 'a', selector: '.sku' }])),
    { fetcher, sleep: async () => {} },
  );
  assert.deepEqual(out.warnings, []);
});

test('items sin valor en el campo clave se cuentan en el aviso', async () => {
  // Hay 2 nombres pero sólo 1 sku: el segundo item tiene la clave vacía.
  const out = await crawlScrap(
    withIds(def([{ name: 'n', selector: '.name' }, { name: 'sku', selector: '.sku', is_item_key: true }])),
    { fetcher, sleep: async () => {} },
  );
  assert.equal(out.warnings.length, 1);
  assert.match(out.warnings[0], /1 item\(s\) sin valor en el campo clave/);
});

test('la ejecución registra los avisos en el log', async () => {
  const db = openDatabase(':memory:');
  ensureAdmin(db, { username: 'admin', password: 'clave-de-prueba' }, { info() {}, warn() {}, error() {} });
  const logged = [];
  const log = { info() {}, error() {}, warn: (m) => logged.push(m) };
  const id = createScrap(db, 1, def([{ name: 'n', selector: '.name' }]), new Date().toISOString());
  const r = await executeRun({ db, scrapId: id, trigger: 'manual', fetcher, sleep: async () => {}, log });
  assert.equal(r.status, 'ok');
  assert.ok(r.warnings.length === 1);
  assert.ok(logged.some((m) => m.includes('sin campo clave')));
  db.close();
});
