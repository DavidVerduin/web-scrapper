# Web Scrapper Manager — Plan de pruebas

Documento para comprobar el trabajo hecho hasta ahora. Tiene tres partes:

1. **Pruebas automáticas**: comandos que ejecutan los tests del repositorio.
2. **Pruebas de humo y e2e**: comprueban el contenedor real y los flujos completos.
3. **Pruebas manuales**: lo que solo se ve bien usando la aplicación en el navegador.

Al final hay una sección de **lo que no está cubierto**, para que sepas qué no debes dar por probado.

---

## 0. Requisitos

| Qué | Para qué | Cómo comprobarlo |
|---|---|---|
| Docker y Docker Compose | Contenedor, tests de frontend y e2e (el host no tiene Node) | `docker compose version` |
| Stack con gluetun sano | Salida por VPN (H0.2, smoke) | `docker ps` muestra `gluetun (healthy)` |
| Carpeta de datos creada por tu usuario | La base SQLite debe poder escribirse | `mkdir -p ~/projects/web-scrapper/data` |
| Contraseña de administrador | Login | Variable `WEB_SCRAPPER_ADMIN_PASSWORD` en `.env`, o la generada en `docker logs web-scrapper-manager` la primera vez |
| Token de bot de Telegram (opcional) | Avisos reales (sección 4.6) | Crear el bot con @BotFather y poner `WEB_SCRAPPER_TELEGRAM_BOT_TOKEN` en `.env` |
| `TZ` definida en `.env` (`TZ`) | Crons en hora local | `grep TZ ~/projects/web-scrapper/.env` |

Todos los comandos se ejecutan desde la raíz del repositorio (`~/projects/web-scrapper`) salvo que se indique otra carpeta.

---

## 1. Pruebas automáticas

### 1.1 Backend (Node 22)

```bash
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$PWD":/repo -w /repo/web-scrapper-manager/backend \
  node:22-bookworm-slim sh -c 'npm install --no-audit --no-fund && npm test'
```

**Resultado esperado:** `tests 177`, `pass 176`, `fail 0`, `skipped 1`.
El omitido es la prueba de integración con gluetun (solo corre con `HTTP_PROXY`), que se cubre en el smoke.

### 1.2 Frontend (Angular 22, Vitest)

```bash
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$PWD":/repo -w /repo/web-scrapper-manager/frontend \
  node:22-bookworm-slim sh -c 'npm install --no-audit --no-fund && npx ng test --watch=false && npx ng build'
```

**Resultado esperado:** `Tests 39 passed`, y `Application bundle generation complete`.

---

## 2. Pruebas de humo y e2e (sin navegador)

### 2.1 Despliegue en el contenedor real: `scripts/smoke.sh`

```bash
cd ~/projects/web-scrapper
web-scrapper-manager/scripts/smoke.sh
```

Hace `docker compose up -d --build web-scrapper-manager`, espera al health check, inicia sesión y consulta la IP de salida.

**Resultado esperado:**
- `health: {"status":"ok",...}`
- `egress HTTP 200` con `"viaVpn":true`
- `OK: la salida por proxy usa una IP distinta a la del host.`

Si no hay contraseña en `.env` ni en el log, el script avisa y sale con código 3. Para usar otra contraseña sin tocar `.env`:
`WSM_ADMIN_PASSWORD='...' web-scrapper-manager/scripts/smoke.sh`

### 2.2 Flujo completo: `scripts/e2e-flow.sh`

```bash
cd ~/projects/web-scrapper
web-scrapper-manager/scripts/e2e-flow.sh
```

Arranca un backend temporal (puerto 4600) con un sitio de fixtures y un bot de Telegram simulado. No necesita Internet.

**Resultado esperado:** 11 pasos marcados con ✔ y la línea `Flujo e2e completado: 11 pasos OK.`

### 2.3 Pruebas de navegador: `scripts/e2e-ui.sh`

