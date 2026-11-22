'use strict';

const cron = require('node-cron');
const { loadScrap } = require('../scraps/repo');
const { executeRun, recordSkipped } = require('../engine/runner');

/** Adaptador por defecto sobre node-cron. Los tests inyectan uno falso. */
const nodeCronDriver = {
  schedule: (expr, fn, opts = {}) => cron.schedule(expr, fn, opts),
};

/**
 * Programador: una tarea de cron por scrap habilitado.
 *   start()        registra todos los scraps habilitados (al arrancar)
 *   sync(id)       (re)registra un scrap tras crear/editar; si no procede, lo quita
 *   remove(id)     quita la tarea
 *   trigger(id)    lo que ejecuta cada disparo: respeta la ejecución única por scrap
 *
 * Si un disparo llega mientras el scrap sigue ejecutándose, no se lanza otra
 * ejecución: se registra una fila `skipped` para que quede constancia.
 */
function createScheduler({
  db,
  coordinator,
  fetcher,
  sleep,
  now = () => new Date(),
  log = console,
  onRunFinished = null,
  driver = nodeCronDriver,
  timezone = undefined,
}) {
  const tasks = new Map(); // scrapId -> tarea de cron

  function unregister(scrapId) {
    const task = tasks.get(scrapId);
    if (!task) return;
    task.stop();
    if (typeof task.destroy === 'function') task.destroy();
    tasks.delete(scrapId);
  }

  function trigger(scrapId) {
    if (!coordinator.acquire(scrapId)) {
      recordSkipped(db, scrapId, now);
      log.warn(`[scheduler] disparo omitido del scrap ${scrapId}: ejecución anterior aún en curso`);
      return null;
    }
    return executeRun({
      db,
      scrapId,
      trigger: 'cron',
      fetcher,
      sleep,
      now,
      log,
      onFinished: onRunFinished,
    }).finally(() => coordinator.release(scrapId));
  }

  function sync(scrapId) {
    const scrap = loadScrap(db, scrapId);
    if (!scrap || !scrap.enabled || !scrap.cron_expression) {
      unregister(scrapId);
      return false;
    }
    unregister(scrapId);
    const opts = timezone ? { timezone } : {};
    const task = driver.schedule(scrap.cron_expression, () => trigger(scrapId), opts);
    tasks.set(scrapId, task);
    return true;
  }

  function start() {
    const rows = db
      .prepare('SELECT id FROM scraps WHERE enabled = 1 AND cron_expression IS NOT NULL ORDER BY id')
      .all();
    let registered = 0;
    for (const { id } of rows) {
      try {
        if (sync(id)) registered += 1;
      } catch (err) {
        log.error(`[scheduler] no se pudo registrar el scrap ${id}: ${err.message}`);
      }
    }
    log.info(`[scheduler] ${registered} scrap(s) programado(s)`);
    return registered;
  }

  function stop() {
    for (const id of [...tasks.keys()]) unregister(id);
  }

  return {
    start,
    stop,
    sync,
    remove: unregister,
    trigger,
    isScheduled: (scrapId) => tasks.has(scrapId),
    scheduledIds: () => [...tasks.keys()].sort((a, b) => a - b),
  };
}

module.exports = { createScheduler, nodeCronDriver };
