'use strict';

/**
 * Tratamiento del HTTP 403 en ejecución.
 *
 * Muchos sitios están detrás de un CDN con reglas antibot que rechazan las
 * peticiones sin las cabeceras que envía cualquier navegador. Ante un 403 se
 * repite la petición UNA vez con ese perfil. Si funciona, se recuerda para el
 * origen y las siguientes lecturas lo usan directamente. Si no, se devuelve el
 * 403: no hay más reintentos, ni resolución de CAPTCHA, ni rotación de IP.
 */

const DEFAULT_BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

function browserHeaders(userAgent = DEFAULT_BROWSER_UA) {
  return {
    'user-agent': userAgent,
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'accept-language': 'es-ES,es;q=0.9',
    'upgrade-insecure-requests': '1',
    'sec-fetch-dest': 'document',
    // sec-fetch-mode no se incluye: undici siempre lo fija él.
    'sec-fetch-site': 'none',
    'sec-fetch-user': '?1',
  };
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Envuelve un fetch con el reintento único ante 403. */
function createDeniedFallbackFetcher(inner, { userAgent, retryDelayMs = 1500, sleep = defaultSleep, log = null } = {}) {
  const headers = browserHeaders(userAgent);
  const browserOrigins = new Set();

  return async function fetchWithFallback(url, init = {}) {
    const asBrowser = () => inner(url, { ...init, headers: { ...init.headers, ...headers } });
    const { origin } = new URL(url);

    if (browserOrigins.has(origin)) {
      const res = await asBrowser();
      if (res.status === 403) {
        browserOrigins.delete(origin);
        res.browserProfileTried = true;
      }
      return res;
    }

    const first = await inner(url, init);
    if (first.status !== 403) return first;
    first.body?.cancel().catch(() => {});
    await sleep(retryDelayMs);

    const second = await asBrowser();
    if (second.status === 403) {
      second.browserProfileTried = true;
    } else if (second.ok) {
      browserOrigins.add(origin);
      log?.info(`[scraping] ${origin} respondió 403 a la petición básica; se usa el perfil de navegador`);
    }
    return second;
  };
}

/** Quién deniega el acceso, según cabeceras y cuerpo de un 403. null si no se reconoce. */
function identifyBlocker(headers, body = '') {
  if (headers.get('cf-mitigated') === 'challenge' || /cf-chl|challenge-platform/i.test(body)) return 'Cloudflare (desafío de navegador)';
  if (headers.get('x-datadome') || /captcha-delivery\.com/i.test(body)) return 'DataDome';
  if (/errors(\.|&#46;)edgesuite(\.|&#46;)net/i.test(body) || /akamai/i.test(headers.get('server') || '')) return 'Akamai';
  if (/_Incapsula_Resource/i.test(body)) return 'Imperva';
  if (/cloudflare/i.test(headers.get('server') || '')) return 'Cloudflare';
  return null;
}

module.exports = { createDeniedFallbackFetcher, identifyBlocker, browserHeaders, DEFAULT_BROWSER_UA };
