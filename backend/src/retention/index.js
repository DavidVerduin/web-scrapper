'use strict';

const cron = require('node-cron');

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Borrado de datos. Todas las operaciones dependen de las claves foráneas con
 * ON DELETE CASCADE: borrar items borra sus valores; borrar ejecuciones borra
 * sus items, valores y eventos de aviso.
 *
 * Regla de retención: se borran los items con captured_at ESTRICTAMENTE anterior
 * a now − retention_days. Un dato exactamente en el límite se conserva.
 * Sólo se purgan scraps habilitados: deshabilitar un scrap no borra nada.
 */
function createRetention({ db, now = () => new Date(), log = console }) {
  const deleteItems = db.prepare('DELETE FROM scraped_items WHERE scrap_id = ?');
  const deleteRuns = db.prepare('DELETE FROM scrap_runs WHERE scrap_id = ?');

  function purgeScrap(scrapId, { deleteRunHistory = false } = {}) {
    return db.transaction(() => {
      const items = deleteItems.run(scrapId).changes;
      const runs = deleteRunHistory ? deleteRuns.run(scrapId).changes : 0;
      return { deletedItems: items, deletedRuns: runs };
    })();
  }

  function purgeAll(userId, opts = {}) {
    const ids = db.prepare('SELECT id FROM scraps WHERE user_id = ?').all(userId).map((r) => r.id);
    const total = { deletedItems: 0, deletedRuns: 0 };
    for (const id of ids) {
      const r = purgeScrap(id, opts);
      total.deletedItems += r.deletedItems;
      total.deletedRuns += r.deletedRuns;
    }
    return total;
  }

  /** Job diario: purga por antigüedad de todos los scraps habilitados. */
  function runRetentionOnce() {
    const t = now().getTime();
    const scraps = db.prepare('SELECT id, retention_days FROM scraps WHERE enabled = 1').all();
    const del = db.prepare('DELETE FROM scraped_items WHERE scrap_id = ? AND captured_at < ?');
    let deleted = 0;
    for (const s of scraps) {
      const cutoff = new Date(t - s.retention_days * DAY_MS).toISOString();
      deleted += del.run(s.id, cutoff).changes;
    }
    if (deleted > 0) log.info(`[retention] ${deleted} item(s) antiguos purgados`);
    return { scrapsChecked: scraps.length, deletedItems: deleted };
  }

  return { purgeScrap, purgeAll, runRetentionOnce };
}

/** Programa el job de retención con node-cron. Devuelve { stop }. */
function startRetentionJob({ retention, expr, log = console, driver = cron }) {
  const task = driver.schedule(expr, () => {
    try {
      retention.runRetentionOnce();
    } catch (err) {
      log.error(`[retention] fallo en el job: ${err.message}`);
    }
  });
  return {
    stop() {
      task.stop();
      if (typeof task.destroy === 'function') task.destroy();
    },
  };
}

module.exports = { createRetention, startRetentionJob, DAY_MS };
