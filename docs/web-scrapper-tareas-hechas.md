# Tareas hechas — web-scrapper-manager

Registro de cada tarea completada, en orden. Cada entrada indica el ID de
`web-scrapper-tareas.md`, el commit, la comprobación realizada y los tests añadidos.

Formato:

```
## YYYY-MM-DD · TNN · título
- Commit: <hash corto>
- Comprobación: <qué se verificó y cómo>
- Tests: <ficheros nuevos o modificados>
```

---

## 2026-12-14 · T12 · smoke.sh inicia sesión antes de consultar la salida por VPN
- Commit: el que lleva "T12" en el mensaje (`git log --grep=T12`)
- Comprobación: el diagnóstico de salida devolvía 401 sin sesión, así que el humo fallaba. Se confirmó con curl contra el contenedor (401). Al corregir, el script inicia sesión y lo ejecuté en vivo: health ok, egress 200 con `viaVpn: true`. Durante la prueba encontré y corregí un bug propio: la variable `jar` era local y el trap de salida fallaba con `set -u`.
- Tests: `backend/test/smoke.script.test.js` (2 casos con un doble de curl: contraseña correcta → OK; incorrecta → código 4 sin llamar al diagnóstico).

## 2026-12-14 · T14 · Tests de API de avisos y Telegram
- Commit: el que lleva "T14" en el mensaje (`git log --grep=T14`)
- Comprobación: se ejecutan las rutas reales (app con base en memoria). Cubren: avisos con precio de interés por defecto, validación con errores por campo, 404 ante un scrap de otra cuenta, field_id ajeno rechazado, CRUD y borrado, configuración de Telegram sin exponer el token (se busca el valor literal en las respuestas), chat_id inválido, envío de prueba y 409 sin token.
- Tests: `backend/test/alerts.api.test.js` (9 casos).

## 2026-12-14 · T16 · Rate limit de login probado por HTTP
- Commit: el que lleva "T16" en el mensaje (`git log --grep=T16`)
- Comprobación: tras 3 fallos, el cuarto intento (incluso con la contraseña correcta) responde 429 con `Retry-After` entre 1 y 30 s. Un login correcto antes del límite reinicia el contador.
- Tests: `backend/test/auth.ratelimit.api.test.js` (2 casos).

## 2026-12-14 · T19 · Protección SSRF en el scraping
- Commit: el que lleva "T19" en el mensaje (`git log --grep=T19`)
- Comprobación: `assertAllowedTarget` rechaza loopback, redes privadas (10/8, 172.16/12, 192.168/16), CGNAT, link-local (incluido 169.254.169.254), IPv4 en entero o abreviada (el parser las normaliza), localhost y nombres `.local`/`.internal`, IPv6 literales, y esquemas distintos de http/https. Cada redirección se valida a mano (`redirect: manual`, máximo 5). Se cablea en producción tanto para el endpoint de prueba como para el programador; un test de arranque comprueba que el fetch real rechaza 127.0.0.1 y 192.168.1.1.
- Limitación documentada: un nombre DNS público que resuelva a IP privada no se detecta, porque la resolución la hace el proxy.
- Tests: `backend/test/guard.test.js` (25 casos) y `backend/test/services.wiring.test.js` (2 casos).

## 2026-12-14 · T18 · Zona horaria del servicio (TZ)
- Commit: el que lleva "T18" en el mensaje (`git log --grep=T18`)
- Comprobación: el servicio no definía `TZ`, así que los crons se evaluaban en UTC. Se añade `TZ=${FLARESOLVERR_TZ}`, la misma variable que los demás contenedores del stack. El test lee el compose real y comprueba también puerto, proxy, volumen y la espera al healthcheck de gluetun.
- Tests: `backend/test/compose.config.test.js` (2 casos). Nota: el helper de test ahora monta la raíz del repo para que el test pueda leer el compose.

## 2026-12-14 · T13 · LOG_LEVEL con efecto real
- Commit: el que lleva "T13" en el mensaje (`git log --grep=T13`)
- Comprobación: se añade un logger con niveles error/warn/info/debug. `LOG_LEVEL` se lee en la configuración y se pasa a los servicios y a la app. Con `warn` no se escriben info ni debug; un valor desconocido avisa y usa info.
- Tests: `backend/test/log.test.js` (5 casos).

