'use strict';

// El análisis de cada página va en un hilo aparte: una página problemática no tumba ni para el servicio (#12).
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { crawlScrap, ScrapeError } = require('../src/engine/crawl');
const { createAnalyzer } = require('../src/engine/analyzer');

const scrap = (extra = {}) => ({
  start_url: 'https://example.com/lista?token=SECRETO', request_delay_ms: 0, price_decimal_separator: ',', steps: [],
  fields: [{ name: 'precio', selector: '.price', attribute: 'textContent', value_type: 'price' }], ...extra,
});
const PRICE = '<b class="price">1.666 EUR</b>';
const DENSE = '<p>a'.repeat(1024 * 1024); // 4 MB con un millón de etiquetas
const serve = (html) => async () => new Response(html);

test('una página que agota la memoria da error y el servicio sigue leyendo otras', async () => {
  const analyzer = createAnalyzer({ memoryMb: 128 });
  after(() => analyzer.close());
  await assert.rejects(crawlScrap(scrap(), { fetcher: serve(DENSE), analyze: analyzer.analyze }), (e) => {
    assert.ok(e instanceof ScrapeError);
    assert.match(e.message, /demasiada memoria/);
    assert.ok(!e.message.includes('SECRETO'));
    return true;
  });
  const ok = await crawlScrap(scrap(), { fetcher: serve(PRICE), analyze: analyzer.analyze });
  assert.equal(ok.items[0].values[0].numeric, 1666);
});

test('un análisis que se eterniza se corta y no bloquea a los demás', async () => {
  const analyzer = createAnalyzer({ timeoutMs: 1 });
  after(() => analyzer.close());
  const slow = '<i>'.repeat(20000);
  const results = await Promise.allSettled([1, 2].map(() => crawlScrap(scrap(), { fetcher: serve(slow), analyze: analyzer.analyze })));
  for (const r of results) assert.match(r.reason.message, /tardado demasiado/);
});

test('mientras se analiza una página grande, el servicio sigue respondiendo', async () => {
  const analyzer = createAnalyzer();
  after(() => analyzer.close());
  let last = Date.now();
  let blocked = 0;
  const timer = setInterval(() => { blocked = Math.max(blocked, Date.now() - last); last = Date.now(); }, 10);
  const rows = `<div><span>texto</span>${'<em>x</em>'.repeat(20)}</div>`.repeat(12000);
  const started = Date.now();
  await crawlScrap(scrap(), { fetcher: serve(rows + PRICE), analyze: analyzer.analyze });
  clearInterval(timer);
  const total = Date.now() - started;
  assert.ok(blocked < total / 2, `bloqueado ${blocked} ms de ${total} ms`);
});

test('recorrer muchas páginas grandes no acumula memoria', async () => {
  const analyzer = createAnalyzer({ memoryMb: 128 });
  after(() => analyzer.close());
  const filler = '<div><span>texto</span></div>'.repeat(40000);
  let n = 0;
  const fetcher = async () => { n += 1; return new Response(`<a class="next" href="/p${n}"></a>${filler}${PRICE}`); };
  const out = await crawlScrap(scrap({ steps: [{ action: 'paginate', selector: 'a.next', max_pages: 12 }] }), { fetcher, analyze: analyzer.analyze });
  assert.equal(out.items.length, 12);
  assert.equal(out.pagesFetched, 12);
});

test('un selector no válido se explica sin tumbar el hilo', async () => {
  const analyzer = createAnalyzer();
  after(() => analyzer.close());
  const bad = scrap({ fields: [{ name: 'x', selector: 'div[', attribute: 'textContent', value_type: 'text' }] });
  await assert.rejects(crawlScrap(bad, { fetcher: serve(PRICE), analyze: analyzer.analyze }), (e) => !(e instanceof TypeError) && e.message.length > 0);
  assert.equal((await crawlScrap(scrap(), { fetcher: serve(PRICE), analyze: analyzer.analyze })).items.length, 1);
});
