// REST API. Express 5 сам ловит ошибки в async-обработчиках и отдаёт их в обработчик ошибок внизу.
import express from 'express';
import { db } from './db.js';
import { hub, devices } from './hub.js';
import { erp, setAdapter } from './erp/index.js';
import { parseStockCsv, toCsv } from './erp/file.js';
import { logExchange } from './erp/log.js';
import {
  startSession, finishSession, getSession, getStats,
  inventoryPayload, issueBoxes, fefoStatus, sessionReport,
} from './sessions.js';

export const api = express.Router();

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const need = (value, message) => {
  if (value === undefined || value === null || value === '') throw new HttpError(400, message);
  return value;
};

api.get('/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

// ---------- Устройства ----------

api.get('/devices', (req, res) => res.json([...devices.values()]));

// Ручная команда на устройство (например, проверить зуммер): { "cmd": "beep", "periodMs": 200 }
api.post('/devices/:id/cmd', (req, res) => {
  hub.sendCmd(req.params.id, req.body);
  res.json({ sent: true });
});

// ---------- Каталог: товары и SKU ----------

api.get('/products', (req, res) => {
  const products = db.prepare('SELECT * FROM products ORDER BY name').all();
  const skus = db
    .prepare(
      `SELECT k.*, COUNT(b.id) AS boxes FROM skus k
       LEFT JOIN boxes b ON b.sku_id = k.id AND b.status = 'in_stock'
       GROUP BY k.id ORDER BY k.code`
    )
    .all();
  res.json(products.map((p) => ({ ...p, skus: skus.filter((k) => k.product_id === p.id) })));
});

api.post('/products', (req, res) => {
  const name = need(req.body.name?.trim(), 'Укажите название товара');
  const id = db.prepare('INSERT INTO products (name, category) VALUES (?, ?)').run(name, req.body.category || null).lastInsertRowid;
  res.status(201).json(db.prepare('SELECT * FROM products WHERE id = ?').get(id));
});

api.get('/skus', (req, res) => {
  const rows = db
    .prepare(
      `SELECT k.*, p.name AS product_name,
              SUM(b.status = 'in_stock') AS boxes,
              MIN(CASE WHEN b.status = 'in_stock' THEN b.expires_at END) AS nearest_expiry
       FROM skus k JOIN products p ON p.id = k.product_id
       LEFT JOIN boxes b ON b.sku_id = k.id
       GROUP BY k.id ORDER BY k.code`
    )
    .all();
  res.json(rows.map((r) => ({ ...r, boxes: r.boxes || 0, fefo: fefoStatus(r.nearest_expiry) })));
});

api.post('/skus', (req, res) => {
  const productId = need(req.body.productId, 'Выберите товар');
  const code = need(req.body.code?.trim().toUpperCase(), 'Укажите артикул (код SKU)');
  const name = need(req.body.name?.trim(), 'Укажите название SKU');
  if (db.prepare('SELECT 1 FROM skus WHERE code = ?').get(code)) throw new HttpError(409, `SKU ${code} уже есть`);
  const id = db
    .prepare('INSERT INTO skus (product_id, code, name, pack) VALUES (?, ?, ?, ?)')
    .run(productId, code, name, req.body.pack || null).lastInsertRowid;
  res.status(201).json(db.prepare('SELECT * FROM skus WHERE id = ?').get(id));
});

api.get('/skus/:id', (req, res) => {
  const sku = db
    .prepare('SELECT k.*, p.name AS product_name FROM skus k JOIN products p ON p.id = k.product_id WHERE k.id = ?')
    .get(req.params.id);
  if (!sku) throw new HttpError(404, 'SKU не найден');
  const boxes = db.prepare('SELECT * FROM boxes WHERE sku_id = ? ORDER BY status, expires_at').all(sku.id);
  res.json({ ...sku, boxes: boxes.map((b) => ({ ...b, fefo: fefoStatus(b.expires_at) })) });
});

// ---------- Коробки ----------

api.get('/boxes', (req, res) => {
  const { sku, status = 'in_stock', fefo } = req.query;
  let rows = db
    .prepare(
      `SELECT b.*, k.code AS sku_code, k.name AS sku_name FROM boxes b
       LEFT JOIN skus k ON k.id = b.sku_id
       WHERE (? IS NULL OR k.code = ?) AND (? = 'all' OR b.status = ?)
       ORDER BY b.expires_at IS NULL, b.expires_at`
    )
    .all(sku ?? null, sku ?? null, status, status)
    .map((b) => ({ ...b, fefo: fefoStatus(b.expires_at) }));
  if (fefo) rows = rows.filter((b) => fefo.split(',').includes(b.fefo));
  res.json(rows);
});

api.get('/boxes/:epc', (req, res) => {
  const epc = req.params.epc.toUpperCase();
  const box = db
    .prepare(
      `SELECT b.*, k.code AS sku_code, k.name AS sku_name, k.pack, p.name AS product_name
       FROM boxes b LEFT JOIN skus k ON k.id = b.sku_id LEFT JOIN products p ON p.id = k.product_id
       WHERE b.epc = ?`
    )
    .get(epc);
  if (!box) throw new HttpError(404, 'Коробка с такой меткой не зарегистрирована');
  // Когда и в каких сессиях коробку видели.
  const history = db
    .prepare(
      `SELECT s.id AS session_id, s.mode, MAX(r.read_at) AS last_seen, MAX(r.rssi) AS max_rssi, COUNT(*) AS reads
       FROM reads r JOIN sessions s ON s.id = r.session_id WHERE r.epc = ?
       GROUP BY s.id ORDER BY s.id DESC LIMIT 20`
    )
    .all(epc);
  // Есть ли на складе коробки этого же SKU, которые истекают раньше (нарушение FEFO при отгрузке).
  const earlier = box.sku_id
    ? db
        .prepare(
          `SELECT epc, batch, expires_at, location FROM boxes
           WHERE sku_id = ? AND status = 'in_stock' AND expires_at < ? ORDER BY expires_at LIMIT 5`
        )
        .all(box.sku_id, box.expires_at || '')
    : [];
  res.json({ ...box, fefo: fefoStatus(box.expires_at), history, earlier });
});

// Привязать метку к SKU (создать коробку или перепривязать существующую).
api.post('/boxes', (req, res) => {
  const epc = need(req.body.epc?.trim().toUpperCase(), 'Нет EPC метки');
  const skuId = need(req.body.skuId, 'Выберите SKU');
  const { batch = null, producedAt = null, expiresAt = null, location = null } = req.body;
  db.prepare(
    `INSERT INTO boxes (epc, sku_id, batch, produced_at, expires_at, location) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(epc) DO UPDATE SET sku_id = excluded.sku_id, batch = excluded.batch,
       produced_at = excluded.produced_at, expires_at = excluded.expires_at, location = excluded.location,
       status = 'in_stock'`
  ).run(epc, skuId, batch, producedAt, expiresAt, location);
  res.status(201).json(db.prepare('SELECT * FROM boxes WHERE epc = ?').get(epc));
});

api.post('/boxes/:epc/issue', async (req, res) => {
  res.json(await issueBoxes([req.params.epc.toUpperCase()], `BOX-${req.params.epc.slice(-6)}`));
});

// ---------- Сессии ----------

api.get('/sessions', (req, res) => {
  const rows = db
    .prepare(
      `SELECT s.id, s.mode, s.device_id, s.status, s.started_at, s.finished_at, s.erp_doc, k.code AS target_sku_code,
              (SELECT COUNT(DISTINCT epc) FROM reads r WHERE r.session_id = s.id) AS unique_tags
       FROM sessions s LEFT JOIN skus k ON k.id = s.target_sku_id
       ORDER BY s.id DESC LIMIT ?`
    )
    .all(Number(req.query.limit) || 50);
  res.json(rows);
});

api.get('/sessions/active', (req, res) => {
  res.json(db.prepare("SELECT id, mode, device_id, started_at FROM sessions WHERE status = 'active' ORDER BY id DESC").all());
});

api.post('/sessions', async (req, res) => {
  const mode = need(req.body.mode, 'Выберите режим');
  const deviceId = req.body.deviceId || [...devices.keys()][0] || 'sim-01';
  try {
    res.status(201).json(await startSession({ mode, deviceId, targetSkuId: req.body.targetSkuId }));
  } catch (err) {
    throw new HttpError(400, err.message);
  }
});

api.get('/sessions/:id', (req, res) => {
  const session = getSession(req.params.id);
  if (!session) throw new HttpError(404, 'Сессия не найдена');
  res.json({ ...session, stats: getStats(session.id) });
});

api.post('/sessions/:id/finish', async (req, res) => {
  res.json(await finishSession(Number(req.params.id)));
});

api.get('/sessions/:id/report', (req, res) => {
  const session = getSession(req.params.id);
  if (!session) throw new HttpError(404, 'Сессия не найдена');
  res.json(sessionReport(session.id));
});

// CSV-выгрузка отчёта — открывается в Excel.
api.get('/sessions/:id/report.csv', (req, res) => {
  const session = getSession(req.params.id);
  if (!session) throw new HttpError(404, 'Сессия не найдена');
  const report = sessionReport(session.id);
  const csv =
    session.mode === 'inventory'
      ? toCsv(report.bySku, ['code', 'name', 'expected', 'found', 'diff', 'missingBoxes'])
      : toCsv(report.bySku, ['code', 'name', 'qty']);
  res.attachment(`session-${session.id}.csv`).type('text/csv').send('﻿' + csv);
});

// Отправить результат инвентаризации в ERP.
api.post('/sessions/:id/erp', async (req, res) => {
  const session = getSession(req.params.id);
  if (!session || session.mode !== 'inventory') throw new HttpError(400, 'В ERP отправляется только инвентаризация');
  if (session.status === 'active') await finishSession(session.id);
  const payload = inventoryPayload(sessionReport(session.id));
  const result = await erp.sendInventoryResult(payload);
  // ERP провела инвентаризацию — ненайденные коробки у себя тоже снимаем с остатка.
  const markMissing = db.prepare("UPDATE boxes SET status = 'missing' WHERE epc = ? AND status = 'in_stock'");
  db.transaction(() => {
    payload.missingEpcs.forEach((epc) => markMissing.run(epc));
    db.prepare('UPDATE sessions SET erp_doc = ? WHERE id = ?').run(result.docNumber, session.id);
  })();
  res.json({ payload, result });
});

// Расход по сессии подсчёта: все найденные коробки считаются отгруженными.
api.post('/sessions/:id/issue', async (req, res) => {
  const session = getSession(req.params.id);
  if (!session) throw new HttpError(404, 'Сессия не найдена');
  if (session.status === 'active') await finishSession(session.id);
  const epcs = db.prepare('SELECT DISTINCT epc FROM reads WHERE session_id = ?').all(session.id).map((r) => r.epc);
  const out = await issueBoxes(epcs, `SESSION-${session.id}`);
  db.prepare('UPDATE sessions SET erp_doc = ? WHERE id = ?').run(out.result.docNumber, session.id);
  res.json(out);
});

// ---------- Остатки и ERP ----------

// Наши остатки (по меткам) рядом с последним снимком из ERP.
api.get('/stock', (req, res) => {
  res.json(
    db
      .prepare(
        `SELECT k.code, k.name, COUNT(b.id) AS boxes, e.qty AS erp_qty, e.synced_at
         FROM skus k
         LEFT JOIN boxes b ON b.sku_id = k.id AND b.status = 'in_stock'
         LEFT JOIN erp_stock e ON e.sku_code = k.code
         GROUP BY k.id ORDER BY k.code`
      )
      .all()
  );
});

api.get('/erp', (req, res) => {
  res.json({
    adapter: erp.adapterName,
    adapters: erp.adapters,
    lastSync: db.prepare('SELECT MAX(synced_at) AS t FROM erp_stock').get().t,
  });
});

api.post('/erp/adapter', (req, res) => {
  try {
    setAdapter(req.body.name);
  } catch (err) {
    throw new HttpError(400, err.message);
  }
  res.json({ adapter: erp.adapterName });
});

api.post('/erp/pull', async (req, res) => {
  try {
    res.json(await erp.fetchExpectedStock());
  } catch (err) {
    throw new HttpError(502, err.message);
  }
});

api.get('/erp/log', (req, res) => {
  res.json(db.prepare('SELECT * FROM erp_log ORDER BY id DESC LIMIT 100').all());
});

// Импорт остатков из CSV (тело запроса — текст CSV). Заменяет снимок ERP.
api.post('/erp/import-csv', express.text({ type: '*/*', limit: '1mb' }), (req, res) => {
  let rows;
  try {
    rows = parseStockCsv(String(req.body || ''));
  } catch (err) {
    throw new HttpError(400, err.message);
  }
  const now = new Date().toISOString();
  const upsert = db.prepare(
    `INSERT INTO erp_stock (sku_code, qty, synced_at) VALUES (?, ?, ?)
     ON CONFLICT(sku_code) DO UPDATE SET qty = excluded.qty, synced_at = excluded.synced_at`
  );
  db.transaction(() => rows.forEach((r) => upsert.run(r.sku, r.qty, now)))();
  logExchange({ adapter: 'csv', action: 'import', ok: true, summary: `Импортировано из CSV: ${rows.length} позиций`, request: rows, response: null });
  res.json({ imported: rows.length });
});

api.get('/erp/stock.csv', (req, res) => {
  const rows = db
    .prepare(
      `SELECT k.code AS sku, COUNT(b.id) AS qty FROM skus k
       LEFT JOIN boxes b ON b.sku_id = k.id AND b.status = 'in_stock' GROUP BY k.id ORDER BY k.code`
    )
    .all();
  res.attachment('stock.csv').type('text/csv').send('﻿' + toCsv(rows, ['sku', 'qty']));
});

// Обработчик ошибок: отдаём JSON с понятным сообщением.
// eslint-disable-next-line no-unused-vars
api.use((err, req, res, next) => {
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.message });
});
