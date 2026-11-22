'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { evaluateRule } = require('../src/alerts/evaluate');

const NOW = Date.parse('2026-01-02T00:00:00Z');
const base = { direction: 'below', threshold: 50, cooldownHours: 24, armed: true, lastTriggeredAt: null };

test('below: dispara cuando el valor baja del umbral', () => {
  assert.deepEqual(evaluateRule(base, 45.5, NOW), { fire: true, armed: false });
});

test('below: no dispara cuando el valor está por encima', () => {
  assert.deepEqual(evaluateRule(base, 60, NOW), { fire: false, armed: true });
});

test('below: el valor igual al umbral cuenta como cruce', () => {
  assert.equal(evaluateRule(base, 50, NOW).fire, true);
});

test('above: dispara con valor igual o superior, no con inferior', () => {
  const r = { ...base, direction: 'above', threshold: 100 };
  assert.equal(evaluateRule(r, 100, NOW).fire, true);
  assert.equal(evaluateRule(r, 120, NOW).fire, true);
  assert.equal(evaluateRule(r, 99.99, NOW).fire, false);
});

test('valores nulos o no finitos no disparan y no cambian el estado de armado', () => {
  assert.deepEqual(evaluateRule({ ...base, armed: false }, null, NOW), { fire: false, armed: false });
  assert.deepEqual(evaluateRule(base, undefined, NOW), { fire: false, armed: true });
  assert.deepEqual(evaluateRule(base, NaN, NOW), { fire: false, armed: true });
});

test('tras avisar, el mismo cruce no vuelve a avisar', () => {
  const after = evaluateRule(base, 40, NOW);
  assert.equal(after.fire, true);
  const again = evaluateRule({ ...base, armed: after.armed, lastTriggeredAt: '2026-01-01T00:00:00Z' }, 40, NOW);
  assert.equal(again.fire, false);
});

test('dentro del cooldown no se vuelve a avisar aunque se haya salido del rango', () => {
  const lastTriggeredAt = new Date(NOW - 3 * 3600e3).toISOString(); // hace 3 h
  const r = evaluateRule({ ...base, armed: true, lastTriggeredAt }, 40, NOW);
  assert.equal(r.fire, false);
  assert.equal(r.armed, true, 'queda armado para cuando termine el cooldown');
});

test('pasado el cooldown, un cruce armado sí avisa', () => {
  const lastTriggeredAt = new Date(NOW - 25 * 3600e3).toISOString();
  assert.equal(evaluateRule({ ...base, armed: true, lastTriggeredAt }, 40, NOW).fire, true);
});

test('cooldown 0 permite avisar en cada cruce armado', () => {
  const lastTriggeredAt = new Date(NOW - 1000).toISOString();
  assert.equal(evaluateRule({ ...base, cooldownHours: 0, armed: true, lastTriggeredAt }, 40, NOW).fire, true);
});
