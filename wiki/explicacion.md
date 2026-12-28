# Web Scrapper — Explicación

Gestor de scraps web con interfaz propia. Defines una URL, los pasos de navegación y los campos a extraer; el sistema ejecuta el scrap de forma recurrente, guarda el histórico y avisa por Telegram cuando un precio cruza un umbral.

## Qué hace
- **Define scraps**: URL, pasos de navegación (`follow`, `paginate`) y selectores DOM de los campos a extraer (texto, precio, número).
- **Programa** ejecuciones recurrentes (cron) y permite habilitar/deshabilitar cada scrap.
- **Visualiza** los datos: cuánto vale ahora cada campo de precio, cuándo cambió por última vez y dónde está entre su mínimo y su máximo; un gráfico con una línea por campo y el umbral del aviso; y la tabla con el texto leído. La lista resume cada scrap con su tendencia y su próxima ejecución.
- **Avisa por Telegram** si el precio que elijas baja de (o supera) un límite, baja un porcentaje o marca un mínimo histórico, con enfriamiento para no repetir avisos.
- **Gestiona datos**: borrado de scraps y purga de datos antiguos (retención configurable).

## Cómo se despliega
Proyecto independiente en su propio contenedor Docker. Opcionalmente toda su salida a Internet pasa por el proxy de gluetun (VPN) del Media Center. Solo accesible desde la red local. Interfaz web con autenticación y base SQLite ligera.

## Estado
Fases 0 a 7 y 9 del plan completadas, con tests unitarios, de API y e2e (layout, visualización, borrado, flujo completo). Pendiente: navegador headless para webs con JavaScript (fase 8, opcional).
Más detalle en [Técnica](tecnica.md) e [Historial](historial.md).
