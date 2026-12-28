'use strict';

// Avisos que dependen de precios anteriores: bajada en porcentaje y mínimo histórico (#16).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setupAlerts, addRule } = require('./alerts.helpers');

const HOUR = 60 * 60 * 1000;

/** Lee el scrap con cada precio, cada 12 horas, y devuelve en cuáles hubo aviso. */
async function readings(env, prices) {
  const fired = [];
  for (const p of prices) {
    env.page.price = `${String(p).replace('.', ',')} €`;
    const before = env.sent.length;
    await env.runOnce();
    if (env.sent.length > before) fired.push(p);
    env.advance(12 * HOUR);
  }
  return fired;
}
const withRule = async (rule, fn) => {
  const env = setupAlerts();
  try {
    const id = addRule(env, { cooldown_hours: 0, ...rule });
    await fn(env, () => env.db.prepare('SELECT * FROM price_alerts WHERE id = ?').get(id));
  } finally {
    env.close();
  }
};

test('porcentaje: avisa al llegar a la bajada y vuelve a contar desde ese precio', async () => {
  await withRule({ kind: 'percent', threshold: 5, reference: 100 }, async (env, rule) => {
    assert.deepEqual(await readings(env, [100, 96, 95, 95, 91, 90.25, 90.25]), [95, 90.25]);
    assert.equal(rule().reference, 90.25);
    assert.match(env.sent[0].text, /Auriculares: precio = 95 EUR \(baja un 5,0 % desde 100 EUR\)/);
  });
});

test('porcentaje: una bajada lenta también acaba avisando', async () => {
  await withRule({ kind: 'percent', threshold: 5, reference: 100 }, async (env) => {
    assert.deepEqual(await readings(env, [99, 98, 97, 96, 95]), [95]);
  });
});

test('porcentaje: dos bajadas seguidas avisan las dos', async () => {
  await withRule({ kind: 'percent', threshold: 5, reference: 100 }, async (env) => {
    assert.deepEqual(await readings(env, [90, 80]), [90, 80]);
  });
});

test('porcentaje: el céntimo exacto del límite cuenta', async () => {
  await withRule({ kind: 'percent', threshold: 5, reference: 3278 }, async (env) => {
    assert.deepEqual(await readings(env, ['3114.11', '3114.10']), ['3114.10']);
  });
});

test('mínimo histórico: solo avisa si el precio es más bajo que todos los anteriores', async () => {
  await withRule({ kind: 'minimum', threshold: 0, reference: 100 }, async (env) => {
    assert.deepEqual(await readings(env, [100, 99, 99, 120, 99, 98]), [99, 98]);
    assert.match(env.sent[0].text, /precio = 99 EUR \(mínimo histórico, baja desde 100 EUR\)/);
  });
});

test('mínimo histórico: el que llega dentro del margen entre avisos se avisa al acabar, si sigue ahí', async () => {
  await withRule({ kind: 'minimum', threshold: 0, reference: 100, cooldown_hours: 24 }, async (env) => {
    // 99 avisa; 90 llega 12 h después, dentro del margen; a las 24 h sigue en 90.
    assert.deepEqual(await readings(env, [99, 90, 90, 90]), [99, 90]);
    assert.match(env.sent[1].text, /precio = 90 EUR \(mínimo histórico, baja desde 99 EUR\)/);
  });
});

test('mínimo histórico: el mensaje dice desde qué aviso baja, aunque entremedias hubiera otro mínimo', async () => {
  await withRule({ kind: 'minimum', threshold: 0, reference: 100, cooldown_hours: 24 }, async (env) => {
    // El mínimo anterior es 95, que cayó dentro del margen: decir «antes 99» sería falso.
    assert.deepEqual(await readings(env, [99, 95, 90]), [99, 90]);
    assert.match(env.sent[1].text, /precio = 90 EUR \(mínimo histórico, baja desde 99 EUR\)/);
  });
});

test('mínimo histórico: no llama mínimo a un precio que ya se superó a la baja dentro del margen', async () => {
  await withRule({ kind: 'minimum', threshold: 0, reference: 100, cooldown_hours: 24 }, async (env) => {
    assert.deepEqual(await readings(env, [99, 90, 95, 95]), [99]);
  });
});

test('sin precio de partida, la primera lectura lo fija y no avisa', async () => {
  for (const kind of ['percent', 'minimum']) {
    await withRule({ kind, threshold: 5, reference: null }, async (env, rule) => {
      assert.deepEqual(await readings(env, [100]), []);
      assert.equal(rule().reference, 100);
      assert.deepEqual(await readings(env, ['Agotado', 80]), [80]);
    });
  }
});

test('un aviso reenviado con retraso conserva el precio con el que se comparó', async () => {
  const env = setupAlerts({ botStatus: 503 });
  try {
    addRule(env, { kind: 'percent', threshold: 5, reference: 100 });
    env.page.price = '80,00 €';
    await env.runOnce();
    env.bot.status = 200;
    env.sent.length = 0;
    await env.alerts.retryPending();
    assert.match(env.sent[0].text, /precio = 80 EUR \(baja un 20,0 % desde 100 EUR\) · detectado el /);
  } finally {
    env.close();
  }
});
