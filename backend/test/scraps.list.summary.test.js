'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, sessionCookieFrom } = require('./helpers');

let app;
let cookie;
let withPrices;
let withoutPrices;

before(async () => {
  app = await startTestApp();
  const login = await fetch(`${app.base}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'secreto-test' }),
  });
  cookie = sessionCookieFrom(login);
  const db = app.db;
  withPrices = db.prepare(
    `INSERT INTO scraps (user_id, name, start_url, retention_days, request_delay_ms, price_decimal_separator, currency, created_at, updated_at)
     VALUES (1, 'Con precios', 'https://example.com', 90, 0, ',', 'EUR', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`,
  ).run().lastInsertRowid;
  const field = db.prepare(
    "INSERT INTO scrap_fields (scrap_id, name, selector, value_type, is_price_of_interest) VALUES (?, 'precio', '.p', 'price', 1)",
  ).run(withPrices).lastInsertRowid;
  const run = (startedAt, prices) => {
    const r = db.prepare("INSERT INTO scrap_runs (scrap_id, status, trigger, started_at) VALUES (?, 'ok', 'cron', ?)").run(withPrices, startedAt).lastInsertRowid;
    for (const p of prices) {
      const item = db.prepare('INSERT INTO scraped_items (run_id, scrap_id, source_url, captured_at) VALUES (?, ?, ?, ?)').run(r, withPrices, 'https://example.com', startedAt).lastInsertRowid;
      db.prepare('INSERT INTO item_values (item_id, field_id, raw_text, numeric_value) VALUES (?, ?, ?, ?)').run(item, field, String(p), p);
    }
  };
  run('2026-01-01T10:00:00Z', [100, 80]);
  run('2026-01-01T11:00:00Z', [90, 120]);
  withoutPrices = db.prepare(
    `INSERT INTO scraps (user_id, name, start_url, retention_days, request_delay_ms, price_decimal_separator, created_at, updated_at)
     VALUES (1, 'Sin datos', 'https://example.com', 90, 0, ',', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`,
  ).run().lastInsertRowid;
});
after(() => app.close());

test('la lista incluye mínimo y último precio de cada scrap, sin entrar al detalle', async () => {
  const res = await fetch(`${app.base}/api/scraps`, { headers: { cookie } });
  assert.equal(res.status, 200);
  const { scraps } = await res.json();
  const a = scraps.find((s) => s.id === Number(withPrices));
  assert.deepEqual(a.price, { field: 'precio', min: 80, last: 90, currency: 'EUR', separator: ',', trend: [80, 90] });
});

test('un scrap sin datos aparece en la lista con precios nulos, no con ceros', async () => {
  const { scraps } = await (await fetch(`${app.base}/api/scraps`, { headers: { cookie } })).json();
  const b = scraps.find((s) => s.id === Number(withoutPrices));
  assert.equal(b.price.min, null);
  assert.equal(b.price.last, null);
});
