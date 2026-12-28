'use strict';

const cheerio = require('cheerio');
const { parseNumber } = require('./price');

/** Resuelve un href contra la URL base. Sólo admite http(s); quita el #fragmento. */
function absolutize(href, base) {
  if (!href || !href.trim()) return null;
  let u;
  try {
    u = new URL(href.trim(), base);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  u.hash = '';
  return u.toString();
}

function cleanText(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

/** Lee el valor de un elemento según el atributo del campo y su tipo. */
function readValue(field, $, el, separator) {
  const raw = field.attribute === 'textContent'
    ? cleanText($(el).text())
    : cleanText($(el).attr(field.attribute));
  let numeric = null;
  if (field.value_type === 'price' || field.value_type === 'number') {
    numeric = parseNumber(raw, separator);
  }
  return { raw: raw === '' ? null : raw, numeric };
}

/** Enlaces que aporta un paso: el «siguiente» de paginate, o hasta max_pages distintos de follow. */
function readLinks(step, $, url) {
  if (step.action === 'paginate') {
    const next = absolutize($(step.selector).first().attr('href'), url);
    return next ? [next] : [];
  }
  const links = new Set();
  for (const el of $(step.selector).toArray()) {
    const link = absolutize($(el).attr('href'), url);
    if (link) links.add(link);
    if (links.size >= step.max_pages) break;
  }
  return [...links];
}

/**
 * Analiza una página y devuelve todo lo que el recorrido puede necesitar de
 * ella: los enlaces de cada paso y las coincidencias de cada campo, en orden de
 * documento. Así no hace falta conservar el documento, que ocupa mucho más.
 */
function readDocument({ html, url, steps, fields, separator }) {
  const $ = cheerio.load(html);
  return {
    links: steps.map((step) => readLinks(step, $, url)),
    columns: fields.map((field) => $(field.selector).toArray().map((el) => readValue(field, $, el, separator))),
  };
}

module.exports = { readDocument };
