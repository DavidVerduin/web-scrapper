'use strict';

const http = require('node:http');

/**
 * Servidor HTTP local con fixtures. `routes` mapea "ruta?query" -> handler(req,res)
 * o un string HTML. Sirve para probar el motor sin depender de Internet.
 */
function startSite(routes) {
  const server = http.createServer((req, res) => {
    const handler = routes[req.url] ?? routes[req.url.split('?')[0]];
    if (!handler) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      return res.end('no encontrado');
    }
    if (typeof handler === 'function') return handler(req, res);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(handler);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const base = `http://127.0.0.1:${server.address().port}`;
      resolve({
        base,
        server,
        close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }),
      });
    });
  });
}

const product = (sku, name, price) =>
  `<div class="prod"><span class="sku">${sku}</span><span class="name">${name}</span><span class="price">${price}</span></div>`;

/** Catálogo de 3 páginas: 3 + 2 + 2 = 7 productos. */
function catalogRoutes(base) {
  return {
    '/catalogo?p=1': `<html><body>
        ${product('SKU-1', 'Auriculares', '1.234,56 €')}
        ${product('SKU-2', 'Teclado', '89,90 €')}
        ${product('SKU-3', 'Ratón', '$12.5')}
        <a class="next" href="/catalogo?p=2">Siguiente</a></body></html>`,
    '/catalogo?p=2': `<html><body>
        ${product('SKU-4', 'Monitor', '299,00 €')}
        ${product('SKU-5', 'Cable', '—')}
        <a class="next" href="/catalogo?p=3">Siguiente</a></body></html>`,
    '/catalogo?p=3': `<html><body>
        ${product('SKU-6', 'Webcam', '45,50 €')}
        ${product('SKU-7', 'Altavoces', '120,00 €')}</body></html>`,
  };
}

/** Índice con enlaces a fichas de detalle (para probar `follow`). */
function indexRoutes() {
  const detail = (n) => `<html><body><div class="prod"><span class="sku">D-${n}</span><span class="price">${n * 10},00 €</span></div></body></html>`;
  return {
    '/indice': `<html><body>
        <a class="detail" href="/ficha/1">1</a>
        <a class="detail" href="/ficha/2">2</a>
        <a class="detail" href="/ficha/3">3</a></body></html>`,
    '/ficha/1': detail(1),
    '/ficha/2': detail(2),
    '/ficha/3': detail(3),
  };
}

module.exports = { startSite, catalogRoutes, indexRoutes };
