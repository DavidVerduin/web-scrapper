'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/db');
const { ensureAdmin } = require('../src/auth/bootstrap');
const { loadScrap } = require('../src/scraps/repo');
const { buildSummary, buildSeries, buildRawRows } = require('../src/scraps/data');
const { silentLog } = require('./helpers');

/**
 * Datos fijos, calculados a mano:
 *   Ejecución 1 (ok, 10:00): precios 100, 80
 *   Ejecución 2 (ok, 11:00): precios 90, 120
 *   Ejecución 3 (error):     sin items (no cuenta)
 * Histórico: min 80, max 120. Última ejecución correcta (2): min 90.
 */
function seed({ withPriceField = true } = {}) {
  const db = openDatabase(':memory:');
  ensureAdmin(db, { username: 'admin', password: 'clave-de-prueba' }, silentLog);
  const scrapId = db.prepare(
    `INSERT INTO scraps (user_id, name, start_url, retention_days, request_delay_ms, price_decimal_separator, currency, created_at, updated_at)
     VALUES (1, 'Auriculares', 'https://example.com', 90, 0, ',', 'EUR', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`,
  ).run().lastInsertRowid;
  const price = withPriceField
    ? db.prepare("INSERT INTO scrap_fields (scrap_id, name, selector, value_type, is_price_of_interest) VALUES (?, 'precio', '.p', 'price', 1)").run(scrapId).lastInsertRowid
    : db.prepare("INSERT INTO scrap_fields (scrap_id, name, selector, value_type) VALUES (?, 'nombre', '.n', 'text')").run(scrapId).lastInsertRowid;

  const addRun = (status, startedAt, prices) => {
    const runId = db.prepare(
      'INSERT INTO scrap_runs (scrap_id, status, trigger, started_at, finished_at, items_count) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(scrapId, status, 'cron', startedAt, startedAt, prices.length).lastInsertRowid;
    for (const p of prices) {
      const itemId = db.prepare(
        'INSERT INTO scraped_items (run_id, scrap_id, item_key, source_url, captured_at) VALUES (?, ?, ?, ?, ?)',
      ).run(runId, scrapId, `K${p}`, 'https://example.com', startedAt).lastInsertRowid;
      db.prepare('INSERT INTO item_values (item_id, field_id, raw_text, numeric_value) VALUES (?, ?, ?, ?)')
        .run(itemId, price, `${p},00 €`, p);
    }
    return runId;
  };
  addRun('ok', '2026-01-01T10:00:00Z', [100, 80]);
  addRun('ok', '2026-01-01T11:00:00Z', [90, 120]);
  addRun('error', '2026-01-01T12:00:00Z', []);
  return { db, scrap: () => loadScrap(db, scrapId), scrapId };
}

test('resumen: mínimo y máximo históricos, último de la última ejecución correcta', () => {
  const env = seed();
  const s = buildSummary(env.db, env.scrap());
  assert.equal(s.min, 80);
  assert.equal(s.max, 120);
  assert.equal(s.last, 90);
  assert.equal(s.runsCount, 2, 'la ejecución en error no cuenta');
  assert.equal(s.observations, 4);
  assert.equal(s.field.name, 'precio');
  assert.equal(s.currency, 'EUR');
  assert.equal(s.lastRunAt, '2026-01-01T11:00:00Z');
  env.db.close();
});

test('scrap sin datos: el resumen devuelve nulos, no ceros', () => {
  const env = seed();
  env.db.prepare('DELETE FROM scraped_items').run();
  env.db.prepare('DELETE FROM scrap_runs').run();
  const s = buildSummary(env.db, env.scrap());
  assert.equal(s.min, null);
  assert.equal(s.max, null);
  assert.equal(s.last, null);
  assert.equal(s.runsCount, 0);
  env.db.close();
});

test('scrap sin campo de precio: resumen vacío sin error', () => {
  const env = seed({ withPriceField: false });
  const s = buildSummary(env.db, env.scrap());
  assert.equal(s.field, null);
  assert.equal(s.min, null);
  env.db.close();
});

test('serie: un punto por ejecución correcta con su precio más bajo, en orden cronológico', () => {
  const env = seed();
  const [serie, ...rest] = buildSeries(env.db, env.scrap());
  assert.equal(rest.length, 0);
  assert.equal(serie.field.name, 'precio');
  assert.deepEqual(serie.points.map((p) => p.value), [80, 90]);
  assert.deepEqual([serie.last, serie.min, serie.max], [90, 80, 120]);
  env.db.close();
});

test('serie: una por campo de precio, en el orden del scrap y sin mezclar valores (#14)', () => {
  const env = seed();
  const second = env.db.prepare("INSERT INTO scrap_fields (scrap_id, name, selector, value_type) VALUES (?, 'con envío', '.e', 'price')").run(env.scrapId).lastInsertRowid;
  env.db.prepare("INSERT INTO scrap_fields (scrap_id, name, selector, value_type) VALUES (?, 'nombre', '.n', 'text')").run(env.scrapId);
  // Sólo la primera ejecución trae el segundo precio: en la última no hay dato.
  const item = env.db.prepare('SELECT id FROM scraped_items ORDER BY id LIMIT 1').get().id;
  env.db.prepare("INSERT INTO item_values (item_id, field_id, raw_text, numeric_value) VALUES (?, ?, '105 €', 105)").run(item, second);
  const series = buildSeries(env.db, env.scrap());
  assert.deepEqual(series.map((s) => s.field.name), ['precio', 'con envío']);
  assert.deepEqual(series[1].points.map((p) => p.value), [105]);
  assert.equal(series[1].last, null, 'el último es el de la última ejecución, no el último que hubo');
  assert.equal(series[1].min, 105);
  env.db.close();
});

test('serie: con más ejecuciones que el máximo se conservan las más recientes', () => {
  const env = seed();
  assert.deepEqual(buildSeries(env.db, env.scrap(), 1)[0].points.map((p) => p.value), [90]);
  env.db.close();
});

test('scrap sin campo de precio: no hay series', () => {
  const env = seed({ withPriceField: false });
  assert.deepEqual(buildSeries(env.db, env.scrap()), []);
  env.db.close();
});

test('tabla en bruto: muestra todas las ejecuciones con fecha y valores', () => {
  const env = seed();
  const rows = buildRawRows(env.db, env.scrap());
  assert.equal(rows.length, 4);
  const withRaw = rows.find((r) => r.itemKey === 'K120');
  assert.equal(withRaw.values.precio.raw, '120,00 €');
  assert.equal(withRaw.values.precio.numeric, 120);
  assert.equal(withRaw.capturedAt, '2026-01-01T11:00:00Z');
  env.db.close();
});