```bash
cd ~/projects/web-scrapper
web-scrapper-manager/scripts/e2e-ui.sh
```

La primera vez construye la imagen `wsm-e2e:local` (tarda varios minutos).

**Resultado esperado:** `7 passed`. Los casos son: layout en 360×740 y 1366×768 (login, lista y detalle sin scroll horizontal, fondo oscuro), visualización (tarjeta con mínimo y último en móvil, tabla en escritorio) y borrado (cancelar no borra, confirmar sí).

---

## 3. Preparación para las pruebas manuales

1. Levanta el servicio: `docker compose up -d --build web-scrapper-manager`.
2. Abre `http://<IP-del-servidor>:4100` desde el navegador del ordenador (y de un móvil en la misma red).
3. Inicia sesión como `admin` con la contraseña configurada.
4. Para los casos de precio, necesitas una web pública con productos y precios. Cualquier catálogo sencillo sirve; anota su URL, el selector CSS del nombre y el del precio (con el DevTools del navegador: clic derecho → Inspeccionar → Copiar selector).

Los casos marcados como **[Ejecutar]** son los que haces tú. Anota en la columna "Resultado" `OK` o `FALLA` con una frase.

---

## 4. Pruebas manuales por funcionalidad

### 4.1 Acceso y seguridad

| # | Paso | Resultado esperado | Resultado |
|---|---|---|---|
| A1 | Abre `/scraps` sin sesión. | Te redirige a `/login`. | |
| A2 | Entra con una contraseña incorrecta. | Mensaje "Usuario o contraseña incorrectos." y no entra. | |
| A3 | Repite 5 veces con contraseña incorrecta. | Al quinto intento aparece el mensaje de "Demasiados intentos" (o no te deja entrar aunque pongas la correcta durante 15 min). | |
| A4 | Entra con la contraseña correcta y pulsa **Salir**. | Vuelve a `/login`. Al pulsar "atrás" del navegador no ves los datos. | |
| A5 | Entra, reinicia el contenedor (`docker compose restart web-scrapper-manager`) y recarga la página. | Sigues dentro (las sesiones se guardan en la base). | |
| A6 | Abre una ventana privada (sin sesión) y entra en `http://<servidor>:4100/api/scraps`. | Responde `{"error":"no autenticado"}` (401). Una pestaña normal con sesión iniciada sí ve la lista. | |

### 4.2 Scraps: alta, edición y validación

| # | Paso | Resultado esperado | Resultado |
|---|---|---|---|
| S1 | **[Ejecutar]** "Nuevo scrap": deja el nombre vacío e intenta guardar. | No guarda y lo indica en el formulario. | |
| S2 | Escribe la URL `ftp://ejemplo.com` y guarda. | Error en el campo `start_url`. | |
| S3 | Pon cron `* * * * *` y habilita el scrap. | Error: intervalo mínimo de 5 minutos. | |
| S4 | Pon cron `*/10 * * * *`, habilita y guarda. | Se guarda y te lleva al detalle. | |
| S5 | Edita el scrap: cambia el nombre y guarda. | El nombre cambia en el detalle y en la lista. | |
| S6 | Edita el scrap y cambia el selector de un campo. | Se guarda sin perder el histórico de ejecuciones. | |
| S7 | Aviso legal: en "Nuevo scrap" comprueba que aparece el aviso sobre robots.txt y que no puedes guardar sin marcar la casilla. | Sin marcar, el error aparece en el campo de aceptación y no se guarda. | |
| S8 | En "Editar scrap", comprueba que el aviso legal **no** aparece. | No aparece. | |
| S9 | Cambia el nombre de un campo que ya tenga lecturas y un aviso, y guarda. | El detalle muestra el nombre nuevo con las mismas lecturas, y el aviso sigue en la lista. | |
| S10 | En "Editar scrap", quita un campo que tenga lecturas o avisos y guarda. | Pide confirmación y dice cuánto se borraría. **No, recuperarlo** devuelve el campo al formulario; **Sí, quitar y guardar** lo borra. | |

