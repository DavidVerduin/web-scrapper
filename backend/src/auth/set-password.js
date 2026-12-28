'use strict';

// Cambia la contraseña de un usuario. La nueva llega por la entrada estándar para que no quede en el historial:
//   read -rs P && printf %s "$P" | docker exec -i web-scrapper node src/auth/set-password.js [usuario]

const fs = require('node:fs');
const path = require('node:path');
const { loadConfig } = require('../config');
const { openDatabase } = require('../db');
const { changePassword } = require('./bootstrap');

const config = loadConfig();
const db = openDatabase(path.join(config.dataDir, 'web-scrapper-manager.db'));
try {
  changePassword(db, process.argv[2] || config.admin.username, fs.readFileSync(0, 'utf8').replace(/\r?\n$/, ''));
  console.log('Contraseña cambiada. Las sesiones abiertas se han cerrado.');
} catch (err) {
  console.error(`No se ha cambiado: ${err.message}`);
  process.exitCode = 1;
} finally {
  db.close();
}
