'use strict';

// T24: reintento ante HTTP 403 con perfil de navegador e identificación del bloqueo.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createFetcher } = require('../src/net/fetcher');
const { createDeniedFallbackFetcher, identifyBlocker } = require('../src/net/denied');
const { createGuardedFetcher, DisallowedTargetError } = require('../src/net/guard');
const { crawlScrap } = require('../src/engine/crawl');
const { loadConfig } = require('../src/config');
const { startSite } = require('./site');

// Cuerpo real de Akamai: el dominio llega con entidades HTML.
const AKAMAI = '<H1>Access Denied</H1><P>https&#58;&#47;&#47;errors&#46;edgesuite&#46;net&#47;18&#46;89d7</P>';
const PAGE = '<html><body><h3>Deluxe Room</h3><span class="price">1.666 EUR</span></body></html>';
let site;
let seen = [];

before(async () => {
  site = await startSite({
    // Como melia.com: exige UA de navegador Y cabeceras de navegación.
    '/akamai': (req, res) => {
      const browser = /Chrome\//.test(req.headers['user-agent']) && req.headers['sec-fetch-dest'] === 'document';
      seen.push(browser ? 'navegador' : 'básica');
      res.writeHead(browser ? 200 : 403, { 'content-type': 'text/html' });
      res.end(browser ? PAGE : AKAMAI);
    },
    '/siempre403': (_req, res) => { seen.push('x'); res.writeHead(403); res.end(AKAMAI); },
    '/500': (_req, res) => { seen.push('x'); res.writeHead(500); res.end('boom'); },
    '/ok': (req, res) => { seen.push(req.headers['user-agent']); res.writeHead(200); res.end(PAGE); },
  });
});
after(() => site.close());
beforeEach(() => { seen = []; });

const base = createFetcher({ userAgent: 'propio/0.1', timeoutMs: 2000 });
const make = (opts = {}) => createDeniedFallbackFetcher(base, { sleep: async () => {}, ...opts });
const scrap = (url) => ({
  id: 1, start_url: url, steps: [], request_delay_ms: 0, price_decimal_separator: ',',
  fields: [
    { name: 'habitación', selector: 'h3', attribute: 'textContent', value_type: 'text', is_item_key: 1 },
    { name: 'precio', selector: '.price', attribute: 'textContent', value_type: 'price', is_item_key: 0 },
  ],
});

test('un 403 por cabeceras se resuelve en la misma ejecución y extrae el precio', async () => {
  const { items } = await crawlScrap(scrap(`${site.base}/akamai`), { fetcher: make() });
  assert.deepEqual(seen, ['básica', 'navegador']);
  assert.equal(items[0].itemKey, 'Deluxe Room');
  assert.equal(items[0].values[1].numeric, 1666);
});

test('recuerda el origen: la siguiente lectura no repite el 403', async () => {
  const fetcher = make();
  await fetcher(`${site.base}/akamai`);
  await fetcher(`${site.base}/akamai`);
  assert.deepEqual(seen, ['básica', 'navegador', 'navegador']);
});

test('si persiste, sólo hay dos peticiones y el error dice quién bloquea y qué se probó', async () => {
  await assert.rejects(
    crawlScrap(scrap(`${site.base}/siempre403?token=SECRETO`), { fetcher: make() }),
    (err) => {
      assert.match(err.message, /HTTP 403.*bloqueado por Akamai; también falló con el perfil de navegador/);
      assert.doesNotMatch(err.message, /SECRETO/);
      return true;
    },
  );
  assert.equal(seen.length, 2);
});

test('sin 403 no cambia nada: ni reintento en 500 ni disfraz en 200', async () => {
  const fetcher = make();
  assert.equal((await fetcher(`${site.base}/500`)).status, 500);
  assert.equal(seen.length, 1);
  await fetcher(`${site.base}/ok`);
  assert.equal(seen[1], 'propio/0.1');
});

test('el reintento también pasa por la protección SSRF', async () => {
  const inner = async () => new Response('', { status: 403 });
  let calls = 0;
  const redirecting = async (url, init) => {
    calls += 1;
    return calls === 1 ? inner(url, init) : new Response(null, { status: 302, headers: { location: 'http://192.168.1.1/' } });
  };
  const fetcher = createDeniedFallbackFetcher(createGuardedFetcher(redirecting), { sleep: async () => {} });
  await assert.rejects(fetcher('https://example.com/'), DisallowedTargetError);
});

test('identifica el bloqueo por cabeceras o cuerpo', () => {
  const h = (o = {}) => new Headers(o);
  assert.equal(identifyBlocker(h(), AKAMAI), 'Akamai');
  assert.equal(identifyBlocker(h({ 'cf-mitigated': 'challenge' })), 'Cloudflare (desafío de navegador)');
  assert.equal(identifyBlocker(h({ server: 'cloudflare' })), 'Cloudflare');
  assert.equal(identifyBlocker(h({ 'x-datadome': '1' })), 'DataDome');
  assert.equal(identifyBlocker(h(), 'Forbidden'), null);
});

test('configuración: activo por defecto y se desactiva con 0', () => {
  assert.equal(loadConfig({}).browserFallback, true);
  assert.equal(loadConfig({ SCRAPER_BROWSER_FALLBACK: '0' }).browserFallback, false);
});
