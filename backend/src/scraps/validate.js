'use strict';

const { validateCron } = require('../scheduler/cron');

const STEP_ACTIONS = ['follow', 'paginate'];
const VALUE_TYPES = ['text', 'price', 'number'];
const MAX_STEPS = 20;
const MAX_FIELDS = 50;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v.trim() : '');

function isHttpUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function intIn(v, min, max, fallback) {
  if (v === undefined || v === null) return { value: fallback };
  if (!Number.isInteger(v) || v < min || v > max) {
    return { error: `debe ser un entero entre ${min} y ${max}` };
  }
  return { value: v };
}

/**
 * Valida y normaliza la definición de un scrap (cuerpo de POST/PUT).
 * Devuelve { ok: true, data } o { ok: false, errors: [{field, message}] }.
 */
function validateScrap(body) {
  const errors = [];
  const fail = (field, message) => errors.push({ field, message });

  if (!isObj(body)) {
    return { ok: false, errors: [{ field: 'body', message: 'se esperaba un objeto JSON' }] };
  }

  const name = str(body.name);
  if (!name) fail('name', 'obligatorio');
  else if (name.length > 120) fail('name', 'máximo 120 caracteres');

  const startUrl = str(body.start_url);
  if (!startUrl) fail('start_url', 'obligatoria');
  else if (!isHttpUrl(startUrl)) fail('start_url', 'debe ser una URL http o https válida');

  const cron = body.cron_expression === undefined || body.cron_expression === null || body.cron_expression === ''
    ? null
    : str(body.cron_expression);
  if (typeof cron !== 'string' && cron !== null) fail('cron_expression', 'debe ser texto o nulo');
  if (typeof cron === 'string') {
    const c = validateCron(cron);
    if (!c.ok) fail('cron_expression', c.error);
  }

  const enabled = body.enabled === undefined ? false : body.enabled;
  if (typeof enabled !== 'boolean') fail('enabled', 'debe ser verdadero o falso');
  else if (enabled && !cron) fail('cron_expression', 'obligatoria para habilitar el scrap');

  const retention = intIn(body.retention_days, 1, 3650, 90);
  if (retention.error) fail('retention_days', retention.error);
  const delay = intIn(body.request_delay_ms, 0, 60000, 1000);
  if (delay.error) fail('request_delay_ms', delay.error);

  const separator = body.price_decimal_separator === undefined ? ',' : body.price_decimal_separator;
  if (separator !== ',' && separator !== '.') fail('price_decimal_separator', 'debe ser "," o "."');

  let currency = null;
  if (body.currency !== undefined && body.currency !== null && body.currency !== '') {
    currency = str(body.currency);
    if (!currency || currency.length > 10) fail('currency', 'texto de hasta 10 caracteres');
  }

  // Pasos de navegación
  const steps = [];
  const rawSteps = body.steps === undefined ? [] : body.steps;
  if (!Array.isArray(rawSteps)) fail('steps', 'debe ser una lista');
  else if (rawSteps.length > MAX_STEPS) fail('steps', `máximo ${MAX_STEPS} pasos`);
  else {
    rawSteps.forEach((s, i) => {
      const p = `steps[${i}]`;
      if (!isObj(s)) return fail(p, 'debe ser un objeto');
      if (!STEP_ACTIONS.includes(s.action)) fail(`${p}.action`, `debe ser ${STEP_ACTIONS.join(' o ')}`);
      const sel = str(s.selector);
      if (!sel) fail(`${p}.selector`, 'obligatorio');
      const maxPages = intIn(s.max_pages, 1, 500, 1);
      if (maxPages.error) fail(`${p}.max_pages`, maxPages.error);
      steps.push({ action: s.action, selector: sel, max_pages: maxPages.value ?? 1 });
    });
  }

  // Campos a extraer
  const fields = [];
  if (!Array.isArray(body.fields)) fail('fields', 'debe ser una lista');
  else if (body.fields.length === 0) fail('fields', 'al menos un campo');
  else if (body.fields.length > MAX_FIELDS) fail('fields', `máximo ${MAX_FIELDS} campos`);
  else {
    const seen = new Set();
    const seenIds = new Set();
    body.fields.forEach((f, i) => {
      const p = `fields[${i}]`;
      if (!isObj(f)) return fail(p, 'debe ser un objeto');
      const id = f.id ?? null;
      if (id !== null && (!Number.isInteger(id) || id < 1)) fail(`${p}.id`, 'debe ser un entero positivo');
      else if (id !== null && seenIds.has(id)) fail(`${p}.id`, 'campo repetido');
      seenIds.add(id);
      const fname = str(f.name);
      if (!fname) fail(`${p}.name`, 'obligatorio');
      else if (seen.has(fname)) fail(`${p}.name`, 'nombre duplicado');
      seen.add(fname);
      const sel = str(f.selector);
      if (!sel) fail(`${p}.selector`, 'obligatorio');
      const attribute = f.attribute === undefined || f.attribute === '' ? 'textContent' : str(f.attribute);
      if (!attribute) fail(`${p}.attribute`, 'no puede estar vacío');
      const valueType = f.value_type === undefined ? 'text' : f.value_type;
      if (!VALUE_TYPES.includes(valueType)) fail(`${p}.value_type`, `debe ser ${VALUE_TYPES.join(', ')}`);
      if (f.is_item_key !== undefined && typeof f.is_item_key !== 'boolean') fail(`${p}.is_item_key`, 'debe ser booleano');
      if (f.is_price_of_interest !== undefined && typeof f.is_price_of_interest !== 'boolean') {
        fail(`${p}.is_price_of_interest`, 'debe ser booleano');
      }
      fields.push({
        id,
        name: fname,
        selector: sel,
        attribute,
        value_type: valueType,
        is_item_key: f.is_item_key === true,
        is_price_of_interest: f.is_price_of_interest === true,
      });
    });
    if (fields.filter((f) => f.is_price_of_interest).length > 1) {
      fail('fields', 'solo puede haber un precio de interés');
    }
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      name,
      start_url: startUrl,
      cron_expression: cron,
      enabled,
      retention_days: retention.value ?? 90,
      request_delay_ms: delay.value ?? 1000,
      price_decimal_separator: separator,
      currency,
      steps,
      fields,
    },
  };
}

module.exports = { validateScrap, isHttpUrl };
