'use strict';

class TelegramError extends Error {
  constructor(message, { status = null, retryable = false } = {}) {
    super(message);
    this.name = 'TelegramError';
    this.status = status;
    this.retryable = retryable;
  }
}

/**
 * Cliente mínimo de la API de Telegram (sendMessage).
 * Reintenta, con límite, los 429 (respetando retry_after), los 5xx y los fallos
 * de red. Los demás errores son permanentes. El token nunca aparece en los
 * mensajes de error.
 */
function createTelegramClient({ token, fetcher, apiBase = 'https://api.telegram.org', sleep, maxRetries = 2 }) {
  const backoff = (attempt) => 1000 * 2 ** (attempt - 1);

  async function call(method, payload) {
    const url = `${apiBase}/bot${token}/${method}`;
    for (let attempt = 1; ; attempt += 1) {
      let res;
      try {
        res = await fetcher(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } catch (err) {
        if (attempt <= maxRetries) {
          await sleep(backoff(attempt));
          continue;
        }
        throw new TelegramError(`fallo de red: ${err.name === 'TimeoutError' ? 'tiempo agotado' : err.message}`, { retryable: true });
      }

      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok) return body.result;

      const description = body.description || `HTTP ${res.status}`;
      if (res.status === 429 && attempt <= maxRetries) {
        const retryAfter = Number(body.parameters?.retry_after ?? 1);
        await sleep(retryAfter * 1000);
        continue;
      }
      if (res.status >= 500 && attempt <= maxRetries) {
        await sleep(backoff(attempt));
        continue;
      }
      throw new TelegramError(`Telegram rechazó el mensaje: ${description}`, {
        status: res.status,
        retryable: res.status === 429 || res.status >= 500,
      });
    }
  }

  return {
    sendMessage: (chatId, text) => call('sendMessage', { chat_id: chatId, text }),
  };
}

module.exports = { createTelegramClient, TelegramError };