### 4.3 Prueba sin guardar y ejecución

| # | Paso | Resultado esperado | Resultado |
|---|---|---|---|
| E1 | **[Ejecutar]** En el formulario, pulsa **Probar sin guardar** con la URL de tu catálogo. | Aparece una tabla con items y páginas leídas. La lista de scraps no cambia. | |
| E2 | Pon como URL una dirección de tu red local, por ejemplo `http://192.168.1.1/`, y pulsa probar. | Error "destino de red privada o local no permitida". | |
| E3 | Pon `http://localhost:4100/` y pulsa probar. | Error de destino no permitido. | |
| E4 | **[Ejecutar]** En el detalle, pulsa **Ejecutar ahora**. | El botón muestra "Ejecutando…" y al terminar aparece la ejecución en la tabla con estado `ok` y el número de items. | |
| E5 | Pulsa **Ejecutar ahora** dos veces seguidas. | La segunda muestra "Ya hay una ejecución en curso." (si la primera aún corre). | |
| E6 | Usa un selector que no existe (por ejemplo `.no-existe`) y ejecuta. | La ejecución aparece en `error` con el mensaje "ningún selector devolvió resultados". La aplicación sigue funcionando. | |
| E7 | Usa una URL que no responde (`https://ejemplo-no-existe.invalid/`). | La ejecución queda en `error` con mensaje, sin tumbar el servicio (`docker ps` sigue "Up"). | |

### 4.4 Paginación y campos

| # | Paso | Resultado esperado | Resultado |
|---|---|---|---|
| P1 | **[Ejecutar]** Crea un scrap sobre un catálogo con varias páginas, paso `paginate` con el selector del enlace "siguiente" y `max_pages` = 3. | Ejecutar devuelve items de las 3 páginas (compara con la web). | |
| P2 | Cambia `max_pages` a 1 y ejecuta. | Solo items de la primera página. | |
| P3 | **[Ejecutar]** Un campo de tipo `precio` con el texto `1.234,56 €` y separador `,`. | En la tabla en bruto se ve el texto original y el valor 1234.56 (en el resumen se formatea como `1.234,56 EUR`). | |
| P4 | Cambia el separador a `.` en un scrap con precios `1,234.56 $`. | El valor normalizado es 1234.56 y se muestra como `1,234.56 USD`. | |
| P5 | Marca un campo como **clave del item** y ejecuta. | Los items muestran su clave en la tabla. Sin clave, el log del contenedor muestra un aviso (`docker logs web-scrapper-manager`). | |

### 4.5 Visualización (escritorio y móvil)

| # | Paso | Resultado esperado | Resultado |
|---|---|---|---|
| V1 | Detalle de un scrap con ejecuciones (1366×768 o el navegador de escritorio). | Una fila por campo de precio: valor actual, último cambio con su fecha y, si ha variado, su posición entre el mínimo y el máximo. | |
| V2 | Mismo detalle. | Una línea por campo de precio. Al pasar el ratón, o con las flechas del teclado, un recuadro muestra la fecha y todos los precios de esa lectura. Pulsar el nombre de un campo oculta o muestra su línea. | |
| V3 | Con 1 sola ejecución correcta. | El gráfico dice que hacen falta al menos dos ejecuciones. | |
| V4 | Tabla "Datos en bruto". | Todas las ejecuciones con fecha, clave, página y valores. | |
| V5 | **[Ejecutar]** Abre la aplicación en un móvil (o en DevTools con 360×740). | Barra inferior en lugar de la superior. Las tarjetas de la lista muestran **Mínimo** y **Último** sin entrar al detalle. | |
| V6 | En móvil, abre el detalle y desplaza la tabla en bruto. | La tabla se desplaza dentro de su recuadro; la página no se desplaza a los lados. | |
| V7 | Colores. | Fondo oscuro en toda la aplicación; el texto se lee bien. | |
| V8 | Gira el móvil a horizontal. | No aparece scroll horizontal en la página. | |

