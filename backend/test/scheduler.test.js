'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setup, def, iso, createScrap } = require('./scheduler.helpers');
const { startSite } = require('./site');
const { createFetcher } = require('../src/net/fetcher');

test('un scrap habilitado se registra con su cron y el disparo ejecuta el scrap', async () => {
  const site = await startSite({ '/p': '<span class="sku">A-1</span>' });
  try {
    const { db, driver, scheduler } = setup({ fetcher: createFetcher({ timeoutMs: 2000 }) });
    const id = createScrap(db, 1, def({ start_url: `${site.base}/p` }), iso());

    assert.equal(scheduler.sync(id), true);
    assert.equal(driver.tasks.length, 1);
    assert.equal(driver.tasks[0].expr, '*/5 * * * *');

    // "Llega el instante": el programador dispara la tarea y se crea la ejecución.
    await driver.tasks[0].fn();
    const run = db.prepare('SELECT trigger, status, items_count FROM scrap_runs WHERE scrap_id = ?').get(id);
    assert.equal(run.trigger, 'cron');
    assert.equal(run.status, 'ok');
    assert.equal(run.items_count, 1);
    db.close();
  } finally {
    await site.close();
  }
});

test('start() registra solo los scraps habilitados con cron', () => {
  const { db, driver, scheduler } = setup();
  createScrap(db, 1, def({ name: 'on' }), iso());
  createScrap(db, 1, def({ name: 'off', enabled: false, cron_expression: null }), iso());
  assert.equal(scheduler.start(), 1);
  assert.equal(driver.tasks.length, 1);
  db.close();
});
