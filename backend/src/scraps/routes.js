'use strict';

const express = require('express');
const { validateScrap } = require('./validate');
const { loadScrap, createScrap, updateScrap, listScraps } = require('./repo');
const { crawlScrap, ScrapeError } = require('../engine/crawl');
const { executeRun, insertRun } = require('../engine/runner');
const { buildSummary, buildSeries, buildRawRows } = require('./data');

const PROBE_MAX_PAGES = 20;
const PROBE_SAMPLE = 20;

const parseId = (raw) => (/^\d+$/.test(raw) ? Number(raw) : null);

/**
 * API de scraps. Montada bajo /api/scraps, detrás de requireAuth.
 *   GET    /                 lista
 *   POST   /                 crea
 *   POST   /test             prueba una definición sin guardarla
 *   GET    /:id              detalle con pasos y campos
 *   PUT    /:id              reemplaza la definición
 *   POST   /:id/run          ejecución manual (202; 409 si ya hay una en curso)
 *   GET    /:id/runs         historial de ejecuciones
 *   GET    /:id/runs/:runId/page  página leída por una ejecución sin resultados (texto adjunto)
 *   GET    /:id/summary      mínimo, máximo, último y precio de interés
 *   GET    /:id/series       evolución del precio por ejecución (gráfico)
 *   GET    /:id/rows         tabla en bruto de todas las ejecuciones
 *   DELETE /:id              borra el scrap y todo lo relacionado (cascada)
 *   POST   /:id/purge        borra los datos de un scrap (requiere confirm: true)
 *   POST   /purge-all        borra los datos de todos los scraps (requiere confirm: true)
 *
 * hooks.onChanged(scrapId) se invoca tras crear o editar (lo usa el programador).
 */
