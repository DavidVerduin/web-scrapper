'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/db');
const { ensureAdmin } = require('../src/auth/bootstrap');
const { createRetention, DAY_MS } = require('../src/retention');
const { silentLog } = require('./helpers');

const NOW = Date.parse('2026-06-01T03:15:00.000Z');

/** Base con un scrap habilitado (o no) y items a fechas controladas. */
function setup({ enabled = 1, retentionDays = 90, captured = [] } = {}) {
  const db = openDatabase(':memory:');
  ensureAdmin(db, { username: 'admin', password: 'clave-de-prueba' }, silentLog);
  const scrapId = db.prepare(
    `INSERT INTO scraps (user_id, name, start_url, cron_expression, enabled, retention_days, request_delay_ms, price_decimal_separator, created_at, updated_at)
     VALUES (1, 's', 'https://example.com', '*/5 * * * *', ?, ?, 0, ',', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
  ).run(enabled, retentionDays).lastInsertRowid;
  const fieldId = db.prepare(
    "INSERT INTO scrap_fields (scrap_id, name, selector, value_type) VALUES (?, 'precio', '.p', 'price')",
  ).run(scrapId).lastInsertRowid;
  const runId = db.prepare(
    "INSERT INTO scrap_runs (scrap_id, status, trigger, started_at) VALUES (?, 'ok', 'cron', '2026-01-01T00:00:00.000Z')",
  ).run(scrapId).lastInsertRowid;
  const insItem = db.prepare(
    'INSERT INTO scraped_items (run_id, scrap_id, item_key, source_url, captured_at) VALUES (?, ?, ?, ?, ?)',
  );
  const insValue = db.prepare('INSERT INTO item_values (item_id, field_id, raw_text, numeric_value) VALUES (?, ?, ?, ?)');
  const ids = captured.map((iso, i) => {
    const itemId = insItem.run(runId, scrapId, `K${i}`, 'https://example.com', iso).lastInsertRowid;
    insValue.run(itemId, fieldId, '1,00', 1);
    return itemId;
  });
  const retention = createRetention({ db, now: () => new Date(NOW), log: silentLog });
  return { db, scrapId, ids, retention };
}

const daysAgo = (d) => new Date(NOW - d * DAY_MS).toISOString();

test('solo se borran los datos anteriores al límite; los recientes se conservan', () => {
  const env = setup({
    captured: [daysAgo(365), daysAgo(91), daysAgo(89), daysAgo(1)],
  });
  try {
    const out = env.retention.runRetentionOnce();
    assert.equal(out.deletedItems, 2);
    const left = env.db.prepare('SELECT captured_at FROM scraped_items ORDER BY captured_at').all().map((r) => r.captured_at);
    assert.deepEqual(left, [daysAgo(89), daysAgo(1)]);
    // Los valores de los items borrados también desaparecen (cascada).
    assert.equal(env.db.prepare('SELECT COUNT(*) AS n FROM item_values').get().n, 2);
  } finally {
    env.db.close();
  }
});

test('un scrap deshabilitado no se purga: deshabilitar no borra nada', () => {
  const env = setup({ enabled: 0, captured: [daysAgo(400), daysAgo(200)] });
  try {
    const out = env.retention.runRetentionOnce();
    assert.equal(out.scrapsChecked, 0);
    assert.equal(env.db.prepare('SELECT COUNT(*) AS n FROM scraped_items').get().n, 2);
  } finally {
    env.db.close();
  }
});

test('la retención usa retention_days del scrap', () => {
  const env = setup({ retentionDays: 30, captured: [daysAgo(45), daysAgo(20)] });
  try {
    assert.equal(env.retention.runRetentionOnce().deletedItems, 1);
  } finally {
    env.db.close();
  }
});
