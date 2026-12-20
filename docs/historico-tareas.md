# Histórico de tareas — Web Scrapper Manager

Este documento es la referencia autocontenida del trabajo pendiente y realizado
del producto. Debe permitir continuar en otra sesión sin depender del contexto de
una conversación anterior. Al añadir una tarea, incluye aquí toda la información
necesaria para entenderla, implementarla y comprobarla.

## Cómo definir una tarea

Cada tarea debe contener estas secciones:

1. **Descripción:** problema que resuelve, alcance y comportamiento esperado.
2. **Criterios de aceptación:** condiciones concretas y verificables para darla
   por terminada.
3. **Validación de los criterios existentes:** cómo se comprobará que la tarea no
   rompe el comportamiento ya aceptado. Los criterios existentes siguen vigentes,
   salvo que la tarea los revoque de forma explícita y explique por qué.
4. **Plan de desarrollo:** pasos breves y ordenados para implementarla.
5. **Entregables de validación y documentación:**
   - Tests automáticos que comprueben los criterios de aceptación nuevos.
   - Pruebas de desarrollo necesarias (manuales, de integración, e2e o de humo),
     con sus comandos o pasos y resultados esperados.
   - Actualización de la wiki o documentación relevante del producto. Si no hace
     falta modificar documentación, indicar el motivo.

No marques un criterio como cumplido sin ejecutar la comprobación correspondiente.
Si una prueba no se puede ejecutar, deja constancia del bloqueo y del resultado
pendiente; no la presentes como validada.

## Plantilla

Copia esta estructura al crear una tarea:

```markdown
## [ID] — [Título de la tarea]

### Descripción
[Problema, alcance y comportamiento esperado.]

### Criterios de aceptación
- [ ] [Resultado observable y verificable.]
- [ ] [Casos límite o comportamiento que debe conservarse.]

### Validación de criterios existentes
- [ ] [Tests o comprobaciones de regresión que se ejecutarán.]
- [ ] [Criterios previos que se revocan, si corresponde, y justificación.]

### Plan de desarrollo
1. [Inspeccionar las partes relacionadas y su implementación actual.]
2. [Implementar el cambio siguiendo los patrones del proyecto.]
3. [Ejecutar las pruebas y revisar los resultados.]

### Tests automáticos requeridos
- [ ] [Test y caso(s) que verifican los criterios de aceptación.]

### Pruebas de desarrollo
- [ ] [Comando o pasos; resultado esperado.]

### Wiki / documentación
- [ ] [Documento que se actualizará y contenido.]

### Resultado
- Estado: pendiente
- Comprobaciones ejecutadas:
- Pendientes o limitaciones:
```

# Tareas pendientes

## T22 — Hacer más intuitiva la programación de scraps

### Descripción
El campo **Programación** requiere introducir una expresión cron, que no resulta
intuitiva para quien solo quiere elegir cada cuánto se ejecuta un scrap. Mejorar
la interfaz para que permita elegir una frecuencia habitual y conservar una
opción para introducir una expresión personalizada. El backend y el formato
persistido seguirán usando cron.

### Criterios de aceptación
- [x] Se puede elegir una frecuencia habitual sin conocer la sintaxis de cron.
- [x] Se puede elegir una opción personalizada e introducir una expresión cron.
- [x] La interfaz muestra claramente la frecuencia resultante y los errores de
  validación antes de guardar.
- [x] Se mantiene la validación existente, incluido el intervalo mínimo de cinco
  minutos.
- [ ] Crear y editar un scrap conserva la programación guardada y no cambia el
  comportamiento del scheduler. (Verificado en el formulario: el cron enviado y
  cargado coincide. Los tests del scheduler no se han podido ejecutar aquí.)

### Validación de los criterios existentes
- [ ] Los tests de validación cron, formulario de scrap y scheduler siguen
  pasando. (Validación cron y formulario: en verde. Scheduler: pendiente, ver
  Resultado.)
- [x] Las expresiones cron existentes siguen siendo aceptadas o rechazadas con
  las mismas reglas; no se revoca ningún criterio previo.

### Plan de desarrollo
1. Revisar el formulario de scrap, el modelo de programación y la validación
   existente de cron.
2. Añadir opciones de frecuencia y una opción personalizada, convirtiendo la
   selección a la expresión cron que ya utiliza la API.
