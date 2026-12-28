# Web Scrapper Manager — Modelo de datos

Base de datos: **SQLite** (`better-sqlite3`), con migraciones versionadas en
`backend/migrations/`. Claves primarias enteras autoincrementales. Fechas en
UTC, en formato ISO 8601 guardado como `TEXT`.

## Diagrama entidad-relación

```mermaid
erDiagram
    USERS ||--o{ SCRAPS : posee
    USERS ||--o| TELEGRAM_SETTINGS : configura
    SCRAPS ||--o{ SCRAP_STEPS : navega
    SCRAPS ||--o{ SCRAP_FIELDS : extrae
    SCRAPS ||--o{ SCRAP_RUNS : ejecuta
    SCRAP_RUNS ||--o{ SCRAPED_ITEMS : produce
    SCRAPED_ITEMS ||--o{ ITEM_VALUES : contiene
    SCRAP_FIELDS ||--o{ ITEM_VALUES : define
    SCRAPS ||--o{ PRICE_ALERTS : monitoriza
    SCRAP_FIELDS ||--o{ PRICE_ALERTS : sobre
    PRICE_ALERTS ||--o{ ALERT_EVENTS : registra
    SCRAP_RUNS ||--o{ ALERT_EVENTS : dispara
    SCRAP_RUNS ||--o| FAILED_PAGES : conserva

    USERS {
        INTEGER id PK
        TEXT username UK
        TEXT password_hash
        DATETIME created_at
    }

    TELEGRAM_SETTINGS {
        INTEGER id PK
        INTEGER user_id FK
        TEXT chat_id
        INTEGER enabled
        DATETIME updated_at
    }

    SCRAPS {
        INTEGER id PK
        INTEGER user_id FK
        TEXT name
        TEXT start_url
        TEXT cron_expression
        INTEGER enabled
        INTEGER retention_days
        INTEGER request_delay_ms
        TEXT price_decimal_separator
        TEXT currency
        INTEGER failure_notified
        DATETIME created_at
        DATETIME updated_at
    }

    SCRAP_STEPS {
        INTEGER id PK
        INTEGER scrap_id FK
        INTEGER position
        TEXT action
        TEXT selector
        INTEGER max_pages
    }

    SCRAP_FIELDS {
        INTEGER id PK
        INTEGER scrap_id FK
        TEXT name
        TEXT selector
        TEXT attribute
        TEXT value_type
        INTEGER is_item_key
        INTEGER is_price_of_interest
    }

    SCRAP_RUNS {
        INTEGER id PK
        INTEGER scrap_id FK
        TEXT status
        TEXT trigger
        DATETIME started_at
        DATETIME finished_at
        INTEGER items_count
        TEXT error_message
    }

    SCRAPED_ITEMS {
        INTEGER id PK
        INTEGER run_id FK
        INTEGER scrap_id FK
        TEXT item_key
        TEXT source_url
        DATETIME captured_at
    }

    ITEM_VALUES {
        INTEGER id PK
        INTEGER item_id FK
        INTEGER field_id FK
        TEXT raw_text
        REAL numeric_value
    }

    PRICE_ALERTS {
        INTEGER id PK
        INTEGER scrap_id FK
        INTEGER field_id FK
        TEXT direction
        REAL threshold
        INTEGER enabled
        INTEGER cooldown_hours
        INTEGER armed
        DATETIME last_triggered_at
    }

    ALERT_EVENTS {
        INTEGER id PK
        INTEGER alert_id FK
        INTEGER run_id FK
        REAL observed_value
        INTEGER notified
        TEXT notify_error
        INTEGER pending
        DATETIME triggered_at
    }

    FAILED_PAGES {
        INTEGER run_id PK
        INTEGER scrap_id FK
        BLOB html_gz
    }
```

## Descripción de tablas

