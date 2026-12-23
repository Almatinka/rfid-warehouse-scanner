// REST API. Express 5 сам ловит ошибки в async-обработчиках и отдаёт их в обработчик ошибок внизу.
import express from 'express';
import { db } from './db.js';
import { hub, devices } from './hub.js';
import { erp, setAdapter } from './erp/index.js';
import { parseCsv, parseStockCsv, toCsv } from './erp/file.js';
import { logExchange } from './erp/log.js';
import {
  startSession, finishSession, getSession, getStats, inventoryPayload, sessionReport,
} from './sessions.js';
import { fail, fefoStatus, putInStock, takeFromStock, oneAtATime } from './stock.js';
import {
  addItems, addLine, autopick, cleanEpc, createDocument, deleteDraft, getDocument, listDocuments,
  postDocument, quickDocument, removeItem, removeLine, setActiveLine,
} from './documents.js';
import { dashboard, listLocations, listMovements } from './dashboard.js';
import { loadSyntheticWarehouse, restartLive } from './synthetic.js';

export const api = express.Router();

const need = (value, message) => {
  if (value === undefined || value === null || value === '') throw fail(400, message);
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
  res.json(db.prepare('SELECT * FROM products ORDER BY name').all());
});

api.get('/skus', (req, res) => {
  const rows = db
    .prepare(
      `SELECT k.*, p.name AS product_name, p.category,
              SUM(b.status = 'in_stock') AS boxes,
              MIN(CASE WHEN b.status = 'in_stock' THEN b.expires_at END) AS nearest_expiry
       FROM skus k JOIN products p ON p.id = k.product_id
       LEFT JOIN boxes b ON b.sku_id = k.id
       WHERE k.archived = 0 OR ? = 1
       GROUP BY k.id ORDER BY k.code`
    )
    .all(req.query.archived ? 1 : 0);
  res.json(rows.map((r) => ({ ...r, boxes: r.boxes || 0, low: (r.boxes || 0) < r.min_qty, fefo: fefoStatus(r.nearest_expiry) })));
});

const wholeNumber = (value, message) => {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw fail(400, message);
  return n;
};

// Товар берём по id или по названию; нового названия нет в базе — создаём.
function productIdFrom({ productId, productName, category }) {
  if (productId) {
    if (!db.prepare('SELECT 1 AS x FROM products WHERE id = ?').get(Number(productId))) throw fail(400, 'Товар не найден');
    return Number(productId);
  }
  const name = need(productName?.trim(), 'Укажите товар');
  // Сравниваем в JS: lower() в SQLite не знает кириллицы.
  const found = db.prepare('SELECT id, name FROM products').all().find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (found) return found.id;
  return db.prepare('INSERT INTO products (name, category) VALUES (?, ?)').run(name, category?.trim() || null).lastInsertRowid;
}

function skuFields(b) {
  return [
    need(b.name?.trim(), 'Укажите название SKU'),
    b.pack?.trim() || null,
    wholeNumber(b.minQty, 'Минимальный остаток — целое число') ?? 0,
    wholeNumber(b.shelfLifeDays, 'Срок годности — целое число дней'),
  ];
}

function createSku(body) {
  const code = need(body.code?.trim().toUpperCase(), 'Укажите артикул');
  if (db.prepare('SELECT 1 AS x FROM skus WHERE code = ?').get(code)) throw fail(409, `SKU ${code} уже есть`);
  const fields = skuFields(body);
  return db
    .prepare('INSERT INTO skus (product_id, code, name, pack, min_qty, shelf_life_days) VALUES (?, ?, ?, ?, ?, ?)')
    .run(productIdFrom(body), code, ...fields).lastInsertRowid;
}

api.post('/skus', (req, res) => {
  const id = db.transaction(() => createSku(req.body))();
  res.status(201).json(db.prepare('SELECT * FROM skus WHERE id = ?').get(id));
});

// Артикул не меняем: по нему идёт обмен с ERP.
api.put('/skus/:id', (req, res) => {
  const sku = db.prepare('SELECT * FROM skus WHERE id = ?').get(req.params.id);
  if (!sku) throw fail(404, 'SKU не найден');
  db.transaction(() =>
    db
      .prepare('UPDATE skus SET product_id = ?, name = ?, pack = ?, min_qty = ?, shelf_life_days = ? WHERE id = ?')
      .run(productIdFrom(req.body), ...skuFields(req.body), sku.id)
  )();
  res.json(db.prepare('SELECT * FROM skus WHERE id = ?').get(sku.id));
});

