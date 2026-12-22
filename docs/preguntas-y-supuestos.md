# Web Scrapper Manager — Preguntas y supuestos

Análisis previo a la implementación. Para cada pregunta se indica el **supuesto
adoptado** para poder avanzar sin bloquearse. Si alguna respuesta real cambia,
se actualiza el plan (`plan-implementacion.md`) y el modelo (`modelo-datos.md`).

## 1. Alcance de esta entrega

| # | Pregunta | Supuesto adoptado |
|---|----------|-------------------|
| 1.1 | ¿Esta entrega es solo el plan o también código? | Entrega = análisis, plan por fases con hitos y tests, modelo de datos (ER) y documentación. El código se implementa fase a fase en commits posteriores. |
| 1.2 | ¿Dónde vive el producto dentro del repo? | Carpeta `web-scrapper-manager/` en la raíz de `media-server`, con `backend/`, `frontend/` y `docs/`. |
| 1.3 | ¿Cómo se despliega? | Imagen propia construida desde este repo y servicio nuevo en `docker-compose.yml`. No se publica en GHCR como `control-panel`. |

## 2. Usuarios y autenticación

| # | Pregunta | Supuesto adoptado |
|---|----------|-------------------|
| 2.1 | ¿Cuántos usuarios? | Un único usuario administrador. El esquema lleva `users` para no bloquear un multiusuario futuro. |
| 2.2 | ¿Cómo se autentica? | Usuario y contraseña (hash bcrypt/argon2), sesión por cookie `HttpOnly`. Alta inicial del usuario en el primer arranque. |
| 2.3 | ¿Acceso desde fuera de la LAN? | No. Solo red local, sin exposición a Internet. |

## 3. Scraping

| # | Pregunta | Supuesto adoptado |
|---|----------|-------------------|
| 3.1 | ¿Las webs son HTML estático o requieren JavaScript? | Fase 2: HTML estático (HTTP + parseo DOM con cheerio). Fase 8 (opcional): navegador headless (Playwright) para webs con JS o pasos de click. |
| 3.2 | ¿Qué significa "atributos de DOM para navegar"? | Lista ordenada de pasos: `follow` (seguir enlace por selector), `paginate` (página siguiente por selector) y, en fase 8, `click`. Cada paso tiene un selector CSS y un límite de páginas. |
| 3.3 | ¿Qué significa "atributos de DOM donde está la información"? | Lista de campos: nombre, selector CSS del elemento que contiene el dato, atributo a leer (`textContent` por defecto o p. ej. `href`, `data-price`) y tipo (`text`, `price`, `number`). |
| 3.4 | ¿Cómo selecciono los selectores? | Introducción manual de selectores CSS con un botón de "probar" que muestra lo extraído de la URL. Un selector visual queda fuera del alcance inicial. |
| 3.5 | ¿Cómo se identifica el mismo producto entre ejecuciones? | Un campo marcado como `clave de item` (p. ej. SKU o URL del producto). Si no hay clave, se usa la posición dentro de la ejecución, con aviso de que puede ser inestable. |
| 3.6 | ¿Formato de precios? | Campo tipo `price` con separador decimal configurable (`,` o `.`) y moneda guardada como texto (p. ej. `EUR`). Se guarda el texto original y el valor numérico normalizado. |
| 3.7 | ¿Frecuencia mínima de scrap recurrente? | Expresión cron estándar, con mínimo de 5 minutos. |
| 3.8 | ¿Se respeta la carga sobre el sitio? | Un scrap se ejecuta a la vez, pausa mínima configurable entre peticiones (1 s por defecto), `User-Agent` identificable y tiempo máximo por petición de 30 s. |
| 3.9 | ¿Se respeta `robots.txt` y los términos de uso? | El usuario es responsable del uso. El sistema no evade captchas ni protecciones. Se muestra un aviso en la creación del scrap. |
| 3.10 | ¿Integrar FlareSolverr para Cloudflare? | Fuera del alcance inicial. Queda como posible fase posterior, porque el stack ya lo tiene y se usaría vía `gluetun`. |

## 4. Conectividad y VPN

