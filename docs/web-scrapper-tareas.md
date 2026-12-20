El producto es un web-scrapper-manager. 
Su objetivo es poder hacer analisis de webs, obtener datos de productos y precios, obtener minimos y maximos y poder visualizar la informacion comodamente
Se encontrara en un contenedor más de docker, asociado a una IP
Presentara una web, con autenticacion y una base de datos ligera.
Se conectara a internet usando la vpn disponible gracias al servicio de gluetun
Debe permitir al usuario
- Presentar una URL que scrapear, los atributos de DOM necesarios para realizar las navegaciones y los atributos de DOM donde encontrar la informacion
- Programar un scrap recurrente
- Visualizar sus scraps. Podra ver un listado en bruto de los datos, asi como poder facilmente ver precios minimos y de interes
- Activar avisos por telegram si un precio alcanza un limite dado
- Eliminar sus scraps
- Eliminar datos antiguos de scraps
- Deshabilitar sus scraps

Analiza el producto y plantea todas las preguntas que necesites para la implementacion.
Una vez respondidas:
Realiza un plan de implementacion del producto. Separalo en fases.
Para cada fase, establece cuales son los hitos que se van a cumplir, y si es posible añade test para comprobar retroactivamente que se se cumplen.
Para la interfaz, utiliza colores oscuros y asegura que se ve correctamente en movil y en escritorio. Si lo ves necesario, para movil haz una interfaz mas sencilla donde se vea un resumen de la informacion
Utiliza angular 22 para el front end, con signals y test automaticos
Utiliza nodejs para el backend
Utiliza SQLite para la base de datos. Haz un diagrama entidad relacion que debes añadir a la documentacion del producto.
Usa el repositorio git actual para el producto, y ve haciendo commit incrementales y atomicos con los cambios
---

# Tareas pendientes

Origen: **plan** = pendiente del plan de implementación (`web-scrapper-manager/docs/plan-implementacion.md`);
**inferida** = detectada al analizar el proyecto. Cada tarea indica cómo se comprueba que está
bien hecha. Al completarse, se registra en `web-scrapper-tareas-hechas.md` y su commit lleva el ID.

| ID | Origen | Tarea | Criterio de comprobación |
|----|--------|-------|--------------------------|
| T01 | plan (H4.3) | Test e2e de layout con Playwright: 360×740 y 1366×768 sin scroll horizontal y con tema oscuro. | `frontend/e2e/layout.spec.ts` pasa en ambos viewports. |
| T02 | plan (H5.3, F5) | Test e2e de visualización: en 360 px se ve la vista simplificada con mínimo y último; en 1366 px, la tabla. | `frontend/e2e/visualization.spec.ts` pasa. Depende de T07. |
| T03 | plan (F7) | Test e2e de borrado: confirmar y cancelar desde la interfaz. | `frontend/e2e/delete.spec.ts` pasa. Depende de T06. |
| T04 | plan (F9, H9.2) | Script `scripts/e2e-flow.sh`: crear scrap → ejecutar → resumen → aviso → borrar, contra el backend con fixture HTML y bot simulado. | El script termina con código 0 y muestra cada paso. |
| T05 | plan (F6) | UI de avisos: alta/edición/borrado de reglas de precio y configuración de Telegram (chat_id, activación, prueba). | Tests unitarios del componente y del store; flujo verificado en el backend. |
| T06 | plan (F7) | UI de borrado de scrap y de purga manual (por scrap o global), con confirmación y opción de borrar historial. | Tests unitarios del componente de confirmación y de las llamadas a la API. |
| T07 | plan (H5.3, F5) | Lista de scraps con tarjeta de resumen: mínimo y último precio, visible sin entrar al detalle. | Test de API (la lista incluye `min`/`last`) y test del componente de tarjeta. |
| T08 | plan (F5) | Componente de tarjeta de resumen que formatea precios con la moneda y el separador del scrap. | Test unitario del componente con separador `,` y `.`. |
| T09 | plan (F3.9) | Aviso visible al crear un scrap sobre robots.txt y términos de uso. | Test del formulario: el aviso aparece y debe aceptarse antes de guardar. |
| T10 | plan (F4.4) | Diagnóstico de salida por VPN al arrancar: se registra en el log la IP directa y la del proxy. | Test con dobles de que el arranque llama al diagnóstico y registra el resultado. |
| T11 | plan (F8) | Navegador headless (Playwright Chromium) para webs con JavaScript y pasos `click`. Opcional. | Fuera de este lote: no iniciado. |
| T12 | inferida (bug) | `scripts/smoke.sh` consulta `/api/diagnostics/egress` sin sesión; desde la fase 1 eso responde 401 y el humo falla. | El script se ejecuta con éxito contra el contenedor y tiene un test que valida su lógica. |
| T13 | inferida | `LOG_LEVEL` (compose y plan 8.3) se lee pero no tiene efecto. Implementar un logger con niveles. | Tests: con `LOG_LEVEL=warn` no se escriben `info`. |
| T14 | inferida | Sin tests de las rutas de alertas ni de Telegram (validación, 404 ajeno, token nunca expuesto). | `test/alerts.api.test.js` pasa. |
| T15 | inferida | Sin tests del arranque (`services.startBackground`): el scheduler registra los scraps habilitados y el job de retención se programa. | `test/startup.test.js` pasa. |
| T16 | inferida | Rate limit de login sólo probado en unidad; falta la prueba HTTP (429 con `Retry-After`). | `test/auth.ratelimit.api.test.js` pasa. |
| T17 | inferida | Las sesiones están en memoria: reiniciar el contenedor obliga a entrar de nuevo. Persistirlas en SQLite. | Test: una sesión creada con una instancia de la store sigue válida en otra instancia sobre la misma base. |
| T18 | inferida | El contenedor no define `TZ`: los crons corren en UTC y la hora de disparo no coincide con la local. | `docker-compose.yml` define `TZ` y el test de configuración lo recoge. |
| T19 | inferida (seguridad) | Los scraps pueden apuntar a hosts de la LAN o al loopback del contenedor (SSRF). Bloquear IP literales y nombres locales. | Tests: `127.0.0.1`, `10.x`, `192.168.x`, `localhost` se rechazan con 400; `example.com` se acepta. |
| T20 | inferida | Sin clave de item, la identidad entre ejecuciones es inestable; el plan pide un aviso y no existe. | La ejecución registra `warning` cuando no hay clave; test del motor. |
| T21 | inferida | `ng serve` no tiene proxy hacia la API; el README lo deja como pendiente. | `proxy.conf.json` existe y `angular.json` lo usa en `serve`; se comprueba con `ng build` y un test de configuración. |

Notas de alcance: T11 queda fuera de este lote. Si una tarea no se completa, su fila
se marca como pendiente en lugar de darla por hecha.
