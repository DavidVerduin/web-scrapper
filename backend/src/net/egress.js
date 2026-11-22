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

module.exports = { checkEgress, ECHO_URL };