api.post('/skus/:id/archive', (req, res) => {
  const archived = req.body.archived === false ? 0 : 1;
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM boxes WHERE sku_id = ? AND status = 'in_stock'").get(req.params.id);
  if (archived && n) throw fail(409, `На складе ещё ${n} кор. Отгрузите или спишите их, потом убирайте SKU в архив`);
  db.prepare('UPDATE skus SET archived = ? WHERE id = ?').run(archived, req.params.id);
  res.json({ archived: Boolean(archived) });
});

// Импорт из CSV: sku;name;product;category;pack;min_qty;shelf_life_days. Одна ошибка — не загружаем ничего.
api.post('/skus/import', (req, res) => {
  const rows = parseCsv(String(req.body.csv || ''));
  if (!rows.length) throw fail(400, 'В файле нет строк');
  let created = 0;
  let updated = 0;
  db.transaction(() => {
    rows.forEach((r, i) => {
      const body = { code: r.sku, name: r.name, productName: r.product || r.name, category: r.category, pack: r.pack, minQty: r.min_qty, shelfLifeDays: r.shelf_life_days };
      try {
        const code = need(r.sku?.toUpperCase(), 'нет артикула в колонке sku');
        const old = db.prepare('SELECT id FROM skus WHERE code = ?').get(code);
        if (old) {
          db.prepare('UPDATE skus SET product_id = ?, name = ?, pack = ?, min_qty = ?, shelf_life_days = ?, archived = 0 WHERE id = ?').run(productIdFrom(body), ...skuFields(body), old.id);
          updated++;
        } else {
          createSku(body);
          created++;
        }
      } catch (err) {
        throw fail(400, `Строка ${i + 2}: ${err.message}. Ничего не загружено`);
      }
    });
  })();
  res.json({ created, updated });
});

api.get('/skus/:id', (req, res) => {
  const sku = db
    .prepare('SELECT k.*, p.name AS product_name, p.category FROM skus k JOIN products p ON p.id = k.product_id WHERE k.id = ?')
    .get(req.params.id);
  if (!sku) throw fail(404, 'SKU не найден');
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
  if (!box) throw fail(404, 'Коробка с такой меткой не зарегистрирована');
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
  const movements = db
    .prepare(
      `SELECT m.*, d.number AS document_number, d.partner FROM movements m
       LEFT JOIN documents d ON d.id = m.document_id WHERE m.epc = ? ORDER BY m.at DESC, m.id DESC`
    )
    .all(epc);
  res.json({ ...box, fefo: fefoStatus(box.expires_at), history, earlier, movements });
});

// Привязать метки к SKU без документа: первичная маркировка того, что уже лежит на складе.
// ERP об этом не узнаёт — расхождение закроет инвентаризация.
function bindTags(epcs, body) {
  const skuId = Number(need(body.skuId, 'Выберите SKU'));
  if (!db.prepare('SELECT 1 AS x FROM skus WHERE id = ?').get(skuId)) throw fail(400, 'SKU не найден');
  const list = [...new Set(epcs.map(cleanEpc))];
  if (!list.length) throw fail(400, 'Нет EPC метки');
  const reserved = db.prepare(
    "SELECT d.number FROM document_items i JOIN documents d ON d.id = i.document_id WHERE i.epc = ? AND d.status = 'draft'"
  );
  for (const epc of list) {
    const draft = reserved.get(epc);
    if (draft) throw fail(409, `Метка …${epc.slice(-6)} уже в черновике ${draft.number}`);
  }
  const { batch, producedAt, expiresAt, location } = body;
  db.transaction(() => list.forEach((epc) => putInStock({ epc, skuId, batch, producedAt, expiresAt, location }, { note: 'Привязка метки' })))();
  hub.emit('stock:changed', {});
  return list;
}

api.post('/boxes', (req, res) => {
  const [epc] = bindTags([need(req.body.epc, 'Нет EPC метки')], req.body);
  res.status(201).json(db.prepare('SELECT * FROM boxes WHERE epc = ?').get(epc));
});

api.post('/boxes/bulk', (req, res) => {
  res.status(201).json({ bound: bindTags(need(req.body.epcs, 'Выберите метки'), req.body).length });
});

const epcOf = (req) => req.params.epc.toUpperCase();

api.post('/boxes/:epc/issue', async (req, res) => {
  res.json(await quickDocument({ type: 'shipment', partner: req.body.partner, epcs: [epcOf(req)] }));
});
api.post('/boxes/:epc/writeoff', async (req, res) => {
  res.json(await quickDocument({ type: 'writeoff', note: req.body.reason, epcs: [epcOf(req)] }));
});
api.post('/boxes/:epc/move', async (req, res) => {
  res.json(await quickDocument({ type: 'move', toLocation: req.body.location, epcs: [epcOf(req)] }));
});

