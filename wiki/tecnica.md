# Web Scrapper — Técnica

## Stack
- Backend: Node.js 22, SQLite (`better-sqlite3`), `cheerio` para el DOM estático, `cron-parser`, `bcryptjs`.
- Frontend: Angular 22 con signals, tema oscuro, responsive. Comparte letras, radios y paleta «Noche» con Ogacount y Ogaspendio; el gráfico es SVG propio, sin librerías. Se compila en el Dockerfile y lo sirve el propio backend.
- Contenedor: Dockerfile multi-etapa (web → deps → runtime), usuario no root, `HEALTHCHECK` en `/api/health`, datos en el volumen `/data`.

## Modelo de datos
Tablas: `users`, `telegram_settings`, `scraps`, `scrap_steps`, `scrap_fields`, `scrap_runs`, `scraped_items`, `item_values`, `price_alerts`, `alert_events`, `failed_pages`. Borrar un scrap borra en cascada todo lo suyo (`PRAGMA foreign_keys = ON`).
Diagrama ER y reglas de integridad: ver el fichero fuente `docs/modelo-datos.md` del repo.

## Decisiones (ADR resumidos)
| Decisión | Motivo |
|---|---|
| Sesiones en SQLite (T17) | Reiniciar el contenedor no obliga a volver a entrar. |
| Protección SSRF (T19): se rechazan IP literales y nombres locales | Evitar que un scrap apunte a la LAN o al loopback. |
| Al editar, los campos se reconocen por su `id` y, si no lo traen, por su nombre (#18) | Cambiar el nombre de un campo conserva sus avisos y sus valores históricos. |
| Quitar un campo con lecturas o avisos pide confirmación, y lo que se perdería se cuenta al guardar (#20) | Es un borrado sin vuelta atrás, y puede haber lecturas nuevas desde que se abrió el formulario. |
| Avisos con `armed` y `cooldown_hours` | Avisar una vez por cruce, no en cada ejecución. |
| `below`: `valor <= umbral`; `above`: `valor >= umbral` | Semántica inclusiva, sobre mínimo/máximo del campo en la ejecución. |
| Retención: se borran items con `captured_at < now − retention_days` | El dato justo en el límite se conserva. |
| Token del bot en `.env`, no en BD | Secretos fuera de datos y de git. |
| `TZ` definida en el compose (T18) | Los crons corren en hora local. |
| Máximo de 15 MB por página (#5) | Frenar páginas desmedidas sin dejar fuera las reales, que pasan de 6 MB. |
| Las páginas se analizan en un hilo aparte, de una en una, con tope de 512 MB y 30 s (#12) | El documento ocupa muchas veces lo que pesa la página. Una muy densa, o un recorrido de varias grandes, agotaba la memoria y tumbaba el servicio; ahora solo falla esa ejecución. |
| De cada página se guarda lo leído, no el documento (#12) | El gasto de memoria no crece con el número de páginas del recorrido. |
| Una línea por campo de precio en un único eje, con un color fijo por campo (#14) | Se comparan de un vistazo y ocultar una no cambia el color de las demás. Los colores están comprobados para daltonismo y contraste. |
| El umbral de un aviso solo se dibuja si está cerca de los precios (#14) | Uno lejano obligaría a ampliar la escala y aplanaría las líneas. |
| Los avisos por porcentaje y por mínimo se comparan con el precio que había al crearlos o con el último avisado, no con la lectura anterior (#16) | Una bajada lenta, o una que llega dentro del margen entre avisos, también acaba avisando. |
| Un único reintento, al minuto, si no hay ningún resultado (#5) | Hay sitios que a veces responden 200 sin el contenido. |
| Con más de un número en el texto no hay precio (#7) | Mejor un hueco con el texto original que un precio inventado. |
| Avisos pendientes en BD, reintento cada 10 min durante 24 h (#7) | Telegram sale por la VPN: si cae, el aviso no se pierde aunque se reinicie el servicio. |
| La página de una ejecución fallida se descarga como texto adjunto, nunca como HTML (#9) | Es contenido de otra web: abierta dentro de la aplicación podría actuar con la sesión del usuario. |
| Rate limit de login (429 + `Retry-After`) | Frenar fuerza bruta. |
| Salida solo por proxy de gluetun; diagnóstico de IP al arrancar (T10) | Garantizar que el tráfico sale por la VPN. |

## Pruebas
- Backend: `cd backend && npm test`. Frontend: unitarios Vitest y e2e Playwright (360×740 y 1366×768).
- Scripts: `scripts/smoke.sh` (contenedor real), `scripts/e2e-flow.sh` (flujo completo con fixture y bot simulado), `scripts/e2e-ui.sh` (navegador).

## Operación
- Arranque: `docker compose up -d` (proyecto autónomo); interfaz en el puerto 4100. Salida por VPN opcional con `docker-compose.vpn.yml` (red externa `media-salida`, proxy de gluetun).
- Despliegue: el CI publica `ghcr.io/<usuario>/web-scrapper` y Watchtower actualiza el contenedor.
- Contraseña de admin: `WEB_SCRAPPER_ADMIN_PASSWORD`; si está vacía se genera una y se muestra una sola vez en el log.
