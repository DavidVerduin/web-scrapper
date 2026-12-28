'use strict';

const cheerio = require('cheerio');
const { parseNumber } = require('./price');
const { identifyBlocker } = require('../net/denied');

const MAX_PAGES_TOTAL = 500;
const MAX_PAGE_BYTES = 15 * 1024 * 1024; // hay páginas reales de más de 6 MB (#5)
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class ScrapeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ScrapeError';
  }
}

/** La lectura funcionó, pero ningún campo encontró nada. `html` es la última página leída. */
class NoResultsError extends ScrapeError {
  constructor(message, html) {
    super(message);
    this.html = html;
  }
}

/** Lee el cuerpo sin pasar de un tamaño: una página enorme bloquearía el análisis o agotaría la memoria. */
async function readPage(res, url) {
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    if (size > MAX_PAGE_BYTES) throw new ScrapeError(`la página ${safePath(url)} pasa de ${MAX_PAGE_BYTES / 1024 / 1024} MB`);
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

/** Resuelve un href contra la URL base. Sólo admite http(s); quita el #fragmento. */
function absolutize(href, base) {
  if (!href || !href.trim()) return null;
  let u;
  try {
    u = new URL(href.trim(), base);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  u.hash = '';
  return u.toString();
}

/** Origen y ruta de una URL, sin query ni fragmento. */
function safePath(url) {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`;
  } catch {
    return '(URL no válida)';
  }
}

function cleanText(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

/** Lee el valor de un elemento según el atributo del campo y su tipo. */
function readValue(field, $, el, separator) {
  const raw = field.attribute === 'textContent'
    ? cleanText($(el).text())
    : cleanText($(el).attr(field.attribute));
  let numeric = null;
  if (field.value_type === 'price' || field.value_type === 'number') {
    numeric = parseNumber(raw, separator);
  }
  return { raw: raw === '' ? null : raw, numeric };
}

/**
 * Recorre el sitio según los pasos y extrae los items de cada página final.
 *
 *  - follow(selector, max_pages): de cada página de origen, sigue hasta
 *    `max_pages` enlaces que casen con el selector.
 *  - paginate(selector, max_pages): desde cada página de origen, sigue el
 *    enlace "siguiente" hasta reunir `max_pages` páginas en total (incluida la
 *    de origen).
 *
 * Cada campo devuelve sus coincidencias en orden de documento; el item i toma
 * la coincidencia i de cada campo. Una página sin coincidencias aporta 0 items.
 * Si ningún campo coincide en todo el recorrido, es un error (selector sin
 * resultados), no un éxito vacío.
 *
 * Opciones: fetcher (url -> Response), sleep, maxPagesTotal, now.
 */
async function crawlScrap(scrap, { fetcher, sleep = defaultSleep, maxPagesTotal = MAX_PAGES_TOTAL, now = () => new Date() }) {
  const documents = new Map(); // url -> cheerio root
  let requests = 0;
  let bytesRead = 0;
  let lastHtml = '';

  const loadPage = async (url) => {
    if (documents.has(url)) return documents.get(url);
    if (requests >= maxPagesTotal) {
      throw new ScrapeError(`se superó el máximo de ${maxPagesTotal} páginas por ejecución`);
    }
    if (requests > 0 && scrap.request_delay_ms > 0) await sleep(scrap.request_delay_ms);
    requests += 1;
    const res = await fetcher(url);
    if (res.status === 403) {
      // El reintento con perfil de navegador, si procede, ya lo hizo el fetcher (net/denied.js).
      // Sólo se muestra origen y ruta (sin query ni cabeceras) para no filtrar datos.
      const blocker = identifyBlocker(res.headers, await readPage(res, url).catch(() => ''));
      throw new ScrapeError(
        `acceso denegado por el sitio (HTTP 403) al leer ${safePath(url)}: el sitio no permite esta lectura automatizada`
          + (blocker ? `; bloqueado por ${blocker}` : '')
          + (res.browserProfileTried ? '; también falló con el perfil de navegador' : ''),
      );
    }
    if (!res.ok) throw new ScrapeError(`HTTP ${res.status} al leer ${safePath(url)}`);
    const html = await readPage(res, url);
    bytesRead += Buffer.byteLength(html);
    lastHtml = html;
    const $ = cheerio.load(html);
    documents.set(url, $);
    return $;
  };

  // Recorrido de navegación.
  let pages = [scrap.start_url];
  for (const step of scrap.steps) {
    const next = [];
    if (step.action === 'follow') {
      for (const pageUrl of pages) {
        const $ = await loadPage(pageUrl);
        const links = [];
        for (const el of $(step.selector).toArray()) {
          const url = absolutize($(el).attr('href'), pageUrl);
          if (url && !links.includes(url)) links.push(url);
          if (links.length >= step.max_pages) break;
        }
        next.push(...links);
      }
    } else {
      for (const pageUrl of pages) {
        const chain = [pageUrl];
        let $ = await loadPage(pageUrl);
        while (chain.length < step.max_pages) {
          const url = absolutize($(step.selector).first().attr('href'), chain[chain.length - 1]);
          if (!url || chain.includes(url)) break;
          chain.push(url);
          $ = await loadPage(url);
        }
        next.push(...chain);
      }
    }
    pages = [...new Set(next)];
  }

  // Extracción sobre las páginas finales.
  const separator = scrap.price_decimal_separator;
  const items = [];
  for (const pageUrl of pages) {
    const $ = await loadPage(pageUrl);
    const columns = scrap.fields.map((field) =>
      $(field.selector).toArray().map((el) => readValue(field, $, el, separator)),
    );
    const count = Math.max(0, ...columns.map((c) => c.length));
    for (let i = 0; i < count; i += 1) {
      const values = scrap.fields.map((field, j) => columns[j][i] ?? { raw: null, numeric: null });
      const keyIdx = scrap.fields.findIndex((f) => f.is_item_key);
      const itemKey = keyIdx >= 0 && values[keyIdx].raw ? values[keyIdx].raw : null;
      items.push({ itemKey, sourceUrl: pageUrl, values, capturedAt: now() });
    }
  }

  if (items.length === 0) {
    // El tamaño ayuda a distinguir una página sin contenido de un selector que ya no vale.
    const read = `${requests} ${requests === 1 ? 'página' : 'páginas'}, ${(bytesRead / 1024 / 1024).toFixed(2)} MB leídos`;
    throw new NoResultsError(`ningún selector devolvió resultados (${read}); revise los selectores de los campos`, lastHtml);
  }

  // Avisos de calidad: sin clave de item, el mismo producto no se reconoce entre ejecuciones.
  const warnings = [];
  const hasKeyField = scrap.fields.some((f) => f.is_item_key);
  if (!hasKeyField) {
    warnings.push('sin campo clave: el histórico de cada producto puede no identificarse bien entre ejecuciones');
  } else {
    const withoutKey = items.filter((i) => i.itemKey === null).length;
    if (withoutKey > 0) warnings.push(`${withoutKey} item(s) sin valor en el campo clave`);
  }

  const unread = items.flatMap((i) => i.values)
    .filter((v, i) => scrap.fields[i % scrap.fields.length].value_type !== 'text' && v.raw !== null && v.numeric === null).length;
  if (unread > 0) warnings.push(`${unread} valor(es) con texto que no se ha podido leer como un único número`);

  return { items, pagesFetched: requests, pageUrls: pages, warnings };
}

module.exports = { crawlScrap, absolutize, ScrapeError, NoResultsError, MAX_PAGES_TOTAL };
