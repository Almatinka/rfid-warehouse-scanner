// Складские операции на временной базе. ERP подменена маленьким HTTP-сервером с тем же контрактом.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfid-test-'));
const erpState = { mode: 'ok', calls: [] };
const erpServer = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    if (erpState.mode === 'down') return res.writeHead(500).end('{"error":"нет связи"}');
    if (req.url === '/api/movements') erpState.calls.push(JSON.parse(body));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(req.url === '/api/stock' ? { items: [] } : { docNumber: `ERP-${erpState.calls.length}`, changes: [] }));
  });
});

let db, docs, stock, sessions, synthetic, api;

// База первой версии: без журнала, документов и новых столбцов.
function createOldDatabase(file) {
  const old = new Database(file);
  old.exec(`
    CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT);
    CREATE TABLE skus (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id), code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, pack TEXT);
    CREATE TABLE boxes (id INTEGER PRIMARY KEY, epc TEXT NOT NULL UNIQUE, sku_id INTEGER REFERENCES skus(id), batch TEXT, produced_at TEXT, expires_at TEXT,
      location TEXT, status TEXT NOT NULL DEFAULT 'in_stock', created_at TEXT NOT NULL DEFAULT '2026-11-01T00:00:00Z');
    CREATE TABLE sessions (id INTEGER PRIMARY KEY, mode TEXT NOT NULL, device_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', target_sku_id INTEGER,
      started_at TEXT NOT NULL DEFAULT '2026-11-01T00:00:00Z', finished_at TEXT, erp_doc TEXT, report TEXT);
    INSERT INTO products VALUES (1, 'Старый товар', NULL);
    INSERT INTO skus VALUES (1, 1, 'OLD-1', 'Старый SKU', '10 шт');
    INSERT INTO boxes (epc, sku_id, location, status) VALUES ('AAAAAAAA01', 1, 'Полка 1', 'in_stock'), ('AAAAAAAA02', 1, 'Полка 1', 'shipped');
  `);
  old.close();
}

before(async () => {
  await new Promise((r) => erpServer.listen(0, r));
  process.env.DB_FILE = path.join(dir, 'test.db');
  process.env.MOCK_ERP_URL = `http://localhost:${erpServer.address().port}`;
  process.env.WEBHOOK_URL = '';
  createOldDatabase(process.env.DB_FILE);
  ({ db } = await import('../src/db.js'));
  docs = await import('../src/documents.js');
  stock = await import('../src/stock.js');
  sessions = await import('../src/sessions.js');
  synthetic = await import('../src/synthetic.js');
  const express = (await import('express')).default;
  const { api: router } = await import('../src/routes.js');
  api = express().use(express.json()).use('/api', router).listen(0);
});
after(async () => {
  await new Promise((r) => setTimeout(r, 400)); // сервер шлёт статистику сессии с задержкой 300 мс
  erpServer.close();
  api.close();
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  erpState.mode = 'ok';
  erpState.calls = [];
});

