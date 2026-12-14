'use strict';

const ECHO_URL = 'https://api.ipify.org?format=json';

/**
 * Diagnóstico de salida: pide la IP pública directamente y a través del
 * proxy de gluetun. Si la IP por proxy es distinta de la directa, el tráfico
 * sale por la VPN.
 *
 * `directFetch` y `proxiedFetch` se inyectan para poder probarlo con dobles.
 */
async function checkEgress({ directFetch, proxiedFetch, echoUrl = ECHO_URL }) {
  const readIp = async (fetchFn) => {
    const res = await fetchFn(echoUrl);
    if (!res.ok) throw new Error(`servicio de eco respondió ${res.status}`);
    const body = await res.json();
    if (!body || typeof body.ip !== 'string') throw new Error('respuesta de eco sin campo ip');
    return body.ip;
  };

  const result = { proxied: null, direct: null, viaVpn: false, error: null };
  try {
    result.direct = await readIp(directFetch);
    result.proxied = await readIp(proxiedFetch);
    result.viaVpn = result.proxied !== result.direct;
  } catch (err) {
    result.error = err.message;
  }
  return result;
}

/**
 * Comprobación de salida al arrancar: registra la IP directa y la del proxy.
 * Nunca lanza ni bloquea el arranque. Devuelve el resultado para los tests.
 */
async function logEgressAtStartup({ directFetch, proxiedFetch, log = console, echoUrl = ECHO_URL }) {
  const result = await checkEgress({ directFetch, proxiedFetch, echoUrl });
  if (result.error) {
    log.warn(`[egress] no se pudo comprobar la salida: ${result.error}`);
  } else if (result.viaVpn) {
    log.info(`[egress] salida por VPN correcta: IP proxy ${result.proxied} · IP directa ${result.direct}`);
  } else {
    log.warn(`[egress] AVISO: la IP por proxy (${result.proxied}) es igual a la directa; el tráfico no sale por la VPN`);
  }
  return result;
}

module.exports = { checkEgress, logEgressAtStartup, ECHO_URL };
