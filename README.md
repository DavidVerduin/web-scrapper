# Web Scrapper Manager

Gestor de scraps web: define una URL, los pasos de navegación y los campos a
extraer, programa ejecuciones recurrentes, visualiza precios (mínimos, máximos
y de interés) y recibe avisos por Telegram cuando un precio cruza un umbral.

Proyecto independiente (repo `web-scrapper`). Arranca solo con `docker compose up`
(puerto 4100). Opcionalmente sale a Internet por el proxy de gluetun del stack
`media-server` (ver "Salida por VPN"). Sólo accesible desde la red local.

## Documentación

- [Preguntas y supuestos](docs/preguntas-y-supuestos.md)
- [Modelo de datos (ER)](docs/modelo-datos.md)
- [Plan de implementación por fases](docs/plan-implementacion.md)
- Wiki del proyecto: carpeta [`wiki/`](wiki/)

## Puesta en marcha

1. (Opcional) `cp .env.example .env` y ajusta:
   - `WEB_SCRAPPER_ADMIN_PASSWORD`: contraseña del administrador, de 12 caracteres o más.
     Si se deja vacía, se genera una aleatoria y se guarda en `data/admin-password`.
   - `WEB_SCRAPPER_TELEGRAM_BOT_TOKEN`: token del bot (BotFather). Opcional.
2. Levantar el servicio:
   ```bash
   docker compose up -d
   ```
   La interfaz está en `http://<servidor>:4100`. Los datos quedan en `./data`.
   La imagen viene de GHCR (la publica el CI); si no existe, se construye en local.

### Salida por VPN (stack media-server)

Con `media-server` levantado, añade a `.env`:
```
COMPOSE_FILE=docker-compose.yml:docker-compose.vpn.yml
GLUETUN_HTTPPROXY_USER=...      # los mismos valores que en media-server/.env
GLUETUN_HTTPPROXY_PASSWORD=...
```
El override une el contenedor a la red `media-salida`, donde solo está gluetun (configurable con
`VPN_NETWORK`) y usa `http://gluetun:8888` como proxy. Comprobación: `scripts/smoke.sh`.

Para cambiar la contraseña, o si se ha perdido (se cierran las sesiones abiertas; los datos no se tocan):
```bash
read -rs P && printf %s "$P" | docker exec -i web-scrapper node src/auth/set-password.js
```

### Alta del bot de Telegram

1. En Telegram, hable con `@BotFather`, cree el bot y copie el token al `.env`.
2. Envíe un mensaje al bot desde su cuenta y obtenga su `chat_id` (por ejemplo
   con `https://api.telegram.org/bot<TOKEN>/getUpdates`).
3. `PUT /api/telegram` con `{"chat_id": "...", "enabled": true}` y compruebe con
   `POST /api/telegram/test`.

### Aviso de fallos

Con Telegram activado, si una ejecución **programada** falla, o termina sin precio
en un campo con aviso, el bot envía un mensaje con el motivo. Es un único mensaje
por racha: no se repite hasta que el scrap se recupera y vuelve a fallar. Si el
mensaje no se puede enviar, se reintenta en la siguiente ejecución fallida.

### Avisos de precio sin enviar

Si Telegram o la VPN no responden cuando se cruza un precio, el aviso queda pendiente y se
reintenta cada 10 minutos durante 24 horas, indicando cuándo se detectó.

## Operación

- **Copia de seguridad** (en caliente, con WAL):
  ```bash
  sqlite3 ~/projects/web-scrapper/data/web-scrapper-manager.db ".backup '/ruta/destino/wsm-$(date +%F).db'"
  ```
- **Actualizar la imagen**: `docker compose up -d --build`.
- **Comprobar la salida por VPN**: `scripts/smoke.sh`
  (health check y diagnóstico de IP vía proxy).
- **Retención**: un job diario (`RETENTION_JOB_CRON`, 03:15 por defecto) purga
  los items anteriores a `retention_days` de cada scrap habilitado.

## Programación de scraps

En el formulario del scrap, el campo **Programación** ofrece:

- **Sin programación (sólo manual):** el scrap sólo se ejecuta con «Ejecutar ahora».
- **Frecuencias habituales:** cada 5, 15 o 30 minutos; cada hora; cada 2 o 6 horas.
- **Una vez al día a una hora fija:** elija la hora (de 00:00 a 23:00).
- **Personalizada:** introduzca una expresión cron de cinco campos
  (`minuto hora día mes día-de-la-semana`), por ejemplo `0,30 8-20 * * *`.

Debajo del campo se muestra la frecuencia resultante, con su expresión cron, y
la próxima ejecución. Las expresiones se validan antes de guardar: entre dos
ejecuciones debe haber **al menos 5 minutos**; una expresión que dispare más
a menudo se rechaza con el motivo. Al guardar, se envía la expresión cron que
muestra el formulario, y el scheduler la usa sin cambios.

