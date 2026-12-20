'use strict';

// Diagnóstico de HTTP 403 en el motor (sin base de datos: sólo crawl + fetcher).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createFetcher } = require('../src/net/fetcher');
const { crawlScrap, ScrapeError } = require('../src/engine/crawl');
const { validateScrap } = require('../src/scraps/validate');
const { startSite } = require('./site');

const SECRET = 'SECRETO-NO-DEBE-SALIR';
const hits = { forbidden: 0 };
let site;

before(async () => {
  site = await startSite({
    '/denegado': (req, res) => {
      hits.forbidden += 1;
      res.writeHead(403, { 'content-type': 'text/html', 'set-cookie': `sid=${SECRET}; Path=/` });
      res.end('<html><body>Access denied</body></html>');
    },
    '/ok': '<html><body><span class="sku">A</span><span class="price">1,00 €</span></body></html>',
    '/500': (req, res) => { res.writeHead(500); res.end('boom'); },
  });
});
after(async () => {
  await site.close();
});

const fetcher = createFetcher({ userAgent: 'test', timeoutMs: 300 });

function scrapFor(url, extra = {}) {
  const v = validateScrap({
    name: 'Prueba 403',
    start_url: url,
    request_delay_ms: 0,
    fields: [{ name: 'sku', selector: '.sku', is_item_key: true }],
    ...extra,
  });
  assert.ok(v.ok, JSON.stringify(v.errors));
  return { id: 1, ...v.data };
}

async function crawlError(url, extra) {
  try {
    await crawlScrap(scrapFor(url, extra), { fetcher, sleep: async () => {} });
  } catch (err) {
    return err;
  }
  assert.fail('se esperaba un error');
}

test('HTTP 403 lanza ScrapeError que identifica la denegación del sitio', async () => {
  const err = await crawlError(`${site.base}/denegado`);
  assert.ok(err instanceof ScrapeError);
  assert.match(err.message, /acceso denegado por el sitio \(HTTP 403\)/);
  assert.match(err.message, /no permite esta lectura automatizada/);
});

test('el mensaje 403 no incluye cabeceras, cookies ni query string', async () => {
  const err = await crawlError(`${site.base}/denegado?token=${SECRET}`);
  assert.ok(!err.message.includes(SECRET), err.message);
  assert.ok(!err.message.includes('set-cookie'), err.message);
  assert.ok(!err.message.includes('?'), err.message);
});

test('un 403 no se reintenta: una sola petición aunque haya pasos de navegación', async () => {
  const before403 = hits.forbidden;
  await crawlError(`${site.base}/denegado`, {
    steps: [{ action: 'paginate', selector: 'a.next', max_pages: 5 }],
  });
  assert.equal(hits.forbidden - before403, 1);
});

test('regresión: una respuesta 200 sigue extrayendo items', async () => {
  const res = await crawlScrap(scrapFor(`${site.base}/ok`), { fetcher, sleep: async () => {} });
  assert.equal(res.items.length, 1);
});

test('regresión: un 500 sigue con el mensaje HTTP genérico, no con el de 403', async () => {
  const err = await crawlError(`${site.base}/500`);
  assert.match(err.message, /^HTTP 500 al leer/);
  assert.doesNotMatch(err.message, /denegado/);
});

test('regresión: un error de red no se presenta como denegación', async () => {
  const err = await crawlError('http://127.0.0.1:1/');
  assert.ok(err);
  assert.doesNotMatch(err.message, /403|denegado/);
});
