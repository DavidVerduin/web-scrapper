-- Sesiones persistentes: sobreviven a los reinicios del contenedor.
-- Se guarda el hash SHA-256 del token, nunca el token en claro.

CREATE TABLE sessions (
    token_hash TEXT    PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
);

CREATE INDEX idx_sessions_user ON sessions (user_id);
