# Web Scrapper Manager — Plan de implementación

Basado en `preguntas-y-supuestos.md` y `modelo-datos.md`. Cada fase termina con
hitos verificables y tests que los comprueban. Cada hito se cierra con uno o
más commits atómicos en este repositorio.

Estructura prevista:

```
web-scrapper-manager/
├── backend/          Node.js (API, motor de scraping, cron, Telegram)
├── frontend/         Angular 22 (signals, tests automáticos)
├── docs/             Documentación, modelo de datos, plan
├── Dockerfile        Imagen propia (se construye desde este repo)
└── README.md
```

Convenciones:
- Commits en formato `tipo(ámbito): descripción`, uno por cambio lógico.
- Cada commit deja los tests en verde.
- Todo lo que dependa de Internet o Telegram se prueba con dobles (mocks) o con fixtures HTML locales.

---

## Fase 0 — Esqueleto del producto y despliegue

**Objetivo:** que el producto arranque en Docker, con la estructura del repo y
el tráfico saliente pasando por gluetun.

**Trabajo**
- Crear estructura de carpetas y `README.md` del producto.
- Ignorar `web-scrapper-manager/data/` en `.gitignore`.
- Backend mínimo (`GET /api/health`) y frontend vacío que sirve la app.
- `Dockerfile` multi-etapa y servicio `web-scrapper-manager` en `docker-compose.yml`, con puerto `4100`, variable `HTTP_PROXY=http://gluetun:8888` y volumen de datos.
- Health check del contenedor.

**Hitos**
- H0.1 El contenedor arranca y `/api/health` responde 200.
- H0.2 La petición de diagnóstico de IP sale por el proxy de gluetun y devuelve una IP distinta a la del host.
- H0.3 `data/` no aparece en `git status` tras arrancar.

**Tests**
- `backend/test/health.test.js`: la ruta responde 200 con el cuerpo esperado.
- `backend/test/egress.test.js` (integración, se omite sin gluetun): IP vía proxy ≠ IP directa.
- Script `scripts/smoke.sh`: `docker compose up -d web-scrapper-manager` y `curl` al health check.

---

## Fase 1 — Base de datos y autenticación

**Objetivo:** persistencia SQLite con migraciones y acceso protegido.

**Trabajo**
- Sistema de migraciones versionadas (`backend/migrations/001_init.sql`, …) y tabla `schema_migrations`.
- Activar `PRAGMA foreign_keys = ON` y WAL en cada conexión.
- Tablas `users` y `telegram_settings` (resto del modelo en fases siguientes).
- Primer arranque: crear usuario administrador si no existe ninguno.
- Login/logout con cookie `HttpOnly` y `SameSite=Strict`; middleware de autenticación en `/api/*`.
- Limitar intentos de login (rate limit simple por IP).

**Hitos**
- H1.1 Las migraciones se aplican una vez y son idempotentes.
- H1.2 Sin sesión, `/api/*` responde 401.
- H1.3 Con credenciales correctas, la sesión permite acceder; con incorrectas, 401.
- H1.4 La contraseña nunca aparece en claro en la base ni en las respuestas.

**Tests**
- `migrations.test.js`: aplicar dos veces no falla; el esquema coincide con lo esperado.
- `auth.test.js`: 401 sin cookie, login correcto/incorrecto, logout invalida la sesión, hash no expuesto.
- `ratelimit.test.js`: tras N intentos fallidos se bloquea temporalmente.

---

## Fase 2 — CRUD de scraps y motor de scraping estático

**Objetivo:** definir un scrap y ejecutarlo a mano sobre HTML estático.

**Trabajo**
- API CRUD de `scraps`, `scrap_steps` y `scrap_fields` (crear, leer, editar; borrar en fase 7).
- Validación de entrada (URL http/https, selectores no vacíos, `value_type` válido).
- Motor: descarga con `fetch` a través del proxy, parseo con cheerio, navegación por `follow` y `paginate` (con `max_pages` y pausa `request_delay_ms`).
- Normalizador de precios: `1.234,56 €` y `1,234.56 $` según `price_decimal_separator`.
- Persistencia de `scrap_runs`, `scraped_items` e `item_values`.
- Botón "probar" que ejecuta sin guardar y devuelve la muestra.

**Hitos**
- H2.1 Se puede crear un scrap con pasos y campos, y recuperarlo.
- H2.2 Una ejecución manual sobre fixture HTML con paginación guarda todos los items.
- H2.3 Los precios se normalizan a número sin perder el texto original.
- H2.4 Un fallo de red o selector sin resultados deja la ejecución en `error` con mensaje, sin tumbar el proceso.

**Tests**
- `scraps.api.test.js`: CRUD y validaciones (URL inválida, campos vacíos → 400).
- `engine.static.test.js`: servidor HTTP local con fixtures de 3 páginas; verifica número de items y paginación limitada por `max_pages`.
- `price.parse.test.js`: tabla de casos (`1.234,56 €`, `$12.5`, `—`, vacío).
- `engine.errors.test.js`: timeout y 500 → `status = error`, `error_message` relleno.

