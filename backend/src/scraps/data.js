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

/** Última ejecución correcta del scrap. */
function lastOkRun(db, scrapId) {
  return db
    .prepare("SELECT id, started_at FROM scrap_runs WHERE scrap_id = ? AND status = 'ok' ORDER BY id DESC LIMIT 1")
    .get(scrapId);
}

/** Último, mínimo y máximo de un campo. */
function priceStats(db, scrapId, fieldId, lastRun) {
  const hist = db
    .prepare(
      `SELECT MIN(v.numeric_value) AS min, MAX(v.numeric_value) AS max, COUNT(v.numeric_value) AS n
         FROM item_values v JOIN scraped_items i ON i.id = v.item_id
        WHERE i.scrap_id = ? AND v.field_id = ?`,
    )
    .get(scrapId, fieldId);
  const last = lastRun
    ? db
      .prepare(
        `SELECT MIN(v.numeric_value) AS last FROM item_values v JOIN scraped_items i ON i.id = v.item_id
          WHERE i.run_id = ? AND v.field_id = ?`,
      )
      .get(lastRun.id, fieldId).last
    : null;
  return { last, min: hist.min, max: hist.max, observations: hist.n };
}

/** Último y mínimo de un campo, para los avisos. */
function fieldPrices(db, scrapId, fieldId) {
  return priceStats(db, scrapId, fieldId, lastOkRun(db, scrapId));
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
  const lastRun = lastOkRun(db, scrap.id);
  return {
    ...base,
    runsCount,
    ...priceStats(db, scrap.id, field.id, lastRun),
    lastRunAt: lastRun ? lastRun.started_at : null,
  };
}

/** Puntos de un campo: el precio más bajo de cada ejecución correcta, en orden cronológico. */
function buildPoints(db, scrapId, fieldId, limit) {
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
    .all(fieldId, scrapId, limit)
    .reverse();
}

/**
 * Series para el gráfico: una por campo de precio, en el orden del scrap. El
 * máximo da para más de un año con dos ejecuciones al día.
 */
function buildSeries(db, scrap, limit = 1000) {
  const lastRun = lastOkRun(db, scrap.id);
  return scrap.fields
    .filter((f) => f.value_type === 'price')
    .map((f) => {
      const { last, min, max } = priceStats(db, scrap.id, f.id, lastRun);
      return { field: { id: f.id, name: f.name }, last, min, max, points: buildPoints(db, scrap.id, f.id, limit) };
    });
}

/** Precio de la tarjeta de la lista, con sus últimos valores para la línea de tendencia. */
function buildCardPrice(db, scrap) {
  const { field, min, last, currency, separator } = buildSummary(db, scrap);
  const trend = field ? buildPoints(db, scrap.id, field.id, 30).map((p) => p.value) : [];
  return { field: field ? field.name : null, min, last, currency, separator, trend };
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

module.exports = { fieldPrices, buildSummary, buildSeries, buildCardPrice, buildRawRows, pickPriceField };
