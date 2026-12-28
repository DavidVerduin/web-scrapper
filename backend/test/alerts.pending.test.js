'use strict';

// Un aviso que no se pudo enviar no se pierde: se reenvía cuando vuelve Telegram (#7).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setupAlerts, addRule } = require('./alerts.helpers');

const MIN = 60 * 1000;
const events = (env) => env.db.prepare('SELECT notified, notify_error, pending FROM alert_events ORDER BY id').all();

test('si Telegram falla de forma temporal, el aviso se reenvía una sola vez al recuperarse', async () => {
  const env = setupAlerts({ botStatus: 503 });
  try {
    addRule(env);
    await env.runOnce();
    assert.equal(events(env)[0].pending, 1);
    assert.match(events(env)[0].notify_error, /Telegram/);

    env.advance(10 * MIN);
    await env.alerts.retryPending(); // sigue caído
    assert.equal(events(env)[0].pending, 1);

    env.bot.status = 200;
    env.sent.length = 0;
    await env.alerts.retryPending();
    await env.alerts.retryPending();
    assert.equal(env.sent.length, 1);
    assert.match(env.sent[0].text, /Auriculares: precio = 40 EUR .*detectado el /);
    assert.deepEqual({ ...events(env)[0] }, { notified: 1, notify_error: null, pending: 0 });
  } finally {
    env.close();
  }
});

test('un rechazo definitivo de Telegram no se reintenta', async () => {
  const env = setupAlerts({ botStatus: 400 });
  try {
    addRule(env);
    await env.runOnce();
    env.sent.length = 0;
    await env.alerts.retryPending();
    assert.equal(env.sent.length, 0);
    assert.equal(events(env)[0].pending, 0);
  } finally {
    env.close();
  }
});

test('un aviso pendiente caduca a las 24 horas y no se envía si la regla se desactiva', async () => {
  const env = setupAlerts({ botStatus: 503 });
  try {
    const rule = addRule(env);
    await env.runOnce();
    env.bot.status = 200;
    env.sent.length = 0;

    env.db.prepare('UPDATE price_alerts SET enabled = 0 WHERE id = ?').run(rule);
    await env.alerts.retryPending();
    assert.equal(env.sent.length, 0);

    env.db.prepare('UPDATE price_alerts SET enabled = 1 WHERE id = ?').run(rule);
    env.advance(25 * 60 * MIN);
    await env.alerts.retryPending();
    assert.equal(env.sent.length, 0);
    assert.equal(events(env)[0].pending, 0);
  } finally {
    env.close();
  }
});
