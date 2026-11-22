'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateCron } = require('../src/scheduler/cron');
const { validateScrap } = require('../src/scraps/validate');

const valid = ['*/5 * * * *', '0 */2 * * *', '0 9 * * 1', '0,30 8-20 * * *', '0 0 29 2 *'];
const invalid = ['', 'no es cron', '* * * *', '* * * * * *', 'every minute', '61 * * * *'];
const tooFrequent = ['* * * * *', '*/1 * * * *', '1,2 * * * *', '0/3 * * * *'];

for (const expr of valid) {
  test(`cron válido: "${expr}"`, () => assert.equal(validateCron(expr).ok, true));
}
for (const expr of invalid) {
  test(`cron inválido: "${expr}"`, () => assert.equal(validateCron(expr).ok, false));
}
for (const expr of tooFrequent) {
  test(`cron por debajo de 5 minutos: "${expr}"`, () => {
    const r = validateCron(expr);
    assert.equal(r.ok, false);
    assert.match(r.error, /5 minutos|no válida|campos/);
  });
}

test('exactamente 5 minutos es válido (límite inclusivo)', () => {
  assert.equal(validateCron('*/5 * * * *').ok, true);
});

test('la validación de la API rechaza un cron inválido o demasiado frecuente con 400 detallado', () => {
  const base = { name: 'x', start_url: 'https://example.com', fields: [{ name: 'a', selector: 'b' }] };
  for (const cron_expression of ['* * * * *', 'nope']) {
    const v = validateScrap({ ...base, cron_expression });
    assert.equal(v.ok, false);
    assert.ok(v.errors.some((e) => e.field === 'cron_expression'));
  }
  assert.equal(validateScrap({ ...base, cron_expression: '*/10 * * * *' }).ok, true);
});
