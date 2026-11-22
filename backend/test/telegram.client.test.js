'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createTelegramClient, TelegramError } = require('../src/telegram/client');

const noSleep = async () => {};
const json = (status, body) => new Response(JSON.stringify(body), { status });

/** Fetcher que responde con la secuencia dada y cuenta las llamadas. */
function scripted(responses) {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    const next = responses[Math.min(calls.length - 1, responses.length - 1)];
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetcher, calls };
}

test('éxito: un único envío', async () => {
  const { fetcher, calls } = scripted([json(200, { ok: true, result: { message_id: 1 } })]);
  const client = createTelegramClient({ token: 'T', fetcher, sleep: noSleep });
  const result = await client.sendMessage('42', 'hola');
  assert.deepEqual(result, { message_id: 1 });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body, { chat_id: '42', text: 'hola' });
});

test('429 con retry_after reintenta y luego tiene éxito', async () => {
  const waits = [];
  const { fetcher, calls } = scripted([
    json(429, { ok: false, description: 'Too Many Requests', parameters: { retry_after: 7 } }),
    json(200, { ok: true, result: {} }),
  ]);
  const client = createTelegramClient({ token: 'T', fetcher, sleep: async (ms) => waits.push(ms) });
  await client.sendMessage('42', 'x');
  assert.equal(calls.length, 2);
  assert.deepEqual(waits, [7000]);
});

test('error permanente (400) no reintenta y lanza TelegramError', async () => {
  const { fetcher, calls } = scripted([json(400, { ok: false, description: 'Bad Request: chat not found' })]);
  const client = createTelegramClient({ token: 'T', fetcher, sleep: noSleep });
  await assert.rejects(client.sendMessage('42', 'x'), (err) => {
    assert.ok(err instanceof TelegramError);
    assert.match(err.message, /chat not found/);
    assert.equal(err.retryable, false);
    return true;
  });
  assert.equal(calls.length, 1);
});

test('5xx reintenta hasta el límite y luego falla como reintentable', async () => {
  const { fetcher, calls } = scripted([json(500, { ok: false, description: 'oops' })]);
  const client = createTelegramClient({ token: 'T', fetcher, sleep: noSleep, maxRetries: 2 });
  await assert.rejects(client.sendMessage('42', 'x'), (err) => err.retryable === true);
  assert.equal(calls.length, 3);
});

test('fallo de red reintenta y el mensaje de error no contiene el token', async () => {
  const { fetcher, calls } = scripted([new Error('socket hang up')]);
  const client = createTelegramClient({ token: 'SECRETO-123', fetcher, sleep: noSleep, maxRetries: 1 });
  await assert.rejects(client.sendMessage('42', 'x'), (err) => {
    assert.ok(!err.message.includes('SECRETO-123'));
    return true;
  });
  assert.equal(calls.length, 2);
});
