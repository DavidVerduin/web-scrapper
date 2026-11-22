-- Avisos por precio y registro de cada aviso disparado.
-- `armed` (añadido a lo previsto en el modelo): 1 = el precio está fuera del
-- rango y un nuevo cruce puede avisar; 0 = ya se avisó de este cruce.

CREATE TABLE price_alerts (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    scrap_id          INTEGER NOT NULL REFERENCES scraps(id) ON DELETE CASCADE,
    field_id          INTEGER NOT NULL REFERENCES scrap_fields(id) ON DELETE CASCADE,
    direction         TEXT    NOT NULL CHECK (direction IN ('below', 'above')),
    threshold         REAL    NOT NULL,
    enabled           INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    cooldown_hours    INTEGER NOT NULL DEFAULT 24 CHECK (cooldown_hours BETWEEN 0 AND 8760),
    armed             INTEGER NOT NULL DEFAULT 1 CHECK (armed IN (0, 1)),
    last_triggered_at TEXT
);

CREATE TABLE alert_events (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    alert_id       INTEGER NOT NULL REFERENCES price_alerts(id) ON DELETE CASCADE,
    run_id         INTEGER NOT NULL REFERENCES scrap_runs(id) ON DELETE CASCADE,
    observed_value REAL,
    notified       INTEGER NOT NULL DEFAULT 0 CHECK (notified IN (0, 1)),
    notify_error   TEXT,
    triggered_at   TEXT    NOT NULL
);

CREATE INDEX idx_alerts_scrap  ON price_alerts (scrap_id);
CREATE INDEX idx_events_alert  ON alert_events (alert_id, triggered_at);
