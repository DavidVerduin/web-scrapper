# Web Scrapper — Explicación

Gestor de scraps web con interfaz propia. Defines una URL, los pasos de navegación y los campos a extraer; el sistema ejecuta el scrap de forma recurrente, guarda el histórico y avisa por Telegram cuando un precio cruza un umbral.

## Qué hace
- **Define scraps**: URL, pasos de navegación (`follow`, `paginate`) y selectores DOM de los campos a extraer (texto, precio, número).
- **Programa** ejecuciones recurrentes (cron) y permite habilitar/deshabilitar cada scrap.
- **Visualiza** los datos: listado bruto, mínimo, máximo y precio de interés. En móvil, una vista resumida; en escritorio, la tabla completa.
- **Avisa por Telegram** si un precio baja de (o supera) un límite, con enfriamiento para no repetir avisos.
- **Gestiona datos**: borrado de scraps y purga de datos antiguos (retención configurable).

## Cómo se despliega
Proyecto independiente en su propio contenedor Docker. Opcionalmente toda su salida a Internet pasa por el proxy de gluetun (VPN) del Media Center. Solo accesible desde la red local. Interfaz web con autenticación y base SQLite ligera.

## Estado
Fases 0 a 7 y 9 del plan completadas, con tests unitarios, de API y e2e (layout, visualización, borrado, flujo completo). Pendiente: navegador headless para webs con JavaScript (fase 8, opcional).
Más detalle en [Técnica](tecnica.md) e [Historial](historial.md).
