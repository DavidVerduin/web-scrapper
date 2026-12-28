'use strict';

const express = require('express');
const { loadScrap } = require('../scraps/repo');
const { fieldPrices } = require('../scraps/data');
const { triggerPrice } = require('./evaluate');
const { TelegramError } = require('../telegram/client');

const DIRECTIONS = ['below', 'above'];
const KINDS = ['fixed', 'percent', 'minimum'];
const CHAT_ID_RE = /^(-?\d{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/;

const parseId = (raw) => (/^\d+$/.test(raw) ? Number(raw) : null);

function validateAlert(body, { requireScrap }) {
  const errors = [];
  const fail = (field, message) => errors.push({ field, message });
  const b = body || {};
  if (requireScrap && !Number.isInteger(b.scrap_id)) fail('scrap_id', 'obligatorio (entero)');
  const kind = b.kind === undefined ? 'fixed' : b.kind;
  if (!KINDS.includes(kind)) fail('kind', 'debe ser fixed, percent o minimum');
  // percent y minimum sólo vigilan bajadas; minimum no necesita umbral.
  const direction = kind === 'fixed' ? b.direction : 'below';
  const threshold = kind === 'minimum' ? 0 : b.threshold;
  if (!DIRECTIONS.includes(direction)) fail('direction', 'debe ser below o above');
  if (typeof threshold !== 'number' || !Number.isFinite(threshold)) fail('threshold', 'debe ser un número');
  else if (kind === 'percent' && (threshold <= 0 || threshold >= 100)) fail('threshold', 'debe ser un porcentaje entre 0 y 100');
  const cooldown = b.cooldown_hours === undefined ? 24 : b.cooldown_hours;
  if (!Number.isInteger(cooldown) || cooldown < 0 || cooldown > 8760) fail('cooldown_hours', 'entero entre 0 y 8760');
  const enabled = b.enabled === undefined ? true : b.enabled;
  if (typeof enabled !== 'boolean') fail('enabled', 'debe ser booleano');
  if (b.field_id !== undefined && b.field_id !== null && !Number.isInteger(b.field_id)) fail('field_id', 'entero');
  return errors.length
    ? { ok: false, errors }
    : { ok: true, data: { kind, direction, threshold, cooldown_hours: cooldown, enabled, field_id: b.field_id ?? null } };
}

/**
 * Avisos por precio. Montado bajo /api/alerts.
 *   GET    /?scrap_id=   lista de reglas
 *   POST   /             crea (field_id por defecto: el precio de interés del scrap)
 *   PUT    /:id          edita y empieza a comparar desde el precio actual
 *   DELETE /:id          borra
 *   GET    /:id/events   avisos disparados
 */
function createAlertsRouter({ db, log = console }) {
  const router = express.Router();

  function ownAlert(req, res) {
    const id = parseId(req.params.id);
    const row = id === null
      ? null
      : db.prepare(
        `SELECT a.*, s.user_id FROM price_alerts a JOIN scraps s ON s.id = a.scrap_id WHERE a.id = ?`,
      ).get(id);
    if (!row || row.user_id !== req.user.id) {
      res.status(404).json({ error: 'aviso no encontrado' });
      return null;
    }
    return row;
  }

  /** Precio con el que empieza a comparar una regla: el actual, o el mínimo guardado. */
  function startReference(kind, scrapId, fieldId) {
    if (kind === 'fixed') return null;
    const { last, min } = fieldPrices(db, scrapId, fieldId);
    return kind === 'percent' ? last : min;
  }

  const present = (r) => ({
    id: r.id,
    scrap_id: r.scrap_id,
    field_id: r.field_id,
    kind: r.kind,
    trigger_price: triggerPrice(r, r.kind === 'minimum' ? fieldPrices(db, r.scrap_id, r.field_id).min : null),
    direction: r.direction,
    threshold: r.threshold,
    cooldown_hours: r.cooldown_hours,
    enabled: !!r.enabled,
    last_triggered_at: r.last_triggered_at,
  });

  router.get('/', (req, res) => {
    const scrapId = req.query.scrap_id === undefined ? null : parseId(String(req.query.scrap_id));
    const rows = db
      .prepare(
        `SELECT a.* FROM price_alerts a JOIN scraps s ON s.id = a.scrap_id
          WHERE s.user_id = ? AND (? IS NULL OR a.scrap_id = ?) ORDER BY a.id`,
      )
      .all(req.user.id, scrapId, scrapId);
    res.json({ alerts: rows.map(present) });
  });

  router.post('/', (req, res) => {
    const v = validateAlert(req.body, { requireScrap: true });
    if (!v.ok) return res.status(400).json({ error: 'datos no válidos', errors: v.errors });
    const scrap = loadScrap(db, req.body.scrap_id);
    if (!scrap || scrap.user_id !== req.user.id) return res.status(404).json({ error: 'scrap no encontrado' });

    let fieldId = v.data.field_id;
    if (fieldId === null) {
      const f = scrap.fields.find((x) => x.is_price_of_interest);
      if (!f) {
        return res.status(400).json({ error: 'datos no válidos', errors: [{ field: 'field_id', message: 'el scrap no tiene precio de interés' }] });
      }
      fieldId = f.id;
    } else if (!scrap.fields.some((f) => f.id === fieldId)) {
      return res.status(400).json({ error: 'datos no válidos', errors: [{ field: 'field_id', message: 'no pertenece al scrap' }] });
    }

    const info = db
      .prepare(
        `INSERT INTO price_alerts (scrap_id, field_id, kind, reference, direction, threshold, enabled, cooldown_hours, armed)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .run(scrap.id, fieldId, v.data.kind, startReference(v.data.kind, scrap.id, fieldId), v.data.direction, v.data.threshold, v.data.enabled ? 1 : 0, v.data.cooldown_hours);
    const row = db.prepare('SELECT * FROM price_alerts WHERE id = ?').get(info.lastInsertRowid);
    return res.status(201).json({ alert: present(row) });
  });

  router.put('/:id', (req, res) => {
    const existing = ownAlert(req, res);
    if (!existing) return undefined;
    const v = validateAlert({ kind: existing.kind, ...req.body, scrap_id: existing.scrap_id }, { requireScrap: false });
    if (!v.ok) return res.status(400).json({ error: 'datos no válidos', errors: v.errors });
    db.prepare(
      `UPDATE price_alerts SET kind = ?, reference = ?, direction = ?, threshold = ?, cooldown_hours = ?, enabled = ?, armed = 1
       WHERE id = ?`,
    ).run(v.data.kind, startReference(v.data.kind, existing.scrap_id, existing.field_id), v.data.direction, v.data.threshold, v.data.cooldown_hours, v.data.enabled ? 1 : 0, existing.id);
    const row = db.prepare('SELECT * FROM price_alerts WHERE id = ?').get(existing.id);
    return res.json({ alert: present(row) });
  });

  router.delete('/:id', (req, res) => {
    const existing = ownAlert(req, res);
    if (!existing) return undefined;
    db.prepare('DELETE FROM price_alerts WHERE id = ?').run(existing.id);
    return res.status(204).end();
  });

  router.get('/:id/events', (req, res) => {
    const existing = ownAlert(req, res);
    if (!existing) return undefined;
    const events = db
      .prepare(
        `SELECT id, run_id, observed_value, notified, notify_error, triggered_at
           FROM alert_events WHERE alert_id = ? ORDER BY id DESC LIMIT 200`,
      )
      .all(existing.id)
      .map((e) => ({ ...e, notified: !!e.notified }));
    return res.json({ events });
  });

  return router;
}

/**
 * Configuración de Telegram. El token NUNCA sale por la API: sólo se indica si
 * está configurado. Montado bajo /api/telegram.
 *   GET  /        estado
 *   PUT  /        chat_id y activación
 *   POST /test    envía un mensaje de prueba
 */
function createTelegramRouter({ db, telegram, tokenConfigured }) {
  const router = express.Router();

  const current = (userId) =>
    db.prepare('SELECT chat_id, enabled FROM telegram_settings WHERE user_id = ?').get(userId) || { chat_id: null, enabled: 0 };

  router.get('/', (req, res) => {
    const s = current(req.user.id);
    res.json({ chat_id: s.chat_id, enabled: !!s.enabled, token_configured: Boolean(tokenConfigured) });
  });

  router.put('/', (req, res) => {
    const b = req.body || {};
    const errors = [];
    if (typeof b.chat_id !== 'string' || !CHAT_ID_RE.test(b.chat_id.trim())) {
      errors.push({ field: 'chat_id', message: 'número de chat o @usuario válido' });
    }
    if (typeof b.enabled !== 'boolean') errors.push({ field: 'enabled', message: 'debe ser booleano' });
    if (errors.length) return res.status(400).json({ error: 'datos no válidos', errors });
    db.prepare(
      `INSERT INTO telegram_settings (user_id, chat_id, enabled, updated_at)
       VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       ON CONFLICT(user_id) DO UPDATE SET chat_id = excluded.chat_id, enabled = excluded.enabled,
         updated_at = excluded.updated_at`,
    ).run(req.user.id, b.chat_id.trim(), b.enabled ? 1 : 0);
    return res.json({ chat_id: b.chat_id.trim(), enabled: b.enabled, token_configured: Boolean(tokenConfigured) });
  });

  router.post('/test', async (req, res) => {
    const s = current(req.user.id);
    if (!telegram) return res.status(409).json({ error: 'no hay token de Telegram configurado (TELEGRAM_BOT_TOKEN)' });
    if (!s.chat_id) return res.status(409).json({ error: 'configure primero el chat_id' });
    try {
      await telegram.sendMessage(s.chat_id, 'Web Scrapper Manager: mensaje de prueba.');
      return res.json({ ok: true });
    } catch (err) {
      const status = err instanceof TelegramError ? 502 : 500;
      return res.status(status).json({ error: err.message });
    }
  });

  return router;
}

module.exports = { createAlertsRouter, createTelegramRouter, validateAlert };
