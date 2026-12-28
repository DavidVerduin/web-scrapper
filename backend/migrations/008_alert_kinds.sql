-- #16: avisos por bajada en porcentaje y por mínimo histórico.
-- `threshold` es el precio (fixed) o el porcentaje (percent); en minimum no se usa.
-- `reference` es el precio con el que se compara: el que había al crear el aviso o el último avisado.

ALTER TABLE price_alerts ADD COLUMN kind TEXT NOT NULL DEFAULT 'fixed' CHECK (kind IN ('fixed', 'percent', 'minimum'));
ALTER TABLE price_alerts ADD COLUMN reference REAL;
ALTER TABLE alert_events ADD COLUMN reference REAL;
