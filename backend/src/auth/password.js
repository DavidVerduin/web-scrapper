'use strict';

const bcrypt = require('bcryptjs');

const ROUNDS = 10;

// Hash de referencia: permite comparar también cuando el usuario no existe,
// para que el tiempo de respuesta no revele qué nombres de usuario hay.
const DUMMY_HASH = bcrypt.hashSync('contraseña-inexistente', ROUNDS);

function hashPassword(plain) {
  return bcrypt.hashSync(plain, ROUNDS);
}

function verifyPassword(plain, hash) {
  return bcrypt.compareSync(plain, hash || DUMMY_HASH);
}

module.exports = { hashPassword, verifyPassword };
