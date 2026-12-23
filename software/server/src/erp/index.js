// Слой ERP-интеграции.
//
// Любой адаптер — это объект с тремя async-методами:
//   fetchExpectedStock()        -> [{ sku, qty, name? }]        ожидаемые остатки (в коробках)
//   sendInventoryResult(payload) -> { docNumber, ... }           результат инвентаризации + расхождения
//   sendMovement(movement)       -> { docNumber, ... }           движение: docType receipt | issue | writeoff
//
// Какой адаптер включён, задаёт переменная ERP_ADAPTER (mock | file | 1c).
// Все вызовы проходят через withLog(): пишутся в таблицу erp_log и уходят в веб по Socket.IO.
import { config } from '../config.js';
import { db } from '../db.js';
import { logExchange } from './log.js';
import { mockAdapter } from './mock.js';
import { fileAdapter } from './file.js';
import { onecAdapter } from './onec.js';

const adapters = { mock: mockAdapter, file: fileAdapter, '1c': onecAdapter };

let current = config.erpAdapter in adapters ? config.erpAdapter : 'mock';

export function setAdapter(name) {
  if (!(name in adapters)) throw new Error('Нет такого адаптера: ' + name);
  current = name;
}

async function withLog(action, request, fn, summarize) {
  const adapter = current;
  try {
    const response = await fn(adapters[adapter]);
    logExchange({ adapter, action, ok: true, summary: summarize(response), request, response });
    return response;
  } catch (err) {
    logExchange({ adapter, action, ok: false, summary: err.message, request, response: null });
    throw err;
  }
}

export const erp = {
  get adapterName() {
    return current;
  },
  adapters: Object.keys(adapters),

  async fetchExpectedStock() {
    const rows = await withLog('fetchStock', null, (a) => a.fetchExpectedStock(), (r) => `Получено позиций: ${r.length}`);
    // Сохраняем снимок, чтобы было с чем сверяться, даже если ERP недоступна.
    const upsert = db.prepare(
      `INSERT INTO erp_stock (sku_code, qty, synced_at) VALUES (?, ?, ?)
       ON CONFLICT(sku_code) DO UPDATE SET qty = excluded.qty, synced_at = excluded.synced_at`
    );
    const now = new Date().toISOString();
    db.transaction(() => rows.forEach((r) => upsert.run(r.sku, r.qty, now)))();
    return rows;
  },

  async sendInventoryResult(payload) {
    const r = await withLog('sendInventory', payload, (a) => a.sendInventoryResult(payload), (r) => `Документ ${r.docNumber}`);
    await this.refreshQuietly();
    return r;
  },

  async sendMovement(movement) {
    const r = await withLog('sendMovement', movement, (a) => a.sendMovement(movement), (r) => `Документ ${r.docNumber}`);
    await this.refreshQuietly();
    return r;
  },

  // После проведения документа остатки в ERP изменились — перечитываем снимок.
  // Если адаптер не умеет читать остатки (например, нет файла), просто пропускаем.
  async refreshQuietly() {
    try {
      await this.fetchExpectedStock();
    } catch {
      /* ошибка уже записана в журнал */
    }
  },
};
