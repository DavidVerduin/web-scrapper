'use strict';

// Prueba scripts/smoke.sh con un doble de curl: no necesita Docker ni la red.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SMOKE = path.join(__dirname, '..', '..', 'scripts', 'smoke.sh');
const GOOD_PASSWORD = 'pw-correcta';

// Doble de curl: responde como el backend real. Login correcto → cookie de sesión;
// egress exige esa cookie (como requireAuth) y devuelve una IP por VPN.
const CURL_STUB = `#!/usr/bin/env bash
out=""; jar_out=""; jar_in=""; wfmt=""; data=""
url="\${@: -1}"
while [ $# -gt 0 ]; do
  case "$1" in
    -c) jar_out="$2"; shift 2 ;;
    -b) jar_in="$2"; shift 2 ;;
    -o) out="$2"; shift 2 ;;
    -w) wfmt="$2"; shift 2 ;;
    -d) data="$2"; shift 2 ;;
    -H) shift 2 ;;
    -*) shift ;;
    *) shift ;;
  esac
done
echo "$url" >> "$WSM_STUB_LOG"
emit() { if [ -n "$out" ]; then printf '%s' "$2" > "$out"; fi; if [ -n "$wfmt" ]; then printf '%s' "$1"; fi; }
case "$url" in
  *"/api/health") printf '{"status":"ok","version":"0.1.0"}' ;;
  *"/api/auth/login")
    if [ -n "$jar_out" ] && printf '%s' "$data" | grep -q '"${GOOD_PASSWORD}"'; then
      printf 'wsm_session=abc\\n' > "$jar_out"; emit 200 '{"user":{"id":1,"username":"admin"}}'
    else
      emit 401 '{"error":"credenciales incorrectas"}'
    fi ;;
  *"/api/diagnostics/egress")
    if [ -n "$jar_in" ] && grep -q wsm_session "$jar_in" 2>/dev/null; then
      emit 200 '{"proxied":"146.70.1.1","direct":"79.1.1.1","viaVpn":true,"error":null}'
    else
      emit 401 '{"error":"no autenticado"}'
    fi ;;
  *) emit 404 '{}' ;;
esac
`;

function runSmoke(password) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsm-smoke-'));
  fs.writeFileSync(path.join(dir, 'curl'), CURL_STUB.replace('${GOOD_PASSWORD}', GOOD_PASSWORD));
  fs.chmodSync(path.join(dir, 'curl'), 0o755);
  const stubLog = path.join(dir, 'calls.log');
  const env = {
    ...process.env,
    PATH: `${dir}:${process.env.PATH}`,
    WSM_SKIP_COMPOSE: '1',
    WSM_STUB_LOG: stubLog,
    WSM_ADMIN_PASSWORD: password,
    WSM_PORT: '4100',
  };
  const res = spawnSync('bash', [SMOKE], { env, encoding: 'utf8' });
  const calls = fs.existsSync(stubLog) ? fs.readFileSync(stubLog, 'utf8').trim().split('\n') : [];
  fs.rmSync(dir, { recursive: true, force: true });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr, calls };
}

test('con contraseña válida: inicia sesión y el diagnóstico de salida devuelve OK', () => {
  const r = runSmoke(GOOD_PASSWORD);
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.match(r.stdout, /OK: la salida por proxy/);
  const loginIdx = r.calls.findIndex((u) => u.endsWith('/api/auth/login'));
  const egressIdx = r.calls.findIndex((u) => u.endsWith('/api/diagnostics/egress'));
  assert.ok(loginIdx >= 0 && egressIdx > loginIdx, 'el login debe ocurrir antes del diagnóstico');
});

test('con contraseña incorrecta: falla en el login (código 4) y no llama al diagnóstico', () => {
  const r = runSmoke('mal');
  assert.equal(r.status, 4);
  assert.match(r.stderr, /login de administrador HTTP 401/);
  assert.equal(r.calls.some((u) => u.endsWith('/api/diagnostics/egress')), false);
});
