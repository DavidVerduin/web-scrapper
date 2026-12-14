'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { assertAllowedTarget, createGuardedFetcher, DisallowedTargetError } = require('../src/net/guard');

const blocked = [
  'http://127.0.0.1:4100/api/health',
  'http://127.1/',
  'http://2130706433/',          // 127.0.0.1 en entero: el parser lo normaliza
  'http://10.0.0.5/',
  'http://192.168.1.10:8989/',
  'http://172.16.0.1/',
  'http://172.31.255.255/',
  'http://169.254.169.254/latest/meta-data/',
  'http://100.64.0.1/',
  'http://0.0.0.0/',
  'http://localhost:8080/',
  'http://gluetun.local/',
  'http://[::1]/',
  'http://[fd00::1]/',
  'ftp://example.com/',
  'file:///etc/passwd',
  'not a url',
];
for (const url of blocked) {
  test(`destino bloqueado: ${url}`, () => {
    assert.throws(() => assertAllowedTarget(url), DisallowedTargetError);
  });
}

const allowed = ['https://example.com/', 'http://93.184.216.34/', 'https://www.ejemplo.es/producto?id=1', 'http://172.15.0.1/', 'http://172.32.0.1/'];
for (const url of allowed) {
  test(`destino permitido: ${url}`, () => {
    assert.doesNotThrow(() => assertAllowedTarget(url));
  });
}

test('una redirección a una IP privada se bloquea aunque el destino inicial sea público', async () => {
  const calls = [];
  const inner = async (url, init) => {
    calls.push(url);
    assert.equal(init.redirect, 'manual', 'las redirecciones deben gestionarse a mano');
    return new Response(null, { status: 302, headers: { location: 'http://10.0.0.7/admin' } });
  };
  const guarded = createGuardedFetcher(inner);
  await assert.rejects(guarded('https://example.com/'), DisallowedTargetError);
  assert.deepEqual(calls, ['https://example.com/'], 'no se llega a pedir la IP privada');
});

test('una redirección pública se sigue y la respuesta final se devuelve', async () => {
  const inner = async (url) => {
    if (url === 'https://example.com/a') {
      return new Response(null, { status: 301, headers: { location: '/b' } });
    }
    return new Response('ok', { status: 200 });
  };
  const res = await createGuardedFetcher(inner)('https://example.com/a');
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'ok');
});

test('demasiadas redirecciones se cortan', async () => {
  const inner = async () => new Response(null, { status: 302, headers: { location: 'https://example.com/loop' } });
  await assert.rejects(createGuardedFetcher(inner, { maxRedirects: 3 })('https://example.com/loop'), /demasiadas redirecciones/);
});
