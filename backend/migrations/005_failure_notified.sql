-- T25: 1 si ya se avisó por Telegram del fallo actual del scrap. Vuelve a 0 al recuperarse.

ALTER TABLE scraps ADD COLUMN failure_notified INTEGER NOT NULL DEFAULT 0 CHECK (failure_notified IN (0, 1));
