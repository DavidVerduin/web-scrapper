'use strict';

/**
 * Logger con niveles. El nivel llega de LOG_LEVEL (error | warn | info | debug).
 * Los mensajes por debajo del nivel no se escriben. Un nivel desconocido usa info.
 */
const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

function createLogger({ level = 'info', sink = null } = {}) {
  const normalized = String(level || 'info').toLowerCase();
  const known = Object.prototype.hasOwnProperty.call(LEVELS, normalized);
  const threshold = known ? LEVELS[normalized] : LEVELS.info;
  const out = sink || {
    error: (m) => console.error(m),
    warn: (m) => console.warn(m),
    info: (m) => console.log(m),
    debug: (m) => console.log(m),
  };

  const emit = (name) => (message) => {
    if (LEVELS[name] <= threshold) out[name](String(message));
  };

  const logger = {
    level: known ? normalized : 'info',
    error: emit('error'),
    warn: emit('warn'),
    info: emit('info'),
    debug: emit('debug'),
    enabled: (name) => LEVELS[name] <= threshold,
  };
  if (!known && normalized) {
    logger.warn(`[log] LOG_LEVEL desconocido "${level}", se usa info`);
  }
  return logger;
}

module.exports = { createLogger, LEVELS };
