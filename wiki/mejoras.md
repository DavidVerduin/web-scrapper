# Web Scrapper — Mejoras pendientes

Análisis del 28 de diciembre de 2026: comparación con changedetection.io, PriceBuddy, PriceGhost y Discount Bandit, y medidas de rendimiento con una página real de 6,1 MB. Lo que se hace pasa al historial y se quita de aquí.

## Rendimiento al sacar el dato

En qué se va el tiempo de una ejecución de una sola página (medido con la salida por VPN y un núcleo):

| Fase | Tiempo |
|---|---|
| Consultar el nombre del sitio | 0,08 s |
| Primer intento con la identificación propia, que recibe un 403 | 0,3 s |
| Espera antes de repetir como navegador | 1,5 s |
| Descarga de la página | 4,3–7,3 s |
| Analizarla y leer los campos | 1,8 s |

El primer intento y la espera solo ocurren en la primera ejecución tras arrancar el servicio: después se recuerda.

| Mejora | Ganancia medida | Coste o riesgo |
|---|---|---|
| Vaciar los `<script>` y `<style>` antes de analizar | De 1,8 a 1,2 s | Bajo. Deja de poder leerse un dato que esté dentro de un script |
| Analizar con `htmlparser2` | De 1,8 a 0,5 s, y de 146 a 109 MB | No añade el `<tbody>` que falta en las tablas: rompería selectores copiados del navegador. Solo como opción de cada scrap |
| Recordar entre reinicios qué sitios piden el perfil de navegador | 1,8 s, solo en la primera ejecución | Bajo |
| Analizar en un hilo aparte | No acorta la lectura, pero la aplicación deja de pararse mientras tanto | Medio |

Descartado, porque no ayuda en este caso:
- **Cortar la descarga al encontrar los precios.** Llegan casi al final: se ahorrarían unas centésimas.
- **No descargar si la página no ha cambiado.** El sitio no lo permite (`no-store`, sin `ETag`).

## Funciones

| Función | Tamaño |
|---|---|
| Avisar por bajada en porcentaje o por mínimo histórico, además del umbral fijo | Pequeño |
| Segundo canal de aviso que no dependa de la VPN | Pequeño |
| Una línea por campo en el gráfico; hoy solo muestra uno, y la etiqueta del máximo se pisa con la del eje | Pequeño |
| Distinguir «sin disponibilidad» de «error» | Medio |
| Comparar la misma búsqueda en varias webs o fechas | Medio |
| Leer datos estructurados de la página (JSON-LD) | Medio |
| Elegir el dato pinchando sobre la página | Grande |
| Navegador real para webs que lo exijan (T11) | Grande |
