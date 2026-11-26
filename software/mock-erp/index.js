// Mock-ERP: маленькая «учётная система» со своей базой (JSON-файл).
// Нужна, чтобы на защите было видно: данные реально ушли из нашей системы,
// ERP провела документы, и остатки в ней изменились.
//
//   GET  /                              — HTML-страница «как в ERP»: остатки, документы, события
//   GET  /api/stock                     — ожидаемые остатки по SKU (в коробках)
//   POST /api/inventory                 — принять результат инвентаризации (остатки = факт)
//   POST /api/movements                 — принять движение (расход уменьшает остаток)
//   POST /api/webhooks/session-finished — вебхук от нашего сервера
//   GET  /api/documents                 — все принятые документы
//   POST /api/reset                     — вернуть демо-остатки
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { buildErpStock } from '../server/src/seed-data.js';

const PORT = Number(process.env.MOCK_ERP_PORT || 4100);
const dbFile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'db.json');

function freshDb() {
  return { stock: buildErpStock(), documents: [], events: [], counters: { INV: 0, RO: 0 } };
}

function load() {
  try {
    return JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  } catch {
    return freshDb();
  }
}
function save() {
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  fs.writeFileSync(dbFile, JSON.stringify(db, null, 2));
}

if (process.argv.includes('--reset')) {
  fs.rmSync(dbFile, { force: true });
  console.log('mock-ERP: база сброшена');
  process.exit(0);
}

let db = load();
save();

function nextNumber(prefix) {
  db.counters[prefix] = (db.counters[prefix] || 0) + 1;
  return `${prefix}-${String(db.counters[prefix]).padStart(6, '0')}`;
}

const app = express();
app.use(express.json({ limit: '1mb' }));

// Небольшая задержка, как у настоящей ERP по сети.
app.use('/api', (req, res, next) => setTimeout(next, 150));

app.get('/api/stock', (req, res) => {
  res.json({ warehouse: 'Склад №1', at: new Date().toISOString(), items: db.stock });
});

app.post('/api/inventory', (req, res) => {
  const { lines, sessionId } = req.body || {};
  if (!Array.isArray(lines)) return res.status(400).json({ error: 'Нет строк lines' });

  // «Проводим» документ: учётный остаток становится равным фактическому.
  const changes = [];
  for (const l of lines) {
    let item = db.stock.find((s) => s.sku === l.sku);
    if (!item) db.stock.push((item = { sku: l.sku, name: l.sku, qty: 0, unit: 'кор' }));
    if (item.qty !== l.counted) changes.push({ sku: l.sku, from: item.qty, to: l.counted });
    item.qty = l.counted;
  }
  const doc = {
    number: nextNumber('INV'),
    type: 'Инвентаризация',
    receivedAt: new Date().toISOString(),
    source: `RFID-сессия №${sessionId}`,
    summary: `${lines.length} позиций, изменено ${changes.length}`,
    changes,
    body: req.body,
  };
  db.documents.unshift(doc);
  save();
  console.log(`[mock-erp] принят ${doc.number}: ${doc.summary}`);
  res.status(201).json({ docNumber: doc.number, posted: true, changes });
});

app.post('/api/movements', (req, res) => {
  const { lines, ref } = req.body || {};
  if (!Array.isArray(lines)) return res.status(400).json({ error: 'Нет строк lines' });
  const changes = [];
  for (const l of lines) {
    const item = db.stock.find((s) => s.sku === l.sku);
    if (!item) return res.status(422).json({ error: `Номенклатура ${l.sku} не найдена в ERP` });
    changes.push({ sku: l.sku, from: item.qty, to: item.qty - l.qty });
    item.qty -= l.qty;
  }
  const doc = {
    number: nextNumber('RO'),
    type: 'Расходный ордер',
    receivedAt: new Date().toISOString(),
    source: ref,
    summary: lines.map((l) => `${l.sku} × ${l.qty}`).join(', '),
    changes,
    body: req.body,
  };
  db.documents.unshift(doc);
  save();
  console.log(`[mock-erp] принят ${doc.number}: ${doc.summary}`);
  res.status(201).json({ docNumber: doc.number, posted: true, changes });
});

app.post('/api/webhooks/session-finished', (req, res) => {
  db.events.unshift({ at: new Date().toISOString(), ...req.body });
  db.events = db.events.slice(0, 50);
  save();
  console.log(`[mock-erp] вебхук: сессия №${req.body?.session?.id} завершена`);
  res.json({ received: true });
});

app.get('/api/documents', (req, res) => res.json(db.documents));

app.post('/api/reset', (req, res) => {
  db = freshDb();
  save();
  res.json({ reset: true });
});

// Страница «учётной системы». Обновляется сама раз в 3 секунды.
app.get('/', (req, res) => {
  const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const time = (t) => new Date(t).toLocaleString('ru-RU');
  res.send(`<!doctype html><html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="3">
<title>Mock-ERP</title>
<style>
 body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;margin:0;background:#f4f1e8;color:#222}
 header{background:#c7a52c;padding:10px 16px;font-weight:600}
 main{padding:16px;max-width:900px;margin:auto} h2{font-size:16px;margin:20px 0 8px}
 .wrap{overflow-x:auto} table{border-collapse:collapse;width:100%;background:#fff;font-size:14px}
 td,th{border:1px solid #ddd;padding:6px 8px;text-align:left} th{background:#eee}
 .num{text-align:right;font-variant-numeric:tabular-nums} .muted{color:#777;font-size:12px}
</style></head><body>
<header>Mock-ERP · Склад №1 · учётная система (демо)</header><main>
<h2>Остатки (регистр «Товары на складах»)</h2>
<div class="wrap"><table><tr><th>Артикул</th><th>Номенклатура</th><th class="num">Коробок</th></tr>
${db.stock.map((s) => `<tr><td>${esc(s.sku)}</td><td>${esc(s.name)}</td><td class="num">${s.qty}</td></tr>`).join('')}
</table></div>
<h2>Документы, полученные от RFID-системы</h2>
<div class="wrap"><table><tr><th>Номер</th><th>Вид</th><th>Получен</th><th>Основание</th><th>Содержание</th></tr>
${db.documents.map((d) => `<tr><td>${esc(d.number)}</td><td>${esc(d.type)}</td><td>${time(d.receivedAt)}</td><td>${esc(d.source)}</td><td>${esc(d.summary)}${d.changes?.length ? `<div class="muted">${d.changes.map((c) => `${esc(c.sku)}: ${c.from}→${c.to}`).join('; ')}</div>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">пока пусто</td></tr>'}
</table></div>
<h2>Входящие вебхуки</h2>
<div class="wrap"><table><tr><th>Время</th><th>Событие</th><th>Данные</th></tr>
${db.events.slice(0, 10).map((e) => `<tr><td>${time(e.at)}</td><td>${esc(e.event)}</td><td class="muted">сессия №${esc(e.session?.id)} (${esc(e.session?.mode)}), меток: ${esc(e.summary?.uniqueTags)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">пока пусто</td></tr>'}
</table></div></main></body></html>`);
});

// Express 5 передаёт ошибку (например, занятый порт) прямо в колбэк listen.
app.listen(PORT, (err) => {
  if (err) {
    console.error(`[mock-erp] не удалось занять порт ${PORT}: ${err.message}. Задайте другой: MOCK_ERP_PORT=4101 (и MOCK_ERP_URL для сервера)`);
    process.exit(1);
  }
  console.log(`[mock-erp] http://localhost:${PORT}`);
});