## 2026-12-14 · T20 · Aviso cuando la identidad entre ejecuciones es inestable
- Commit: el que lleva "T20" en el mensaje (`git log --grep=T20`)
- Comprobación: sin campo clave, cada ejecución registra un aviso en el log y en el resultado. Con clave, pero con items sin valor en ella, se avisa con el número de items afectados. Con clave completa no hay avisos.
- Tests: `backend/test/engine.warnings.test.js` (4 casos). Nota: la comprobación sobre el log usa un sumidero propio; el aviso no se persiste en la base (quedaría como línea del log).

## 2026-12-14 · T17 · Sesiones persistentes en SQLite
- Commit: el que lleva "T17" en el mensaje (`git log --grep=T17`)
- Comprobación: las sesiones se guardan en la tabla `sessions` (migración 004) con el hash SHA-256 del token, nunca en claro. Un test cierra la base y la reabre, como tras un reinicio, y la sesión sigue válida. Logout borra la fila; las sesiones caducadas no son válidas; el borrado del usuario las elimina en cascada.
- Tests: `backend/test/sessions.persist.test.js` (4 casos); `migrations.test.js` actualizado con la migración y la tabla nuevas.

## 2026-12-14 · T15 · Tests del arranque del servicio
- Commit: el que lleva "T15" en el mensaje (`git log --grep=T15`)
- Comprobación: `startBackground` registra sólo los scraps habilitados con cron (no los deshabilitados ni los que no tienen cron); programa el job de retención; `stopBackground` deja cero tareas; una expresión de retención inválida falla en el arranque y no se ignora en silencio.
- Tests: `backend/test/startup.test.js` (3 casos).

## 2026-12-14 · T10 · Diagnóstico de salida al arrancar
- Commit: el que lleva "T10" en el mensaje (`git log --grep=T10`)
- Comprobación: al arrancar con proxy, el servicio compara la IP directa con la del proxy y lo registra en el log: info si sale por VPN; warn si ambas IP son iguales o si el servicio de eco falla. No bloquea el arranque ni lanza errores.
- Tests: `backend/test/egress.startup.test.js` (3 casos con dobles).

## 2026-12-14 · T07 · Lista de scraps con mínimo y último precio (API)
- Commit: el que lleva "T07" en el mensaje (`git log --grep=T07 --oneline`, primer commit)
- Comprobación: `GET /api/scraps` incluye `price: {min, last, currency, separator}` calculado con el mismo resumen del detalle. Un scrap sin datos muestra nulos, no ceros. La parte de interfaz (tarjeta) va en un commit posterior con su ID.
- Tests: `backend/test/scraps.list.summary.test.js` (2 casos).

## 2026-12-14 · T08 · Tarjeta de resumen con formato de precio del scrap
- Commit: el que lleva "T08" en el mensaje (`git log --grep=T08`)
- Comprobación: `PriceSummaryComponent` muestra mínimo y último con la moneda y el separador del scrap; con `,` → `1.234,50 EUR`, con `.` → `1,234.50 USD`; sin datos, guiones y nunca ceros.
- Tests: `frontend/src/app/features/scraps/price-summary.component.spec.ts` (3 casos).

## 2026-12-14 · T07 (interfaz) · La lista muestra mínimo y último en cada tarjeta
- Commit: el que lleva "T07 (interfaz)" en el mensaje (`git log --grep="T07 (interfaz)"`)
- Comprobación: cada tarjeta de la lista usa `app-price-summary` con los datos de `GET /api/scraps`, sin entrar al detalle. Suite de frontend en verde (20 tests). Pendiente de verificar a ojo en 360 px (ver T01).
- Tests: cubierto por `scraps.list.summary.test.js` (backend) y `price-summary.component.spec.ts`.

## 2026-12-14 · T21 · Proxy de desarrollo para ng serve
- Commit: el que lleva "T21" en el mensaje (`git log --grep=T21`)
- Comprobación: `frontend/proxy.conf.json` reenvía `/api` a `http://127.0.0.1:4100` y `angular.json` lo usa en `serve`. El build de producción sigue compilando. El README deja de decir que el proxy no existe.
- Tests: `backend/test/frontend.config.test.js` (2 casos). El arranque real de `ng serve` no se ha probado en este entorno.

## 2026-12-14 · T09 · Aviso de robots.txt y términos al crear un scrap
- Commit: el que lleva "T09" en el mensaje (`git log --grep=T09`)
- Comprobación: al crear un scrap se muestra el aviso y una casilla de confirmación. Sin marcarla no se llama a la API (el error aparece en `acceptTerms`). Al editar un scrap existente el aviso no aparece.
- Tests: `frontend/src/app/features/scraps/scrap-form.component.spec.ts` (3 casos). Suite de frontend: 23 tests en verde.