3. Cubrir la selección y la validación con tests; comprobar crear y editar.

### Tests automáticos requeridos
- [x] Tests del formulario: seleccionar una frecuencia genera la expresión cron
  esperada (`scrap-form.schedule.spec.ts`, `cron.spec.ts`).
- [x] Tests del formulario: la opción personalizada permite introducir cron y
  muestra errores para expresiones inválidas o inferiores al intervalo mínimo
  (`scrap-form.schedule.spec.ts`).
- [x] Test de regresión: la programación se envía y se carga correctamente al
  crear y editar un scrap (`scrap-form.schedule.spec.ts`, bloques "crear" y "editar").

### Pruebas de desarrollo
- [x] Ejecutar los tests de frontend y `npx ng build`; ambos deben finalizar sin
  errores. (Ejecutados con Node 24: suite completa en verde, build sin errores.)
- [ ] Crear y editar un scrap con una opción habitual y otro con cron
  personalizado, en la aplicación en marcha. No se ha hecho: no hay servidor ni
  navegador disponibles en esta sesión.

### Wiki / documentación
- [x] Actualizar la documentación de uso para explicar las frecuencias
  disponibles, la opción personalizada y el intervalo mínimo. Sección
  "Programación de scraps" en `README.md`.

### Resultado
- Estado: implementada; pendiente la comprobación manual en la aplicación y la
  suite del scheduler.
- Comprobaciones ejecutadas:
  - Frontend (Vitest con Node 24): los 14 ficheros de test pasan, incluidos
    58 tests nuevos de programación, detalle y validación cron. `ng build`
    termina sin errores.
  - Backend: `cron.validation.test.js` (17/17) pasa. La validación del backend
    no ha cambiado.
  - No ejecutados: `scheduler*.test.js` y `scraps.api.test.js`. Usan
    better-sqlite3, compilado para Node 22, y en este entorno sólo hay Node 24
    (ver nota de entorno al final de T23).
- Pendientes o limitaciones: la validación del cliente replica la regla de
  intervalo mínimo con una ventana de un año; el backend sigue siendo la
  autoridad al guardar.

## T23 — Diagnosticar y presentar claramente el HTTP 403 al leer Meliá

### Descripción
Al ejecutar un plan contra
`https://www.melia.com/es/booking/room-and-rates`, con una búsqueda para el Gran
Meliá Palacio de Isora (Tenerife), del 1 al 8 de julio de 2027 para dos adultos,
la petición falla con HTTP 403. Investigar qué información recibe el scraper y
hacer que el resultado de la ejecución explique el fallo de forma útil. No
intentar eludir autenticación, CAPTCHA ni otros controles de acceso del sitio.
URL completa `https://www.melia.com/es/booking/room-and-rates?search=%7B%22type%22%3A%22booking%22%2C%22destination%22%3A%7B%22type%22%3A%22hotel%22%2C%22code%22%3A%223833%22%2C%22name%22%3A%22Gran+Meli%C3%A1+Palacio+de+Isora%22%2C%22location%22%3A%7B%22country%22%3A%7B%22name%22%3A%22Espa%C3%B1a%22%7D%2C%22city%22%3A%7B%22name%22%3A%22Tenerife%22%7D%7D%7D%2C%22dates%22%3A%7B%22checkIn%22%3A%222027-07-01%22%2C%22checkOut%22%3A%222027-07-08%22%7D%2C%22occupation%22%3A%5B%7B%22adults%22%3A%7B%22total%22%3A2%7D%7D%5D%2C%22discountCode%22%3Anull%7D&preSelected=%7B%7D`

### Criterios de aceptación
- [ ] Una respuesta HTTP 403 queda registrada como ejecución fallida y no se
  presenta como si la extracción hubiese tenido éxito. (El motor lanza el error
  y `executeRun` lo guardaría como `error`; el test de extremo a extremo está
  escrito en `engine.errors.test.js` pero no se ha ejecutado: necesita SQLite.)
- [x] El usuario ve un mensaje claro que distingue la denegación del sitio de
  errores de red, timeout o selectores sin resultados. (Mensaje del motor en
  `engine.403.test.js`; banner en `scrap-detail.run-error.spec.ts`.)
- [x] Los diagnósticos y logs no exponen cookies, credenciales ni otros datos
  sensibles de la petición. (El mensaje sólo lleva origen y ruta; probado con
  cookie y query secretas.)
