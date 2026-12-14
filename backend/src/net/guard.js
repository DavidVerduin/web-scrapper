'use strict';

/**
 * Protección SSRF para el scraping. El contenedor tiene acceso a la LAN (Sonarr,
 * Radarr, el propio gluetun...), así que un scrap no debe poder apuntar a hosts
 * internos. Se comprueba cada URL inicial y cada redirección.
 *
 * Limitación conocida: sólo se comprueban IP literales y nombres locales. Un
 * nombre DNS público que resuelva a una IP privada no se detecta, porque la
 * resolución la hace el proxy de salida.
 */

const { isIP } = require('node:net');

class DisallowedTargetError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DisallowedTargetError';
  }
}

function ipv4Blocked(host) {
  const p = host.split('.').map(Number);
  const [a, b] = p;
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

/** Lanza DisallowedTargetError si la URL no es un destino público http(s). */
function assertAllowedTarget(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new DisallowedTargetError('URL no válida');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new DisallowedTargetError('sólo se admiten destinos http o https');
  }
  const host = u.hostname.toLowerCase();
  if (host === '' ) throw new DisallowedTargetError('host vacío');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new DisallowedTargetError(`host no permitido: ${host}`);
  }
  // Las IPv6 literales se rechazan por completo: no hay uso legítimo en esta app.
  if (host.startsWith('[') || host.includes(':')) {
    throw new DisallowedTargetError('direcciones IPv6 literales no permitidas');
  }
  if (isIP(host) === 4 && ipv4Blocked(host)) {
    throw new DisallowedTargetError(`dirección de red privada o local no permitida: ${host}`);
  }
}

/**
 * Envuelve un fetch: valida cada salto de redirección a mano (redirect: manual).
 */
function createGuardedFetcher(inner, { maxRedirects = 5 } = {}) {
  return async function guardedFetch(url, init = {}) {
    let current = url;
    for (let hop = 0; ; hop += 1) {
      assertAllowedTarget(current);
      const res = await inner(current, { ...init, redirect: 'manual' });
      const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (!location) return res;
      if (hop >= maxRedirects) throw new DisallowedTargetError('demasiadas redirecciones');
      current = new URL(location, current).toString();
    }
  };
}

module.exports = { assertAllowedTarget, createGuardedFetcher, DisallowedTargetError };
