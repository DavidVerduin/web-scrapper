'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createLogger } = require('../src/log');
const { loadConfig } = require('../src/config');

function capture(level) {
  const lines = [];
  const sink = { error: (m) => lines.push(`error ${m}`), warn: (m) => lines.push(`warn ${m}`), info: (m) => lines.push(`info ${m}`), debug: (m) => lines.push(`debug ${m}`) };
  return { lines, log: createLogger({ level, sink }) };
}

test('LOG_LEVEL=warn no escribe info ni debug, pero sí warn y error', () => {
  const { lines, log } = capture('warn');
  log.debug('d'); log.info('i'); log.warn('w'); log.error('e');
  assert.deepEqual(lines, ['warn w', 'error e']);
});

test('LOG_LEVEL=debug escribe todo', () => {
  const { lines, log } = capture('debug');
  log.debug('d'); log.info('i');
  assert.deepEqual(lines, ['debug d', 'info i']);
});

test('el nivel por defecto es info', () => {
  const { lines, log } = capture(undefined);
  log.debug('oculto'); log.info('visible');
  assert.deepEqual(lines, ['info visible']);
  assert.equal(log.level, 'info');
});

test('un nivel desconocido avisa y usa info', () => {
  const { lines, log } = capture('ruidoso');
  assert.equal(log.level, 'info');
  assert.ok(lines[0].startsWith('warn [log] LOG_LEVEL desconocido'));
  log.debug('oculto');
  assert.equal(lines.some((l) => l.includes('oculto')), false);
});

test('la configuración lee LOG_LEVEL del entorno', () => {
  assert.equal(loadConfig({ LOG_LEVEL: 'error' }).logLevel, 'error');
  assert.equal(loadConfig({}).logLevel, 'info');
});
