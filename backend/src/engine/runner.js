'use strict';

const { promisify } = require('node:util');
const gzip = promisify(require('node:zlib').gzip);
const { crawlScrap, NoResultsError } = require('./crawl');
const { loadScrap } = require('../scraps/repo');

const NO_RESULTS_RETRY_MS = 60_000;
const FAILED_PAGES_KEPT = 3;
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Impide dos ejecuciones simultáneas del mismo scrap. Lo usan la API manual
 * y el programador (fase 3).
 */
function createRunCoordinator() {
  const active = new Set();
  return {
    isRunning: (scrapId) => active.has(scrapId),
    acquire(scrapId) {
      if (active.has(scrapId)) return false;
      active.add(scrapId);
      return true;
    },
    release: (scrapId) => active.delete(scrapId),
    activeCount: () => active.size,
  };
}

function insertRun(db, scrapId, trigger, status, startedAt, errorMessage = null) {
  const info = db
    .prepare(
      `INSERT INTO scrap_runs (scrap_id, status, trigger, started_at, finished_at, items_count, error_message)
       VALUES (?, ?, ?, ?, ?, 0, ?)`,
    )
    .run(scrapId, status, trigger, startedAt, status === 'running' ? null : startedAt, errorMessage);
  return info.lastInsertRowid;
}

function saveItems(db, runId, scrap, items) {
  const insItem = db.prepare(
    'INSERT INTO scraped_items (run_id, scrap_id, item_key, source_url, captured_at) VALUES (?, ?, ?, ?, ?)',
  );
  const insValue = db.prepare(
    'INSERT INTO item_values (item_id, field_id, raw_text, numeric_value) VALUES (?, ?, ?, ?)',
  );
  db.transaction(() => {
    for (const item of items) {
      const itemId = insItem.run(runId, scrap.id, item.itemKey, item.sourceUrl, item.capturedAt.toISOString())
        .lastInsertRowid;
      item.values.forEach((v, idx) => {
        insValue.run(itemId, scrap.fields[idx].id, v.raw, v.numeric);
      });
    }
  })();
}

/** Guarda la página en la que no apareció nada, para poder ver qué respondió el sitio (#9). */
async function saveFailedPage(db, runId, scrapId, html) {
  const compressed = await gzip(html);
  db.transaction(() => {
    db.prepare('INSERT INTO failed_pages (run_id, scrap_id, html_gz) VALUES (?, ?, ?)').run(runId, scrapId, compressed);
    db.prepare(
      `DELETE FROM failed_pages WHERE scrap_id = ? AND run_id NOT IN
         (SELECT run_id FROM failed_pages WHERE scrap_id = ? ORDER BY run_id DESC LIMIT ?)`,
    ).run(scrapId, scrapId, FAILED_PAGES_KEPT);
  })();
}

/**
 * Ejecuta un scrap y guarda su resultado. Nunca lanza: cualquier fallo de red,
 * selector o persistencia deja la ejecución en `error` con su mensaje.
 *
 * `runId` opcional: si la ruta ya creó la fila `running` (para devolver su id
 * antes de terminar). Devuelve { runId, status, itemsCount, errorMessage }.
 * Quien la invoca debe haber adquirido el coordinador para ese scrap.
 *
 * Si no aparece ningún resultado se repite la lectura UNA vez al cabo de un
 * minuto: hay sitios que a veces responden 200 sin el contenido (#5).
 */
async function executeRun({ db, scrapId, trigger, runId: givenRunId = null, fetcher, sleep = defaultSleep, now = () => new Date(), log = console, onFinished = null }) {
  const runId = givenRunId ?? insertRun(db, scrapId, trigger, 'running', now().toISOString());
  let result;
  try {
    const scrap = loadScrap(db, scrapId);
    if (!scrap) throw new Error('el scrap ya no existe');
    const crawl = () => crawlScrap(scrap, { fetcher, sleep, now });
    const crawled = await crawl().catch(async (err) => {
      if (!(err instanceof NoResultsError)) throw err;
      log.warn(`[engine] ejecución ${runId} del scrap ${scrapId}: ${err.message}; se reintenta en ${NO_RESULTS_RETRY_MS / 1000} s`);
      await sleep(NO_RESULTS_RETRY_MS);
      return crawl();
    });
    saveItems(db, runId, scrap, crawled.items);
    for (const w of crawled.warnings) log.warn(`[engine] scrap ${scrapId}: ${w}`);
    db.prepare(
      "UPDATE scrap_runs SET status = 'ok', finished_at = ?, items_count = ? WHERE id = ?",
    ).run(now().toISOString(), crawled.items.length, runId);
    result = { runId, status: 'ok', itemsCount: crawled.items.length, errorMessage: null, warnings: crawled.warnings };
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    if (err instanceof NoResultsError) {
      await saveFailedPage(db, runId, scrapId, err.html)
        .catch((e) => log.warn(`[engine] no se pudo guardar la página de la ejecución ${runId}: ${e.message}`));
    }
    db.prepare(
      "UPDATE scrap_runs SET status = 'error', finished_at = ?, error_message = ? WHERE id = ?",
    ).run(now().toISOString(), message, runId);
    log.warn(`[engine] ejecución ${runId} del scrap ${scrapId} en error: ${message}`);
    result = { runId, status: 'error', itemsCount: 0, errorMessage: message };
  }

  if (onFinished) {
    try {
      await onFinished({ runId, scrapId, status: result.status });
    } catch (err) {
      log.error(`[engine] tras la ejecución ${runId} falló un postproceso: ${err.message}`);
    }
  }
  return result;
}

/** Registra un disparo omitido porque el scrap ya tiene una ejecución en curso. */
function recordSkipped(db, scrapId, now = () => new Date()) {
  const ts = now().toISOString();
  return insertRun(db, scrapId, 'cron', 'skipped', ts, 'omitido: ejecución anterior aún en curso');
}

/**
 * Cierra como error las ejecuciones que un reinicio dejó a medias. Sólo se
 * llama al arrancar, cuando no puede haber ninguna en marcha.
 */
function closeInterruptedRuns(db, now = () => new Date()) {
  return db
    .prepare(
      `UPDATE scrap_runs SET status = 'error', finished_at = ?, error_message = 'interrumpida: el servicio se reinició durante la ejecución'
        WHERE status = 'running' RETURNING id AS runId, scrap_id AS scrapId, status`,
    )
    .all(now().toISOString());
}

module.exports = { createRunCoordinator, executeRun, recordSkipped, insertRun, closeInterruptedRuns };
