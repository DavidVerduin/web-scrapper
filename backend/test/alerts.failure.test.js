'use strict';

// T25: aviso por Telegram cuando una ejecución programada falla.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setupAlerts, addRule, noSleep } = require('./alerts.helpers');
const { executeRun } = require('../src/engine/runner');
const { silentLog } = require('./helpers');

async function withEnv(opts, fn) {
  const env = setupAlerts(opts);
  env.fail = (trigger = 'cron', body = '') => executeRun({
    db: env.db, scrapId: env.scrapId, trigger, sleep: noSleep, log: silentLog, onFinished: env.alerts.afterRun,
    fetcher: async () => new Response(body, { status: 403 }),
  });
  env.flag = () => env.db.prepare('SELECT failure_notified f FROM scraps').get().f;
  try { await fn(env); } finally { env.close(); }
}

test('un fallo programado avisa con el nombre del scrap y el motivo', () => withEnv({}, async (env) => {
  await env.fail();
  assert.equal(env.sent.length, 1);
  assert.equal(env.sent[0].chat_id, '12345');
  assert.match(env.sent[0].text, /Auriculares.*ha fallado/);
  assert.match(env.sent[0].text, /HTTP 403/);
}));

test('un mensaje por racha: no se repite hasta recuperarse y volver a fallar', () => withEnv({}, async (env) => {
  await env.fail();
  await env.fail();
  assert.equal(env.sent.length, 1);
  await env.runOnce('cron');
  assert.equal(env.flag(), 0);
  await env.fail();
  assert.equal(env.sent.length, 2);
}));

test('un fallo manual no avisa, y no silencia el siguiente programado', () => withEnv({}, async (env) => {
  await env.fail('manual');
  assert.equal(env.sent.length, 0);
  await env.fail('cron');
  assert.equal(env.sent.length, 1);
}));

test('si Telegram falla, el aviso queda pendiente y se reintenta', () => withEnv({ botStatus: 400 }, async (env) => {
  await env.fail();
  assert.equal(env.flag(), 0);
  await env.fail();
  assert.equal(env.sent.length, 2);
}));

test('ejecución correcta pero sin el precio vigilado: también avisa', () => withEnv({}, async (env) => {
  addRule(env);
  env.page.price = 'Agotado';
  const r = await env.runOnce('cron');
  assert.equal(r.status, 'ok');
  assert.equal(env.sent.length, 1);
  assert.match(env.sent[0].text, /sin precio en los campos con aviso: precio/);
}));

test('sin aviso de precio sobre el campo, que falte el precio no es un fallo', () => withEnv({}, async (env) => {
  env.page.price = 'Agotado';
  await env.runOnce('cron');
  assert.equal(env.sent.length, 0);
}));

test('sin token o con Telegram desactivado no se envía nada ni se rompe la ejecución', async () => {
  await withEnv({ withToken: false }, async (env) => {
    assert.equal((await env.fail()).status, 'error');
    assert.equal(env.sent.length, 0);
  });
  await withEnv({}, async (env) => {
    env.db.prepare('UPDATE telegram_settings SET enabled = 0').run();
    await env.fail();
    assert.equal(env.sent.length, 0);
  });
});
