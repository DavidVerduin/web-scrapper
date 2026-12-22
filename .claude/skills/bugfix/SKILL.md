---
name: bugfix
description: Corrige un bug siguiendo el flujo del ecosistema (issue con criterios de OK -> plan -> rama -> tests -> PR en borrador). Úsalo al recibir una petición de feature o una issue con etiqueta ai-bugfix.
---
# /bugfix <nº de issue o descripción>

1. **Salvaguarda.** Lee la issue (`gh issue view`). Si faltan *criterios de OK* (checklist) o *alcance / fuera de alcance*, comenta qué falta con `gh issue comment` y **PARA**. Si viene del chat sin issue, créala con etiqueta `ai-bugfix` y sus criterios, y espera confirmación si son ambiguos.
2. **Reproduce primero**: escribe un test que falle con el bug (o describe la reproducción manual) antes de corregirlo; el criterio de OK es que ese test pase y nada más se rompa.
3. **Plan corto** (comentario en la issue): lista de ficheros a tocar y cómo se verifica cada criterio. Cambios mínimos: nada fuera de esa lista sin justificarlo.
4. **Rama**: `fix/<id>-<slug>` desde `main`.
5. **Corrige** con el mínimo cambio. Un test por criterio de OK cuando sea posible (`npm test`, `npm run lint`, `npm run e2e`).
6. **Commits**: `fix(scope): descripción (T<id>)`, en español.
7. **PR en borrador** (`gh pr create --draft`) con la plantilla: `Closes #id`, criterios marcados, capturas si hay UI, sección `## Ficheros tocados` (plan + justificación de extras; el check `scope-check` la lee), resumen para la wiki y métricas de tokens (`python3 ~/projects/scripts/token-metrics.py`).
8. **No hagas merge** salvo que el proyecto lo permita (wiki) o el usuario lo pida. Si se acaban los tokens, deja en la issue el estado exacto: hecho, pendiente, rama, siguiente paso.

Ahorro de tokens: contexto pequeño, no leas ficheros fuera del plan, sin subagentes salvo necesidad.
