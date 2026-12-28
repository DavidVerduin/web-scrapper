'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { loadConfig } = require('../src/config');
const { buildServices } = require('../src/services');
const { silentLog } = require('./helpers');

function setup(extraEnv = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsm-startup-'));
  const services = buildServices(loadConfig({ DATA_DIR: dir, ADMIN_PASSWORD: 'clave-de-prueba', ...extraEnv }), silentLog);
  const cleanup = () => {
    services.scheduler.stop();
    services.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  };
  return { services, cleanup };
}

function insertScrap(db, name, { enabled, cron }) {
  return db.prepare(
    `INSERT INTO scraps (user_id, name, start_url, cron_expression, enabled, retention_days, request_delay_ms, price_decimal_separator, created_at, updated_at)
     VALUES (1, ?, 'https://example.com', ?, ?, 90, 0, ',', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`,
  ).run(name, cron, enabled).lastInsertRowid;
}

test('al arrancar, el programador registra sólo los scraps habilitados con cron', () => {
  const { services, cleanup } = setup();
  try {
    const on = insertScrap(services.db, 'activo', { enabled: 1, cron: '*/10 * * * *' });
    const off = insertScrap(services.db, 'apagado', { enabled: 0, cron: '*/10 * * * *' });
    const noCron = insertScrap(services.db, 'sin cron', { enabled: 1, cron: null });
    const job = services.startBackground();
    try {
      assert.equal(services.scheduler.isScheduled(on), true);
      assert.equal(services.scheduler.isScheduled(off), false);
      assert.equal(services.scheduler.isScheduled(noCron), false);
      assert.deepEqual(services.scheduler.scheduledIds(), [on]);
    } finally {
      services.stopBackground(job);
    }
  } finally {
    cleanup();
  }
});

test('al arrancar, una ejecución que quedó a medias se cierra como error', () => {
  const { services, cleanup } = setup();
  try {
    const id = insertScrap(services.db, 'cortado', { enabled: 1, cron: '*/10 * * * *' });
    const run = services.db.prepare("INSERT INTO scrap_runs (scrap_id, status, trigger, started_at) VALUES (?, 'running', 'cron', '2026-01-01T00:00:00Z')").run(id).lastInsertRowid;
    const job = services.startBackground();
    try {
      const row = services.db.prepare('SELECT status, finished_at, error_message FROM scrap_runs WHERE id = ?').get(run);
      assert.equal(row.status, 'error');
      assert.ok(row.finished_at);
      assert.match(row.error_message, /interrumpida/);
    } finally {
      services.stopBackground(job);
    }
  } finally {
    cleanup();
  }
});

test('al arrancar se programa el job de retención y se detiene al apagar', () => {
  const { services, cleanup } = setup({ RETENTION_JOB_CRON: '15 3 * * *' });
  try {
    const job = services.startBackground();
    assert.equal(typeof job.stop, 'function');
    assert.doesNotThrow(() => services.stopBackground(job));
    assert.equal(services.scheduler.scheduledIds().length, 0, 'al parar no queda ninguna tarea');
  } finally {
    cleanup();
  }
});

test('una expresión de retención inválida falla al arrancar en lugar de ignorarse en silencio', () => {
  const { services, cleanup } = setup({ RETENTION_JOB_CRON: 'no es cron' });
  try {
    assert.throws(() => services.startBackground());
  } finally {
    cleanup();
  }
});