function createScrapsRouter({ db, scrapeFetcher, coordinator, sleep, now = () => new Date(), log = console, hooks = {}, retention }) {
  const router = express.Router();
  const nowIso = () => now().toISOString();

  const invalid = (res, errors) => res.status(400).json({ error: 'datos no válidos', errors });

  function ownScrap(req, res) {
    const id = parseId(req.params.id);
    const scrap = id === null ? null : loadScrap(db, id);
    if (!scrap || scrap.user_id !== req.user.id) {
      res.status(404).json({ error: 'scrap no encontrado' });
      return null;
    }
    return scrap;
  }

  // Lista con el resumen de precio de cada scrap (para la vista móvil de tarjetas).
  router.get('/', (req, res) => {
    const scraps = listScraps(db, req.user.id).map((item) => {
      const full = loadScrap(db, item.id);
      const sum = buildSummary(db, full);
      return { ...item, price: { min: sum.min, last: sum.last, currency: sum.currency, separator: sum.separator } };
    });
    res.json({ scraps });
  });

  router.post('/', (req, res) => {
    const v = validateScrap(req.body);
    if (!v.ok) return invalid(res, v.errors);
    const id = createScrap(db, req.user.id, v.data, nowIso());
    if (hooks.onChanged) hooks.onChanged(Number(id));
    return res.status(201).json({ scrap: loadScrap(db, id) });
  });

  // Prueba: ejecuta la definición tal cual, sin guardar nada.
  router.post('/test', async (req, res) => {
    const v = validateScrap({ name: 'prueba', ...(req.body || {}) });
    if (!v.ok) return invalid(res, v.errors);
    try {
      const out = await crawlScrap(v.data, {
        fetcher: scrapeFetcher,
        sleep,
        now,
        maxPagesTotal: PROBE_MAX_PAGES,
      });
      const sample = out.items.slice(0, PROBE_SAMPLE).map((item) => ({
        itemKey: item.itemKey,
        sourceUrl: item.sourceUrl,
        values: Object.fromEntries(
          v.data.fields.map((f, i) => [f.name, item.values[i]]),
        ),
      }));
      return res.json({ itemsCount: out.items.length, pagesFetched: out.pagesFetched, sample });
    } catch (err) {
      const message = err instanceof ScrapeError ? err.message : `error al leer la web: ${err.message}`;
      return res.status(422).json({ error: message });
    }
  });

  router.get('/:id', (req, res) => {
    const scrap = ownScrap(req, res);
    if (scrap) res.json({ scrap });
  });

  router.put('/:id', (req, res) => {
    const scrap = ownScrap(req, res);
    if (!scrap) return undefined;
    const v = validateScrap(req.body);
    if (!v.ok) return invalid(res, v.errors);
    updateScrap(db, scrap.id, v.data, nowIso());
    if (hooks.onChanged) hooks.onChanged(scrap.id);
    return res.json({ scrap: loadScrap(db, scrap.id) });
  });

  router.post('/:id/run', (req, res) => {
    const scrap = ownScrap(req, res);
    if (!scrap) return undefined;
    if (!coordinator.acquire(scrap.id)) {
      return res.status(409).json({ error: 'ya hay una ejecución en curso para este scrap' });
    }
    let runId;
    try {
      runId = insertRun(db, scrap.id, 'manual', 'running', nowIso());
    } catch (err) {
      coordinator.release(scrap.id);
      throw err;
    }
    executeRun({ db, scrapId: scrap.id, trigger: 'manual', runId, fetcher: scrapeFetcher, sleep, now, log, onFinished: hooks.onRunFinished || null })
      .catch((err) => log.error(`[engine] fallo inesperado en ejecución ${runId}: ${err.message}`))
      .finally(() => coordinator.release(scrap.id));
    return res.status(202).json({ runId, status: 'running' });
  });

  router.get('/:id/runs', (req, res) => {
    const scrap = ownScrap(req, res);
    if (!scrap) return undefined;
    const runs = db
      .prepare(
        `SELECT id, status, trigger, started_at, finished_at, items_count, error_message,
                EXISTS (SELECT 1 FROM failed_pages p WHERE p.run_id = scrap_runs.id) AS has_page
           FROM scrap_runs WHERE scrap_id = ? ORDER BY id DESC LIMIT 100`,
      )
      .all(scrap.id)
      .map((r) => ({ ...r, has_page: !!r.has_page }));
    return res.json({ runs });
  });

  // Es contenido de otra web: siempre texto adjunto. Como HTML se ejecutaría con la sesión del usuario.
  router.get('/:id/runs/:runId/page', (req, res) => {
    const scrap = ownScrap(req, res);
    if (!scrap) return undefined;
    const page = db
      .prepare('SELECT html_gz FROM failed_pages WHERE run_id = ? AND scrap_id = ?')
      .get(parseId(req.params.runId), scrap.id);
    if (!page) return res.status(404).json({ error: 'esta ejecución no tiene página guardada' });
    res.set({
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="scrap-${scrap.id}-ejecucion-${parseId(req.params.runId)}.txt"`,
      'Content-Encoding': 'gzip',
      'Cache-Control': 'no-store',
    });
    return res.end(page.html_gz);
  });

  router.delete('/:id', (req, res) => {
    const scrap = ownScrap(req, res);
    if (!scrap) return undefined;
    if (coordinator.isRunning(scrap.id)) {
      return res.status(409).json({ error: 'no se puede borrar mientras se ejecuta' });
    }
    db.prepare('DELETE FROM scraps WHERE id = ?').run(scrap.id);
    if (hooks.onChanged) hooks.onChanged(scrap.id);
    return res.status(204).end();
  });

  const purgeBody = (req, res) => {
    const b = req.body || {};
    if (b.confirm !== true) {
      res.status(400).json({ error: 'confirmación requerida: envíe {"confirm": true}' });
      return null;
    }
    return { deleteRunHistory: b.deleteRuns === true };
  };

  router.post('/:id/purge', (req, res) => {
    const scrap = ownScrap(req, res);
    if (!scrap) return undefined;
    const opts = purgeBody(req, res);
    if (!opts) return undefined;
    if (opts.deleteRunHistory && coordinator.isRunning(scrap.id)) {
      return res.status(409).json({ error: 'no se puede borrar el historial mientras se ejecuta' });
    }
    return res.json(retention.purgeScrap(scrap.id, opts));
  });

  router.post('/purge-all', (req, res) => {
    const opts = purgeBody(req, res);
    if (!opts) return undefined;
    const anyRunning = db.prepare('SELECT id FROM scraps WHERE user_id = ?').all(req.user.id)
      .some((r) => coordinator.isRunning(r.id));
    if (anyRunning && opts.deleteRunHistory) {
      return res.status(409).json({ error: 'hay ejecuciones en curso; inténtelo al terminar' });
    }
    return res.json(retention.purgeAll(req.user.id, opts));
  });

  router.get('/:id/summary', (req, res) => {
    const scrap = ownScrap(req, res);
    if (!scrap) return undefined;
    return res.json({ summary: buildSummary(db, scrap) });
  });

  router.get('/:id/series', (req, res) => {
    const scrap = ownScrap(req, res);
    if (!scrap) return undefined;
    return res.json({ series: buildSeries(db, scrap) });
  });

  router.get('/:id/rows', (req, res) => {
    const scrap = ownScrap(req, res);
    if (!scrap) return undefined;
    const limit = Math.min(Number(req.query.limit) || 500, 2000);
    return res.json({
      fields: scrap.fields.map((f) => ({ id: f.id, name: f.name, value_type: f.value_type })),
      rows: buildRawRows(db, scrap, limit),
    });
  });

  return router;
}

module.exports = { createScrapsRouter };