const call = async (method, url, body) => {
  const res = await fetch(`http://localhost:${api.address().port}/api${url}`, {
    method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
};
const sku = (code) => db.prepare('SELECT * FROM skus WHERE code = ?').get(code);
const status = (epc) => db.prepare('SELECT status FROM boxes WHERE epc = ?').get(epc)?.status;
const oldest = (code, n) =>
  db.prepare("SELECT epc FROM boxes WHERE sku_id = ? AND status = 'in_stock' ORDER BY expires_at, location, epc LIMIT ?").all(sku(code).id, n).map((b) => b.epc);

// Главный инвариант: сумма журнала равна числу коробок на складе — по каждой метке и по каждому SKU.
function assertLedger() {
  const wrong = db
    .prepare(
      `SELECT b.epc, b.status, (SELECT COALESCE(SUM(delta), 0) FROM movements m WHERE m.epc = b.epc) AS total
       FROM boxes b WHERE total <> (b.status = 'in_stock')`
    )
    .all();
  assert.deepEqual(wrong, []);
  const bySku = db
    .prepare(
      `SELECT k.code FROM skus k WHERE (SELECT COALESCE(SUM(delta), 0) FROM movements m WHERE m.sku_id = k.id)
         <> (SELECT COUNT(*) FROM boxes b WHERE b.sku_id = k.id AND b.status = 'in_stock')`
    )
    .all();
  assert.deepEqual(bySku, []);
}

test('старая база: коробки на месте, у остатка есть запись в журнале', () => {
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM boxes').get().n, 2);
  assert.equal(sku('OLD-1').min_qty, 0);
  assert.deepEqual(db.prepare('SELECT epc, type, delta FROM movements').all(), [{ epc: 'AAAAAAAA01', type: 'opening', delta: 1 }]);
  assertLedger();
});

test('загрузка синтетического склада сохраняет копию старой базы', async () => {
  const noConfirm = await call('POST', '/demo/load', {});
  assert.equal(noConfirm.status, 400);
  const { data } = await call('POST', '/demo/load', { confirm: true });
  assert.equal(data.warning, null);
  const copy = new Database(data.backup, { readonly: true });
  assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM boxes').get().n, 2);
  copy.close();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM skus').get().n, 24);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM boxes WHERE status = 'in_stock'").get().n, 250);
  assertLedger();
});

test('приход: метки попадают в строку, срок считается по SKU, проведение ставит на остаток', async () => {
  const k = sku('TUSH-325');
  const doc = docs.createDocument({ type: 'receipt', partner: 'Поставщик', lines: [{ skuId: k.id, batch: 'B1', producedAt: '2026-12-01', location: 'Новая полка' }] });
  assert.equal(doc.lines[0].expires_at, new Date(Date.parse('2026-12-01') + k.shelf_life_days * 86400000).toISOString().slice(0, 10));

  const [inStock] = oldest('TUSH-325', 1);
  const r = docs.addItems(doc.id, ['BBBBBBBB01', 'BBBBBBBB02', 'BBBBBBBB01', inStock]);
  assert.equal(r.added.length, 2);
  assert.match(r.rejected[0].reason, /уже на складе/);
  assert.equal(status('BBBBBBBB01'), undefined, 'черновик не меняет остаток');

  const posted = await docs.postDocument(doc.id);
  assert.equal(posted.status, 'posted');
  assert.equal(status('BBBBBBBB01'), 'in_stock');
  assert.equal(erpState.calls[0].docType, 'receipt');
  assert.equal(erpState.calls[0].lines[0].qty, 2);
  assert.ok(db.prepare("SELECT 1 FROM locations WHERE name = 'Новая полка'").get());
  assertLedger();
});

test('отгрузка: план, FEFO и запрет просрочки', async () => {
  const doc = docs.createDocument({ type: 'shipment', partner: 'Клиент', lines: [{ skuId: sku('SGU-380').id, qty: 2 }] });
  const [expired, first, second, third] = oldest('SGU-380', 4);
  assert.deepEqual(doc.lines[0].pick.map((b) => b.epc), [first, second], 'просроченную коробку не предлагаем');

  const other = oldest('TEA-002', 1)[0];
  const r = docs.addItems(doc.id, [expired, other, 'CCCCCCCC01']);
  assert.deepEqual(r.added, []);
  assert.match(r.rejected[0].reason, /срок истёк/);
  assert.match(r.rejected[1].reason, /нет в плане/);
  assert.match(r.rejected[2].reason, /не привязана/);

  const late = db.prepare("SELECT epc FROM boxes WHERE sku_id = ? AND status = 'in_stock' ORDER BY expires_at DESC LIMIT 1").get(sku('SGU-380').id).epc;
  docs.addItems(doc.id, [late]);
  assert.ok(docs.getDocument(doc.id).warnings.some((w) => /более ранним сроком/.test(w)));
  docs.removeItem(doc.id, late);

  docs.autopick(doc.id);
  assert.match(docs.addItems(doc.id, [third]).rejected[0].reason, /уже собрано 2/);
  await docs.postDocument(doc.id);
  assert.equal(status(first), 'shipped');
  assert.equal(status(third), 'in_stock');
  assertLedger();
});

test('одна коробка не может быть в двух черновиках', () => {
  const [epc] = oldest('GOR-400', 1);
  const a = docs.createDocument({ type: 'shipment' });
  const b = docs.createDocument({ type: 'writeoff', note: 'Брак' });
  docs.addItems(a.id, [epc]);
  assert.match(docs.addItems(b.id, [epc]).rejected[0].reason, /уже в черновике/);
  docs.deleteDraft(a.id);
  assert.equal(docs.addItems(b.id, [epc]).added.length, 1);
  docs.deleteDraft(b.id);
});

test('ERP недоступна: остаток прежний, повторная отправка идёт с тем же ключом', async () => {
  const [epc] = oldest('PSH-100', 1);
  const doc = docs.createDocument({ type: 'shipment' });
  docs.addItems(doc.id, [epc]);
  erpState.mode = 'down';
  await assert.rejects(docs.postDocument(doc.id), /остатки не изменились/);
  assert.equal(status(epc), 'in_stock');
  assert.equal(docs.getDocument(doc.id).status, 'draft');
  erpState.mode = 'ok';
  const key = db.prepare('SELECT erp_key FROM documents WHERE id = ?').get(doc.id).erp_key;
  await docs.postDocument(doc.id);
  assert.equal(erpState.calls[0].key, key);
  assertLedger();
});

test('двойное нажатие «Провести» отправляет документ в ERP один раз', async () => {
  const doc = docs.createDocument({ type: 'shipment' });
  docs.addItems(doc.id, oldest('GAL-050', 2));
  const results = await Promise.allSettled([docs.postDocument(doc.id), docs.postDocument(doc.id)]);
  assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(erpState.calls.length, 1);
  assertLedger();
});

test('карточка коробки: перемещение и списание', async () => {
  const [epc] = oldest('POV-020', 1);
  assert.equal((await call('POST', `/boxes/${epc}/move`, { location: 'Стеллаж F-2' })).status, 200);
  assert.equal(erpState.calls.length, 0, 'перемещение внутри склада ERP не касается');
  assert.equal((await call('POST', `/boxes/${epc}/writeoff`, {})).status, 400, 'нужна причина');
  assert.equal((await call('POST', `/boxes/${epc}/writeoff`, { reason: 'Вмятина' })).status, 200);
  assert.equal(status(epc), 'written_off');
  const { data } = await call('GET', `/boxes/${epc}`);
  assert.deepEqual(data.movements.map((m) => m.type).slice(0, 2), ['writeoff', 'move']);
  assertLedger();
});

test('сканер: метки сессии падают в документ, устройство получает знакомый режим', async () => {
  const { hub } = await import('../src/hub.js');
  const sent = [];
  hub.sendCmd = (id, cmd) => sent.push(cmd);
  const doc = docs.createDocument({ type: 'receipt', lines: [{ skuId: sku('IRP-2').id }] });
  await call('POST', `/documents/${doc.id}/scan`, { deviceId: 'scanner-01' });
  assert.equal(sent.at(-1).mode, 'bind');
  sessions.ingestTags('scanner-01', [{ epc: '04aabbccddee80' }]);
  sessions.ingestTags('scanner-01', [{ epc: '04aabbccddee80' }]);
  const { data } = await call('POST', `/documents/${doc.id}/post`);
  assert.equal(data.status, 'posted');
  assert.equal(data.session, null, 'сканирование остановлено');
  assert.equal(status('04AABBCCDDEE80'), 'in_stock');
  assertLedger();
});

test('сканер перезагрузился: сервер возвращает режим открытой сессии', async (t) => {
  const { hub } = await import('../src/hub.js');
  const sent = [];
  hub.sendCmd = (id, cmd) => sent.push(cmd);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const idle = { online: true, mode: 'idle' };
  const s = await sessions.startSession({ mode: 'find', deviceId: 'scanner-01', targetSkuId: sku('IRP-2').id });
  const start = sent.at(-1);
  const n = sent.length;

  sessions.resumeSession('scanner-01', idle);
  assert.equal(sent.length, n, 'сразу после start не повторяем');
  t.mock.timers.tick(3000);
  sessions.resumeSession('scanner-01', { online: true, mode: 'find' });
  sessions.resumeSession('scanner-01', { online: false });
  assert.equal(sent.length, n, 'режим на месте или сканер отключён');
  sessions.resumeSession('scanner-01', idle);
  assert.deepEqual(sent.at(-1), start);
  assert.equal(sent.length, n + 1);

  await sessions.finishSession(s.id);
  t.mock.timers.tick(3000);
  const after = sent.length;
  sessions.resumeSession('scanner-01', idle);
  assert.equal(sent.length, after, 'сессия закрыта, возвращать нечего');
});

test('подсчёт → расход: просроченная коробка остаётся на складе', async () => {
  const s = await sessions.startSession({ mode: 'count', deviceId: 'scanner-01' });
  const [expired, good] = oldest('SGU-380', 2);
  sessions.ingestTags('scanner-01', [{ epc: expired }, { epc: good }]);
  const { data } = await call('POST', `/sessions/${s.id}/issue`);
  assert.equal(data.document.items.length, 1);
  assert.equal(status(expired), 'in_stock');
  assert.equal(status(good), 'shipped');
  assert.equal((await call('POST', `/sessions/${s.id}/issue`)).status, 409);
  assertLedger();
});

test('инвентаризация: ненайденные уходят с остатка один раз', async () => {
  const s = await sessions.startSession({ mode: 'inventory', deviceId: 'scanner-01' });
  const lost = oldest('KRK-300', 1)[0];
  const rest = db.prepare("SELECT epc FROM boxes WHERE status = 'in_stock' AND epc <> ?").all(lost);
  sessions.ingestTags('scanner-01', rest);
  assert.equal((await call('POST', `/sessions/${s.id}/erp`)).status, 200);
  assert.equal(status(lost), 'missing');
  assert.equal((await call('POST', `/sessions/${s.id}/erp`)).status, 409);
  assertLedger();
});

test('неизвестные метки привязываются пачкой, перепривязка не ломает журнал', async () => {
  await sessions.startSession({ mode: 'count', deviceId: 'scanner-01' });
  sessions.ingestTags('scanner-01', [{ epc: 'DDDDDDDD01' }, { epc: 'DDDDDDDD02' }]);
  const unknown = (await call('GET', '/tags/unknown')).data.map((t) => t.epc);
  assert.ok(unknown.includes('DDDDDDDD01') && unknown.includes('DDDDDDDD02'));
  const r = await call('POST', '/boxes/bulk', { epcs: ['DDDDDDDD01', 'dd:dd:dd:dd:02'], skuId: sku('IRP-1').id });
  assert.equal(r.data.bound, 2);
  await call('POST', '/boxes', { epc: 'DDDDDDDD01', skuId: sku('IRP-2').id });
  assert.equal((await call('POST', '/boxes', { epc: 'привет', skuId: 1 })).status, 400);
  assertLedger();
});

test('каталог: одна форма, правка, архив, импорт с откатом', async () => {
  const created = await call('POST', '/skus', { productName: 'Новый товар', code: 'new-1', name: 'Новинка', minQty: '3', shelfLifeDays: 100 });
  assert.equal(created.data.code, 'NEW-1');
  assert.equal((await call('POST', '/skus', { productName: 'новый товар', code: 'NEW-1', name: 'x' })).status, 409);
  const products = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  await call('PUT', `/skus/${created.data.id}`, { productName: 'НОВЫЙ ТОВАР', name: 'Новинка 2', minQty: 5 });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM products').get().n, products, 'товар с тем же названием не дублируется');
  assert.equal(sku('NEW-1').name, 'Новинка 2');
  assert.equal((await call('POST', `/skus/${sku('IRP-1').id}/archive`)).status, 409, 'с остатком в архив нельзя');
  assert.equal((await call('POST', `/skus/${created.data.id}/archive`)).status, 200);

  const bad = await call('POST', '/skus/import', { csv: 'sku;name;min_qty\nCSV-1;Первый;2\nCSV-2;Второй;много' });
  assert.match(bad.data.error, /Строка 3/);
  assert.equal(sku('CSV-1'), undefined, 'импорт с ошибкой не оставляет половину строк');
  const good = await call('POST', '/skus/import', { csv: '\uFEFFsku;name;product;min_qty\nCSV-1;"Первый; большой";Товар;2\nIRP-1;ИРП;Рацион ИРП суточный;4' });
  assert.deepEqual(good.data, { created: 1, updated: 1 });
  assert.equal(sku('CSV-1').name, 'Первый; большой');
});

test('сводка: остаток и движение за сегодня совпадают с журналом', async () => {
  const { data } = await call('GET', '/dashboard');
  assert.equal(data.boxes, db.prepare("SELECT COUNT(*) AS n FROM boxes WHERE status = 'in_stock'").get().n);
  assert.equal(data.days.length, 14);
  assert.ok(data.days.at(-1).in > 0 && data.days.at(-1).out > 0);
  assert.ok(data.low.every((k) => k.boxes < k.min_qty));
});
