'use strict';

// Hilo de análisis: lo crea y lo vigila engine/analyzer.js.
const { parentPort } = require('node:worker_threads');
const { readDocument } = require('./document');

parentPort.on('message', (page) => {
  try {
    parentPort.postMessage({ result: readDocument(page) });
  } catch (err) {
    parentPort.postMessage({ error: err.message });
  }
});
