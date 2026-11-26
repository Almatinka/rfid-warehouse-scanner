// Адаптер к mock-ERP (software/mock-erp) — отдельный HTTP-сервис со своей «базой».
// По сути это образец того, как будет выглядеть адаптер к любой ERP с REST API.
import { config } from '../config.js';

async function call(method, path, body) {
  let res;
  try {
    res = await fetch(config.mockErpUrl + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Сетевая ошибка: сервис не запущен или недоступен — говорим об этом по-человечески.
    throw new Error(`Mock-ERP не отвечает (${config.mockErpUrl}). Запущен ли npm run erp?`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`mock-ERP ответила ${res.status}: ${data.error || res.statusText}`);
  return data;
}

export const mockAdapter = {
  async fetchExpectedStock() {
    const { items } = await call('GET', '/api/stock');
    return items.map((i) => ({ sku: i.sku, qty: i.qty, name: i.name }));
  },
  sendInventoryResult(payload) {
    return call('POST', '/api/inventory', payload);
  },
  sendMovement(movement) {
    return call('POST', '/api/movements', movement);
  },
};
