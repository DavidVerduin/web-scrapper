'use strict';

/**
 * Lectura de resultados para la interfaz (fase 5).
 *
 * Campo de precio del resumen: el marcado como precio de interés; si no hay
 * ninguno, el primer campo de tipo price.
 *
 *   ultimo  = precio más bajo de la última ejecución correcta
 *   minimo  = precio más bajo de todo el histórico conservado
 *   maximo  = precio más alto de todo el histórico conservado
 */
function pickPriceField(scrap) {
  return scrap.fields.find((f) => f.is_price_of_interest)
    || scrap.fields.find((f) => f.value_type === 'price')
    || null;
}

function buildSummary(db, scrap) {
  const field = pickPriceField(scrap);
  const base = {
    field: field ? { id: field.id, name: field.name } : null,
    currency: scrap.currency,
    separator: scrap.price_decimal_separator,
  };
  if (!field) return { ...base, runsCount: 0, observations: 0, last: null, min: null, max: null, lastRunAt: null };

  const runsCount = db
    .prepare("SELECT COUNT(*) AS n FROM scrap_runs WHERE scrap_id = ? AND status = 'ok'")
    .get(scrap.id).n;
  const hist = db
    .prepare(
      `SELECT MIN(v.numeric_value) AS min, MAX(v.numeric_value) AS max, COUNT(v.numeric_value) AS n
         FROM item_values v JOIN scraped_items i ON i.id = v.item_id
        WHERE i.scrap_id = ? AND v.field_id = ?`,
    )
    .get(scrap.id, field.id);
  const lastRun = db
    .prepare("SELECT id, started_at FROM scrap_runs WHERE scrap_id = ? AND status = 'ok' ORDER BY id DESC LIMIT 1")
    .get(scrap.id);
  let last = null;
  if (lastRun) {
    last = db
      .prepare(
        `SELECT MIN(v.numeric_value) AS last FROM item_values v JOIN scraped_items i ON i.id = v.item_id
          WHERE i.run_id = ? AND v.field_id = ?`,
      )
      .get(lastRun.id, field.id).last;
  }
  return {
    ...base,
    runsCount,
    observations: hist.n,
    last,
    min: hist.min ?? null,
    max: hist.max ?? null,
    lastRunAt: lastRun ? lastRun.started_at : null,
  };
}

/** Serie para el gráfico: una entrada por ejecución correcta con el precio más bajo. */
function buildSeries(db, scrap, limit = 500) {
  const field = pickPriceField(scrap);
  if (!field) return [];
  return db
    .prepare(
      `SELECT r.id AS runId, r.started_at AS startedAt, MIN(v.numeric_value) AS value, COUNT(v.id) AS points
         FROM scrap_runs r
         JOIN scraped_items i ON i.run_id = r.id
         JOIN item_values v ON v.item_id = i.id AND v.field_id = ?
        WHERE r.scrap_id = ? AND r.status = 'ok' AND v.numeric_value IS NOT NULL
        GROUP BY r.id
        ORDER BY r.id DESC
        LIMIT ?`,
    )
    .all(field.id, scrap.id, limit)
    .reverse();
}

/** Tabla en bruto: todos los items de todas las ejecuciones, más reciente primero. */
function buildRawRows(db, scrap, limit = 500) {
  const items = db
    .prepare(
      `SELECT i.id, i.run_id AS runId, i.item_key AS itemKey, i.source_url AS sourceUrl,
              i.captured_at AS capturedAt, r.started_at AS runStartedAt
         FROM scraped_items i JOIN scrap_runs r ON r.id = i.run_id
        WHERE i.scrap_id = ? ORDER BY i.id DESC LIMIT ?`,
    )
    .all(scrap.id, limit);
  const valuesStmt = db.prepare('SELECT field_id, raw_text, numeric_value FROM item_values WHERE item_id = ?');
  return items.map((it) => {
    const values = {};
    for (const v of valuesStmt.all(it.id)) {
      const f = scrap.fields.find((x) => x.id === v.field_id);
      if (f) values[f.name] = { raw: v.raw_text, numeric: v.numeric_value };
    }
    return { ...it, values };
  });
}

module.exports = { buildSummary, buildSeries, buildRawRows, pickPriceField };