| # | Pregunta | Supuesto adoptado |
|---|----------|-------------------|
| 4.1 | ¿Cómo sale el tráfico por la VPN? | Todas las peticiones del backend pasan por el proxy HTTP de gluetun (`http://gluetun:8888`), igual que FlareSolverr. Así el contenedor no comparte red con gluetun y sus puertos no chocan. |
| 4.2 | ¿Alternativa? | `network_mode: service:gluetun`, como qBittorrent. Descartada porque obliga a publicar los puertos de la app a través de gluetun. |
| 4.3 | ¿"Asociado a una IP"? | Puerto publicado en el host (p. ej. `4100`). Una IP fija dentro de Docker queda como mejora opcional. |
| 4.4 | ¿Cómo se verifica que sale por la VPN? | Test de humo: la petición a un servicio de eco de IP a través del proxy devuelve una IP distinta a la del host. Se ejecuta al arrancar y en el health check de diagnóstico. |

## 5. Alertas y Telegram

| # | Pregunta | Supuesto adoptado |
|---|----------|-------------------|
| 5.1 | ¿Quién crea el bot de Telegram? | El usuario crea el bot con BotFather y aporta el token y el `chat_id`. |
| 5.2 | ¿Dónde se guarda el token? | Variable de entorno en `.env` (fuera del repo). En base de datos solo se guarda el `chat_id`. |
| 5.3 | ¿Cuándo se avisa? | Cuando una ejecución termina y un precio cumple la regla (`menor que` o `mayor que` un umbral). |
| 5.4 | ¿Se repite el aviso? | No. Se notifica al cruzar el umbral. Se vuelve a avisar solo si el precio sale del rango y vuelve a cruzarlo, o tras un periodo de enfriamiento configurable (24 h por defecto). |

## 6. Visualización e interfaz

| # | Pregunta | Supuesto adoptado |
|---|----------|-------------------|
| 6.1 | ¿Qué ve el usuario en un scrap? | Tabla en bruto con todas las ejecuciones y valores; tarjeta de resumen con precio mínimo, máximo, último y de interés; gráfico de evolución de precio. |
| 6.2 | ¿Tema? | Oscuro por defecto. Tokens de color definidos en CSS, pensados para que la paleta sea fácil de cambiar. |
| 6.3 | ¿Móvil? | Vista simplificada: lista de scraps con tarjeta de resumen y el precio mínimo, sin tabla de datos en bruto (que sigue disponible con desplazamiento horizontal). |
| 6.4 | ¿Idioma? | Interfaz en español. |

## 7. Retención y ciclo de vida de datos

| # | Pregunta | Supuesto adoptado |
|---|----------|-------------------|
| 7.1 | ¿Cuánto se guarda? | Días de retención configurables por scrap (90 por defecto). |
| 7.2 | ¿Cómo se borran datos antiguos? | Automático (job diario) y manual desde la interfaz, ambos con confirmación en el manual. |
| 7.3 | ¿Eliminar un scrap borra su histórico? | Sí, en cascada. Se pide confirmación. |
| 7.4 | ¿Deshabilitar un scrap? | Para el cron y no ejecuta. Conserva histórico y configuración. |

## 8. Infraestructura y operación

| # | Pregunta | Supuesto adoptado |
|---|----------|-------------------|
| 8.1 | ¿Dónde se guarda la base SQLite? | En `~/projects/media-server/web-scrapper-manager/data/` como volumen. Esa carpeta se ignora en git, igual que el resto de datos de las apps. |
| 8.2 | ¿Copias de seguridad? | Fuera del alcance de la app. Se documenta cómo copiar el fichero SQLite en caliente (`sqlite3 .backup`). |
| 8.3 | ¿Logs? | Salida estándar del contenedor, con nivel configurable por variable de entorno. |

## 9. Stack tecnológico (fijado por el enunciado)

- Frontend: Angular 22, signals y tests automáticos (Vitest, runner por defecto de Angular).
- Backend: Node.js (LTS), API HTTP y programador de tareas `node-cron`.
- Base de datos: SQLite (`better-sqlite3`), con migraciones versionadas.
- Pruebas de API: `node:test` o Vitest; pruebas e2e de interfaz en móvil y escritorio con Playwright.
