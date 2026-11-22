#!/usr/bin/env bash
# Humo de despliegue: levanta sólo el servicio web-scrapper-manager (y sus
# dependencias, gluetun) y comprueba el health check y la salida por proxy.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PORT="${WSM_PORT:-4100}"

cd "$ROOT"
docker compose up -d --build web-scrapper-manager

echo "Esperando health check..."
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

health="$(curl -fsS "http://127.0.0.1:${PORT}/api/health")"
echo "health: ${health}"
case "$health" in
  *'"status":"ok"'*) ;;
  *) echo "FALLO: health check no devolvió estado ok" >&2; exit 1 ;;
esac

echo "Comprobando la IP de salida (proxy de gluetun)..."
egress_status="$(curl -sS -o /tmp/wsm-egress.json -w '%{http_code}' "http://127.0.0.1:${PORT}/api/diagnostics/egress" || true)"
echo "egress HTTP ${egress_status}: $(cat /tmp/wsm-egress.json 2>/dev/null || true)"
if [ "$egress_status" = "200" ] && grep -q '"viaVpn":true' /tmp/wsm-egress.json; then
  echo "OK: la salida por proxy usa una IP distinta a la del host."
else
  echo "AVISO: la salida por VPN no se ha confirmado (ver respuesta anterior)." >&2
  exit 2
fi