- [x] El manejo de 403 no introduce reintentos agresivos ni mecanismos para
  sortear controles de acceso. (Una sola petición aunque haya pasos de
  navegación; el cuerpo de la respuesta se descarta.)
- [ ] Las ejecuciones correctas y los demás errores conservan su comportamiento.
  (Probado a nivel de motor con 200, 500 y error de red; falta la comprobación
  de `executeRun` con SQLite.)

### Validación de los criterios existentes
- [ ] Los tests de errores del motor y de la API de ejecución siguen pasando.
  (Pendiente: `engine.errors.test.js` y `scraps.api.test.js` requieren SQLite
  con Node 22.)
- [ ] Una respuesta de fixture 200 sigue guardando los datos extraídos; otros
  estados de error siguen quedando registrados como fallidos. (Extracción 200
  probada en `engine.403.test.js`; el guardado en BD, no ejecutado.)
- [x] No se revoca ningún criterio previo de seguridad ni de manejo de errores.

### Plan de desarrollo
1. Reproducir el caso con una petición normal y revisar cómo se propagan el
   estado HTTP y el mensaje de error desde el motor hasta la interfaz.
2. Si el sitio deniega la petición, mostrar el estado y una explicación
   accionable sin automatizar evasiones; documentar cualquier limitación propia
   del sitio.
3. Añadir tests con una respuesta 403 simulada y comprobar que el error se
   presenta correctamente.

### Tests automáticos requeridos
- [ ] Test del motor con una respuesta HTTP 403: la ejecución termina en estado
  `error` e identifica el estado HTTP. (Identificación probada en
  `engine.403.test.js`; el estado `error` en BD, en `engine.errors.test.js`, no
  ejecutado.)
- [ ] Test de API o interfaz: el usuario recibe el mensaje de error y no se
  muestran datos de una ejecución fallida como resultados correctos. (El banner
  con el mensaje está probado en `scrap-detail.run-error.spec.ts`. La exclusión
  de datos depende del filtro `status = 'ok'` del backend, no ejecutado aquí.)
- [x] Test de regresión para una respuesta HTTP 200 y para un error distinto de
  403 (500 y error de red en `engine.403.test.js`).

### Pruebas de desarrollo
- [ ] Ejecutar los tests de backend y frontend afectados; todos deben finalizar
  sin errores. (Frontend: en verde. Backend: `engine.403.test.js` 6/6 pasa;
  `engine.errors.test.js` y el resto de suites con SQLite, no ejecutados.)
- [ ] Probar con un fixture local que responda 403 y comprobar el mensaje en la
  aplicación. No se ha hecho: no hay aplicación en marcha en esta sesión.
- [ ] Solo si se tiene autorización y el sitio permite el acceso automatizado,
  repetir la petición real una vez para confirmar el diagnóstico. **No se ha
  hecho**: no hay constancia de autorización ni de que el sitio permita el
  acceso automatizado.

### Wiki / documentación
- [x] Actualizar la guía de errores de scraping para explicar qué significa un
  HTTP 403 y qué opciones legítimas tiene el usuario. Sección "Errores de
  scraping" en `README.md`, con la tabla de motivos habituales.

### Resultado
- Estado: implementada en código y en documentación; pendientes la verificación
  en la aplicación, la suite con SQLite y la decisión sobre el sitio.
- Comprobaciones ejecutadas:
  - Backend: `engine.403.test.js` 6/6 en verde (crawl, sin base de datos).
  - Frontend: 14 ficheros de test en verde y `ng build` sin errores, incluidos
    los tests de banner de la última ejecución fallida.
  - Revisión de código: la ruta de error no añade reintentos; el fetcher no
    cambia.
- Pendientes o limitaciones:
  - Confirmar cómo se muestra el 403 en la aplicación en marcha (pendiente).
  - Determinar si el sitio autoriza la automatización: no se ha consultado ni
    se ha hecho la petición real a melia.com. Sigue siendo una decisión del
    propietario del proyecto.
  - Nota de entorno: en esta sesión, `better-sqlite3` estaba compilado para
    Node 22 (ABI 127) y sólo había Node 24 disponible. Las suites que usan base
    de datos fallan al cargar el módulo nativo, tanto antes como después de
    estos cambios. No he podido obtener Node 22: la descarga fue denegada por el
    permiso del entorno.
