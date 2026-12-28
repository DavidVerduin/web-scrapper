'use strict';

const { openDatabase } = require('../src/db');
const { ensureAdmin } = require('../src/auth/bootstrap');
const { createScrap, updateScrap } = require('../src/scraps/repo');
const { validateScrap } = require('../src/scraps/validate');
const { createRunCoordinator } = require('../src/engine/runner');
const { createScheduler } = require('../src/scheduler');
const { silentLog } = require('./helpers');

/**
 * Driver de cron falso: registra cada tarea y deja al test disparar la
 * función a mano en el instante que quiera (reloj controlado).
 */
function fakeCronDriver() {
  const tasks = [];
  return {
    tasks,
    schedule(expr, fn) {
      const task = { expr, fn, stopped: false, destroyed: false };
      task.stop = () => { task.stopped = true; };
      task.destroy = () => { task.destroyed = true; };
      tasks.push(task);
      return task;
    },
  };
}

function setup({ fetcher, sleep = async () => {} } = {}) {
  const db = openDatabase(':memory:');
  ensureAdmin(db, { username: 'admin', password: 'clave-de-prueba' }, silentLog);
  const driver = fakeCronDriver();
  const coordinator = createRunCoordinator();
  const scheduler = createScheduler({ db, coordinator, fetcher, sleep, log: silentLog, driver });
  return { db, driver, coordinator, scheduler };
}

function def(overrides = {}) {
  const v = validateScrap({
    name: 'Programado',
    start_url: 'http://127.0.0.1:9/',
    cron_expression: '*/5 * * * *',
    enabled: true,
    request_delay_ms: 0,
    fields: [{ name: 'sku', selector: '.sku', is_item_key: true }],
    ...overrides,
  });
  if (!v.ok) throw new Error(JSON.stringify(v.errors));
  return v.data;
}

const iso = () => new Date().toISOString();

module.exports = { setup, def, fakeCronDriver, iso, createScrap, updateScrap };
