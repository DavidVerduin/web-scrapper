'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseNumber } = require('../src/engine/price');

const cases = [
  // [texto, separador, esperado]
  ['1.234,56 €', ',', 1234.56],
  ['89,90 €', ',', 89.9],
  ['$12.5', '.', 12.5],
  ['1,234.56 $', '.', 1234.56],
  ['Desde 1.234,56 €', ',', 1234.56],
  ['-12,5 €', ',', -12.5],
  ['—', ',', null],
  ['', ',', null],
  ['   ', '.', null],
  [null, ',', null],
  ['$12.5', ',', null], // contradice el separador
  ['1,234.56 $', ',', null], // contradice el separador
  ['1,234,56', ',', null], // dos separadores decimales
  ['1.234.567', '.', null],
  ['1 234,56 €', ',', 1234.56], // espacio como separador de miles
  ["1'234.56 CHF", '.', 1234.56],
  ['Desde 273 EUR / noche', ',', 273],
  // Más de un número: no se sabe cuál es el precio. Antes se pegaban («5040»).
  ['Antes 50 € Ahora 40 €', ',', null],
  ['2 x 1.666 EUR', ',', null],
  ['450 €/7 noches', ',', null],
  ['12,50 € (IVA 21%)', ',', null],
];

for (const [raw, sep, expected] of cases) {
  test(`parseNumber(${JSON.stringify(raw)}, '${sep}') = ${expected}`, () => {
    assert.equal(parseNumber(raw, sep), expected);
  });
}

test('el separador por defecto es la coma', () => {
  assert.equal(parseNumber('1.234,56 €'), 1234.56);
});
