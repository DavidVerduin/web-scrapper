'use strict';

const { openDatabase } = require('../src/db');
const { ensureAdmin } = require('../src/auth/bootstrap');
const { createScrap } = require('../src/scraps/repo');
const { validateScrap } = require('../src/scraps/validate');
const { createAlertService } = require('../src/alerts/service');
const { createTelegramClient } = require('../src/telegram/client');
const { executeRun } = require('../src/engine/runner');
const { silentLog } = require('./helpers');

const noSleep = async () => {};

/** Fixture de precio: una ficha con SKU y precio que el test puede cambiar. */
function priceHtml(price) {
  return `<html><body><span class="sku">A-1</span><span class="price">${price}</span></body></html>`;
}

/**
 * Entorno de avisos: base en memoria, scrap con precio de interés, Telegram
 * activado para el usuario y un bot simulado que cuenta los mensajes.
 */
function setupAlerts({ withToken = true, botStatus = 200, nowMs = Date.parse('2026-01-01T10:00:00Z') } = {}) {
  let t = nowMs;
  const now = () => new Date(t);
  const db = openDatabase(':memory:');
  ensureAdmin(db, { username: 'admin', password: 'clave-de-prueba' }, silentLog);

  const sent = [];
  const botState = { status: botStatus };
  const bot = async (url, init) => {
    sent.push(JSON.parse(init.body));
    if (botState.status !== 200) {
      return new Response(JSON.stringify({ ok: false, description: 'Bad Request: chat not found' }), { status: botState.status });
    }
    return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
  };
  const telegram = withToken
    ? createTelegramClient({ token: 'TOKEN-SECRETO', fetcher: bot, sleep: noSleep, maxRetries: 1 })
    : null;
  const alerts = createAlertService({ db, telegram, log: silentLog, now });

  db.prepare("INSERT INTO telegram_settings (user_id, chat_id, enabled) VALUES (1, '12345', 1)").run();

  const v = validateScrap({
    name: 'Auriculares',
    start_url: 'http://127.0.0.1:9/',
    currency: 'EUR',
    request_delay_ms: 0,
    fields: [
      { name: 'sku', selector: '.sku', is_item_key: true },
      { name: 'precio', selector: '.price', value_type: 'price', is_price_of_interest: true },
    ],
  });
  const scrapId = createScrap(db, 1, v.data, now().toISOString());
  const priceField = db.prepare("SELECT id FROM scrap_fields WHERE scrap_id = ? AND name = 'precio'").get(scrapId);

  // Sirve el precio que el test haya fijado en `page.price`.
  const page = { price: '40,00 €' };
  const fetcher = async () => new Response(priceHtml(page.price), { status: 200 });

  const runOnce = (trigger = 'manual') =>
    executeRun({
      db, scrapId, trigger, fetcher, sleep: noSleep, now, log: silentLog,
      onFinished: alerts.afterRun,
    });

  return {
    db, alerts, sent, bot: botState, scrapId, priceField, page, runOnce,
    advance: (ms) => { t += ms; },
    at: (iso) => { t = Date.parse(iso); },
    close: () => db.close(),
  };
}

function addRule(env, { kind = 'fixed', reference = null, direction = 'below', threshold = 50, cooldown_hours = 24, enabled = 1 } = {}) {
  const info = env.db.prepare(
    `INSERT INTO price_alerts (scrap_id, field_id, kind, reference, direction, threshold, enabled, cooldown_hours, armed)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
  ).run(env.scrapId, env.priceField.id, kind, reference, direction, threshold, enabled, cooldown_hours);
  return info.lastInsertRowid;
}

module.exports = { setupAlerts, addRule, noSleep, priceHtml };
