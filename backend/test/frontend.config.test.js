'use strict';

// Comprueba que ng serve reenvía /api al backend (desarrollo), sin levantar Angular.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const FRONT = path.join(__dirname, '..', '..', 'frontend');

test('proxy.conf.json reenvía /api al backend en el puerto 4100', () => {
  const proxy = JSON.parse(fs.readFileSync(path.join(FRONT, 'proxy.conf.json'), 'utf8'));
  assert.equal(proxy['/api'].target, 'http://127.0.0.1:4100');
});

test('angular.json usa el proxy en ng serve', () => {
  const angular = JSON.parse(fs.readFileSync(path.join(FRONT, 'angular.json'), 'utf8'));
  const project = Object.values(angular.projects)[0];
  assert.equal(project.architect.serve.options.proxyConfig, 'proxy.conf.json');
});