## Errores de scraping

Cuando una ejecución falla, queda registrada con estado `error` y su motivo en
el historial del scrap; el último fallo aparece destacado en el detalle. Los
datos de una ejecución fallida no se guardan como precios ni entran en el
histórico ni en el resumen. Motivos habituales:

| Mensaje | Qué significa | Qué puede hacer |
|---|---|---|
| `acceso denegado por el sitio (HTTP 403) …` | El sitio rechaza la lectura automatizada. Antes de fallar, la aplicación ya ha reintentado una vez con las cabeceras de un navegador; el mensaje indica si también falló y quién bloquea (Akamai, Cloudflare…). No resuelve CAPTCHA ni desafíos. | Espaciar las ejecuciones, usar una fuente o API autorizada, o contactar con el titular del sitio. |
| `HTTP 404 al leer …`, `HTTP 500 al leer …` | La página no existe o el servidor respondió con error. | Revisar la URL inicial y los pasos de navegación; reintentar más tarde. |
| `fetch failed`, mensajes de tiempo agotado | Error de red o de conexión, también por la salida VPN. | Comprobar la conexión con `scripts/smoke.sh` y reintentar. |
| `ningún selector devolvió resultados …` | Ninguna página leída coincide con los selectores de los campos. La ejecución ya lo ha intentado dos veces, con un minuto de espera, por si el sitio respondió sin contenido. El mensaje indica cuánto se ha leído: si es mucho menos de lo habitual, falló el sitio y no los selectores. | Si se repite, revisar los selectores con «Probar sin guardar». |
| `la página … pasa de 15 MB` | La página, ya descomprimida, supera el tamaño máximo que se analiza. | Usar una página más ligera del mismo sitio. |
| `la página … necesita demasiada memoria para analizarse`, `la página … ha tardado demasiado en analizarse` | Cada página se analiza aparte, con un máximo de 512 MB y 30 segundos, para que una muy pesada no pare el servicio. | Usar una página más ligera del mismo sitio. |

Los mensajes de error sólo incluyen origen y ruta de la página, nunca cookies,
cabeceras ni parámetros de la URL.

Cuando ningún selector da resultados se guarda la página leída. En el detalle del scrap,
«Descargar página» la baja como texto. Se conservan las 3 últimas de cada scrap.

Una ejecución cortada por un reinicio del servicio queda en `error` al volver a arrancar.

Si el texto de un campo de precio tiene más de un número (`Antes 50 € Ahora 40 €`), se
guarda el texto sin precio: hay que afinar el selector para que coja sólo el que interesa.

## Variables de entorno

| Variable | Por defecto | Uso |
|---|---|---|
| `PORT` | `4100` | Puerto HTTP del contenedor. |
| `HTTP_PROXY` | (compose) `http://usuario:clave@gluetun:8888` | Salida a Internet por gluetun. |
| `ADMIN_USERNAME` | `admin` | Usuario administrador (sólo al crearlo). |
| `ADMIN_PASSWORD` | — | Contraseña inicial; si falta, se genera. |
| `TELEGRAM_BOT_TOKEN` | — | Token del bot. Sin él, los avisos se registran sin enviarse. |
| `DATA_DIR` | `/data` | Carpeta de la base SQLite. |
| `RETENTION_JOB_CRON` | `15 3 * * *` | Cuándo corre la purga por antigüedad. |
| `REQUEST_TIMEOUT_MS` | `30000` | Tiempo máximo por petición de scraping. |
| `SCRAPER_USER_AGENT` | `web-scrapper-manager/0.1 (+uso personal)` | Identificación en las peticiones. |
| `SCRAPER_BROWSER_FALLBACK` | `1` | Ante un HTTP 403, reintenta una vez con cabeceras de navegador. `0` lo desactiva. |
| `SCRAPER_BROWSER_USER_AGENT` | Chrome en Linux | User-Agent de ese reintento. |
| `LOGIN_MAX_ATTEMPTS` / `LOGIN_WINDOW_MS` / `LOGIN_BLOCK_MS` | `5` / 15 min / 15 min | Límite de intentos de login por IP. |

## Desarrollo

```bash
# Backend (tests con node:test; requiere Node 22)
cd backend && npm install && npm test

# Frontend (Vitest; Angular 22)
cd frontend && npm install && npx ng test --watch=false && npx ng build
```

El backend sirve el build de Angular desde `frontend/dist/wsm-frontend/browser`
(o desde `STATIC_DIR`). En desarrollo, `ng serve` reenvía `/api` al puerto 4100
mediante `frontend/proxy.conf.json`, así que el backend debe estar en marcha.

## Estado

Fases 0 a 7 y 9 (parcial) implementadas. Pendiente: pruebas e2e con Playwright
(layout y flujos de interfaz), el script `scripts/e2e-flow.sh`, y la fase 8
(navegador headless), que es opcional. Detalle en el
[plan](docs/plan-implementacion.md).
