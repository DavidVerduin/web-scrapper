'use strict';

const undici = require('undici');

/**
 * Crea una función `fetch` que, si hay proxy configurado, saca la petición
 * por el proxy HTTP de gluetun. Sin proxy, sale directamente (útil en tests).
 *
 * Nota: el `fetch` global de Node no respeta HTTP_PROXY; por eso se usa
 * undici con un ProxyAgent explícito.
 *
 * `lookup` sólo se usa sin proxy: decide a qué IP se conecta (ver net/guard.js).
 */
function createFetcher({ proxyUrl = null, userAgent, timeoutMs = 30000, lookup = null } = {}) {
  const direct = lookup ? new undici.Agent({ connect: { lookup } }) : undefined;
  const dispatcher = proxyUrl ? new undici.ProxyAgent(proxyUrl) : direct;

  return async function fetcher(url, init = {}) {
    const headers = { 'user-agent': userAgent, ...(init.headers || {}) };
    return undici.fetch(url, {
      ...init,
      headers,
      redirect: init.redirect || 'follow',
      signal: init.signal || AbortSignal.timeout(timeoutMs),
      dispatcher,
    });
  };
}

module.exports = { createFetcher };
