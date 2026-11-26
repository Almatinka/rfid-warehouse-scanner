// Вебхук: при завершении сессии POST-им JSON на WEBHOOK_URL.
// Любая внешняя система (ERP, Telegram-бот, n8n) может на это подписаться.
import { config } from '../config.js';
import { logExchange } from './log.js';

export async function sendWebhook(body) {
  try {
    const res = await fetch(config.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    logExchange({
      adapter: 'webhook',
      action: 'webhook',
      ok: res.ok,
      summary: `${body.event} → ${config.webhookUrl} (HTTP ${res.status})`,
      request: body,
      response: null,
    });
  } catch (err) {
    logExchange({ adapter: 'webhook', action: 'webhook', ok: false, summary: err.message, request: body, response: null });
  }
}
