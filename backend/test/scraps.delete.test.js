'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, sessionCookieFrom } = require('./helpers');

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

const api = (path, { method = 'GET', body } = {}) =>
  fetch(`${app.base}/api${path}`, {
    method,
    headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** Crea un scrap con pasos, campos, ejecución, items, valores, aviso y evento. */
function seedFullScrap(db, name) {
  const scrapId = db.prepare(
    `INSERT INTO scraps (user_id, name, start_url, enabled, retention_days, request_delay_ms, price_decimal_separator, created_at, updated_at)
     VALUES (1, ?, 'https://example.com', 0, 90, 0, ',', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
  ).run(name).lastInsertRowid;
  db.prepare("INSERT INTO scrap_steps (scrap_id, position, action, selector, max_pages) VALUES (?, 0, 'paginate', 'a.next', 3)").run(scrapId);
  const field = db.prepare(
    "INSERT INTO scrap_fields (scrap_id, name, selector, value_type, is_price_of_interest) VALUES (?, 'precio', '.price', 'price', 1)",
  ).run(scrapId).lastInsertRowid;
  const run = db.prepare(
    "INSERT INTO scrap_runs (scrap_id, status, trigger, started_at, finished_at, items_count) VALUES (?, 'ok', 'manual', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:01.000Z', 1)",
  ).run(scrapId).lastInsertRowid;
  const item = db.prepare(
    "INSERT INTO scraped_items (run_id, scrap_id, item_key, source_url, captured_at) VALUES (?, ?, 'K', 'https://example.com', '2026-01-01T00:00:00.000Z')",
  ).run(run, scrapId).lastInsertRowid;
  db.prepare("INSERT INTO item_values (item_id, field_id, raw_text, numeric_value) VALUES (?, ?, '1,00 €', 1)").run(item, field);
  const alert = db.prepare(
    "INSERT INTO price_alerts (scrap_id, field_id, direction, threshold) VALUES (?, ?, 'below', 5)",
  ).run(scrapId, field).lastInsertRowid;
  db.prepare("INSERT INTO alert_events (alert_id, run_id, observed_value, notified, triggered_at) VALUES (?, ?, 1, 0, '2026-01-01T00:00:00.000Z')").run(alert, run);
  return { scrapId, run, item, field, alert };
}

function countsFor(db, scrapId) {
  return {
    steps: db.prepare('SELECT COUNT(*) AS n FROM scrap_steps WHERE scrap_id = ?').get(scrapId).n,
    fields: db.prepare('SELECT COUNT(*) AS n FROM scrap_fields WHERE scrap_id = ?').get(scrapId).n,
    runs: db.prepare('SELECT COUNT(*) AS n FROM scrap_runs WHERE scrap_id = ?').get(scrapId).n,
    items: db.prepare('SELECT COUNT(*) AS n FROM scraped_items WHERE scrap_id = ?').get(scrapId).n,
    values: db.prepare(
      `SELECT COUNT(*) AS n FROM item_values v JOIN scraped_items i ON i.id = v.item_id WHERE i.scrap_id = ?`,
    ).get(scrapId).n,
    alerts: db.prepare('SELECT COUNT(*) AS n FROM price_alerts WHERE scrap_id = ?').get(scrapId).n,
    events: db.prepare(
      `SELECT COUNT(*) AS n FROM alert_events e JOIN price_alerts a ON a.id = e.alert_id WHERE a.scrap_id = ?`,
    ).get(scrapId).n,
  };
}

test('borrar un scrap elimina todas sus filas relacionadas y no deja huérfanos', async () => {
  const seed = seedFullScrap(app.db, 'a borrar');
  const before = countsFor(app.db, seed.scrapId);
  assert.ok(Object.values(before).every((n) => n >= 1), 'precondición: hay datos en todas las tablas');

  const res = await api(`/scraps/${seed.scrapId}`, { method: 'DELETE' });
  assert.equal(res.status, 204);
  assert.deepEqual(countsFor(app.db, seed.scrapId), { steps: 0, fields: 0, runs: 0, items: 0, values: 0, alerts: 0, events: 0 });
  assert.equal(app.db.prepare('SELECT COUNT(*) AS n FROM item_values WHERE item_id = ?').get(seed.item).n, 0);
  assert.equal(app.db.prepare('SELECT COUNT(*) AS n FROM alert_events WHERE alert_id = ?').get(seed.alert).n, 0);
  assert.equal((await api(`/scraps/${seed.scrapId}`)).status, 404);
});

test('borrar un scrap inexistente responde 404', async () => {
  assert.equal((await api('/scraps/999999', { method: 'DELETE' })).status, 404);
});

test('purgar datos exige confirmación explícita', async () => {
  const seed = seedFullScrap(app.db, 'sin confirmar');
  const res = await api(`/scraps/${seed.scrapId}/purge`, { method: 'POST', body: {} });
  assert.equal(res.status, 400);
  assert.equal(countsFor(app.db, seed.scrapId).items, 1);
});

test('purga manual de un scrap: borra items y valores; el historial sólo si se pide', async () => {
  const seed = seedFullScrap(app.db, 'purga manual');
  const res = await api(`/scraps/${seed.scrapId}/purge`, { method: 'POST', body: { confirm: true } });
  assert.equal(res.status, 200);
  const c = countsFor(app.db, seed.scrapId);
  assert.equal(c.items, 0);
  assert.equal(c.values, 0);
  assert.equal(c.runs, 1, 'el historial de ejecuciones se conserva por defecto');

  await api(`/scraps/${seed.scrapId}/purge`, { method: 'POST', body: { confirm: true, deleteRuns: true } });
  assert.equal(countsFor(app.db, seed.scrapId).runs, 0);
});

test('purga de todos los scraps requiere confirmación y afecta a todos', async () => {
  seedFullScrap(app.db, 'uno');
  seedFullScrap(app.db, 'dos');
  assert.equal((await api('/scraps/purge-all', { method: 'POST', body: {} })).status, 400);
  const res = await api('/scraps/purge-all', { method: 'POST', body: { confirm: true } });
  assert.equal(res.status, 200);
  assert.equal(app.db.prepare('SELECT COUNT(*) AS n FROM scraped_items').get().n, 0);
});
