---
name: feature
description: Implementa una funcionalidad siguiendo el flujo del ecosistema (issue con criterios de OK -> plan -> rama -> tests -> PR en borrador). Úsalo al recibir una petición de feature o una issue con etiqueta ai-feature.
---
# /feature <nº de issue o descripción>

1. **Salvaguarda.** Lee la issue (`gh issue view`). Si faltan *criterios de OK* (checklist) o *alcance / fuera de alcance*, comenta qué falta con `gh issue comment` y **PARA**. Si viene del chat sin issue, créala con etiqueta `ai-feature` y sus criterios, y espera confirmación si son ambiguos.
2. **Plan corto** (comentario en la issue): lista de ficheros a tocar y cómo se verifica cada criterio. Cambios mínimos: nada fuera de esa lista sin justificarlo.
3. **Rama**: `feat/<id>-<slug>` desde `main`.
4. **Implementa** con el mínimo cambio. Un test por criterio de OK cuando sea posible (`npm test`, `npm run lint`, `npm run e2e`).
5. **Commits**: `feat(scope): descripción (T<id>)`, en español.
6. **PR en borrador** (`gh pr create --draft`) con la plantilla: `Closes #id`, criterios marcados, capturas si hay UI, sección `## Ficheros tocados` (plan + justificación de extras; el check `scope-check` la lee), resumen para la wiki y métricas de tokens (`python3 ~/projects/scripts/token-metrics.py`).
7. **No hagas merge** salvo que el proyecto lo permita (wiki) o el usuario lo pida. Si se acaban los tokens, deja en la issue el estado exacto: hecho, pendiente, rama, siguiente paso.

Ahorro de tokens: contexto pequeño, no leas ficheros fuera del plan, sin subagentes salvo necesidad.
