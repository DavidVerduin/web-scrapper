'use strict';

const { loadConfig } = require('./config');
const { createApp } = require('./app');
const { createFetcher } = require('./net/fetcher');

function main() {
  const config = loadConfig();
  const fetchDirect = createFetcher({ userAgent: config.userAgent, timeoutMs: config.requestTimeoutMs });
  const fetchProxied = createFetcher({
    proxyUrl: config.httpProxy,
    userAgent: config.userAgent,
    timeoutMs: config.requestTimeoutMs,
  });

  const app = createApp({ fetchDirect, fetchProxied, staticDir: config.staticDir });
  const server = app.listen(config.port, config.host, () => {
    console.log(`[web-scrapper-manager] escuchando en ${config.host}:${config.port}`);
    console.log(`[web-scrapper-manager] proxy de salida: ${config.httpProxy ? 'sí' : 'no'}`);
  });

  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (require.main === module) {
  main();
}

module.exports = { main };
