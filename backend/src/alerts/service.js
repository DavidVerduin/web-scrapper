'use strict';

const { evaluateRule } = require('./evaluate');
const { loadScrap } = require('../scraps/repo');

const MAX_REASON = 300;
const PENDING_MAX_MS = 24 * 60 * 60 * 1000;
const DIRECTION_TEXT = { below: 'por debajo de', above: 'por encima de' };

/** Por qué salta el aviso, para el mensaje. `reference` es el precio con el que se comparó. */
function reasonText(rule, observed, reference, currency) {
  if (rule.kind === 'percent') {
    return `baja un ${((1 - observed / reference) * 100).toFixed(1).replace('.', ',')} % desde ${reference}${currency}`;
  }
  if (rule.kind === 'minimum') return `mínimo histórico, baja desde ${reference}${currency}`;
  return `${DIRECTION_TEXT[rule.direction]} ${rule.threshold}${currency}`;
}

/**
 * Evalúa las reglas de aviso de un scrap al terminar una ejecución correcta.
 *
 * Si Telegram no está configurado (sin token, sin chat o desactivado), la regla
 * se evalúa igualmente y el evento queda registrado con `notify_error`; sólo se
 * omite el envío, con aviso en el log.
 *
 * Si el envío falla por algo temporal (VPN o Telegram caídos), el evento queda
 * `pending` y `retryPending` lo reenvía durante 24 horas.
 */
