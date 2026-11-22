'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { migrate } = require('./migrate');

/**
 * Abre la base SQLite con los pragmas que la app necesita en cada conexión:
 * claves foráneas (borrado en cascada) y WAL (lecturas sin bloquear escrituras).
 * Aplica las migraciones pendientes antes de devolverla.
 */
function openDatabase(file) {
  if (file !== ':memory:') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new Database(file);
  db.pragma('foreign_keys = ON');
  if (file !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }
  db.pragma('busy_timeout = 5000');
  migrate(db);
  return db;
}

module.exports = { openDatabase };
