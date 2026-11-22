'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setupAlerts, addRule } = require('./alerts.helpers');

test('ejecución completa con fixture y bot simulado → un único mensaje', async () => {
  const env = setupAlerts();
  try {
    addRule(env, { threshold: 50, cooldown_hours: 24 });
    env.page.price = '45,50 €';
    const r1 = await env.runOnce();
    assert.equal(r1.status, 'ok');
    await env.runOnce();
    await env.runOnce();
    assert.equal(env.sent.length, 1, 'un único mensaje pese a tres ejecuciones bajo el umbral');
    assert.equal(env.sent[0].chat_id, '12345');
    assert.match(env.sent[0].text, /precio = 45\.5|45,5|45\.50|45,50/);
  } finally {
    env.close();
  }
});

test('si Telegram falla, el evento queda con notify_error y la ejecución no se pierde', async () => {
  const env = setupAlerts({ botStatus: 400 });
  try {
    addRule(env, { threshold: 50 });
    env.page.price = '10,00 €';
    const r = await env.runOnce();
    assert.equal(r.status, 'ok', 'la ejecución de scraping sigue siendo correcta');
    const run = env.db.prepare('SELECT status, items_count FROM scrap_runs WHERE id = ?').get(r.runId);
    assert.equal(run.status, 'ok');
    assert.equal(run.items_count, 1);

    const ev = env.db.prepare('SELECT notified, notify_error FROM alert_events').get();
    assert.equal(ev.notified, 0);
    assert.match(ev.notify_error, /chat not found/);
  } finally {
    env.close();
  }
});

test('sin token configurado: la regla se evalúa y el evento queda sin enviar (sin llamar al bot)', async () => {
  const env = setupAlerts({ withToken: false });
  try {
    addRule(env, { threshold: 50 });
    env.page.price = '10,00 €';
    await env.runOnce();
    assert.equal(env.sent.length, 0);
    const ev = env.db.prepare('SELECT notified, notify_error FROM alert_events').get();
    assert.equal(ev.notified, 0);
    assert.equal(ev.notify_error, 'sin token de Telegram configurado');
  } finally {
    env.close();
  }
});

test('una regla deshabilitada no dispara ni registra eventos', async () => {
  const env = setupAlerts();
  try {
    addRule(env, { threshold: 50, enabled: 0 });
    env.page.price = '10,00 €';
    await env.runOnce();
    assert.equal(env.sent.length, 0);
    assert.equal(env.db.prepare('SELECT COUNT(*) AS n FROM alert_events').get().n, 0);
  } finally {
    env.close();
  }
});
