'use strict';

/** Acceso a datos de scraps. Las escrituras de definición van en transacción. */

function loadScrap(db, id) {
  const row = db.prepare('SELECT * FROM scraps WHERE id = ?').get(id);
  if (!row) return null;
  row.steps = db
    .prepare('SELECT action, selector, max_pages FROM scrap_steps WHERE scrap_id = ? ORDER BY position')
    .all(id);
  row.fields = db
    .prepare(
      `SELECT id, name, selector, attribute, value_type, is_item_key, is_price_of_interest
         FROM scrap_fields WHERE scrap_id = ? ORDER BY id`,
    )
    .all(id)
    .map((f) => ({ ...f, is_item_key: !!f.is_item_key, is_price_of_interest: !!f.is_price_of_interest }));
  row.enabled = !!row.enabled;
  return row;
}

function insertSteps(db, scrapId, steps) {
  const ins = db.prepare(
    'INSERT INTO scrap_steps (scrap_id, position, action, selector, max_pages) VALUES (?, ?, ?, ?, ?)',
  );
  steps.forEach((s, i) => ins.run(scrapId, i, s.action, s.selector, s.max_pages));
}

/**
 * Sincroniza los campos por nombre: los que siguen existiendo conservan su id
 * (y con él, sus valores históricos y sus avisos); los nuevos se insertan y los
 * quitados se borran.
 */
function syncFields(db, scrapId, fields) {
  const existing = new Map(
    db.prepare('SELECT id, name FROM scrap_fields WHERE scrap_id = ?').all(scrapId).map((r) => [r.name, r.id]),
  );
  const wanted = new Set(fields.map((f) => f.name));
  for (const [name, id] of existing) {
    if (!wanted.has(name)) db.prepare('DELETE FROM scrap_fields WHERE id = ?').run(id);
  }
  const upd = db.prepare(
    `UPDATE scrap_fields SET selector = ?, attribute = ?, value_type = ?, is_item_key = ?, is_price_of_interest = ?
     WHERE id = ?`,
  );
  const ins = db.prepare(
    `INSERT INTO scrap_fields (scrap_id, name, selector, attribute, value_type, is_item_key, is_price_of_interest)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const f of fields) {
    const flags = [f.is_item_key ? 1 : 0, f.is_price_of_interest ? 1 : 0];
    if (existing.has(f.name)) {
      upd.run(f.selector, f.attribute, f.value_type, ...flags, existing.get(f.name));
    } else {
      ins.run(scrapId, f.name, f.selector, f.attribute, f.value_type, ...flags);
    }
  }
}

function createScrap(db, userId, data, nowIso) {
  return db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO scraps (user_id, name, start_url, cron_expression, enabled, retention_days,
                             request_delay_ms, price_decimal_separator, currency, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userId, data.name, data.start_url, data.cron_expression, data.enabled ? 1 : 0,
        data.retention_days, data.request_delay_ms, data.price_decimal_separator, data.currency,
        nowIso, nowIso,
      );
    const id = Number(info.lastInsertRowid);
    insertSteps(db, id, data.steps);
    syncFields(db, id, data.fields);
    return id;
  })();
}

/** Reemplaza la definición (pasos y campos). Devuelve false si el scrap no existe. */
function updateScrap(db, id, data, nowIso) {
  return db.transaction(() => {
    const info = db
      .prepare(
        `UPDATE scraps SET name = ?, start_url = ?, cron_expression = ?, enabled = ?, retention_days = ?,
                           request_delay_ms = ?, price_decimal_separator = ?, currency = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        data.name, data.start_url, data.cron_expression, data.enabled ? 1 : 0, data.retention_days,
        data.request_delay_ms, data.price_decimal_separator, data.currency, nowIso, id,
      );
    if (info.changes === 0) return false;
    db.prepare('DELETE FROM scrap_steps WHERE scrap_id = ?').run(id);
    insertSteps(db, id, data.steps);
    syncFields(db, id, data.fields);
    return true;
  })();
}

function listScraps(db, userId) {
  return db
    .prepare(
      `SELECT s.id, s.name, s.start_url, s.cron_expression, s.enabled,
              (SELECT r.status FROM scrap_runs r WHERE r.scrap_id = s.id ORDER BY r.id DESC LIMIT 1) AS last_status,
              (SELECT r.started_at FROM scrap_runs r WHERE r.scrap_id = s.id ORDER BY r.id DESC LIMIT 1) AS last_started_at
         FROM scraps s WHERE s.user_id = ? ORDER BY s.name, s.id`,
    )
    .all(userId)
    .map((r) => ({ ...r, enabled: !!r.enabled }));
}

module.exports = { loadScrap, createScrap, updateScrap, listScraps };
