'use strict';

const { loadConfig } = require('./config');
const { createApp } = require('./app');
const { buildServices } = require('./services');
const { createLogger } = require('./log');
const { logEgressAtStartup } = require('./net/egress');

function main() {
  const config = loadConfig();
  const log = createLogger({ level: config.logLevel });
  const services = buildServices(config, log);
  const app = createApp({ ...services, log, staticDir: config.staticDir });
  const job = services.startBackground();
  if (config.httpProxy) {
    logEgressAtStartup({ directFetch: services.fetchDirect, proxiedFetch: services.fetchProxied, log })
      .catch((err) => log.warn(`[egress] comprobación fallida: ${err.message}`));
  }

  const server = app.listen(config.port, config.host, () => {
    console.log(`[web-scrapper-manager] escuchando en ${config.host}:${config.port}`);
    console.log(`[web-scrapper-manager] proxy de salida: ${config.httpProxy ? 'sí' : 'no'}`);
  });

  const shutdown = () => {
    server.close(() => {
      services.stopBackground(job);
      services.db.close();
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (require.main === module) {
  main();
}

module.exports = { main };
