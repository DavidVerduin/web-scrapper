'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp, VERSION } = require('../src/app');

let server;
let base;

before(async () => {
  const app = createApp({});
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

test('GET /api/health responde 200 con estado ok y versión', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body, { status: 'ok', version: VERSION });
});

test('una ruta /api inexistente responde 404 en JSON', async () => {
  const res = await fetch(`${base}/api/no-existe`);
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error, 'no encontrado');
});
