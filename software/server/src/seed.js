// Наполнение БД синтетическим складом. Вызывается при старте сервера, если база пустая.
// `npm run reset -w server` — удалить базу и начать заново.
import fs from 'node:fs';
import { LIVE_SKUS, PRODUCTS, SKUS, buildBoxes, buildDrafts, buildHistory } from './seed-data.js';

const DAY = 24 * 60 * 60 * 1000;
const PREFIX = { receipt: 'ПР', shipment: 'ОТ', writeoff: 'СП' };
const GONE = { shipment: 'shipped', writeoff: 'written_off' };

export function seedIfEmpty(db, live = false) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM products').get();
  if (n > 0) return false;
  db.transaction(() => (live ? fillLive(db) : fillWarehouse(db)))();
  return true;
}

// Живой показ: справочник и черновик прихода есть, коробок нет. Любая коробка на складе — это считанная метка.
export function fillLive(db, now = Date.now()) {
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  for (const s of LIVE_SKUS) {
    const p = PRODUCTS.find((x) => x.id === s.productId);
    db.prepare('INSERT INTO products (id, name, category) VALUES (?, ?, ?)').run(p.id, p.name, p.category);
    db.prepare('INSERT INTO skus (id, product_id, code, name, pack, min_qty, shelf_life_days) VALUES (?, ?, ?, ?, ?, 0, ?)')
      .run(s.id, p.id, s.code, s.name, s.pack, p.shelfLifeDays);
  }
  for (const name of ['Стеллаж A-1', 'Стеллаж A-2']) db.prepare('INSERT INTO locations (name) VALUES (?)').run(name);
  const sku = LIVE_SKUS[0];
  const shelfLife = PRODUCTS.find((p) => p.id === sku.productId).shelfLifeDays;
  const docId = db.prepare("INSERT INTO documents (type, number, status, partner, erp_key) VALUES ('receipt', 'ПР-000001', 'draft', 'Живой показ', ?)")
    .run(crypto.randomUUID()).lastInsertRowid;
  const lineId = db.prepare('INSERT INTO document_lines (document_id, sku_id, qty, batch, produced_at, expires_at, location) VALUES (?, ?, 5, ?, ?, ?, ?)')
    .run(docId, sku.id, `${sku.code}-LIVE`, day(now), day(now + shelfLife * DAY), 'Стеллаж A-1').lastInsertRowid;
  db.prepare('UPDATE documents SET active_line_id = ? WHERE id = ?').run(lineId, docId);
  db.prepare("INSERT INTO settings (key, value) VALUES ('dataset', 'live') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
}

// Вызывать внутри транзакции, на пустых таблицах.
export function fillWarehouse(db, now = Date.now()) {
  const insertProduct = db.prepare('INSERT INTO products (id, name, category) VALUES (?, ?, ?)');
  const insertSku = db.prepare('INSERT INTO skus (id, product_id, code, name, pack, min_qty, shelf_life_days) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const insertBox = db.prepare(
    'INSERT INTO boxes (epc, sku_id, batch, produced_at, expires_at, location, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const insertMovement = db.prepare(
    `INSERT INTO movements (epc, sku_id, type, delta, document_id, from_location, to_location, note, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertDoc = db.prepare(
    'INSERT INTO documents (type, number, status, partner, note, erp_key, created_at, posted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const insertLine = db.prepare(
    'INSERT INTO document_lines (document_id, sku_id, qty, batch, produced_at, expires_at, location) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const insertItem = db.prepare('INSERT INTO document_items (document_id, line_id, epc, added_at) VALUES (?, ?, ?, ?)');
  const opening = new Date(now - 60 * DAY).toISOString();
  const addOpening = (b) => insertMovement.run(b.epc, b.skuId, 'opening', 1, null, null, b.location, 'Остаток на начало периода', opening);
  const addBox = (b, status, createdAt) => insertBox.run(b.epc, b.skuId, b.batch, b.producedAt, b.expiresAt, b.location, status, createdAt);

  for (const p of PRODUCTS) insertProduct.run(p.id, p.name, p.category);
  for (const s of SKUS)
    insertSku.run(s.id, s.productId, s.code, s.name, s.pack, s.minQty, PRODUCTS.find((p) => p.id === s.productId).shelfLifeDays);

  // Старые партии стояли на складе с начала периода, свежие приедут документами ниже.
  for (const b of buildBoxes(now).filter((x) => x.old)) {
    addBox(b, 'in_stock', opening);
    addOpening(b);
  }

  const counters = {};
  const number = (type) => `${PREFIX[type]}-${String((counters[type] = (counters[type] || 0) + 1)).padStart(6, '0')}`;

  for (const d of buildHistory(now)) {
    const docId = insertDoc.run(d.type, number(d.type), 'posted', d.partner ?? null, d.note ?? null, crypto.randomUUID(), d.at, d.at).lastInsertRowid;
    const lines = new Map();
    for (const b of d.boxes) {
      const receipt = d.type === 'receipt';
      let lineId = null;
      if (d.type !== 'writeoff') {
        if (!lines.has(b.skuId)) {
          const qty = d.boxes.filter((x) => x.skuId === b.skuId).length;
          const detail = receipt ? [b.batch, b.producedAt, b.expiresAt, b.location] : [null, null, null, null];
          lines.set(b.skuId, insertLine.run(docId, b.skuId, qty, ...detail).lastInsertRowid);
        }
        lineId = lines.get(b.skuId);
      }
      if (receipt) addBox(b, 'in_stock', d.at);
      else {
        addBox(b, GONE[d.type], opening);
        addOpening(b);
      }
      insertMovement.run(b.epc, b.skuId, d.type, receipt ? 1 : -1, docId, receipt ? null : b.location, receipt ? b.location : null, d.note ?? null, d.at);
      insertItem.run(docId, lineId, b.epc, d.at);
    }
  }

  for (const d of buildDrafts(now)) {
    const at = new Date(now).toISOString();
    const docId = insertDoc.run(d.type, number(d.type), 'draft', d.partner, null, crypto.randomUUID(), at, null).lastInsertRowid;
    for (const l of d.lines) {
      const sku = SKUS.find((s) => s.code === l.code);
      const shelfLife = PRODUCTS.find((p) => p.id === sku.productId).shelfLifeDays;
      const expires = l.producedAt ? new Date(Date.parse(l.producedAt) + shelfLife * DAY).toISOString().slice(0, 10) : null;
      const lineId = insertLine.run(docId, sku.id, l.qty, l.batch ?? null, l.producedAt ?? null, expires, l.location ?? null).lastInsertRowid;
      db.prepare('UPDATE documents SET active_line_id = ? WHERE id = ?').run(lineId, docId);
    }
  }

  db.exec("INSERT OR IGNORE INTO locations (name) SELECT DISTINCT location FROM boxes WHERE location IS NOT NULL AND location <> ''");
  db.prepare("INSERT INTO settings (key, value) VALUES ('dataset', 'synthetic') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
}

// Запуск как скрипта: node src/seed.js --reset
if (process.argv[1]?.endsWith('seed.js') && process.argv.includes('--reset')) {
  const { config } = await import('./config.js');
  for (const f of [config.dbFile, config.dbFile + '-wal', config.dbFile + '-shm']) fs.rmSync(f, { force: true });
  console.log('База удалена:', config.dbFile, '— будет создана заново при старте сервера.');
}
