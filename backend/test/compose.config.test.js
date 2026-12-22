'use strict';

// Comprueba los compose del propio proyecto (autónomo + override de VPN).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const base = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8');
const vpn = fs.readFileSync(path.join(ROOT, 'docker-compose.vpn.yml'), 'utf8');

test('el servicio define zona horaria (TZ), para que los crons no corran en UTC', () => {
  assert.match(base, /- TZ=\$\{TZ:-[\w/]+\}/);
});

test('el servicio publica el puerto 4100 y guarda datos en ./data', () => {
  assert.match(base, /4100:4100/);
  assert.match(base, /\.\/data:\/data/);
});

test('arranca sin configuración: sin dependencias de otros proyectos ni redes externas', () => {
  assert.doesNotMatch(base, /external|depends_on/);
});

test('el override de VPN usa el proxy de gluetun y una red externa con nombre fijo', () => {
  assert.match(vpn, /HTTP_PROXY=http:\/\/.*@gluetun:8888/);
  assert.match(vpn, /external: true/);
  assert.match(vpn, /name: \$\{VPN_NETWORK:-media-server_default\}/);
});