// Метки, которые сканер видел, но товара за ними нет: их можно привязать, не сканируя заново.
api.get('/tags/unknown', (req, res) => {
  res.json(
    db
      .prepare(
        `SELECT r.epc, COUNT(*) AS reads, MAX(r.read_at) AS last_seen, MAX(r.session_id) AS session_id
         FROM reads r
         WHERE NOT EXISTS (SELECT 1 FROM boxes b WHERE b.epc = r.epc)
           AND NOT EXISTS (SELECT 1 FROM document_items i JOIN documents d ON d.id = i.document_id
                           WHERE i.epc = r.epc AND d.status = 'draft')
         GROUP BY r.epc ORDER BY last_seen DESC LIMIT 200`
      )
      .all()
  );
});

// ---------- Складские документы ----------

api.get('/documents', (req, res) => res.json(listDocuments(req.query)));
api.post('/documents', (req, res) => res.status(201).json(createDocument(req.body)));
api.get('/documents/:id', (req, res) => res.json(getDocument(req.params.id)));
api.delete('/documents/:id', async (req, res) => {
  await stopScan(req.params.id);
  deleteDraft(req.params.id);
  res.json({ deleted: true });
});
api.post('/documents/:id/lines', (req, res) => res.status(201).json(addLine(req.params.id, req.body)));
api.delete('/documents/:id/lines/:lineId', (req, res) => res.json(removeLine(req.params.id, Number(req.params.lineId))));
api.post('/documents/:id/items', (req, res) => {
  const epcs = need(req.body.epcs, 'Введите EPC').map(cleanEpc);
  const result = addItems(req.params.id, epcs);
  res.json({ ...result, document: getDocument(req.params.id) });
});
api.delete('/documents/:id/items/:epc', (req, res) => res.json(removeItem(req.params.id, epcOf(req))));
api.post('/documents/:id/autopick', (req, res) => res.json(autopick(req.params.id)));

api.post('/documents/:id/active', (req, res) => {
  setActiveLine(req.params.id, req.body.lineId);
  res.json(getDocument(req.params.id));
});

// Включить сканер: метки падают прямо в документ.
api.post('/documents/:id/scan', async (req, res) => {
  const doc = getDocument(req.params.id);
  if (doc.status !== 'draft') throw fail(409, 'Документ уже проведён');
  if (doc.type === 'receipt') setActiveLine(doc.id, req.body.lineId ?? doc.active_line_id);
  const deviceId = need(req.body.deviceId, 'Сканер не подключён');
  await startSession({ mode: doc.type === 'receipt' ? 'receive' : 'pick', deviceId, documentId: doc.id });
  res.json(getDocument(doc.id));
});

async function stopScan(id) {
  const active = db.prepare("SELECT id FROM sessions WHERE document_id = ? AND status = 'active'").all(id);
  for (const s of active) await finishSession(s.id);
}
api.post('/documents/:id/stop', async (req, res) => {
  await stopScan(req.params.id);
  res.json(getDocument(req.params.id));
});
api.post('/documents/:id/post', async (req, res) => {
  await stopScan(req.params.id);
  res.json(await postDocument(req.params.id));
});

// Живой показ с чистого листа (npm run live).
api.post('/live/restart', async (req, res) => {
  if (req.body.confirm !== true) throw fail(400, 'Нужно подтверждение: склад показа будет очищен');
  res.json(await oneAtATime(restartLive));
});

// ---------- Обзор склада ----------

api.get('/dashboard', (req, res) => res.json(dashboard()));

api.get('/movements', (req, res) => res.json(listMovements(Number(req.query.limit) || 50)));

api.get('/locations', (req, res) => res.json(listLocations()));
api.post('/locations', (req, res) => {
  const name = need(req.body.name?.trim(), 'Укажите название места');
  const capacity = Number(req.body.capacity) || 30;
  if (!Number.isInteger(capacity) || capacity < 1) throw fail(400, 'Вместимость — целое число больше нуля');
  db.prepare('INSERT INTO locations (name, capacity) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET capacity = excluded.capacity').run(name, capacity);
  res.status(201).json(listLocations());
});

// Заменить данные синтетическим складом. Старая база перед этим копируется в файл рядом.
api.post('/demo/load', async (req, res) => {
  if (req.body.confirm !== true) throw fail(400, 'Нужно подтверждение: текущие данные будут заменены');
  for (const s of db.prepare("SELECT id FROM sessions WHERE status = 'active'").all()) await finishSession(s.id);
  res.json(await oneAtATime(loadSyntheticWarehouse));
});

