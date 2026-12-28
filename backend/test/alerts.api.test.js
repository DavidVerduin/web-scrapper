'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, sessionCookieFrom } = require('./helpers');
const { createScrap } = require('../src/scraps/repo');
const { validateScrap } = require('../src/scraps/validate');

const TOKEN = 'TOKEN-QUE-NO-DEBE-SALIR-123';
let app;
let cookie;
let scrapId;
let otherScrapId;
let sentMessages;

const fakeTelegram = {
  sendMessage: async (chatId, text) => {
    sentMessages.push({ chatId, text });
    return {};
  },
};

before(async () => {
  sentMessages = [];
  app = await startTestApp({ deps: { telegram: fakeTelegram, tokenConfigured: true } });
  const now = new Date().toISOString();
  const data = (name) => validateScrap({
    name, start_url: 'https://example.com', request_delay_ms: 0,
    fields: [
      { name: 'sku', selector: '.sku', is_item_key: true },
      { name: 'precio', selector: '.p', value_type: 'price', is_price_of_interest: true },
    ],
  }).data;
  scrapId = createScrap(app.db, 1, data('propio'), now);
  app.db.prepare("INSERT INTO users (username, password_hash) VALUES ('otro', 'x')").run();
  otherScrapId = createScrap(app.db, 2, data('ajeno'), now);
  const res = await fetch(`${app.base}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'secreto-test' }),
  });
  cookie = sessionCookieFrom(res);
});
after(() => app.close());

const api = (path, { method = 'GET', body } = {}) =>
  fetch(`${app.base}/api${path}`, {
    method,
    headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

test('crear un aviso usa por defecto el precio de interés del scrap', async () => {
  const res = await api('/alerts', { method: 'POST', body: { scrap_id: scrapId, direction: 'below', threshold: 50 } });
  assert.equal(res.status, 201);
  const { alert } = await res.json();
  assert.equal(alert.direction, 'below');
  assert.equal(alert.cooldown_hours, 24);
  assert.equal(alert.enabled, true);
  const field = app.db.prepare('SELECT name FROM scrap_fields WHERE id = ?').get(alert.field_id);
  assert.equal(field.name, 'precio');
});

test('validación de avisos: dirección, umbral y cooldown inválidos → 400 con detalle', async () => {
  const res = await api('/alerts', {
    method: 'POST',
    body: { scrap_id: scrapId, direction: 'entre', threshold: 'diez', cooldown_hours: -1 },
  });
  assert.equal(res.status, 400);
  const { errors } = await res.json();
  for (const f of ['direction', 'threshold', 'cooldown_hours']) {
    assert.ok(errors.some((e) => e.field === f), `falta error para ${f}`);
  }
});

test('avisos por porcentaje y por mínimo: parten de los precios guardados y dicen a cuánto saltan', async () => {
  const field = app.db.prepare("SELECT id FROM scrap_fields WHERE scrap_id = ? AND name = 'precio'").get(scrapId).id;
  const create = async (body) => {
    const res = await api('/alerts', { method: 'POST', body: { scrap_id: scrapId, ...body } });
    return { status: res.status, ...(await res.json()) };
  };
  assert.equal((await create({ kind: 'percent', threshold: 5 })).alert.trigger_price, null, 'sin lecturas aún no se sabe');

  for (const [day, price] of [[1, 3000], [2, 3278]]) {
    const at = `2026-01-0${day}T10:00:00Z`;
    const run = app.db.prepare("INSERT INTO scrap_runs (scrap_id, status, trigger, started_at, finished_at, items_count) VALUES (?, 'ok', 'cron', ?, ?, 1)").run(scrapId, at, at).lastInsertRowid;
    const item = app.db.prepare("INSERT INTO scraped_items (run_id, scrap_id, source_url, captured_at) VALUES (?, ?, 'https://example.com', ?)").run(run, scrapId, at).lastInsertRowid;
    app.db.prepare("INSERT INTO item_values (item_id, field_id, raw_text, numeric_value) VALUES (?, ?, 'x', ?)").run(item, field, price);
  }
  const percent = (await create({ kind: 'percent', threshold: 5 })).alert;
  assert.deepEqual([percent.kind, percent.direction, percent.threshold, percent.trigger_price], ['percent', 'below', 5, 3114.1]);
  const minimum = (await create({ kind: 'minimum' })).alert;
  assert.deepEqual([minimum.kind, minimum.trigger_price], ['minimum', 3000]);
  assert.equal((await create({ direction: 'below', threshold: 1900 })).alert.trigger_price, 1900);

  const put = await (await api(`/alerts/${percent.id}`, { method: 'PUT', body: { threshold: 10 } })).json();
  assert.deepEqual([put.alert.kind, put.alert.trigger_price], ['percent', 2950.2], 'editar no cambia el tipo');

  for (const bad of [{ kind: 'percent', threshold: 0 }, { kind: 'percent', threshold: 100 }, { kind: 'percent' }, { kind: 'otro', direction: 'below', threshold: 1 }]) {
    assert.equal((await create(bad)).status, 400, JSON.stringify(bad));
  }
});

test('no se pueden crear avisos sobre un scrap de otra cuenta (404)', async () => {
  const res = await api('/alerts', { method: 'POST', body: { scrap_id: otherScrapId, direction: 'below', threshold: 1 } });
  assert.equal(res.status, 404);
});

test('un field_id que no pertenece al scrap se rechaza', async () => {
  const foreign = app.db.prepare('SELECT id FROM scrap_fields WHERE scrap_id = ?').get(otherScrapId).id;
  const res = await api('/alerts', { method: 'POST', body: { scrap_id: scrapId, direction: 'below', threshold: 1, field_id: foreign } });
  assert.equal(res.status, 400);
});

test('editar, listar, ver eventos y borrar un aviso', async () => {
  const created = await (await api('/alerts', { method: 'POST', body: { scrap_id: scrapId, direction: 'above', threshold: 10 } })).json();
  const id = created.alert.id;

  const put = await api(`/alerts/${id}`, { method: 'PUT', body: { direction: 'below', threshold: 5, cooldown_hours: 2, enabled: false } });
  assert.equal(put.status, 200);
  const edited = (await put.json()).alert;
  assert.equal(edited.direction, 'below');
  assert.equal(edited.threshold, 5);
  assert.equal(edited.enabled, false);

  const list = await (await api(`/alerts?scrap_id=${scrapId}`)).json();
  assert.ok(list.alerts.some((a) => a.id === id));

  const events = await api(`/alerts/${id}/events`);
  assert.equal(events.status, 200);
  assert.deepEqual((await events.json()).events, []);

  assert.equal((await api(`/alerts/${id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await api(`/alerts/${id}`, { method: 'DELETE' })).status, 404);
});

