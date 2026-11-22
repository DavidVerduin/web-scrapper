'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createLoginRateLimiter } = require('../src/auth/ratelimit');

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms) => (t += ms) };
}

test('tras N intentos fallidos la IP queda bloqueada temporalmente', () => {
  const c = clock();
  const lim = createLoginRateLimiter({ maxAttempts: 3, windowMs: 60_000, blockMs: 10_000, now: c.now });
  for (let i = 0; i < 3; i++) {
    assert.equal(lim.check('1.2.3.4').allowed, true);
    lim.fail('1.2.3.4');
  }
  const gate = lim.check('1.2.3.4');
  assert.equal(gate.allowed, false);
  assert.equal(gate.retryAfterMs, 10_000);
});

test('el bloqueo caduca y otra IP no se ve afectada', () => {
  const c = clock();
  const lim = createLoginRateLimiter({ maxAttempts: 2, windowMs: 60_000, blockMs: 10_000, now: c.now });
  lim.fail('a'); lim.fail('a');
  assert.equal(lim.check('a').allowed, false);
  assert.equal(lim.check('b').allowed, true);
  c.advance(10_001);
  assert.equal(lim.check('a').allowed, true);
});

test('los fallos fuera de la ventana no cuentan', () => {
  const c = clock();
  const lim = createLoginRateLimiter({ maxAttempts: 3, windowMs: 1_000, blockMs: 10_000, now: c.now });
  lim.fail('x'); lim.fail('x');
  c.advance(2_000);
  lim.fail('x');
  assert.equal(lim.check('x').allowed, true);
});

test('un login correcto limpia el contador', () => {
  const c = clock();
  const lim = createLoginRateLimiter({ maxAttempts: 2, windowMs: 60_000, blockMs: 10_000, now: c.now });
  lim.fail('y');
  lim.reset('y');
  lim.fail('y');
  assert.equal(lim.check('y').allowed, true);
});
