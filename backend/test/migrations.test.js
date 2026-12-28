'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/db');
const { migrate } = require('../src/db/migrate');

test('aplicar las migraciones dos veces no falla y no las repite', () => {
  const db = openDatabase(':memory:');
  const second = migrate(db);
  assert.deepEqual(second, [], 'la segunda pasada no debe aplicar nada');
  const rows = db.prepare('SELECT version FROM schema_migrations ORDER BY version').all();
  assert.deepEqual(rows.map((r) => r.version), ['001_init', '002_scraps', '003_alerts', '004_sessions', '005_failure_notified', '006_alert_pending', '007_failed_pages', '008_alert_kinds']);
  db.close();
});

test('el esquema tras migrar coincide con el esperado', () => {
  const db = openDatabase(':memory:');
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((r) => r.name);
  assert.deepEqual(tables, [
    'alert_events', 'failed_pages', 'item_values', 'price_alerts', 'schema_migrations', 'scrap_fields',
    'scrap_runs', 'scrap_steps', 'scraped_items', 'scraps', 'sessions', 'telegram_settings', 'users',
  ]);

  const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  assert.deepEqual(cols('users'), ['id', 'username', 'password_hash', 'created_at']);
  assert.deepEqual(cols('telegram_settings'), ['id', 'user_id', 'chat_id', 'enabled', 'updated_at']);
  db.close();
});

test('foreign_keys y WAL están activos en la conexión de fichero', () => {
  const os = require('node:os');
  const path = require('node:path');
  const fs = require('node:fs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsm-mig-'));
  const db = openDatabase(path.join(dir, 't.db'));
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
  assert.equal(db.pragma('journal_mode', { simple: true }), 'wal');
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('una migración que falla no deja el esquema a medias', () => {
  const os = require('node:os');
  const path = require('node:path');
  const fs = require('node:fs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsm-migdir-'));
  fs.writeFileSync(path.join(dir, '001_ok.sql'), 'CREATE TABLE a (id INTEGER);');
  fs.writeFileSync(path.join(dir, '002_bad.sql'), 'CREATE TABLE b (id INTEGER); SELECT * FROM no_existe;');
  const Database = require('better-sqlite3');
  const db = new Database(':memory:');
  assert.throws(() => migrate(db, dir));
  const names = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
  assert.ok(names.includes('a'));
  assert.ok(!names.includes('b'), 'la migración fallida no debe dejar tablas');
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
