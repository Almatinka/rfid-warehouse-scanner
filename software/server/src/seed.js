// Наполнение БД демо-данными. Вызывается при старте сервера, если база пустая.
// `npm run reset -w server` — удалить базу и начать заново.
import fs from 'node:fs';
import { PRODUCTS, SKUS, buildBoxes } from './seed-data.js';

export function seedIfEmpty(db) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM products').get();
  if (n > 0) return false;

  const insertProduct = db.prepare('INSERT INTO products (id, name, category) VALUES (?, ?, ?)');
  const insertSku = db.prepare('INSERT INTO skus (id, product_id, code, name, pack) VALUES (?, ?, ?, ?, ?)');
  const insertBox = db.prepare(
    'INSERT INTO boxes (epc, sku_id, batch, produced_at, expires_at, location) VALUES (?, ?, ?, ?, ?, ?)'
  );

  db.transaction(() => {
    for (const p of PRODUCTS) insertProduct.run(p.id, p.name, p.category);
    for (const s of SKUS) insertSku.run(s.id, s.productId, s.code, s.name, s.pack);
    for (const b of buildBoxes()) insertBox.run(b.epc, b.skuId, b.batch, b.producedAt, b.expiresAt, b.location);
  })();
  return true;
}

// Запуск как скрипта: node src/seed.js --reset
if (process.argv[1]?.endsWith('seed.js') && process.argv.includes('--reset')) {
  const { config } = await import('./config.js');
  for (const f of [config.dbFile, config.dbFile + '-wal', config.dbFile + '-shm']) fs.rmSync(f, { force: true });
  console.log('База удалена:', config.dbFile, '— будет создана заново при старте сервера.');
}
