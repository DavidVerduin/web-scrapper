# Web Scrapper
Hereda `~/projects/CLAUDE.md` (convenciones del ecosistema). Aquí solo lo específico.
- Estructura: `backend/` (Node 22, SQLite), `frontend/` (Angular 22), `wiki/` (explicacion, tecnica, historial), `docs/` (planes históricos, fuente de la migración a la wiki).
- Arranque: `docker compose up` (autónomo). Con VPN: override `docker-compose.vpn.yml` (red externa `media-server_default`).
- Tests: `cd backend && npm test`; frontend `cd frontend && npm test` y e2e Playwright `npm run e2e`; `scripts/smoke.sh` contra contenedor real.
- Proyecto independiente, nombre canónico `web-scrapper`. No depende de `media-server` salvo la VPN opcional.
- Flujo de tareas: skills `/feature` y `/bugfix`. Cada PR rellena `wiki/historial.md`.