// ---------- Сессии ----------

api.get('/sessions', (req, res) => {
  const rows = db
    .prepare(
      `SELECT s.id, s.mode, s.device_id, s.status, s.started_at, s.finished_at, s.erp_doc, s.document_id, k.code AS target_sku_code,
              (SELECT COUNT(DISTINCT epc) FROM reads r WHERE r.session_id = s.id) AS unique_tags
       FROM sessions s LEFT JOIN skus k ON k.id = s.target_sku_id
       ORDER BY s.id DESC LIMIT ?`
    )
    .all(Number(req.query.limit) || 50);
  res.json(rows);
});

api.get('/sessions/active', (req, res) => {
  res.json(db.prepare("SELECT id, mode, device_id, document_id, started_at FROM sessions WHERE status = 'active' ORDER BY id DESC").all());
});

api.post('/sessions', async (req, res) => {
  const mode = need(req.body.mode, 'Выберите режим');
  if (mode === 'receive' || mode === 'pick') throw fail(400, 'Этот режим запускается из документа');
  const deviceId = req.body.deviceId || [...devices.keys()][0] || 'sim-01';
  try {
    res.status(201).json(await startSession({ mode, deviceId, targetSkuId: req.body.targetSkuId }));
  } catch (err) {
    throw fail(400, err.message);
  }
});

api.get('/sessions/:id', (req, res) => {
  const session = getSession(req.params.id);
  if (!session) throw fail(404, 'Сессия не найдена');
  res.json({ ...session, stats: getStats(session.id) });
});

api.post('/sessions/:id/finish', async (req, res) => {
  res.json(await finishSession(Number(req.params.id)));
});

api.get('/sessions/:id/report', (req, res) => {
  const session = getSession(req.params.id);
  if (!session) throw fail(404, 'Сессия не найдена');
  res.json(sessionReport(session.id));
});

// CSV-выгрузка отчёта — открывается в Excel.
api.get('/sessions/:id/report.csv', (req, res) => {
  const session = getSession(req.params.id);
  if (!session) throw fail(404, 'Сессия не найдена');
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
  if (!session || session.mode !== 'inventory') throw fail(400, 'В ERP отправляется только инвентаризация');
  if (session.status === 'active') await finishSession(session.id);
  const payload = inventoryPayload(sessionReport(session.id));
  const result = await oneAtATime(async () => {
    if (getSession(session.id).erp_doc) throw fail(409, 'Эта инвентаризация уже отправлена в ERP');
    const r = await erp.sendInventoryResult(payload);
    // ERP провела инвентаризацию — ненайденные коробки у себя тоже снимаем с остатка.
    const inStock = db.prepare("SELECT 1 AS x FROM boxes WHERE epc = ? AND status = 'in_stock'");
    db.transaction(() => {
      for (const epc of payload.missingEpcs)
        if (inStock.get(epc)) takeFromStock(epc, 'missing', { note: `Не найдена, инвентаризация №${session.id}` });
      db.prepare('UPDATE sessions SET erp_doc = ? WHERE id = ?').run(r.docNumber, session.id);
    })();
    return r;
  });
  hub.emit('stock:changed', {});
  res.json({ payload, result });
});

// Расход по сессии подсчёта: все найденные коробки считаются отгруженными.
api.post('/sessions/:id/issue', async (req, res) => {
  const session = getSession(req.params.id);
  if (!session) throw fail(404, 'Сессия не найдена');
  if (session.status === 'active') await finishSession(session.id);
  if (session.erp_doc) throw fail(409, 'По этой сессии расход уже оформлен');
  const epcs = db.prepare('SELECT DISTINCT epc FROM reads WHERE session_id = ?').all(session.id).map((r) => r.epc);
  // Просроченные, неизвестные и занятые другим документом коробки не отгружаются — они вернутся в rejected.
  const out = await quickDocument({ type: 'shipment', partner: req.body.partner, note: `Подсчёт №${session.id}`, epcs });
  db.prepare('UPDATE sessions SET erp_doc = ? WHERE id = ?').run(out.document.erp_doc, session.id);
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
         WHERE k.archived = 0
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
    throw fail(400, err.message);
  }
  res.json({ adapter: erp.adapterName });
});

api.post('/erp/pull', async (req, res) => {
  try {
    res.json(await erp.fetchExpectedStock());
  } catch (err) {
    throw fail(502, err.message);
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
    throw fail(400, err.message);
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
