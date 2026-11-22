'use strict';

const { loadConfig } = require('./config');
const { createApp } = require('./app');
const { buildServices } = require('./services');

function main() {
  const config = loadConfig();
  const services = buildServices(config);
  const app = createApp({ ...services, staticDir: config.staticDir });
  const job = services.startBackground();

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
