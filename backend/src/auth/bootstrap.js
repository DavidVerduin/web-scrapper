'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const { hashPassword } = require('./password');

const MIN_PASSWORD = 12;

function checkPassword(plain) {
  if (typeof plain !== 'string' || plain.length < MIN_PASSWORD) {
    throw new Error(`la contraseña debe tener al menos ${MIN_PASSWORD} caracteres`);
  }
  // bcrypt sólo mira los primeros 72 bytes: más allá, dos contraseñas distintas valdrían igual.
  if (Buffer.byteLength(plain) > 72) throw new Error('la contraseña no puede pasar de 72 bytes');
  return plain;
}

/**
 * Primer arranque: si no existe ningún usuario, crea el administrador.
 * La contraseña sale de ADMIN_PASSWORD; si no se ha definido, se genera una
 * aleatoria y se guarda en `passwordFile`. Nunca se escribe en el log: el log
 * lo lee cualquiera que tenga acceso al panel de control o a Docker.
 */
function ensureAdmin(db, { username, password }, log = console, { passwordFile = null } = {}) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM users').get();
  if (n > 0) {
    if (password && password.length < MIN_PASSWORD) {
      log.warn(`[auth] ADMIN_PASSWORD tiene menos de ${MIN_PASSWORD} caracteres; si sigue en uso, cámbiela con src/auth/set-password.js`);
    }
    return { created: false };
  }

  const generated = password ? null : crypto.randomBytes(12).toString('base64url');
  if (generated && !passwordFile) throw new Error('falta ADMIN_PASSWORD');
  const plain = generated || checkPassword(password);
  if (generated) fs.writeFileSync(passwordFile, `${generated}\n`, { mode: 0o600 });

  db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(username, hashPassword(plain));
  log.info(`[auth] usuario administrador "${username}" creado${generated ? `; contraseña en ${passwordFile}` : ' desde ADMIN_PASSWORD'}`);
  return { created: true, generated: Boolean(generated) };
}

/** Cambia la contraseña y cierra todas las sesiones abiertas de ese usuario. */
function changePassword(db, username, plain) {
  const user = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (!user) throw new Error(`no existe el usuario "${username}"`);
  const hash = hashPassword(checkPassword(plain));
  db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
  })();
}

module.exports = { ensureAdmin, changePassword, MIN_PASSWORD };