---

## Fase 3 — Programación recurrente y habilitar/deshabilitar

**Objetivo:** que los scraps se ejecuten solos según cron.

**Trabajo**
- Programador con `node-cron`: al arrancar, registrar todos los scraps habilitados.
- Al crear, editar, habilitar o deshabilitar, actualizar el programador sin reiniciar.
- Validación de expresión cron (mínimo 5 minutos).
- Cola de una sola ejecución por scrap (si el anterior sigue en curso, se omite el nuevo disparo y se registra).

**Hitos**
- H3.1 Un scrap habilitado se ejecuta según su cron.
- H3.2 Un scrap deshabilitado no se ejecuta y conserva su configuración e histórico.
- H3.3 No hay dos ejecuciones simultáneas del mismo scrap.
- H3.4 Un cron inválido o de menos de 5 minutos se rechaza con 400.

**Tests**
- `scheduler.test.js` con reloj falso: el disparo ocurre en el instante esperado.
- `scheduler.toggle.test.js`: deshabilitar elimina la tarea; habilitar la vuelve a registrar.
- `scheduler.overlap.test.js`: dos disparos seguidos con ejecución lenta → una sola ejecución activa.
- `cron.validation.test.js`: expresiones válidas, inválidas y por debajo del mínimo.

---

## Fase 4 — Frontend base: Angular 22, tema oscuro y responsive

**Objetivo:** interfaz de login, navegación y estructura responsive con signals.

**Trabajo**
- Proyecto Angular 22 en `frontend/`, componentes standalone, signals para estado y servicios con `HttpClient`.
- Tema oscuro con variables CSS (tokens de color) y paleta única reutilizable.
- Layout: en escritorio, barra lateral; en móvil, barra inferior y tarjetas en lugar de tablas.
- Pantallas: login, lista de scraps (vacía y con datos), formulario de scrap (URL, pasos, campos, cron).
- Servir el build desde el backend en producción.

**Hitos**
- H4.1 Login funcional contra la API y redirección a la lista.
- H4.2 Las rutas protegidas redirigen a login sin sesión (guard).
- H4.3 Sin desbordamiento horizontal en 360 px ni en 1366 px.

**Tests**
- Unitarios (Vitest) para signals de `AuthStore` y `ScrapsStore`: estado inicial, login, error de login.
- Componente de login: enviar formulario con datos válidos llama al servicio.
- Guard de ruta: sin sesión devuelve `UrlTree` a `/login`.
- Playwright (`e2e/layout.spec.ts`): en viewports 360×740 y 1366×768 no hay scroll horizontal y el tema es oscuro.

---

## Fase 5 — Visualización de resultados

**Objetivo:** ver datos en bruto, mínimos, máximos y precio de interés.

**Trabajo**
- Endpoint de resumen por scrap: último precio, mínimo, máximo, precio de interés y número de ejecuciones.
- Pantalla de detalle: tabla en bruto (con desplazamiento horizontal en móvil), tarjeta de resumen y gráfico de evolución.
- Vista móvil simplificada: en la lista, cada scrap muestra su tarjeta con mínimo y último precio.
- Gráfico con la guía de `dataviz` (paleta oscura, contraste suficiente, tooltip).

**Hitos**
- H5.1 El resumen coincide con los datos calculados a mano sobre un conjunto de fixtures.
- H5.2 La tabla en bruto muestra todas las ejecuciones con su fecha y valores.
- H5.3 En móvil, la vista de lista muestra mínimo y último precio sin entrar al detalle.

**Tests**
- `summary.test.js`: mínimo, máximo y último sobre datos fijos, incluidos scraps sin datos.
- Componente de tarjeta de resumen: formatea precios con la moneda y separador del scrap.
- Playwright (`e2e/visualization.spec.ts`): en 360 px aparece la vista simplificada; en 1366 px aparece la tabla.

---

## Fase 6 — Avisos por Telegram

**Objetivo:** notificar cuando un precio cruza un umbral.

**Trabajo**
- CRUD de `price_alerts` (umbral, dirección, cooldown) y configuración de `telegram_settings` (chat_id; token desde `.env`).
- Evaluador que se ejecuta al terminar cada scrap y compara el valor con las reglas activas.
- Envío a la API de Telegram (`sendMessage`) con reintento limitado; registro en `alert_events` con `notified` y `notify_error`.
- Cooldown y regla de "cruce" para no repetir avisos.

**Hitos**
- H6.1 Un precio que cruza el umbral genera un aviso una sola vez.
- H6.2 Dentro del cooldown no se vuelve a avisar.
- H6.3 Si Telegram falla, el evento queda registrado con `notify_error` y no se pierde la ejecución.
- H6.4 Sin token configurado, la regla se guarda pero el envío se omite con aviso en el log.

