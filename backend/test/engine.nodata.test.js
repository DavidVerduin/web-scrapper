'use strict';

// Ejecuciones que se quedaban sin datos (#5): páginas grandes y respuestas puntuales sin contenido.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/db');
const { ensureAdmin } = require('../src/auth/bootstrap');
const { executeRun } = require('../src/engine/runner');
const { crawlScrap } = require('../src/engine/crawl');
const { createScrap } = require('../src/scraps/repo');
const { validateScrap } = require('../src/scraps/validate');
const { silentLog } = require('./helpers');

const WITH_PRICE = '<html><body><span class="price">1.666 EUR</span></body></html>';
const WITHOUT_PRICE = '<html><body><p>sin tarifas</p></body></html>';

let db;
let waits;
before(() => {
  db = openDatabase(':memory:');
  ensureAdmin(db, { username: 'admin', password: 'clave-de-prueba' }, silentLog);
});
after(() => db.close());
beforeEach(() => { waits = []; });

const definition = validateScrap({
  name: 'Prueba sin datos',
  start_url: 'https://example.com/tarifas?token=SECRETO',
  request_delay_ms: 0,
  fields: [{ name: 'precio', selector: '.price', value_type: 'price' }],
}).data;

/** Sirve cada respuesta en orden (la última se repite) y cuenta las lecturas. */
function serve(...responses) {
  const fetcher = async () => {
    const [body, status = 200] = responses[Math.min(fetcher.hits, responses.length - 1)];
    fetcher.hits += 1;
    return new Response(body, { status });
  };
  fetcher.hits = 0;
  return fetcher;
}

function run(fetcher) {
  const scrapId = createScrap(db, 1, definition, new Date().toISOString());
  return executeRun({ db, scrapId, trigger: 'cron', fetcher, sleep: async (ms) => { waits.push(ms); }, log: silentLog });
}

test('una página de más de 6 MB se lee entera y da el precio del final', async () => {
  const filler = `<script>${'x'.repeat(6.5 * 1024 * 1024)}</script>`;
  const out = await crawlScrap(definition, { fetcher: serve([filler + WITH_PRICE]) });
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0].values[0].numeric, 1666);
});

test('si la primera lectura no da resultados y la segunda sí, la ejecución acaba bien', async () => {
  const fetcher = serve([WITHOUT_PRICE], [WITH_PRICE]);
  const r = await run(fetcher);
  assert.equal(r.status, 'ok');
  assert.equal(r.itemsCount, 1);
  assert.equal(fetcher.hits, 2);
  assert.deepEqual(waits, [60_000]);
  const row = db.prepare('SELECT status, items_count, error_message FROM scrap_runs WHERE id = ?').get(r.runId);
  assert.deepEqual({ ...row }, { status: 'ok', items_count: 1, error_message: null });
});

test('si tampoco hay resultados en la segunda, error con lo leído y sin más intentos', async () => {
  const fetcher = serve([WITHOUT_PRICE]);
  const r = await run(fetcher);
  assert.equal(r.status, 'error');
  assert.match(r.errorMessage, /ningún selector devolvió resultados \(1 página, 0\.00 MB leídos\)/);
  assert.ok(!r.errorMessage.includes('SECRETO'));
  assert.equal(fetcher.hits, 2);
});

test('otros errores no se reintentan', async () => {
  const fetcher = serve(['boom', 500], [WITH_PRICE]);
  const r = await run(fetcher);
  assert.equal(r.status, 'error');
  assert.equal(r.errorMessage, 'HTTP 500 al leer https://example.com/tarifas'); // sin los parámetros de la URL
  assert.equal(fetcher.hits, 1);
  assert.deepEqual(waits, []);
});
