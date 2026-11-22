'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkEgress } = require('../src/net/egress');
const { createFetcher } = require('../src/net/fetcher');
const config = require('../src/config').loadConfig();

// Tests unitarios del diagnóstico con dobles: siempre se ejecutan.
function fakeFetch(ip) {
  return async () => new Response(JSON.stringify({ ip }), { status: 200 });
}

test('checkEgress marca viaVpn cuando la IP por proxy difiere de la directa', async () => {
  const r = await checkEgress({
    directFetch: fakeFetch('203.0.113.1'),
    proxiedFetch: fakeFetch('198.51.100.7'),
  });
  assert.equal(r.viaVpn, true);
  assert.equal(r.direct, '203.0.113.1');
  assert.equal(r.proxied, '198.51.100.7');
  assert.equal(r.error, null);
});

test('checkEgress informa de error si el servicio de eco falla', async () => {
  const broken = async () => new Response('x', { status: 500 });
  const r = await checkEgress({ directFetch: broken, proxiedFetch: fakeFetch('1.1.1.1') });
  assert.equal(r.viaVpn, false);
  assert.match(r.error, /500/);
});

// Integración real: sólo si hay proxy (gluetun) configurado en el entorno.
const hasProxy = Boolean(config.httpProxy);
test('integración: la IP vía proxy de gluetun es distinta de la IP directa', { skip: !hasProxy && 'HTTP_PROXY no configurado' }, async () => {
  const direct = createFetcher({ userAgent: config.userAgent });
  const proxied = createFetcher({ proxyUrl: config.httpProxy, userAgent: config.userAgent });
  const r = await checkEgress({ directFetch: direct, proxiedFetch: proxied });
  assert.equal(r.error, null, `error de egress: ${r.error}`);
  assert.equal(r.viaVpn, true, `IP vía proxy (${r.proxied}) igual a la directa (${r.direct})`);
});
