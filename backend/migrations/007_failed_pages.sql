-- #9: última página leída por una ejecución sin resultados, comprimida con gzip.

CREATE TABLE failed_pages (
    run_id   INTEGER PRIMARY KEY REFERENCES scrap_runs(id) ON DELETE CASCADE,
    scrap_id INTEGER NOT NULL REFERENCES scraps(id) ON DELETE CASCADE,
    html_gz  BLOB    NOT NULL
);

CREATE INDEX idx_failed_pages_scrap ON failed_pages (scrap_id, run_id);
