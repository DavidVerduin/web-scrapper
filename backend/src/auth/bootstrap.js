'use strict';

const crypto = require('node:crypto');
const { hashPassword } = require('./password');

/**
 * Primer arranque: si no existe ningún usuario, crea el administrador.
 * La contraseña sale de ADMIN_PASSWORD; si no se ha definido, se genera una
 * aleatoria que se devuelve una sola vez para que el operador la vea en el log.
 */
function ensureAdmin(db, { username, password }, log = console) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM users').get();
  if (n > 0) return { created: false };

  let generated = null;
  let plain = password;
  if (!plain) {
    generated = crypto.randomBytes(12).toString('base64url');
    plain = generated;
  }

  db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(
    username,
    hashPassword(plain),
  );

  if (generated) {
    log.warn(`[auth] usuario "${username}" creado con contraseña generada: ${generated}`);
    log.warn('[auth] defina ADMIN_PASSWORD para fijarla y cambie esta contraseña tras entrar.');
  } else {
    log.info(`[auth] usuario administrador "${username}" creado desde ADMIN_PASSWORD`);
  }
  return { created: true, generated: Boolean(generated) };
}

module.exports = { ensureAdmin };
