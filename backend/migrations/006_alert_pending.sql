-- #7: 1 si el aviso no se pudo enviar por un fallo temporal y hay que reintentarlo.

ALTER TABLE alert_events ADD COLUMN pending INTEGER NOT NULL DEFAULT 0 CHECK (pending IN (0, 1));
