'use strict';

// Comprueba la definición del servicio en el docker-compose.yml de la raíz del stack (media-server).
// En el repo autónomo web-scrapper ese fichero no existe: las pruebas se omiten.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const COMPOSE = path.join(__dirname, '..', '..', '..', 'docker-compose.yml');

const SKIP = fs.existsSync(COMPOSE) ? false : 'sin el compose del stack media-server';

function serviceBlock(name) {
  const text = fs.readFileSync(COMPOSE, 'utf8');
  const start = text.indexOf(`\n  ${name}:\n`);
  assert.ok(start >= 0, `no existe el servicio ${name}`);
  const rest = text.slice(start + 1);
  const next = rest.slice(1).search(/\n  [a-z-]+:\n|\n  # ---/);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

test('el servicio define zona horaria (TZ), para que los crons no corran en UTC', { skip: SKIP }, () => {
  const block = serviceBlock('web-scrapper-manager');
  assert.match(block, /- TZ=\$\{FLARESOLVERR_TZ\}/);
});

test('el servicio publica el puerto 4100, usa el proxy de gluetun y guarda datos en ./data', { skip: SKIP }, () => {
  const block = serviceBlock('web-scrapper-manager');
  assert.match(block, /- 4100:4100/);
  assert.match(block, /HTTP_PROXY=http:\/\/.*@gluetun:8888/);
  assert.match(block, /\.\/web-scrapper-manager\/data:\/data/);
  assert.match(block, /service_healthy/);
});
