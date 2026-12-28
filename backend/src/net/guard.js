'use strict';

/**
 * Protección SSRF para el scraping. Desde el contenedor (y desde el proxy de
 * gluetun) se llega a servicios internos, así que un scrap no debe poder apuntar
 * a ellos. Se comprueba cada URL inicial y cada redirección, en dos pasos:
 *
 *  1. La URL: sólo http(s), sin nombres locales ni IP privadas.
 *  2. A qué IP resuelve el nombre. Con proxy se pregunta al DNS del propio proxy
 *     (`proxyResolver`), que es quien va a conectar y así la consulta no sale
 *     fuera de la VPN. Sin proxy se comprueba al conectar (`publicLookup`).
 *
 * Limitación conocida: con proxy, un DNS malicioso podría dar una IP pública a
 * la comprobación y otra privada a la conexión. Por eso gluetun está en una red
 * aparte de la que usan los demás servicios (docker-compose.vpn.yml).
 */

const dns = require('node:dns');
const { BlockList, isIP } = require('node:net');

class DisallowedTargetError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DisallowedTargetError';
  }
}

// Dos listas: en una sola, Node compararía también las IPv4 con las reglas de IPv6.
const blocked4 = new BlockList();
const blocked6 = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 16], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) blocked4.addSubnet(net, bits, 'ipv4');
// Todo lo que no sea unicast global (2000::/3), y dentro de eso los prefijos que llevan una IPv4 dentro.
for (const [net, bits] of [['::', 3], ['4000::', 2], ['8000::', 1], ['2002::', 16], ['2001::', 32]]) blocked6.addSubnet(net, bits, 'ipv6');

/** ¿Es una IP de red privada, local o reservada? Lo que no sea una IP cuenta como privado. */
function isPrivateAddress(address) {
  const v = isIP(address);
  return v === 0 || (v === 4 ? blocked4.check(address, 'ipv4') : blocked6.check(address, 'ipv6'));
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
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (host === '' ) throw new DisallowedTargetError('host vacío');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new DisallowedTargetError(`host no permitido: ${host}`);
  }
  // Las IPv6 literales se rechazan por completo: no hay uso legítimo en esta app.
  if (host.startsWith('[') || host.includes(':')) {
    throw new DisallowedTargetError('direcciones IPv6 literales no permitidas');
  }
  if (isIP(host) === 4 && isPrivateAddress(host)) {
    throw new DisallowedTargetError(`dirección de red privada o local no permitida: ${host}`);
  }
  return host;
}

function assertPublicAddresses(host, addresses) {
  if (addresses.length === 0) throw new DisallowedTargetError(`no se ha podido resolver ${host}`);
  if (addresses.some(isPrivateAddress)) throw new DisallowedTargetError(`${host} apunta a una red privada o local`);
}

/** `lookup` para conexiones directas: la IP que se comprueba es la misma a la que se conecta. */
function publicLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (err, list) => {
    if (err) return callback(err);
    try {
      assertPublicAddresses(hostname, list.map((x) => x.address));
    } catch (e) {
      return callback(e);
    }
    return options.all ? callback(null, list) : callback(null, list[0].address, list[0].family);
  });
}

/** Resuelve nombres con el DNS que sirve el propio proxy (gluetun, puerto 53). */
function proxyResolver(proxyUrl, { lookup = dns.promises.lookup, Resolver = dns.promises.Resolver } = {}) {
  const proxyHost = new URL(proxyUrl).hostname;
  return async (host) => {
    const resolver = new Resolver({ timeout: 5000, tries: 2 });
    resolver.setServers([(await lookup(proxyHost, { family: 4 })).address]); // en cada consulta: la IP cambia al recrear gluetun
    const [v4, v6] = await Promise.allSettled([resolver.resolve4(host), resolver.resolve6(host)]);
    return [v4, v6].flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  };
}

/**
 * Envuelve un fetch: valida cada salto de redirección a mano (redirect: manual).
 * `resolve` (host -> IP[]) comprueba además a dónde apunta cada nombre.
 */
function createGuardedFetcher(inner, { maxRedirects = 5, resolve = null } = {}) {
  return async function guardedFetch(url, init = {}) {
    let current = url;
    for (let hop = 0; ; hop += 1) {
      const host = assertAllowedTarget(current);
      if (resolve && !isIP(host)) assertPublicAddresses(host, await resolve(host));
      const res = await inner(current, { ...init, redirect: 'manual' });
      const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (!location) return res;
      if (hop >= maxRedirects) throw new DisallowedTargetError('demasiadas redirecciones');
      current = new URL(location, current).toString();
    }
  };
}

module.exports = { assertAllowedTarget, createGuardedFetcher, isPrivateAddress, publicLookup, proxyResolver, DisallowedTargetError };
