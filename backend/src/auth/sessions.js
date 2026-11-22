'use strict';

const crypto = require('node:crypto');

/**
 * Sesiones en memoria. Un único usuario administrador: basta con un mapa.
 * Al reiniciar el proceso se pierden las sesiones (hay que volver a entrar).
 */
function createSessionStore({ ttlMs, now = () => Date.now() }) {
  const sessions = new Map(); // token -> { userId, expiresAt }

  return {
    create(userId) {
      const token = crypto.randomBytes(32).toString('base64url');
      sessions.set(token, { userId, expiresAt: now() + ttlMs });
      return token;
    },
    get(token) {
      if (!token) return null;
      const s = sessions.get(token);
      if (!s) return null;
      if (s.expiresAt <= now()) {
        sessions.delete(token);
        return null;
      }
      return { userId: s.userId };
    },
    destroy(token) {
      if (token) sessions.delete(token);
    },
    size() {
      return sessions.size;
    },
  };
}

module.exports = { createSessionStore };
