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

/** Lecturas y avisos de cada campo: lo que se borraría al quitarlo. */
function withUsage(db, scrap) {
  const usage = db.prepare(
    `SELECT (SELECT COUNT(*) FROM item_values WHERE field_id = @id AND raw_text IS NOT NULL) AS readings,
            (SELECT COUNT(*) FROM price_alerts WHERE field_id = @id) AS alerts`,
  );
  return { ...scrap, fields: scrap.fields.map((f) => ({ ...f, ...usage.get({ id: f.id }) })) };
}

function insertSteps(db, scrapId, steps) {
  const ins = db.prepare(
    'INSERT INTO scrap_steps (scrap_id, position, action, selector, max_pages) VALUES (?, ?, ?, ?, ?)',
  );
  steps.forEach((s, i) => ins.run(scrapId, i, s.action, s.selector, s.max_pages));
}

/**
 * Sincroniza los campos: los que siguen existiendo conservan su id (y con él,
 * sus valores históricos y sus avisos), los nuevos se insertan y los quitados se
 * borran. Cada campo se reconoce por su id, así que puede cambiar de nombre; si
 * no lo trae, o no es de este scrap, por su nombre.
 */
function syncFields(db, scrapId, fields) {
  const left = new Map(
    db.prepare('SELECT id, name FROM scrap_fields WHERE scrap_id = ?').all(scrapId).map((r) => [r.id, r.name]),
  );
  const ids = fields.map((f) => (left.delete(f.id) ? f.id : null));
  const byName = new Map([...left].map(([id, name]) => [name, id]));
  fields.forEach((f, i) => {
    if (ids[i] !== null || !byName.has(f.name)) return;
    ids[i] = byName.get(f.name);
    left.delete(ids[i]);
  });

  const del = db.prepare('DELETE FROM scrap_fields WHERE id = ?');
  for (const id of left.keys()) del.run(id);
  // El nombre es único por scrap: se liberan todos antes, por si dos campos se lo intercambian.
  db.prepare('UPDATE scrap_fields SET name = char(0) || id WHERE scrap_id = ?').run(scrapId);

  const upd = db.prepare(
    `UPDATE scrap_fields SET name = ?, selector = ?, attribute = ?, value_type = ?, is_item_key = ?, is_price_of_interest = ?
     WHERE id = ?`,
  );
  const ins = db.prepare(
    `INSERT INTO scrap_fields (name, selector, attribute, value_type, is_item_key, is_price_of_interest, scrap_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  fields.forEach((f, i) => {
    const values = [f.name, f.selector, f.attribute, f.value_type, f.is_item_key ? 1 : 0, f.is_price_of_interest ? 1 : 0];
    if (ids[i] !== null) upd.run(...values, ids[i]);
    else ins.run(...values, scrapId);
  });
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

module.exports = { loadScrap, withUsage, createScrap, updateScrap, listScraps };
