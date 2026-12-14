#!/usr/bin/env bash
# Ejecuta el flujo e2e (scripts/e2e/flow.js): crear scrap → ejecutar → resumen →
# aviso por Telegram → borrar. Usa un sitio de fixtures y un bot simulado; no
# necesita Internet ni Telegram. Si no hay Node 22 en el host, usa un contenedor.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if command -v node >/dev/null 2>&1 && node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)'; then
  exec node "$ROOT/scripts/e2e/flow.js"
fi

exec docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$ROOT/..":/repo -w /repo/web-scrapper-manager \
  node:22-bookworm-slim node scripts/e2e/flow.js
