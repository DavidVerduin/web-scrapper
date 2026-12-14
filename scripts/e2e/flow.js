'use strict';

/**
 * Flujo e2e completo contra el backend real (proceso aparte):
 *   crear scrap → ejecutar → resumen → aviso por Telegram → borrar.
 * Usa un sitio de fixtures local y un bot de Telegram simulado (no hay red).
 * Termina con código 0 si todo pasa; si algo falla, código 1 y el paso que falló.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { startSite, catalogRoutes } = require('../../backend/test/site');

const BACKEND = path.join(__dirname, '..', '..', 'backend');
const APP_PORT = Number(process.env.E2E_APP_PORT || 4600);
const SITE_PORT = 4601;
const BOT_PORT = 4602;
const TOKEN = '123456:E2E-TOKEN';
const PASSWORD = 'e2e-password-1';
const BASE = `http://127.0.0.1:${APP_PORT}`;

let cookie = '';
const steps = [];
const step = (name) => steps.push(name) && console.log(`  ✔ ${name}`);
const check = (cond, msg) => { if (!cond) throw new Error(`comprobación fallida: ${msg}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, p, body) {
  const res = await fetch(`${BASE}/api${p}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
}

/** Bot de Telegram simulado: registra cada sendMessage. */
function startFakeTelegram() {
  const messages = [];
  const server = http.createServer((req, res) => {
    if (req.url === '/__messages') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(messages));
    }
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      if (req.url === `/bot${TOKEN}/sendMessage`) messages.push(JSON.parse(raw || '{}'));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, result: {} }));
    });
  });
  return new Promise((resolve) => server.listen(BOT_PORT, '127.0.0.1', () => resolve({ server, messages })));
}

async function waitHealthy() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch { /* aún arrancando */ }
    await sleep(200);
  }
  throw new Error('el backend no respondió al health check');
}

async function waitRun(scrapId, runId) {
  for (let i = 0; i < 100; i++) {
    const { body } = await api('GET', `/scraps/${scrapId}/runs`);
    const run = body.runs.find((r) => r.id === runId);
    if (run && run.status !== 'running') return run;
    await sleep(100);
  }
  throw new Error('la ejecución no terminó a tiempo');
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsm-e2e-'));
  const site = await startSite(catalogRoutes());
  const bot = await startFakeTelegram();

  const env = { ...process.env };
  delete env.HTTP_PROXY;
  delete env.http_proxy;
  Object.assign(env, {
    PORT: String(APP_PORT),
    DATA_DIR: dataDir,
    ADMIN_PASSWORD: PASSWORD,
    SCRAPER_ALLOW_PRIVATE_TARGETS: '1',
    TELEGRAM_BOT_TOKEN: TOKEN,
    TELEGRAM_API_BASE: `http://127.0.0.1:${BOT_PORT}`,
    LOG_LEVEL: 'warn',
  });
  const child = spawn(process.execPath, ['src/server.js'], { cwd: BACKEND, env, stdio: ['ignore', 'inherit', 'inherit'] });

  const cleanup = async () => {
    child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    await new Promise((r) => site.close().then(r, r));
    await new Promise((r) => bot.server.close(() => r()));
    fs.rmSync(dataDir, { recursive: true, force: true });
  };

  try {
    await waitHealthy();
    step('arranca el backend y responde al health check');

    const login = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: PASSWORD }),
    });
    check(login.status === 200, `login HTTP ${login.status}`);
    cookie = login.headers.get('set-cookie').split(';')[0];
    step('inicia sesión como administrador');

    const create = await api('POST', '/scraps', {
      name: 'Auriculares E2E',
      start_url: `${site.base}/catalogo?p=1`,
      cron_expression: null,
      enabled: false,
      retention_days: 90,
      request_delay_ms: 0,
      price_decimal_separator: ',',
      currency: 'EUR',
      steps: [{ action: 'paginate', selector: 'a.next', max_pages: 3 }],
      fields: [
        { name: 'sku', selector: '.sku', attribute: 'textContent', value_type: 'text', is_item_key: true },
        { name: 'nombre', selector: '.name', value_type: 'text' },
        { name: 'precio', selector: '.price', value_type: 'price', is_price_of_interest: true },
      ],
    });
    check(create.status === 201, `crear scrap HTTP ${create.status}`);
    const scrapId = create.body.scrap.id;
    step('crea un scrap con paginación y campos');

    const run1 = await api('POST', `/scraps/${scrapId}/run`);
    check(run1.status === 202, `ejecutar HTTP ${run1.status}`);
    const r1 = await waitRun(scrapId, run1.body.runId);
    check(r1.status === 'ok' && r1.items_count === 7, `ejecución: ${r1.status}, ${r1.items_count} items`);
    step('ejecuta el scrap: 7 productos de 3 páginas');

    const summary = (await api('GET', `/scraps/${scrapId}/summary`)).body.summary;
    check(summary.min === 45.5 && summary.max === 1234.56, `resumen min/max ${summary.min}/${summary.max}`);
    step('el resumen muestra mínimo 45,50 y máximo 1.234,56');

    const tg = await api('PUT', '/telegram', { chat_id: '4242', enabled: true });
    check(tg.status === 200 && tg.body.token_configured === true, 'configurar Telegram');
    step('configura el chat de Telegram');

    const alert = await api('POST', '/alerts', { scrap_id: scrapId, direction: 'below', threshold: 50, cooldown_hours: 24 });
    check(alert.status === 201, `crear aviso HTTP ${alert.status}`);
    step('crea un aviso: precio por debajo de 50');

    const run2 = await api('POST', `/scraps/${scrapId}/run`);
    await waitRun(scrapId, run2.body.runId);
    check(bot.messages.length === 1, `mensajes tras cruzar el umbral: ${bot.messages.length}`);
    check(bot.messages[0].chat_id === '4242', 'el mensaje va al chat configurado');
    step('el cruce del umbral envía un único aviso a Telegram');

    const run3 = await api('POST', `/scraps/${scrapId}/run`);
    await waitRun(scrapId, run3.body.runId);
    check(bot.messages.length === 1, `una tercera ejecución no debe repetir el aviso (${bot.messages.length})`);
    step('una ejecución posterior dentro del cooldown no repite el aviso');

    const events = (await api('GET', `/alerts/${alert.body.alert.id}/events`)).body.events;
    check(events.length === 1 && events[0].notified === true, 'un evento de aviso enviado');
    step('el historial de avisos registra el envío');

    const del = await api('DELETE', `/scraps/${scrapId}`);
    check(del.status === 204, `borrar HTTP ${del.status}`);
    check((await api('GET', `/scraps/${scrapId}`)).status === 404, 'el scrap ya no existe');
    step('borra el scrap y sus datos');

    console.log(`\nFlujo e2e completado: ${steps.length} pasos OK.`);
  } finally {
    await cleanup();
  }
}

main().catch((err) => {
  console.error(`\nFLUJO E2E FALLIDO: ${err.message}`);
  console.error(`Pasos completados: ${steps.length}`);
  process.exit(1);
});
