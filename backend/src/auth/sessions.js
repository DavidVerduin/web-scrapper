'use strict';

const crypto = require('node:crypto');

const sha256 = (token) => crypto.createHash('sha256').update(token).digest('hex');

/**
 * Almacén de sesiones.
 *   - Con `db`: persistente en SQLite (tabla sessions). Sobrevive a reinicios.
 *     Sólo se guarda el hash del token.
 *   - Sin `db`: en memoria (útil para tests).
 * La interfaz es la misma en ambos casos.
 */
function createSessionStore({ ttlMs, now = () => Date.now(), db = null }) {
  if (db) {
    const ins = db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)');
    const sel = db.prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?');
    const del = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
    const purge = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');
    const count = db.prepare('SELECT COUNT(*) AS n FROM sessions');

    return {
      create(userId) {
        purge.run(now());
        const token = crypto.randomBytes(32).toString('base64url');
        ins.run(sha256(token), userId, now() + ttlMs);
        return token;
      },
      get(token) {
        if (!token) return null;
        const row = sel.get(sha256(token));
        if (!row) return null;
        if (row.expires_at <= now()) {
          del.run(sha256(token));
          return null;
        }
        return { userId: row.user_id };
      },
      destroy(token) {
        if (token) del.run(sha256(token));
      },
      size() {
        return count.get().n;
      },
    };
  }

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
