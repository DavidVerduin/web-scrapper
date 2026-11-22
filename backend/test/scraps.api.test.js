'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, sessionCookieFrom } = require('./helpers');
const { createFetcher } = require('../src/net/fetcher');
const { createRunCoordinator } = require('../src/engine/runner');
const { startSite, catalogRoutes } = require('./site');

let app;
let site;
let cookie;
let coordinator;

before(async () => {
  site = await startSite(catalogRoutes());
  coordinator = createRunCoordinator();
  app = await startTestApp({
    deps: {
      scrapeFetcher: createFetcher({ userAgent: 'test', timeoutMs: 2000 }),
      coordinator,
      sleep: async () => {},
    },
  });
  const login = await fetch(`${app.base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'secreto-test' }),
  });
  cookie = sessionCookieFrom(login);
});
after(async () => {
  await app.close();
  await site.close();
});

const api = (path, { method = 'GET', body, auth = true } = {}) =>
  fetch(`${app.base}/api${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(auth ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const validBody = (overrides = {}) => ({
  name: 'Catálogo de prueba',
  start_url: `${site.base}/catalogo?p=1`,
  cron_expression: null,
  enabled: false,
  retention_days: 90,
  request_delay_ms: 0,
  price_decimal_separator: ',',
  currency: 'EUR',
  steps: [{ action: 'paginate', selector: 'a.next', max_pages: 3 }],
  fields: [
    { name: 'sku', selector: '.sku', attribute: 'textContent', value_type: 'text', is_item_key: true },
    { name: 'nombre', selector: '.name', value_type: 'text' },
    { name: 'precio', selector: '.price', value_type: 'price', is_price_of_interest: true },
  ],
  ...overrides,
});

test('sin sesión, la API de scraps responde 401', async () => {
  const res = await api('/scraps', { auth: false });
  assert.equal(res.status, 401);
});

test('URL inválida y campos vacíos → 400 con detalle por campo', async () => {
  const res = await api('/scraps', { method: 'POST', body: validBody({ start_url: 'ftp://no-valida' }) });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.ok(body.errors.some((e) => e.field === 'start_url'));

  const res2 = await api('/scraps', { method: 'POST', body: validBody({ fields: [{ name: '', selector: '' }] }) });
  assert.equal(res2.status, 400);
  const body2 = await res2.json();
  assert.ok(body2.errors.some((e) => e.field === 'fields[0].name'));
  assert.ok(body2.errors.some((e) => e.field === 'fields[0].selector'));
});

test('selectores vacíos en pasos y valor de tipo inválido → 400', async () => {
  const res = await api('/scraps', {
    method: 'POST',
    body: validBody({
      steps: [{ action: 'click', selector: '  ' }],
      fields: [{ name: 'a', selector: 'x', value_type: 'fecha' }],
    }),
  });
  assert.equal(res.status, 400);
  const { errors } = await res.json();
  assert.ok(errors.some((e) => e.field === 'steps[0].action'));
  assert.ok(errors.some((e) => e.field === 'steps[0].selector'));
  assert.ok(errors.some((e) => e.field === 'fields[0].value_type'));
});

test('crear, recuperar, editar un scrap con pasos y campos', async () => {
  const created = await api('/scraps', { method: 'POST', body: validBody() });
  assert.equal(created.status, 201);
  const { scrap } = await created.json();
  assert.equal(scrap.name, 'Catálogo de prueba');
  assert.equal(scrap.steps.length, 1);
  assert.equal(scrap.fields.length, 3);
  assert.equal(scrap.fields[2].is_price_of_interest, true);

  const got = await (await api(`/scraps/${scrap.id}`)).json();
  assert.equal(got.scrap.id, scrap.id);
  assert.deepEqual(got.scrap.steps[0], { action: 'paginate', selector: 'a.next', max_pages: 3 });

  const put = await api(`/scraps/${scrap.id}`, {
    method: 'PUT',
    body: validBody({ name: 'Renombrado', steps: [] }),
  });
  assert.equal(put.status, 200);
  const updated = (await put.json()).scrap;
  assert.equal(updated.name, 'Renombrado');
  assert.equal(updated.steps.length, 0);
  assert.equal(updated.fields.length, 3);
});

test('un scrap de otra cuenta o inexistente responde 404', async () => {
  assert.equal((await api('/scraps/999999')).status, 404);
  assert.equal((await api('/scraps/abc')).status, 404);
});

test('probar una definición devuelve la muestra sin guardar nada', async () => {
  const before = (await (await api('/scraps')).json()).scraps.length;
  const res = await api('/scraps/test', { method: 'POST', body: validBody() });
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.equal(out.itemsCount, 7);
  assert.equal(out.pagesFetched, 3);
  assert.equal(out.sample[0].values.precio.numeric, 1234.56);
  assert.equal(out.sample[0].values.precio.raw, '1.234,56 €');
  const after = (await (await api('/scraps')).json()).scraps.length;
  assert.equal(after, before);
});

test('ejecución manual: 202 con id y luego historial con items', async () => {
  const { scrap } = await (await api('/scraps', { method: 'POST', body: validBody({ name: 'Manual' }) })).json();
  const res = await api(`/scraps/${scrap.id}/run`, { method: 'POST' });
  assert.equal(res.status, 202);
  const { runId } = await res.json();

  let run;
  for (let i = 0; i < 100; i++) {
    const { runs } = await (await api(`/scraps/${scrap.id}/runs`)).json();
    run = runs.find((r) => r.id === runId);
    if (run && run.status !== 'running') break;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.equal(run.status, 'ok');
  assert.equal(run.items_count, 7);
});

test('no se permite una segunda ejecución mientras hay una en curso (409)', async () => {
  const { scrap } = await (await api('/scraps', { method: 'POST', body: validBody({ name: 'Ocupado' }) })).json();
  assert.equal(coordinator.acquire(scrap.id), true);
  try {
    const res = await api(`/scraps/${scrap.id}/run`, { method: 'POST' });
    assert.equal(res.status, 409);
  } finally {
    coordinator.release(scrap.id);
  }
});
