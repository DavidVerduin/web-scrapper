'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setupAlerts, addRule } = require('./alerts.helpers');

const H = 3600e3;

test('reloj falso: un cruce avisa una vez; dentro del cooldown no; tras salir y pasar el cooldown, sí', async () => {
  const env = setupAlerts();
  try {
    addRule(env, { threshold: 50, cooldown_hours: 24 });

    env.page.price = '40,00 €';
    await env.runOnce();                                   // t0: cruza → aviso 1
    assert.equal(env.sent.length, 1);

    env.advance(1 * H);
    env.page.price = '39,00 €';
    await env.runOnce();                                   // t0+1h: sigue bajo → sin aviso
    assert.equal(env.sent.length, 1);

    env.advance(1 * H);
    env.page.price = '60,00 €';
    await env.runOnce();                                   // t0+2h: sale del rango → se arma
    assert.equal(env.sent.length, 1);

    env.advance(1 * H);
    env.page.price = '40,00 €';
    await env.runOnce();                                   // t0+3h: vuelve a cruzar, cooldown activo → sin aviso
    assert.equal(env.sent.length, 1, 'dentro del cooldown no se avisa');

    env.advance(22 * H);                                   // t0+25h
    await env.runOnce();                                   // sigue cruzado, cooldown cumplido → aviso 2
    assert.equal(env.sent.length, 2);

    const events = env.db.prepare('SELECT COUNT(*) AS n FROM alert_events').get().n;
    assert.equal(events, 2);
  } finally {
    env.close();
  }
});