test('la configuración de Telegram nunca devuelve el token', async () => {
  const put = await api('/telegram', { method: 'PUT', body: { chat_id: '  12345 ', enabled: true } });
  assert.equal(put.status, 200);
  const body = await put.text();
  assert.ok(!body.includes(TOKEN));
  const info = JSON.parse(body);
  assert.equal(info.chat_id, '12345');
  assert.equal(info.token_configured, true);

  const get = await (await api('/telegram')).text();
  assert.ok(!get.includes(TOKEN));
  assert.ok(!get.includes('token":'), 'no debe exponer ningún campo token');
});

test('chat_id inválido → 400', async () => {
  const res = await api('/telegram', { method: 'PUT', body: { chat_id: 'no vale', enabled: true } });
  assert.equal(res.status, 400);
});

test('prueba de Telegram envía un mensaje al chat configurado', async () => {
  sentMessages = [];
  const res = await api('/telegram/test', { method: 'POST', body: {} });
  assert.equal(res.status, 200);
  assert.equal(sentMessages.length, 1);
  assert.equal(sentMessages[0].chatId, '12345');
});

test('sin token configurado la prueba responde 409 y no intenta enviar', async () => {
  const noToken = await startTestApp();
  try {
    const login = await fetch(`${noToken.base}/api/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'secreto-test' }),
    });
    const c = sessionCookieFrom(login);
    noToken.db.prepare("INSERT INTO telegram_settings (user_id, chat_id, enabled) VALUES (1, '1', 1)").run();
    const res = await fetch(`${noToken.base}/api/telegram/test`, { method: 'POST', headers: { cookie: c, 'content-type': 'application/json' }, body: '{}' });
    assert.equal(res.status, 409);
    assert.match((await res.json()).error, /TELEGRAM_BOT_TOKEN/);
  } finally {
    await noToken.close();
  }
});
