'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setup, def, iso, createScrap, updateScrap } = require('./scheduler.helpers');
const { loadScrap } = require('../src/scraps/repo');
const { validateScrap } = require('../src/scraps/validate');

test('deshabilitar elimina la tarea y conserva configuración e histórico', () => {
  const { db, driver, scheduler } = setup();
  const id = createScrap(db, 1, def(), iso());
  db.prepare("INSERT INTO scrap_runs (scrap_id, status, trigger, started_at) VALUES (?, 'ok', 'manual', ?)").run(id, iso());

  scheduler.sync(id);
  assert.equal(scheduler.isScheduled(id), true);

  const d = def({ enabled: false, cron_expression: '*/5 * * * *' });
  updateScrap(db, id, d, iso());
  assert.equal(scheduler.sync(id), false);
  assert.equal(scheduler.isScheduled(id), false);
  assert.equal(driver.tasks[0].stopped, true, 'la tarea anterior debe quedar parada');
  assert.equal(driver.tasks[0].destroyed, true);

  const scrap = loadScrap(db, id);
  assert.equal(scrap.enabled, false);
  assert.equal(scrap.cron_expression, '*/5 * * * *');
  assert.equal(scrap.fields.length, 1);
  const runs = db.prepare('SELECT COUNT(*) AS n FROM scrap_runs WHERE scrap_id = ?').get(id).n;
  assert.equal(runs, 1);
  db.close();
});

test('volver a habilitar registra de nuevo la tarea', () => {
  const { db, driver, scheduler } = setup();
  const id = createScrap(db, 1, def({ enabled: false }), iso());
  assert.equal(scheduler.sync(id), false);
  assert.equal(driver.tasks.length, 0);

  updateScrap(db, id, def({ enabled: true }), iso());
  assert.equal(scheduler.sync(id), true);
  assert.equal(driver.tasks.length, 1);
  assert.equal(scheduler.isScheduled(id), true);
  db.close();
});

test('habilitar sin cron se rechaza en la validación', () => {
  const v = validateScrap({
    name: 'x', start_url: 'https://example.com', enabled: true, cron_expression: null,
    fields: [{ name: 'a', selector: 'b' }],
  });
  assert.equal(v.ok, false);
  assert.ok(v.errors.some((e) => e.field === 'cron_expression'));
});
