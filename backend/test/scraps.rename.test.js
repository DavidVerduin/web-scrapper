'use strict';

// Renombrar un campo no puede borrar su histórico ni sus avisos (#18).
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/db');
const { createScrap, loadScrap, updateScrap } = require('../src/scraps/repo');
const { validateScrap } = require('../src/scraps/validate');

const NOW = '2026-12-28T10:00:00.000Z';
let db;
let id;

const price = (name, extra = {}) => ({ name, selector: `.${name}`, value_type: 'price', ...extra });
const definition = (fields) => {
  const v = validateScrap({ name: 'Hotel', start_url: 'https://example.com/', fields });
  assert.ok(v.ok, JSON.stringify(v.errors));
  return v.data;
};
const save = (fields) => updateScrap(db, id, definition(fields), NOW);
const fields = () => loadScrap(db, id).fields;
/** Lo guardado de cada campo: { nombre: [valores, avisos] }. */
const stored = () => Object.fromEntries(fields().map((f) => [f.name, [
  db.prepare('SELECT numeric_value FROM item_values WHERE field_id = ?').pluck().all(f.id),
  db.prepare('SELECT threshold FROM price_alerts WHERE field_id = ?').pluck().all(f.id),
]]));

beforeEach(() => {
  db = openDatabase(':memory:');
  db.prepare("INSERT INTO users (id, username, password_hash) VALUES (1, 'admin', 'x')").run();
  id = createScrap(db, 1, definition([price('uno'), price('dos')]), NOW);
  const run = db.prepare("INSERT INTO scrap_runs (scrap_id, status, trigger, started_at) VALUES (?, 'ok', 'manual', ?)").run(id, NOW).lastInsertRowid;
  const item = db.prepare("INSERT INTO scraped_items (scrap_id, run_id, source_url, captured_at) VALUES (?, ?, 'https://example.com/', ?)").run(id, run, NOW).lastInsertRowid;
  fields().forEach((f, i) => {
    db.prepare('INSERT INTO item_values (item_id, field_id, numeric_value) VALUES (?, ?, ?)').run(item, f.id, (i + 1) * 100);
    db.prepare("INSERT INTO price_alerts (scrap_id, field_id, direction, threshold) VALUES (?, ?, 'below', ?)").run(id, f.id, (i + 1) * 10);
  });
});
afterEach(() => db.close());

test('renombrar un campo conserva sus valores y sus avisos', () => {
  const [uno, dos] = fields();
  save([{ ...uno, name: 'Media Pensión' }, dos]);
  assert.deepEqual(stored(), { 'Media Pensión': [[100], [10]], dos: [[200], [20]] });
});

test('intercambiar los nombres de dos campos no mezcla sus datos', () => {
  const [uno, dos] = fields();
  save([{ ...uno, name: 'dos' }, { ...dos, name: 'uno' }]);
  assert.deepEqual(stored(), { dos: [[100], [10]], uno: [[200], [20]] });
});

test('un campo nuevo puede usar el nombre que deja libre otro, sin heredar sus datos', () => {
  const [uno, dos] = fields();
  save([{ ...uno, name: 'antiguo' }, dos, price('uno')]);
  assert.deepEqual(stored(), { antiguo: [[100], [10]], dos: [[200], [20]], uno: [[], []] });
});

test('un campo renombrado con el nombre de otro que se quita conserva los suyos', () => {
  const [uno] = fields();
  save([{ ...uno, name: 'dos' }]);
  assert.deepEqual(stored(), { dos: [[100], [10]] });
});

test('sin id, los campos se siguen reconociendo por su nombre', () => {
  save([price('uno', { selector: '.otro' }), price('tres')]);
  assert.deepEqual(stored(), { uno: [[100], [10]], tres: [[], []] });
  assert.equal(fields()[0].selector, '.otro');
});

test('el id de un campo de otro scrap no toca ese campo', () => {
  const other = createScrap(db, 1, definition([price('ajeno')]), NOW);
  const [ajeno] = loadScrap(db, other).fields;
  const [uno, dos] = fields();
  save([uno, dos, { ...ajeno, name: 'robado' }]);
  assert.deepEqual(loadScrap(db, other).fields, [ajeno]);
  assert.deepEqual(stored().robado, [[], []]);
});

test('crear un scrap con los campos copiados de otro no toca el original', () => {
  const copy = createScrap(db, 1, definition(fields()), NOW);
  assert.equal(loadScrap(db, copy).fields.length, 2);
  assert.deepEqual(stored(), { uno: [[100], [10]], dos: [[200], [20]] });
});

test('un id repetido o que no es un entero positivo se rechaza', () => {
  const [uno, dos] = fields();
  for (const list of [[uno, { ...dos, id: uno.id }], [{ ...uno, id: '1' }], [{ ...uno, id: 0 }], [{ ...uno, id: 1.5 }]]) {
    const v = validateScrap({ name: 'Hotel', start_url: 'https://example.com/', fields: list });
    assert.equal(v.ok, false);
    assert.match(v.errors[0].field, /^fields\[\d\]\.id$/);
  }
});
