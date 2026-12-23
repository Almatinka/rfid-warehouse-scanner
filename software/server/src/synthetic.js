// Кнопка «Загрузить синтетический склад»: копия текущей базы, очистка, заполнение.
import { db } from './db.js';
import { hub, devices } from './hub.js';
import { erp } from './erp/index.js';
import { config } from './config.js';
import { fillWarehouse } from './seed.js';

// Порядок важен: сначала таблицы, которые ссылаются на другие.
const TABLES = [
  'movements', 'document_items', 'document_lines', 'reads', 'session_expected', 'sessions', 'documents',
  'boxes', 'skus', 'products', 'erp_stock', 'erp_log', 'locations', 'settings',
];

export async function loadSyntheticWarehouse() {
  let backup = null;
  if (db.backup) {
    // в демо-сборке (sql.js) копировать некуда
    backup = `${config.dbFile}.${new Date().toISOString().replace(/[:.]/g, '-')}.bak`;
    await db.backup(backup);
  }
  db.transaction(() => {
    TABLES.forEach((t) => db.prepare(`DELETE FROM ${t}`).run());
    fillWarehouse(db);
  })();

  // Учебная ERP и симулятор живут отдельно — возвращаем и их к тем же остаткам.
  let warning = null;
  if (erp.adapterName === 'mock') {
    try {
      const res = await fetch(config.mockErpUrl + '/api/reset', { method: 'POST', signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`ответ ${res.status}`);
    } catch (err) {
      warning = `Склад загружен, но mock-ERP не сброшена (${err.message}): остатки в ней могут не совпасть`;
    }
  }
  for (const id of devices.keys()) hub.sendCmd(id, { cmd: 'reset' });
  hub.emit('stock:changed', {});
  return { loaded: true, backup, warning };
}
