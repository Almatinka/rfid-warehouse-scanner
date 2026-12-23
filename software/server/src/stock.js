// Остатки: единственное место, где меняется статус коробки.
// Каждое изменение пишет запись в журнал movements, поэтому остаток всегда можно пересчитать.
import { db } from './db.js';

// Ошибка с HTTP-статусом: routes.js отдаст её клиенту как есть.
export function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

// FEFO: first expired, first out. Раньше истекает — раньше отгружаем.
export function fefoStatus(expiresAt) {
  if (!expiresAt) return 'unknown';
  const days = Math.floor((new Date(expiresAt) - Date.now()) / 86400000);
  if (days < 0) return 'expired';
  if (days <= 30) return 'soon';
  return 'ok';
}

const insertMovement = db.prepare(
  `INSERT INTO movements (epc, sku_id, type, delta, document_id, from_location, to_location, note, at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
const insertLocation = db.prepare('INSERT OR IGNORE INTO locations (name) VALUES (?)');
const findBox = db.prepare('SELECT * FROM boxes WHERE epc = ?');

function log(m) {
  insertMovement.run(
    m.epc, m.skuId ?? null, m.type, m.delta, m.documentId ?? null, m.from ?? null, m.to ?? null, m.note ?? null,
    m.at ?? new Date().toISOString()
  );
}

// Функции ниже вызываются внутри db.transaction().

// Коробка появилась на складе (приход, привязка метки, возврат) или у неё поправили данные.
export function putInStock(box, { type = 'receipt', documentId, note, at } = {}) {
  const prev = findBox.get(box.epc);
  db.prepare(
    `INSERT INTO boxes (epc, sku_id, batch, produced_at, expires_at, location) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(epc) DO UPDATE SET sku_id = excluded.sku_id, batch = excluded.batch,
       produced_at = excluded.produced_at, expires_at = excluded.expires_at, location = excluded.location,
       status = 'in_stock'`
  ).run(box.epc, box.skuId, box.batch || null, box.producedAt || null, box.expiresAt || null, box.location || null);
  if (box.location) insertLocation.run(box.location);

  const base = { epc: box.epc, documentId, at, to: box.location };
  if (prev?.status !== 'in_stock') {
    log({ ...base, skuId: box.skuId, type, delta: 1, note });
  } else if (prev.sku_id !== box.skuId) {
    // Метку переклеили на другой товар: у старого SKU минус, у нового плюс.
    log({ ...base, skuId: prev.sku_id, type: 'correction', delta: -1, note: 'Метка перепривязана', to: null, from: prev.location });
    log({ ...base, skuId: box.skuId, type: 'correction', delta: 1, note: 'Метка перепривязана' });
  } else {
    log({ ...base, skuId: box.skuId, type: 'correction', delta: 0, note: 'Изменены данные коробки', from: prev.location });
  }
}

const GONE = { shipment: 'shipped', writeoff: 'written_off', missing: 'missing' };

// Коробка ушла со склада: отгрузка, списание, не нашли при инвентаризации.
export function takeFromStock(epc, type, { documentId, note, at } = {}) {
  const box = findBox.get(epc);
  if (box?.status !== 'in_stock') throw fail(409, `Коробки ${epc} нет на остатке`);
  db.prepare('UPDATE boxes SET status = ? WHERE epc = ?').run(GONE[type], epc);
  log({ epc, skuId: box.sku_id, type, delta: -1, documentId, note, at, from: box.location });
}

export function changeLocation(epc, location, { documentId, note, at } = {}) {
  const box = findBox.get(epc);
  if (box?.status !== 'in_stock') throw fail(409, `Коробки ${epc} нет на остатке`);
  db.prepare('UPDATE boxes SET location = ? WHERE epc = ?').run(location, epc);
  insertLocation.run(location);
  log({ epc, skuId: box.sku_id, type: 'move', delta: 0, documentId, note, at, from: box.location, to: location });
}

// Проведение документов ждёт ответа ERP. Выполняем строго по одному,
// чтобы два документа не забрали одну и ту же коробку.
let queue = Promise.resolve();
export function oneAtATime(fn) {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
}
