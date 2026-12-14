#!/usr/bin/env bash
# Humo de despliegue: levanta el servicio web-scrapper-manager (y gluetun, del
# que depende), comprueba el health check y la salida por proxy.
#
# El diagnóstico de salida requiere sesión, así que el script inicia sesión con
# la contraseña de administrador. Orden de búsqueda:
#   1. WSM_ADMIN_PASSWORD (variable de entorno)
#   2. WEB_SCRAPPER_ADMIN_PASSWORD en ../.env
#   3. la contraseña generada en el log del contenedor (sólo la primera vez)
#
# Variables de prueba: WSM_SKIP_COMPOSE=1 no ejecuta docker compose.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PORT="${WSM_PORT:-4100}"
BASE="http://127.0.0.1:${PORT}"
ADMIN_USER="${WSM_ADMIN_USER:-admin}"

resolve_password() {
  if [ -n "${WSM_ADMIN_PASSWORD:-}" ]; then
    printf '%s' "$WSM_ADMIN_PASSWORD"
    return
  fi
  if [ -f "$ROOT/.env" ]; then
    local from_env
    from_env="$(grep -E '^WEB_SCRAPPER_ADMIN_PASSWORD=' "$ROOT/.env" | tail -1 | cut -d= -f2- || true)"
    if [ -n "$from_env" ]; then
      printf '%s' "$from_env"
      return
    fi
  fi
  docker logs web-scrapper-manager 2>&1 | grep -oP 'contraseña generada: \K\S+' | head -1 || true
}

JAR=""
cleanup() { rm -f "${JAR:-}" /tmp/wsm-egress.json; }

main() {
  local body status health egress_status
  if [ "${WSM_SKIP_COMPOSE:-0}" != "1" ]; then
    cd "$ROOT"
    docker compose up -d --build web-scrapper-manager
  fi

  echo "Esperando health check..."
  for _ in $(seq 1 30); do
    if curl -fsS "${BASE}/api/health" >/dev/null 2>&1; then break; fi
    sleep 2
  done

  health="$(curl -fsS "${BASE}/api/health")"
  echo "health: ${health}"
  case "$health" in
    *'"status":"ok"'*) ;;
    *) echo "FALLO: health check no devolvió estado ok" >&2; exit 1 ;;
  esac

  local password
  password="$(resolve_password)"
  if [ -z "$password" ]; then
    echo "FALLO: no hay contraseña de administrador (defina WSM_ADMIN_PASSWORD o WEB_SCRAPPER_ADMIN_PASSWORD)" >&2
    exit 3
  fi

  JAR="$(mktemp)"
  trap cleanup EXIT
  body="$(printf '{"username":"%s","password":"%s"}' "$ADMIN_USER" "$password")"
  status="$(curl -sS -c "$JAR" -H 'content-type: application/json' -d "$body" \
    -o /dev/null -w '%{http_code}' "${BASE}/api/auth/login" || true)"
  if [ "$status" != "200" ]; then
    echo "FALLO: login de administrador HTTP ${status}" >&2
    exit 4
  fi

  echo "Comprobando la IP de salida (proxy de gluetun)..."
  egress_status="$(curl -sS -b "$JAR" -o /tmp/wsm-egress.json -w '%{http_code}' "${BASE}/api/diagnostics/egress" || true)"
  echo "egress HTTP ${egress_status}: $(cat /tmp/wsm-egress.json 2>/dev/null || true)"
  if [ "$egress_status" = "200" ] && grep -q '"viaVpn":true' /tmp/wsm-egress.json; then
    echo "OK: la salida por proxy usa una IP distinta a la del host."
  else
    echo "AVISO: la salida por VPN no se ha confirmado (ver respuesta anterior)." >&2
    exit 2
  fi
}

main "$@"
