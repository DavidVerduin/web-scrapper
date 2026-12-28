'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/db');
const { ensureAdmin } = require('../src/auth/bootstrap');
const { createSessionStore } = require('../src/auth/sessions');
const { silentLog } = require('./helpers');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('una sesión creada en una instancia sigue válida tras reabrir la base (reinicio)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsm-sess-'));
  const file = path.join(dir, 'app.db');
  try {
    const db1 = openDatabase(file);
    ensureAdmin(db1, { username: 'admin', password: 'clave-de-prueba' }, silentLog);
    const token = createSessionStore({ ttlMs: 60_000, db: db1 }).create(1);
    db1.close(); // "reinicio": se cierra el proceso y se vuelve a abrir la base

    const db2 = openDatabase(file);
    const restarted = createSessionStore({ ttlMs: 60_000, db: db2 });
    assert.deepEqual(restarted.get(token), { userId: 1 });
    db2.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('en la base sólo se guarda el hash del token, nunca el token en claro', () => {
  const db = openDatabase(':memory:');
  ensureAdmin(db, { username: 'admin', password: 'clave-de-prueba' }, silentLog);
  const store = createSessionStore({ ttlMs: 60_000, db });
  const token = store.create(1);
  const rows = db.prepare('SELECT token_hash FROM sessions').all();
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].token_hash, token);
  assert.equal(rows[0].token_hash.length, 64, 'SHA-256 en hexadecimal');
  db.close();
});

test('logout borra la sesión persistida y una sesión caducada no es válida', () => {
  let t = 1_000_000;
  const db = openDatabase(':memory:');
  ensureAdmin(db, { username: 'admin', password: 'clave-de-prueba' }, silentLog);
  const store = createSessionStore({ ttlMs: 1000, db, now: () => t });
  const a = store.create(1);
  store.destroy(a);
  assert.equal(store.get(a), null);

  const b = store.create(1);
  t += 1001;
  assert.equal(store.get(b), null, 'caducada');
  db.close();
});

test('el borrado de un usuario elimina sus sesiones (cascada)', () => {
  const db = openDatabase(':memory:');
  ensureAdmin(db, { username: 'admin', password: 'clave-de-prueba' }, silentLog);
  createSessionStore({ ttlMs: 60_000, db }).create(1);
  db.prepare('DELETE FROM users WHERE id = 1').run();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 0);
  db.close();
});
