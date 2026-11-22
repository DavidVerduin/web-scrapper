'use strict';

/**
 * Normaliza un texto numérico a número, según el separador decimal del scrap.
 *   separator ','  →  "1.234,56 €" = 1234.56   ("." agrupa miles de 3 en 3)
 *   separator '.'  →  "1,234.56 $" = 1234.56   ("," agrupa miles de 3 en 3)
 *   separator ','  →  "$12.5"      = null       (el punto no agrupa miles: contradice el separador)
 * Devuelve null si no hay dígitos o si el texto no encaja con el separador.
 * El texto original se guarda aparte, así que nunca se pierde.
 */
function parseNumber(raw, separator = ',') {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!/\d/.test(s)) return null;

  const negative = s.startsWith('-');
  // Sólo dígitos y separadores: fuera símbolos de moneda, espacios y texto.
  const t = s.replace(/[^\d.,]/g, '');
  if (!/\d/.test(t)) return null;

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
