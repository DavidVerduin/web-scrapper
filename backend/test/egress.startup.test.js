'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { logEgressAtStartup } = require('../src/net/egress');

const echo = (ip) => async () => new Response(JSON.stringify({ ip }), { status: 200 });
const recorder = () => {
  const lines = { info: [], warn: [] };
  return { lines, log: { info: (m) => lines.info.push(m), warn: (m) => lines.warn.push(m), error() {} } };
};

test('al arrancar, con IP distinta por proxy, registra la salida por VPN', async () => {
  const { lines, log } = recorder();
  const r = await logEgressAtStartup({ directFetch: echo('79.1.1.1'), proxiedFetch: echo('146.70.1.1'), log });
  assert.equal(r.viaVpn, true);
  assert.equal(lines.warn.length, 0);
  assert.equal(lines.info.length, 1);
  assert.match(lines.info[0], /146\.70\.1\.1/);
  assert.match(lines.info[0], /79\.1\.1\.1/);
});

test('si la IP por proxy es igual a la directa, avisa de que no sale por la VPN', async () => {
  const { lines, log } = recorder();
  await logEgressAtStartup({ directFetch: echo('79.1.1.1'), proxiedFetch: echo('79.1.1.1'), log });
  assert.equal(lines.info.length, 0);
  assert.match(lines.warn[0], /no sale por la VPN/);
});

test('si el servicio de eco falla, avisa sin lanzar', async () => {
  const { lines, log } = recorder();
  const broken = async () => new Response('x', { status: 503 });
  const r = await logEgressAtStartup({ directFetch: echo('1.1.1.1'), proxiedFetch: broken, log });
  assert.match(r.error, /503/);
  assert.match(lines.warn[0], /no se pudo comprobar/);
});
