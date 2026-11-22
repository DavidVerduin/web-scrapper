'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setup, def, iso, createScrap } = require('./scheduler.helpers');

test('dos disparos seguidos con ejecución lenta → una sola ejecución activa', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  // Descarga que tarda hasta que el test la libera.
  const slowFetcher = async () => {
    await gate;
    return new Response('<span class="sku">S</span>', { status: 200 });
  };
  const { db, driver, scheduler } = setup({ fetcher: slowFetcher });
  const id = createScrap(db, 1, def(), iso());
  scheduler.sync(id);

  const first = driver.tasks[0].fn();          // arranca la ejecución (queda pendiente)
  const second = driver.tasks[0].fn();         // llega otro disparo mientras tanto
  assert.equal(second, null, 'el segundo disparo no lanza ejecución');

  const running = db.prepare("SELECT COUNT(*) AS n FROM scrap_runs WHERE scrap_id = ? AND status = 'running'").get(id).n;
  assert.equal(running, 1, 'solo una ejecución activa');

  const skipped = db.prepare("SELECT status, error_message FROM scrap_runs WHERE scrap_id = ? AND status = 'skipped'").all(id);
  assert.equal(skipped.length, 1, 'el disparo omitido queda registrado');
  assert.match(skipped[0].error_message, /en curso/);

  release();
  await first;
  const total = db.prepare('SELECT COUNT(*) AS n FROM scrap_runs WHERE scrap_id = ?').get(id).n;
  assert.equal(total, 2);
  db.close();
});

test('tras terminar la ejecución, el siguiente disparo sí se ejecuta', async () => {
  const { db, driver, scheduler } = setup({
    fetcher: async () => new Response('<span class="sku">S</span>', { status: 200 }),
  });
  const id = createScrap(db, 1, def(), iso());
  scheduler.sync(id);
  await driver.tasks[0].fn();
  await driver.tasks[0].fn();
  const ok = db.prepare("SELECT COUNT(*) AS n FROM scrap_runs WHERE scrap_id = ? AND status = 'ok'").get(id).n;
  assert.equal(ok, 2);
  db.close();
});
