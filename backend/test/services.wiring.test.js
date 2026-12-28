'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { loadConfig } = require('../src/config');
const { buildServices } = require('../src/services');
const { DisallowedTargetError } = require('../src/net/guard');
const { silentLog } = require('./helpers');

function tmpConfig() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsm-wiring-'));
  const config = loadConfig({ DATA_DIR: dir, ADMIN_PASSWORD: 'clave-de-prueba' });
  return { config, dir };
}

test('el fetch de los scraps de producción rechaza destinos de la LAN y del loopback', async () => {
  const { config, dir } = tmpConfig();
  const services = buildServices(config, silentLog);
  try {
    await assert.rejects(services.scrapeFetcher('http://127.0.0.1:4100/api/health'), DisallowedTargetError);
    await assert.rejects(services.scrapeFetcher('http://192.168.1.1/'), DisallowedTargetError);
  } finally {
    services.stopBackground(null);
    services.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('el programador de producción usa el mismo fetch protegido', () => {
  const { config, dir } = tmpConfig();
  const services = buildServices(config, silentLog);
  try {
    assert.equal(typeof services.scheduler.start, 'function');
    assert.equal(services.scrapeFetcher !== services.fetchProxied, true, 'los scraps no usan el fetch sin guard');
  } finally {
    services.stopBackground(null);
    services.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('con SCRAPER_ALLOW_PRIVATE_TARGETS=1 (sólo pruebas) un scrap puede leer un host local', async () => {
  const http = require('node:http');
  const server = http.createServer((_req, res) => { res.writeHead(200); res.end('ok'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { config, dir } = tmpConfig();
  config.scraperAllowPrivate = true;
  const services = buildServices(config, silentLog);
  try {
    const res = await services.scrapeFetcher(`http://127.0.0.1:${server.address().port}/`);
    assert.equal(await res.text(), 'ok');
  } finally {
    services.stopBackground(null);
    services.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
    server.close();
  }
});
