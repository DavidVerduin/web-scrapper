# Web Scrapper
Hereda `~/projects/CLAUDE.md` (convenciones del ecosistema). Aquí solo lo específico.
- Estructura: `backend/` (Node 22, SQLite), `frontend/` (Angular 22), `wiki/` (explicacion, tecnica, historial), `docs/` (planes históricos, fuente de la migración a la wiki).
- Arranque: `docker compose up` (autónomo) o por el compose de `media-server` (con VPN gluetun).
- Tests: `cd backend && npm test`; frontend `cd frontend && npm test` y e2e Playwright `npm run e2e`; `scripts/smoke.sh` contra contenedor real.
- Nombre canónico: `web-scrapper` (la carpeta aún se llama `web-scrapper-manager` hasta la reestructuración).
- Flujo de tareas: skills `/feature` y `/bugfix`. Cada PR rellena `wiki/historial.md`.