function createAlertService({ db, telegram = null, log = console, now = () => new Date(), notifyText = null }) {
  const settingsFor = () =>
    db.prepare(
      `SELECT t.chat_id, t.enabled FROM telegram_settings t
         JOIN scraps s ON s.user_id = t.user_id WHERE s.id = ? LIMIT 1`,
    );

  function observedValue(runId, fieldId, direction) {
    const agg = direction === 'below' ? 'MIN' : 'MAX';
    const row = db
      .prepare(
        `SELECT ${agg}(v.numeric_value) AS value FROM item_values v
           JOIN scraped_items i ON i.id = v.item_id
          WHERE i.run_id = ? AND v.field_id = ?`,
      )
      .get(runId, fieldId);
    return row ? row.value : null;
  }

  /** Precio más bajo guardado de un campo, sin contar la ejecución que se evalúa. */
  function lowestBefore(runId, fieldId) {
    return db
      .prepare(
        `SELECT MIN(v.numeric_value) AS value FROM item_values v
           JOIN scraped_items i ON i.id = v.item_id
          WHERE i.run_id <> ? AND v.field_id = ?`,
      )
      .get(runId, fieldId).value;
  }

  async function send(scrap, text) {
    const settings = settingsFor().get(scrap.id);
    if (!telegram) return { notified: 0, error: 'sin token de Telegram configurado' };
    if (!settings || !settings.enabled || !settings.chat_id) {
      return { notified: 0, error: 'Telegram no está activado o no hay chat_id' };
    }
    try {
      await telegram.sendMessage(settings.chat_id, text);
      return { notified: 1, error: null };
    } catch (err) {
      return { notified: 0, error: err.message, retry: err.retryable !== false };
    }
  }

  function notify(scrap, rule, field, observed, reference, detectedAt = null) {
    const currency = scrap.currency ? ` ${scrap.currency}` : '';
    const text = notifyText
      ? notifyText({ scrap, rule, field, observed })
      : `${scrap.name}: ${field.name} = ${observed}${currency} (${reasonText(rule, observed, reference, currency)})`;
    const late = detectedAt
      ? ` · detectado el ${new Date(detectedAt).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}`
      : '';
    return send(scrap, text + late);
  }

  const saveOutcome = (eventId, outcome) =>
    db.prepare('UPDATE alert_events SET notified = ?, notify_error = ?, pending = ? WHERE id = ?')
      .run(outcome.notified, outcome.error, outcome.retry ? 1 : 0, eventId);

  /** Motivo por el que la ejecución no sirve para vigilar el precio, o null si todo va bien. */
  function failureReason(runId, scrapId) {
    const run = db.prepare('SELECT status, error_message FROM scrap_runs WHERE id = ?').get(runId);
    if (run.status !== 'ok') return run.error_message || 'error desconocido';
    const missing = db
      .prepare(
        `SELECT DISTINCT f.name FROM price_alerts a JOIN scrap_fields f ON f.id = a.field_id
          WHERE a.scrap_id = ? AND a.enabled = 1 AND NOT EXISTS (
            SELECT 1 FROM item_values v JOIN scraped_items i ON i.id = v.item_id
             WHERE i.run_id = ? AND v.field_id = a.field_id AND v.numeric_value IS NOT NULL)`,
      )
      .all(scrapId, runId)
      .map((r) => r.name);
    return missing.length ? `sin precio en los campos con aviso: ${missing.join(', ')}` : null;
  }

  /**
   * Avisa de los fallos de las ejecuciones programadas (en las manuales el
   * usuario ya ve el resultado). Un mensaje por racha: no se repite hasta que el
   * scrap se recupera. Si el envío falla (p. ej. VPN caída), se reintenta en la
   * siguiente ejecución fallida.
   */
  async function checkFailure(runId, scrapId) {
    const run = db.prepare('SELECT trigger FROM scrap_runs WHERE id = ?').get(runId);
    const scrap = loadScrap(db, scrapId);
    if (!run || !scrap) return; // borrado mientras se ejecutaba
    const setNotified = (v) => db.prepare('UPDATE scraps SET failure_notified = ? WHERE id = ?').run(v, scrapId);

    const reason = failureReason(runId, scrapId);
    if (!reason) {
      if (scrap.failure_notified) setNotified(0);
      return;
    }
    if (run.trigger !== 'cron' || scrap.failure_notified) return;

    const short = reason.length > MAX_REASON ? `${reason.slice(0, MAX_REASON)}…` : reason;
    const outcome = await send(
      scrap,
      `⚠️ ${scrap.name}: la ejecución programada ha fallado, no se está vigilando el precio.\nMotivo: ${short}`,
    );
    if (outcome.error) log.warn(`[alerts] fallo del scrap ${scrapId} sin avisar: ${outcome.error}`);
    else setNotified(1);
  }

  /** Hook tras cada ejecución. Nunca lanza: los errores quedan en el log y en alert_events. */
  async function afterRun({ runId, scrapId, status }) {
    await checkFailure(runId, scrapId);
    if (status !== 'ok') return;
    const rules = db.prepare('SELECT * FROM price_alerts WHERE scrap_id = ? AND enabled = 1 ORDER BY id').all(scrapId);
    if (rules.length === 0) return;
    const scrap = loadScrap(db, scrapId);
    const nowDate = now();

    for (const rule of rules) {
      const field = scrap.fields.find((f) => f.id === rule.field_id);
      if (!field) continue;
      const observed = observedValue(runId, rule.field_id, rule.direction);
      const decision = evaluateRule(
        {
          kind: rule.kind,
          direction: rule.direction,
          threshold: rule.threshold,
          reference: rule.reference,
          lowest: rule.kind === 'minimum' ? lowestBefore(runId, rule.field_id) : null,
          cooldownHours: rule.cooldown_hours,
          armed: rule.armed,
          lastTriggeredAt: rule.last_triggered_at,
        },
        observed,
        nowDate.getTime(),
      );
      const armed = decision.armed ? 1 : 0;
      const reference = decision.reference ?? rule.reference;
      if (!decision.fire) {
        if (armed !== rule.armed || reference !== rule.reference) {
          db.prepare('UPDATE price_alerts SET armed = ?, reference = ? WHERE id = ?').run(armed, reference, rule.id);
        }
        continue;
      }

      const triggeredAt = nowDate.toISOString();
      db.prepare('UPDATE price_alerts SET armed = ?, reference = ?, last_triggered_at = ? WHERE id = ?').run(armed, reference, triggeredAt, rule.id);
      const eventId = db
        .prepare('INSERT INTO alert_events (alert_id, run_id, observed_value, reference, notified, notify_error, triggered_at) VALUES (?, ?, ?, ?, 0, NULL, ?)')
        .run(rule.id, runId, observed, rule.reference, triggeredAt).lastInsertRowid;

      const outcome = await notify(scrap, rule, field, observed, rule.reference);
      saveOutcome(eventId, outcome);
      if (outcome.error) {
        log.warn(`[alerts] aviso ${rule.id} registrado sin enviar${outcome.retry ? ' (se reintentará)' : ''}: ${outcome.error}`);
      } else {
        log.info(`[alerts] aviso ${rule.id} enviado (valor ${observed})`);
      }
    }
  }

  let retrying = false;

  /** Reenvía los avisos que no salieron por un fallo temporal. Pasadas 24 horas se dan por perdidos. */
  async function retryPending() {
    if (retrying) return;
    retrying = true;
    try {
      const rows = db
        .prepare(
          `SELECT e.id AS event_id, e.observed_value, e.triggered_at, e.reference AS compared_with, a.*
             FROM alert_events e JOIN price_alerts a ON a.id = e.alert_id
            WHERE e.pending = 1 AND a.enabled = 1 ORDER BY e.id`,
        )
        .all();
      for (const row of rows) {
        if (now().getTime() - Date.parse(row.triggered_at) > PENDING_MAX_MS) {
          db.prepare('UPDATE alert_events SET pending = 0 WHERE id = ?').run(row.event_id);
          log.warn(`[alerts] aviso ${row.id} sin enviar tras 24 horas: se abandona`);
          continue;
        }
        const scrap = loadScrap(db, row.scrap_id);
        const field = scrap?.fields.find((f) => f.id === row.field_id);
        if (!field) continue; // borrado mientras se enviaba otro
        const outcome = await notify(scrap, row, field, row.observed_value, row.compared_with, row.triggered_at);
        saveOutcome(row.event_id, outcome);
        if (!outcome.error) log.info(`[alerts] aviso ${row.id} enviado con retraso (valor ${row.observed_value})`);
      }
    } finally {
      retrying = false;
    }
  }

  return { afterRun, retryPending, observedValue };
}

module.exports = { createAlertService };