| Tabla | Propósito | Notas |
|-------|-----------|-------|
| `users` | Cuenta de acceso a la app. | Un usuario en la práctica; `password_hash` nunca se devuelve por la API. |
| `telegram_settings` | Destino de los avisos del usuario. | El token del bot vive en `.env`, no en la base. |
| `scraps` | Definición de un scrap: URL, programación y estado. | `enabled = 0` para el cron. `retention_days` controla la purga. `request_delay_ms` respeta la carga sobre el sitio. |
| `scrap_steps` | Pasos de navegación, en orden. | `action`: `follow` \| `paginate` (fase 8 añade `click`). `max_pages` limita la paginación. |
| `scrap_fields` | Qué extraer y dónde. | `attribute` por defecto `textContent`. `value_type`: `text` \| `price` \| `number`. `is_item_key` identifica el producto entre ejecuciones. `is_price_of_interest` marca el precio que muestra el resumen. |
| `scrap_runs` | Historial de ejecuciones. | `status`: `running` \| `ok` \| `error` \| `skipped` (un disparo cron omitido porque la ejecución anterior sigue en curso). `trigger`: `cron` \| `manual`. |
| `scraped_items` | Un producto encontrado en una ejecución. | `item_key` agrupa el histórico de un mismo producto. |
| `item_values` | Valor de cada campo para un item. | Guarda `raw_text` (lo que leyó el DOM) y `numeric_value` (normalizado, para mínimos y máximos). |
| `price_alerts` | Regla de aviso sobre un campo. | `kind`: `fixed` \| `percent` \| `minimum`. `direction`: `below` \| `above`. `cooldown_hours` evita repetir el aviso. `armed` (añadido): 1 si puede avisar, 0 tras avisar de un cruce hasta que el valor sale del rango. |
| `alert_events` | Registro de cada aviso disparado. | `notified` y `notify_error` permiten reintentar o diagnosticar el envío a Telegram. |

## Reglas de integridad

- Borrar un `scrap` borra en cascada sus pasos, campos, ejecuciones, items, valores, alertas y eventos (`ON DELETE CASCADE`). Requiere `PRAGMA foreign_keys = ON` en cada conexión.
- Los mínimos, máximos y precio de interés se calculan sobre `item_values.numeric_value` filtrado por `scrap_fields.value_type = 'price'`.
- La purga por antigüedad borra `scraped_items` (y sus `item_values`) con `captured_at` anterior a `now − retention_days`. Las ejecuciones se conservan con sus métricas, salvo que el usuario elija borrar también el historial de ejecuciones.
- Índices recomendados: `scraped_items(scrap_id, captured_at)`, `scraped_items(scrap_id, item_key)`, `item_values(field_id, numeric_value)`, `scrap_runs(scrap_id, started_at)`.

## Decisiones de implementación

- `scrap_runs.status = 'skipped'` y la columna `price_alerts.armed` no estaban en el modelo inicial; se añadieron en las migraciones `002` y `003`.
- Al editar un scrap, los campos se sincronizan por **`id`**, así que renombrar uno conserva sus avisos y valores históricos. Los que llegan sin `id` se reconocen por su nombre. Quitar un campo sí borra sus valores y avisos (cascada): si los tiene, el formulario pide confirmación. `GET /api/scraps/:id` dice cuántos hay en cada campo (`readings`, `alerts`).
- Retención: se borran los items con `captured_at < now − retention_days`. Un dato exactamente en el límite se conserva.
- Avisos: `below` avisa si `valor <= umbral`, `above` si `valor >= umbral`. El valor observado es el mínimo (below) o máximo (above) del campo en la ejecución.
- Avisos relativos: `price_alerts.kind` y `reference` (migración `008`). En `percent`, `threshold` es el porcentaje de bajada; en `minimum` no se usa. `reference` es el precio con el que se compara: el que había al crear el aviso (en `minimum`, el más bajo guardado) y, tras cada aviso, el avisado. Compararse con él y no con la lectura anterior evita perder una bajada lenta o la que llega dentro de `cooldown_hours`. `alert_events.reference` guarda con qué se comparó, para que un aviso reenviado diga lo mismo.
- Páginas sin resultados: `failed_pages` (migración `007`) guarda, con gzip, la última página leída por una ejecución que no encontró nada. Como mucho 3 por scrap; se borran con la ejecución.
- Avisos sin enviar: `alert_events.pending` (migración `006`) vale 1 si el envío falló por algo temporal. Se reintenta cada 10 minutos y, pasadas 24 horas, se abandona.
- Aviso de fallos: `scraps.failure_notified` (migración `005`) vale 1 si ya se avisó del fallo actual. Sólo se marca si Telegram aceptó el mensaje, y vuelve a 0 cuando una ejecución termina bien.
