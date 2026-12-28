'use strict';

// Un número: cifras con sus separadores. El espacio y el apóstrofo sólo cuentan si agrupan miles.
const NUMBER = /\d{1,3}(?:[\s'’]\d{3})+(?!\d)(?:[.,]\d+)*|\d+(?:[.,]\d+)*/g;

/**
 * Normaliza un texto numérico a número, según el separador decimal del scrap.
 *   separator ','  →  "1.234,56 €" = 1234.56   ("." agrupa miles de 3 en 3)
 *   separator '.'  →  "1,234.56 $" = 1234.56   ("," agrupa miles de 3 en 3)
 *   separator ','  →  "$12.5"      = null       (el punto no agrupa miles: contradice el separador)
 * Devuelve null si no hay dígitos, si el texto no encaja con el separador o si
 * hay más de un número («Antes 50 € Ahora 40 €»): no se sabe cuál es el precio.
 * El texto original se guarda aparte, así que nunca se pierde.
 */
function parseNumber(raw, separator = ',') {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  const numbers = s.match(NUMBER);
  if (numbers === null || numbers.length > 1) return null;

  const negative = s.startsWith('-');
  const t = numbers[0].replace(/[\s'’]/g, '');

  const decimal = separator === '.' ? '.' : ',';
  const thousands = decimal === ',' ? '.' : ',';
  const esc = (c) => (c === '.' ? '\\.' : c);

  // Con separador de miles presente, los grupos tras él deben tener 3 dígitos.
  // Sin él, sólo puede haber un separador decimal.
  const pattern = t.includes(thousands)
    ? new RegExp(`^\\d{1,3}(${esc(thousands)}\\d{3})+(${esc(decimal)}\\d+)?$`)
    : new RegExp(`^\\d+(${esc(decimal)}\\d+)?$`);
  if (!pattern.test(t)) return null;

  const value = Number.parseFloat(t.split(thousands).join('').replace(decimal, '.'));
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
}

module.exports = { parseNumber };
