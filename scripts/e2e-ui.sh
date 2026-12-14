#!/usr/bin/env bash
# Pruebas de interfaz en navegador (Playwright). Construye la imagen de pruebas si
# no existe y ejecuta frontend/e2e/*.spec.ts contra el backend real.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGE="wsm-e2e:local"

if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  echo "Construyendo la imagen de pruebas $IMAGE (una sola vez)..."
  docker build -t "$IMAGE" "$ROOT/frontend/e2e"
fi

exec docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp \
  -e PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
  -v "$ROOT":/work -w /work/frontend \
  "$IMAGE" sh -c 'npx playwright test'
