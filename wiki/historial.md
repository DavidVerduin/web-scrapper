# Web Scrapper — Historial

Un bloque por cambio. A partir del flujo nuevo, cada entrada enlaza su PR y sus métricas de tokens. Las anteriores (T01–T23) se migran desde `docs/` y enlazan a su commit (`git log --grep=Tnn`).

| Fecha | Tarea | Cambio | PR / commit | Tokens |
|---|---|---|---|---|
| 2026-12-28 | #20 | Quitar un campo que tiene lecturas o avisos pide confirmación antes de guardar, y se puede recuperar | rama `feat/20-confirmar-quitar-campo` | — |
| 2026-12-28 | #18 | Cambiar el nombre de un campo ya no borra sus lecturas ni sus avisos | rama `fix/18-renombrar-campo` | — |
| 2026-12-28 | #16 | Avisos por bajada en porcentaje y por mínimo histórico, además del precio fijo; cada uno dice a qué precio saltaría y se ve en el gráfico | rama `feat/16-avisos-relativos` | — |
| 2026-12-28 | #14 | Interfaz rediseñada, con el estilo de Ogacount y Ogaspendio; gráfico con una línea por campo de precio y el umbral del aviso; cada aviso dice qué precio vigila y cuánto le falta | rama `feat/14-interfaz` | — |
| 2026-12-28 | #12 | Las páginas se analizan en un hilo aparte con límite de memoria y de tiempo: una muy pesada hace fallar su ejecución, no el servicio | rama `fix/12-analisis-aislado` | — |
| 2026-12-28 | — | Análisis de mejoras y de rendimiento: ver «Mejoras pendientes» | rama `docs/mejoras-y-rendimiento` | — |
| 2026-12-28 | #9 | Si una ejecución no encuentra nada se guarda la página leída, que se puede descargar desde el detalle del scrap | rama `feat/9-pagina-fallida` | — |
| 2026-12-28 | #7 | Los avisos que no se pudieron enviar se reintentan 24 horas, un texto con varios números ya no se guarda como precio, los errores no muestran los parámetros de la URL y una ejecución cortada por un reinicio se cierra como error | rama `fix/7-fiabilidad` | — |
| 2026-12-28 | #5 | El límite de tamaño por página pasa de 5 a 15 MB (la de Meliá ocupa más de 6) y una ejecución sin resultados se reintenta una vez al minuto | rama `fix/5-paginas-grandes` | — |
| 2026-12-28 | #3 | Seguridad: contraseña de 12 caracteres o más y orden para cambiarla, comprobación de a dónde apunta cada nombre, cabeceras, origen y contenedor sin privilegios | rama `fix/3-seguridad` | — |
| 2026-12-23 | T25 | Aviso por Telegram cuando una ejecución programada falla o deja sin precio un campo vigilado | rama `feat/T25-aviso-fallos` | — |
| 2026-12-22 | T24 | Ante un HTTP 403 se reintenta una vez con cabeceras de navegador y el error identifica quién bloquea. Sustituye el criterio de T23 de no reintentar | rama `fix/T24-http-403` | — |
| 2026-12-14 | T12 | smoke.sh inicia sesión antes de consultar la salida por VPN | `git log --grep=T12` | — |
| 2026-12-14 | T14 | Tests de API de avisos y Telegram | `git log --grep=T14` | — |
| 2026-12-14 | T16 | Rate limit de login probado por HTTP | `git log --grep=T16` | — |
| 2026-12-14 | T19 | Protección SSRF en el scraping | `git log --grep=T19` | — |
| 2026-12-14 | T18 | Zona horaria del servicio (TZ) | `git log --grep=T18` | — |
| 2026-12-14 | T13 | LOG_LEVEL con efecto real | `git log --grep=T13` | — |
| 2026-12-14 | T20 | Aviso cuando la identidad entre ejecuciones es inestable | `git log --grep=T20` | — |
| 2026-12-14 | T17 | Sesiones persistentes en SQLite | `git log --grep=T17` | — |
| 2026-12-14 | T15 | Tests del arranque del servicio | `git log --grep=T15` | — |
| 2026-12-14 | T10 | Diagnóstico de salida al arrancar | `git log --grep=T10` | — |
| 2026-12-14 | T07 | Lista de scraps con mínimo y último precio (API) | `git log --grep=T07` | — |
| 2026-12-14 | T08 | Tarjeta de resumen con formato de precio del scrap | `git log --grep=T08` | — |
| 2026-12-14 | T07 (interfaz) | La lista muestra mínimo y último en cada tarjeta | `git log --grep=T07` | — |
| 2026-12-14 | T21 | Proxy de desarrollo para ng serve | `git log --grep=T21` | — |
| 2026-12-14 | T09 | Aviso de robots.txt y términos al crear un scrap | `git log --grep=T09` | — |
| 2026-12-14 | T06 | Borrado de scrap y purga desde la interfaz, con confirmación | `git log --grep=T06` | — |
| 2026-12-14 | T05 | Interfaz de avisos de precio y de Telegram | `git log --grep=T05` | — |
| 2026-12-14 | T04 | Script e2e del flujo completo | `git log --grep=T04` | — |
| 2026-12-14 | T01 | Test e2e de layout (360×740 y 1366×768) | `git log --grep=T01` | — |
| 2026-12-14 | T02 | Test e2e de visualización: móvil y escritorio | `git log --grep=T02` | — |
| 2026-12-14 | T03 | Test e2e de borrado: confirmar y cancelar | `git log --grep=T03` | — |

## Hecho después (sin entrada propia en el registro antiguo)
- T22 · Programación por frecuencias más intuitiva y T23 · diagnóstico de HTTP 403 (commit `01ea4c8`).