## 2026-12-14 · T06 · Borrado de scrap y purga desde la interfaz, con confirmación
- Commit: el que lleva "T06" en el mensaje (`git log --grep=T06`)
- Comprobación: en el detalle, "Borrar scrap" y "Purgar datos" abren un panel de confirmación; sin pulsar confirmar no se llama a la API. Cancelar no hace nada. La purga permite marcar el borrado del historial (`deleteRuns`). La lista tiene "Purgar datos de todos" con la misma confirmación. Build de producción compila.
- Tests: `confirm-panel.component.spec.ts` (3 casos) y `scrap-detail.component.spec.ts` (5 casos). Suite de frontend: 31 tests en verde.
- Pendiente: prueba e2e de estos flujos en navegador (T03).

## 2026-12-14 · T05 · Interfaz de avisos de precio y de Telegram
- Commit: el que lleva "T05" en el mensaje (`git log --grep=T05`)
- Comprobación: el detalle de cada scrap incluye el panel de avisos (alta con dirección, umbral y enfriamiento; lista; borrado). Hay una pantalla "Telegram" con chat de destino, activación y prueba; el token nunca se muestra y, sin token en el servidor, se avisa. El build de producción compila. Ajuste durante la prueba: el campo de chat acepta espacios alrededor, como el backend.
- Tests: `alerts-panel.component.spec.ts` (4 casos) y `telegram-settings.component.spec.ts` (4 casos). Suite de frontend: 39 tests en verde.
- Pendiente: prueba en navegador de estos flujos.

## 2026-12-14 · T04 · Script e2e del flujo completo
- Commit: el que lleva "T04" en el mensaje (`git log --grep=T04`)
- Comprobación: `scripts/e2e-flow.sh` arranca el backend real (proceso aparte) y ejecuta 11 pasos: arranque, login, crear scrap con paginación, ejecutar (7 items en 3 páginas), resumen (mínimo 45,50 y máximo 1.234,56), configurar Telegram, crear aviso, cruce con un único mensaje a un bot simulado, ejecución dentro del cooldown sin repetir, historial de avisos y borrado. Salida real: "Flujo e2e completado: 11 pasos OK", código 0. Si no hay Node 22 en el host, lo ejecuta en un contenedor.
- Nota: para que el scrap lea el sitio de fixtures en 127.0.0.1 hace falta `SCRAPER_ALLOW_PRIVATE_TARGETS=1`. Está apagado por defecto y avisa en el log; el test de servicios comprueba que sin él el guard bloquea.
- Tests: `scripts/e2e/flow.js` (el propio script es la prueba) y `backend/test/services.wiring.test.js` (caso con el interruptor).

## 2026-12-14 · T01 · Test e2e de layout (360×740 y 1366×768)
- Commit: el que lleva "T01" en el mensaje (`git log --grep=T01`)
- Comprobación: Playwright levanta el backend real con el build de Angular y prueba en ambos viewports: login y lista sin scroll horizontal (`scrollWidth − clientWidth ≤ 0`), fondo oscuro (`rgb(13, 13, 13)`), y detalle sin desbordamiento. Ejecutado con `scripts/e2e-ui.sh`: 5 pasos de layout OK.
- Tests: `frontend/e2e/layout.spec.ts`, `frontend/e2e/helpers.ts`, `frontend/playwright.config.ts`, imagen `frontend/e2e/Dockerfile`, script `scripts/e2e-ui.sh`.
- Nota: no se ha hecho una prueba negativa (un layout roto que deba fallar). La comprobación demuestra que la medición funciona, pero no que detecte cualquier desbordamiento.

## 2026-12-14 · T02 · Test e2e de visualización: móvil y escritorio
- Commit: el que lleva "T02" en el mensaje (`git log --grep=T02`)
- Comprobación: en 360 px, la lista muestra la tarjeta con "Mínimo" y "Último" (`app-price-summary`) sin entrar al detalle. En 1366 px, el detalle muestra la tabla "Datos en bruto". Ejecutado con `scripts/e2e-ui.sh`.
- Tests: `frontend/e2e/visualization.spec.ts` (2 casos).

## 2026-12-14 · T03 · Test e2e de borrado: confirmar y cancelar
- Commit: el que lleva "T03" en el mensaje (`git log --grep=T03`)
- Comprobación: en el navegador, "Borrar scrap" abre la confirmación; "Cancelar" cierra sin borrar (la API sigue devolviendo el scrap); "Sí, borrar scrap" lo borra, vuelve a la lista y la API responde 404. Ejecutado con `scripts/e2e-ui.sh`.
- Tests: `frontend/e2e/delete.spec.ts`.