Sobre el gráfico: verifica a ojo que la línea y los puntos se leen bien con tema oscuro y que no hay etiquetas solapadas. Las pruebas automáticas no comprueban esto.

### 4.6 Avisos de precio y Telegram

Requiere el token del bot y un chat de prueba (tu usuario, con `/start` enviado al bot).

| # | Paso | Resultado esperado | Resultado |
|---|---|---|---|
| T1 | **[Ejecutar]** Menú **Telegram**: pon tu `chat_id` (número), activa el envío y guarda. | Mensaje "Ajustes guardados". La página **no** muestra el token. | |
| T2 | Pulsa **Enviar mensaje de prueba**. | Llega un mensaje a Telegram. | |
| T3 | Sin el token configurado (variable vacía y reinicio), abre la pantalla Telegram. | Aviso de que no hay token; el botón de prueba está deshabilitado. | |
| T4 | **[Ejecutar]** En el detalle de un scrap, crea un aviso "avisar si baja de" con un umbral **por encima** del precio actual. Ejecuta. | Llega **un** mensaje a Telegram con el nombre del scrap y el precio. | |
| T5 | Ejecuta de nuevo, varias veces. | No llegan más mensajes mientras el precio siga bajo el umbral (cooldown y aviso por cruce). | |
| T6 | Con el aviso ya disparado, sube el precio por encima del umbral (o cambia el umbral) y vuelve a bajar tras una ejecución. Con cooldown de 0 horas. | Vuelve a avisar: un cruce nuevo. | |
| T7 | Pon un chat_id incorrecto y prueba el aviso. | No se envía; en el historial del aviso aparece el error (`notify_error`). La ejecución sigue en `ok`. | |
| T8 | Borra el aviso. | Desaparece de la lista y no vuelve a avisar. | |
| T9 | Crea un aviso "baja un porcentaje" y mira la vista previa antes de guardarlo. | Dice cuánto vale ahora y a qué precio saltaría. Ya creado, ese precio sale también en la lista y como línea en el gráfico. | |
| T10 | Crea un aviso "marca un mínimo histórico" y ejecuta sin que cambie el precio. | No llega ningún mensaje. Llegará cuando el precio sea más bajo que todos los guardados. | |

### 4.7 Programación (cron)

| # | Paso | Resultado esperado | Resultado |
|---|---|---|---|
| C1 | **[Ejecutar]** Crea un scrap con cron `*/5 * * * *` habilitado. Espera 5–6 minutos sin tocarlo. | Aparece una ejecución con origen `cron` (en la tabla de ejecuciones, columna "Origen"). | |
| C2 | Hora de las ejecuciones. | Coincide con la hora local de tu zona (no con UTC). | |
| C3 | Deshabilita el scrap y espera 5 minutos. | No aparecen nuevas ejecuciones. El histórico y la configuración siguen ahí. | |
| C4 | Vuelve a habilitarlo. | Vuelven las ejecuciones automáticas. | |
| C5 | Un scrap con cron que tarda más de 5 minutos en ejecutarse (difícil de forzar; opcional). | El disparo que llega durante la ejecución queda registrado con estado `skipped`. | |

### 4.8 Borrado y purga

| # | Paso | Resultado esperado | Resultado |
|---|---|---|---|
| D1 | **[Ejecutar]** En el detalle, **Purgar datos** → **Cancelar**. | No se borra nada: la tabla de datos sigue igual. | |
| D2 | **Purgar datos** → marca "Borrar también el historial" → confirmar. | La tabla de datos y el historial quedan vacíos. El scrap y sus avisos siguen. | |
| D3 | **Purgar datos** sin marcar la casilla → confirmar, en otro scrap con historial. | Se borran los items; el historial de ejecuciones sigue visible. | |
| D4 | En la lista, **Purgar datos de todos** → confirmar. | Todos los scraps quedan sin datos; las definiciones siguen. | |
| D5 | **[Ejecutar]** **Borrar scrap** → **Cancelar**, luego **Borrar scrap** → confirmar. | Vuelves a la lista y el scrap ya no aparece. Recargar `/scraps/<id>` da error. | |
| D6 | Borra un scrap que tenga avisos. | Los avisos también desaparecen (no quedan avisos huérfanos). | |

