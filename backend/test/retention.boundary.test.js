'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/db');
const { ensureAdmin } = require('../src/auth/bootstrap');
const { createRetention, DAY_MS } = require('../src/retention');
const { silentLog } = require('./helpers');

// Regla documentada en retention/index.js: se borra si captured_at < now − retention_days.
// Un dato exactamente en el límite se CONSERVA.
const NOW = Date.parse('2026-06-01T03:15:00.000Z');
const RETENTION_DAYS = 90;

function setup(capturedList) {
  const db = openDatabase(':memory:');
  ensureAdmin(db, { username: 'admin', password: 'clave-de-prueba' }, silentLog);
  const scrapId = db.prepare(
    `INSERT INTO scraps (user_id, name, start_url, cron_expression, enabled, retention_days, request_delay_ms, price_decimal_separator, created_at, updated_at)
     VALUES (1, 's', 'https://example.com', '*/5 * * * *', 1, ?, 0, ',', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
  ).run(RETENTION_DAYS).lastInsertRowid;
  const runId = db.prepare(
    "INSERT INTO scrap_runs (scrap_id, status, trigger, started_at) VALUES (?, 'ok', 'cron', '2026-01-01T00:00:00.000Z')",
  ).run(scrapId).lastInsertRowid;
  for (const iso of capturedList) {
    db.prepare('INSERT INTO scraped_items (run_id, scrap_id, source_url, captured_at) VALUES (?, ?, ?, ?)')
      .run(runId, scrapId, 'https://example.com', iso);
  }
  return { db, retention: createRetention({ db, now: () => new Date(NOW), log: silentLog }) };
}

test('el dato exactamente en el límite (now − retention_days) se conserva', () => {
  const limit = new Date(NOW - RETENTION_DAYS * DAY_MS).toISOString();
  const env = setup([limit]);
  try {
    assert.equal(env.retention.runRetentionOnce().deletedItems, 0);
    assert.equal(env.db.prepare('SELECT COUNT(*) AS n FROM scraped_items').get().n, 1);
  } finally {
    env.db.close();
  }
});

test('un milisegundo antes del límite sí se borra', () => {
  const justBefore = new Date(NOW - RETENTION_DAYS * DAY_MS - 1).toISOString();
  const env = setup([justBefore]);
  try {
    assert.equal(env.retention.runRetentionOnce().deletedItems, 1);
  } finally {
    env.db.close();
  }
});

test('un milisegundo después del límite se conserva', () => {
  const justAfter = new Date(NOW - RETENTION_DAYS * DAY_MS + 1).toISOString();
  const env = setup([justAfter]);
  try {
    assert.equal(env.retention.runRetentionOnce().deletedItems, 0);
  } finally {
    env.db.close();
  }
});
