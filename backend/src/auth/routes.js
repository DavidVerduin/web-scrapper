'use strict';

const express = require('express');
const { verifyPassword } = require('./password');
const { sessionCookie, clearSessionCookie, readSessionToken } = require('./cookies');

/**
 * Rutas de autenticación. Montadas antes del middleware que exige sesión.
 *   POST /api/auth/login   {username, password}
 *   POST /api/auth/logout
 *   GET  /api/auth/me
 */
function createAuthRouter({ db, sessions, limiter, sessionTtlMs, cookieSecure = false }) {
  const router = express.Router();

  const findUser = db.prepare('SELECT id, username, password_hash FROM users WHERE username = ?');
  const publicUser = (u) => ({ id: u.id, username: u.username });

  router.post('/login', (req, res) => {
    const ip = req.ip;
    const gate = limiter.check(ip);
    if (!gate.allowed) {
      res.set('Retry-After', String(Math.ceil(gate.retryAfterMs / 1000)));
      return res.status(429).json({ error: 'demasiados intentos, espere antes de reintentar' });
    }

    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
      return res.status(400).json({ error: 'usuario y contraseña son obligatorios' });
    }

    const user = findUser.get(username);
    const ok = verifyPassword(password, user && user.password_hash);
    if (!user || !ok) {
      limiter.fail(ip);
      return res.status(401).json({ error: 'credenciales incorrectas' });
    }

    limiter.reset(ip);
    const token = sessions.create(user.id);
    res.set('Set-Cookie', sessionCookie(token, { maxAgeMs: sessionTtlMs, secure: cookieSecure }));
    return res.json({ user: publicUser(user) });
  });

  router.post('/logout', (req, res) => {
    sessions.destroy(readSessionToken(req));
    res.set('Set-Cookie', clearSessionCookie({ secure: cookieSecure }));
    res.status(204).end();
  });

  router.get('/me', (req, res) => {
    const session = sessions.get(readSessionToken(req));
    if (!session) return res.status(401).json({ error: 'no autenticado' });
    const user = db.prepare('SELECT id, username FROM users WHERE id = ?').get(session.userId);
    if (!user) return res.status(401).json({ error: 'no autenticado' });
    return res.json({ user: publicUser(user) });
  });

  return router;
}

/** Middleware: exige una sesión válida. Deja `req.user` con el usuario. */
function requireAuth({ db, sessions }) {
  const findById = db.prepare('SELECT id, username FROM users WHERE id = ?');
  return (req, res, next) => {
    const session = sessions.get(readSessionToken(req));
    const user = session && findById.get(session.userId);
    if (!user) return res.status(401).json({ error: 'no autenticado' });
    req.user = { id: user.id, username: user.username };
    return next();
  };
}

module.exports = { createAuthRouter, requireAuth };
