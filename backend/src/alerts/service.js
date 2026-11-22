'use strict';

const { evaluateRule } = require('./evaluate');
const { loadScrap } = require('../scraps/repo');

const DIRECTION_TEXT = { below: 'por debajo de', above: 'por encima de' };

/**
 * Evalúa las reglas de aviso de un scrap al terminar una ejecución correcta.
 *
 * Si Telegram no está configurado (sin token, sin chat o desactivado), la regla
 * se evalúa igualmente y el evento queda registrado con `notify_error`; sólo se
 * omite el envío, con aviso en el log.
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

  async function notify(scrap, rule, field, observed) {
    const settings = settingsFor().get(scrap.id);
    if (!telegram) return { notified: 0, error: 'sin token de Telegram configurado' };
    if (!settings || !settings.enabled || !settings.chat_id) {
      return { notified: 0, error: 'Telegram no está activado o no hay chat_id' };
    }
    const currency = scrap.currency ? ` ${scrap.currency}` : '';
    const text = notifyText
      ? notifyText({ scrap, rule, field, observed })
      : `${scrap.name}: ${field.name} = ${observed}${currency} (${DIRECTION_TEXT[rule.direction]} ${rule.threshold}${currency})`;
    try {
      await telegram.sendMessage(settings.chat_id, text);
      return { notified: 1, error: null };
    } catch (err) {
      return { notified: 0, error: err.message };
    }
  }

  /** Hook tras cada ejecución. Nunca lanza: los errores quedan en el log y en alert_events. */
  async function afterRun({ runId, scrapId, status }) {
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
          direction: rule.direction,
          threshold: rule.threshold,
          cooldownHours: rule.cooldown_hours,
          armed: rule.armed,
          lastTriggeredAt: rule.last_triggered_at,
        },
        observed,
        nowDate.getTime(),
      );
      if (!decision.fire) {
        if (decision.armed !== !!rule.armed) {
          db.prepare('UPDATE price_alerts SET armed = ? WHERE id = ?').run(decision.armed ? 1 : 0, rule.id);
        }
        continue;
      }

      const triggeredAt = nowDate.toISOString();
      db.prepare('UPDATE price_alerts SET armed = 0, last_triggered_at = ? WHERE id = ?').run(triggeredAt, rule.id);
      const eventId = db
        .prepare('INSERT INTO alert_events (alert_id, run_id, observed_value, notified, notify_error, triggered_at) VALUES (?, ?, ?, 0, NULL, ?)')
        .run(rule.id, runId, observed, triggeredAt).lastInsertRowid;

      const outcome = await notify(scrap, rule, field, observed);
      db.prepare('UPDATE alert_events SET notified = ?, notify_error = ? WHERE id = ?')
        .run(outcome.notified, outcome.error, eventId);
      if (outcome.error) {
        log.warn(`[alerts] aviso ${rule.id} registrado sin enviar: ${outcome.error}`);
      } else {
        log.info(`[alerts] aviso ${rule.id} enviado (valor ${observed})`);
      }
    }
  }

  return { afterRun, observedValue };
}

module.exports = { createAlertService };