### 4.9 Retención de datos

La purga automática corre cada día a las 03:15 (`RETENTION_JOB_CRON`). No se puede disparar desde la interfaz.

| # | Paso | Resultado esperado | Resultado |
|---|---|---|---|
| R1 | Pon `RETENTION_JOB_CRON` a un minuto cercano (por ejemplo `*/2 * * * *`), reinicia y prepara un scrap con `retention_days` = 1 y datos antiguos (en la base, con `sqlite3`). | Tras el disparo, el log muestra `item(s) antiguos purgados` y los datos antiguos desaparecen. Los recientes se mantienen. Restaura después el valor por defecto. | |
| R2 | Deshabilita un scrap con datos antiguos y deja que se dispare el job. | Sus datos no se tocan. | |

Esta prueba exige tocar la base y el cron del servicio. Si no te ves con ánimo, cubre el mismo comportamiento el test automático `retention.boundary.test.js` (sección 1.1).

### 4.10 Operación

| # | Paso | Resultado esperado | Resultado |
|---|---|---|---|
| O1 | `docker logs web-scrapper-manager` tras arrancar. | Aparece la línea de salida por VPN (`salida por VPN correcta` con las dos IP). Si no hay VPN, aparece un aviso. | |
| O2 | Nivel de log: arranca con `LOG_LEVEL=warn` (variable en `.env` o en el comando) y revisa el log. | No aparecen mensajes `info`. | |
| O3 | Copia de seguridad: `sqlite3 data/web-scrapper-manager.db ".backup '/tmp/copia.db'"`, luego `sqlite3 /tmp/copia.db "select count(*) from scraps;"`. | Devuelve el número de scraps. | |
| O4 | Reinicia el servicio con `docker compose restart web-scrapper-manager`. | Vuelve a responder en `/api/health` y los scraps habilitados siguen programados. | |

---

## 5. Criterios para dar el trabajo por bueno

- **Automáticas**: los tests de backend (176 pasan, 1 omitido), de frontend (39) y los 7 de navegador pasan.
- **Humo y e2e**: `smoke.sh` termina en OK con salida por VPN, y `e2e-flow.sh` completa 11 pasos.
- **Manuales**: todos los casos de las secciones 4.1 a 4.8 están en OK. Los casos de la sección 4.9 y C5 pueden quedar sin hacer, y debes anotarlo como tal.
- Cualquier **FALLA** se anota con el paso y lo que se vio, para corregirlo antes de dar el trabajo por hecho.

---

## 6. Lo que no está cubierto

Para no dar por probado lo que no lo está:

- **Navegador headless (T11 del listado de tareas)**: no implementado. No hay pruebas de webs con JavaScript ni de pasos `click`.
- **Gráfico y diseño**: no hay revisión visual automática. Solo lo que indique la sección 4.5.
- **Telegram**: las pruebas automáticas usan un bot simulado. Solo T1 a T8 con tu bot real prueban el envío de verdad.
- **Protección SSRF**: no se comprueban nombres DNS públicos que resuelvan a IP privadas (la resolución la hace el proxy).
- **Carga**: no hay pruebas de rendimiento con muchos scraps, muchos items ni ejecuciones simultáneas.
- **Recuperación de fallos**: no se prueba un corte de red o de gluetun en mitad de una ejecución.
- **Multiusuario**: el sistema está pensado para un usuario; no hay pruebas de aislamiento entre cuentas más allá de la API de avisos y scraps.
- **Mutación**: las pruebas de layout no se han comprobado con un layout deliberadamente roto.
</content>
