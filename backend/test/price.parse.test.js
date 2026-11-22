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
];

for (const [raw, sep, expected] of cases) {
  test(`parseNumber(${JSON.stringify(raw)}, '${sep}') = ${expected}`, () => {
    assert.equal(parseNumber(raw, sep), expected);
  });
}

test('el separador por defecto es la coma', () => {
  assert.equal(parseNumber('1.234,56 €'), 1234.56);
});
