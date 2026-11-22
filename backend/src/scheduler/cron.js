'use strict';

const cron = require('node-cron');
const { CronExpressionParser } = require('cron-parser');

const MIN_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Valida una expresión cron de 5 campos y exige que dispare como mucho cada
 * 5 minutos. Se miran tres disparos consecutivos: el menor hueco entre ellos
 * es el intervalo real más corto de la expresión.
 */
function validateCron(expr) {
  if (typeof expr !== 'string' || expr.trim() === '') {
    return { ok: false, error: 'expresión cron vacía' };
  }
  const e = expr.trim();
  if (e.split(/\s+/).length !== 5) {
    return { ok: false, error: 'debe tener 5 campos: minuto hora día mes día-de-la-semana' };
  }
  if (!cron.validate(e)) {
    return { ok: false, error: 'expresión cron no válida' };
  }
  let gaps;
  try {
    const it = CronExpressionParser.parse(e);
    const t = [0, 1, 2].map(() => it.next().toDate().getTime());
    gaps = [t[1] - t[0], t[2] - t[1]];
  } catch (err) {
    return { ok: false, error: `expresión cron no válida: ${err.message}` };
  }
  if (Math.min(...gaps) < MIN_INTERVAL_MS) {
    return { ok: false, error: 'el intervalo mínimo es de 5 minutos' };
  }
  return { ok: true };
}

module.exports = { validateCron, MIN_INTERVAL_MS };