**Tests**
- `alerts.evaluate.test.js`: casos `below`/`above`, valor igual al umbral, valores nulos.
- `alerts.cooldown.test.js`: reloj falso, dos cruces dentro y fuera del cooldown.
- `telegram.client.test.js`: cliente con `fetch` simulado; éxito, 429 con reintento, error permanente.
- `alerts.integration.test.js`: ejecución completa con fixture y bot simulado → un único mensaje.

---

## Fase 7 — Borrado de scraps y retención de datos

**Objetivo:** eliminar scraps y limpiar datos antiguos.

**Trabajo**
- `DELETE /api/scraps/:id` con borrado en cascada.
- Job diario que purga `scraped_items` (y `item_values`) anteriores a `retention_days`.
- Acción manual de purga desde la interfaz, con confirmación, para un scrap o para todos.
- Opción de borrar también el historial de ejecuciones.

**Hitos**
- H7.1 Borrar un scrap elimina todas sus filas relacionadas y no deja huérfanos.
- H7.2 La purga elimina solo los datos anteriores al límite y conserva los recientes.
- H7.3 Deshabilitar no purga ni borra nada.

**Tests**
- `scraps.delete.test.js`: tras borrar, consultas por `scrap_id` devuelven vacío en todas las tablas.
- `retention.test.js`: con datos a distintas fechas y reloj falso, solo se borran los antiguos.
- `retention.boundary.test.js`: el dato exactamente en el límite se conserva o se borra según la regla documentada.
- Playwright: confirmar y cancelar borrado desde la interfaz.

---

## Fase 8 — Navegación con navegador (opcional)

**Objetivo:** soportar webs con JavaScript y pasos de `click`.

**Trabajo**
- Playwright Chromium en la imagen, con el mismo proxy de gluetun.
- Nueva acción `click` en `scrap_steps` y espera a selector.
- Límite de tiempo y de memoria por ejecución; el navegador se reutiliza entre ejecuciones.

**Hitos**
- H8.1 Un scrap con `click` obtiene datos que no están en el HTML inicial.
- H8.2 Una ejecución que se cuelga se cancela al superar el timeout.

**Tests**
- `engine.browser.test.js` con una página local que genera contenido con JS tras un click.
- Test de timeout con una página que nunca carga el selector.

---

## Fase 9 — Integración final y documentación

**Objetivo:** dejar el producto listo para uso diario.

**Trabajo**
- Revisión de `docker-compose.yml` (healthcheck, reinicio, volumen de datos).
- Documentación de operación: alta del bot de Telegram, copia de seguridad (`sqlite3 .backup`), actualización de la imagen.
- Actualizar `README.md` del producto y `README.md` raíz con la nueva entrada.

**Hitos**
- H9.1 Un `docker compose up -d` desde cero deja el producto operativo.
- H9.2 Un usuario puede completar el flujo: crear scrap → ejecutar → ver resumen → recibir aviso → borrar.

**Tests**
- Script `scripts/e2e-flow.sh` o test Playwright del flujo completo contra el contenedor, con fixture HTML servido localmente y bot simulado.

---

## Resumen de hitos

| Fase | Entregable principal | Estado |
|------|----------------------|--------|
| 0 | Esqueleto y despliegue con VPN | Hecho (H0.1–H0.3 verificados en el contenedor) |
| 1 | BD SQLite y autenticación | Hecho (tests de migraciones, auth y rate limit) |
| 2 | CRUD y motor estático | Hecho (tests con fixtures locales) |
| 3 | Programación recurrente | Hecho (driver de cron inyectado; ver nota) |
| 4 | Frontend base responsive | Hecho en código; e2e Playwright **no implementado** |
| 5 | Visualización y resumen | Hecho en código; e2e Playwright **no implementado** |
| 6 | Avisos Telegram | Hecho (bot simulado; sin prueba con bot real) |
| 7 | Borrado y retención | Hecho; e2e Playwright de confirmación **no implementado** |
| 8 | Navegador (opcional) | No implementado (opcional, fuera de alcance inicial) |
| 9 | Integración y documentación | Parcial: documentación y compose hechos; `scripts/e2e-flow.sh` **no implementado** |

Nota sobre la fase 3: los tests usan un driver de cron falso en lugar de un reloj
falso sobre `node-cron`, por lo que verifican que la tarea se registra y que el
disparo ejecuta el scrap, no el instante exacto de `node-cron`.

Desviaciones respecto al plan: ver la sección *Decisiones de implementación* de
[`modelo-datos.md`](modelo-datos.md). El `HTTP_PROXY` de compose lleva
credenciales porque gluetun exige autenticación en el proxy.

Modelo de datos: ver [`modelo-datos.md`](modelo-datos.md).
Supuestos y preguntas abiertas: ver [`preguntas-y-supuestos.md`](preguntas-y-supuestos.md).
