-- Scraps: definición, pasos de navegación, campos a extraer, ejecuciones y datos.

CREATE TABLE scraps (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id                 INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name                    TEXT    NOT NULL,
    start_url               TEXT    NOT NULL,
    cron_expression         TEXT,
    enabled                 INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
    retention_days          INTEGER NOT NULL DEFAULT 90 CHECK (retention_days BETWEEN 1 AND 3650),
    request_delay_ms        INTEGER NOT NULL DEFAULT 1000 CHECK (request_delay_ms BETWEEN 0 AND 60000),
    price_decimal_separator TEXT    NOT NULL DEFAULT ',' CHECK (price_decimal_separator IN (',', '.')),
    currency                TEXT,
    created_at              TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at              TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE scrap_steps (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    scrap_id  INTEGER NOT NULL REFERENCES scraps(id) ON DELETE CASCADE,
    position  INTEGER NOT NULL,
    action    TEXT    NOT NULL CHECK (action IN ('follow', 'paginate')),
    selector  TEXT    NOT NULL,
    max_pages INTEGER NOT NULL DEFAULT 1 CHECK (max_pages BETWEEN 1 AND 500),
    UNIQUE (scrap_id, position)
);

CREATE TABLE scrap_fields (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    scrap_id              INTEGER NOT NULL REFERENCES scraps(id) ON DELETE CASCADE,
    name                  TEXT    NOT NULL,
    selector              TEXT    NOT NULL,
    attribute             TEXT    NOT NULL DEFAULT 'textContent',
    value_type            TEXT    NOT NULL DEFAULT 'text' CHECK (value_type IN ('text', 'price', 'number')),
    is_item_key           INTEGER NOT NULL DEFAULT 0 CHECK (is_item_key IN (0, 1)),
    is_price_of_interest  INTEGER NOT NULL DEFAULT 0 CHECK (is_price_of_interest IN (0, 1)),
    UNIQUE (scrap_id, name)
);

CREATE TABLE scrap_runs (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    scrap_id       INTEGER NOT NULL REFERENCES scraps(id) ON DELETE CASCADE,
    status         TEXT    NOT NULL CHECK (status IN ('running', 'ok', 'error', 'skipped')),
    trigger        TEXT    NOT NULL CHECK (trigger IN ('cron', 'manual')),
    started_at     TEXT    NOT NULL,
    finished_at    TEXT,
    items_count    INTEGER NOT NULL DEFAULT 0,
    error_message  TEXT
);

CREATE TABLE scraped_items (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id      INTEGER NOT NULL REFERENCES scrap_runs(id) ON DELETE CASCADE,
    scrap_id    INTEGER NOT NULL REFERENCES scraps(id) ON DELETE CASCADE,
    item_key    TEXT,
    source_url  TEXT,
    captured_at TEXT    NOT NULL
);

CREATE TABLE item_values (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id       INTEGER NOT NULL REFERENCES scraped_items(id) ON DELETE CASCADE,
    field_id      INTEGER NOT NULL REFERENCES scrap_fields(id) ON DELETE CASCADE,
    raw_text      TEXT,
    numeric_value REAL
);

CREATE INDEX idx_steps_scrap        ON scrap_steps (scrap_id);
CREATE INDEX idx_fields_scrap       ON scrap_fields (scrap_id);
CREATE INDEX idx_runs_scrap         ON scrap_runs (scrap_id, started_at);
CREATE INDEX idx_items_scrap_time   ON scraped_items (scrap_id, captured_at);
CREATE INDEX idx_items_scrap_key    ON scraped_items (scrap_id, item_key);
CREATE INDEX idx_values_field_num   ON item_values (field_id, numeric_value);
CREATE INDEX idx_values_item        ON item_values (item_id);
