// Логика сессий сканирования: старт/стоп, приём меток, отчёты.
import { db } from './db.js';
import { hub } from './hub.js';
import { erp } from './erp/index.js';
import { sendWebhook } from './erp/webhook.js';
import { config } from './config.js';
import { fefoStatus } from './stock.js';
import { pickTargets, scanIntoDocument } from './documents.js';

// receive и pick — сканирование в складской документ (приход и сбор).
export const MODES = ['inventory', 'count', 'find', 'bind', 'receive', 'pick'];
// Прошивка знает четыре режима. Для документов включаем самый близкий, перезаливать сканер не нужно.
const DEVICE_MODE = { receive: 'bind', pick: 'count' };

export function getSession(id) {
  return db
    .prepare(
      `SELECT s.id, s.mode, s.device_id, s.status, s.target_sku_id, s.started_at, s.finished_at, s.erp_doc, s.document_id, k.code AS target_sku_code, k.name AS target_sku_name
       FROM sessions s LEFT JOIN skus k ON k.id = s.target_sku_id WHERE s.id = ?`
    )
    .get(id);
}

export function activeSessionFor(deviceId) {
  return db
    .prepare("SELECT * FROM sessions WHERE device_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1")
    .get(deviceId);
}

// Текущие ожидаемые остатки: сначала спрашиваем ERP, если не отвечает — берём последний снимок.
async function loadExpected() {
  try {
    return await erp.fetchExpectedStock();
  } catch {
    const rows = db.prepare('SELECT sku_code AS sku, qty FROM erp_stock').all();
    if (rows.length) return rows;
    // Совсем нет данных из ERP — считаем ожидаемым то, что числится в нашей базе.
    return db
      .prepare(
        `SELECT k.code AS sku, COUNT(b.id) AS qty FROM skus k
         LEFT JOIN boxes b ON b.sku_id = k.id AND b.status = 'in_stock' GROUP BY k.id`
      )
      .all();
  }
}

export async function startSession({ mode, deviceId, targetSkuId, documentId }) {
  if (!MODES.includes(mode)) throw new Error('Неизвестный режим: ' + mode);
  if (mode === 'find' && !targetSkuId) throw new Error('Для поиска выберите SKU');

  // На одном устройстве одновременно только одна активная сессия.
  const prev = activeSessionFor(deviceId);
  if (prev) await finishSession(prev.id);

  const expected = mode === 'inventory' ? await loadExpected() : [];

  const id = db
    .prepare('INSERT INTO sessions (mode, device_id, target_sku_id, document_id) VALUES (?, ?, ?, ?)')
    .run(mode, deviceId, targetSkuId || null, documentId || null).lastInsertRowid;

  const ins = db.prepare('INSERT INTO session_expected (session_id, sku_code, qty) VALUES (?, ?, ?)');
  db.transaction(() => expected.forEach((e) => ins.run(id, e.sku, e.qty)))();

  sendStart(deviceId, { id, mode, targetSkuId, documentId });

  const session = getSession(id);
  hub.emit('session:changed', session);
  return session;
}

const lastStart = new Map(); // deviceId -> когда отправили start

// Устройству сообщаем режим. Для поиска — ещё и список искомых EPC
// (прошивка может пищать сама, если связь с сервером пропала).
function sendStart(deviceId, { id, mode, targetSkuId, documentId }) {
  const cmd = { cmd: 'start', mode: DEVICE_MODE[mode] || mode, session: Number(id) };
  if (mode === 'find') cmd.targets = targetEpcs(targetSkuId);
  // Симулятору подсказываем, что «привезти» или «собрать». Настоящий сканер эти поля пропускает.
  if (documentId) Object.assign(cmd, { doc: mode, targets: pickTargets(documentId).slice(0, 60) });
  lastStart.set(deviceId, Date.now());
  hub.sendCmd(deviceId, cmd);
}

// Режим сканер хранит только в памяти: после перезагрузки он снова idle, а сессия на сервере ещё открыта.
// Пауза нужна, чтобы не повторить start, пока сканер отвечает на stop от прошлой сессии.
// Если start потерялся, повторим на следующем статусе (сканер шлёт его каждые 10 секунд).
export function resumeSession(deviceId, status) {
  if (!status.online || status.mode !== 'idle') return;
  if (Date.now() - (lastStart.get(deviceId) ?? 0) < 2000) return;
  const s = activeSessionFor(deviceId);
  if (s) sendStart(deviceId, { id: s.id, mode: s.mode, targetSkuId: s.target_sku_id, documentId: s.document_id });
}

export async function finishSession(id) {
  const s = getSession(id);
  if (!s || s.status !== 'active') return s;
  db.prepare("UPDATE sessions SET status = 'finished', finished_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?").run(id);
  // Замораживаем отчёт: потом коробки отгрузят или спишут, а итог этой сессии меняться не должен.
  const frozen = s.mode === 'inventory' ? inventoryReport(id) : countReport(id);
  db.prepare('UPDATE sessions SET report = ? WHERE id = ?').run(JSON.stringify(frozen), id);
  hub.sendCmd(s.device_id, { cmd: 'stop', session: Number(id) });
  findState.delete(Number(id));

  const session = getSession(id);
  hub.emit('session:changed', session);

  // Вебхук отправляем в фоне — не задерживаем ответ веб-интерфейсу.
  if (config.webhookUrl) {
    const stats = getStats(id);
    sendWebhook({
      event: 'session.finished',
      session: { id: session.id, mode: session.mode, deviceId: session.device_id, startedAt: session.started_at, finishedAt: session.finished_at },
      summary: { uniqueTags: stats.unique, known: stats.known, unknown: stats.unknown },
    });
  }
  return session;
}

// ---------- Приём меток от устройства ----------

const insertRead = db.prepare('INSERT INTO reads (session_id, epc, rssi) VALUES (?, ?, ?)');
const emitTimers = new Map();

export function ingestTags(deviceId, tags) {
  const session = activeSessionFor(deviceId);
  // Метки без активной сессии не сохраняем, но показываем в «живой ленте».
  hub.emit('tags:live', { deviceId, sessionId: session?.id ?? null, tags });
  if (!session) return;

  db.transaction(() => {
    for (const t of tags) insertRead.run(session.id, String(t.epc).toUpperCase(), t.rssi ?? null);
  })();

  if (session.mode === 'find') handleFind(session, tags);
  if (session.document_id) scanIntoDocument(session.document_id, tags.map((t) => String(t.epc).toUpperCase()));

  // Пакеты приходят 5–10 раз в секунду; пересчитываем статистику не чаще раза в 300 мс.
  if (!emitTimers.has(session.id)) {
    emitTimers.set(
      session.id,
      setTimeout(() => {
        emitTimers.delete(session.id);
        hub.emit('session:update', { sessionId: session.id, stats: getStats(session.id) });
      }, 300)
    );
  }
}

// Агрегированная статистика сессии для живого экрана.
export function getStats(sessionId) {
  const tags = db
    .prepare(
      `SELECT r.epc, COUNT(*) AS reads, MAX(r.rssi) AS max_rssi,
              (SELECT rssi FROM reads r2 WHERE r2.session_id = r.session_id AND r2.epc = r.epc ORDER BY r2.id DESC LIMIT 1) AS last_rssi,
              MAX(r.read_at) AS last_seen,
              b.id AS box_id, b.status AS box_status, b.expires_at, b.batch,
              k.code AS sku_code, k.name AS sku_name
       FROM reads r
       LEFT JOIN boxes b ON b.epc = r.epc
       LEFT JOIN skus k ON k.id = b.sku_id
       WHERE r.session_id = ?
       GROUP BY r.epc
       ORDER BY last_seen DESC`
    )
    .all(sessionId);

  const bySku = {};
  for (const t of tags) {
    t.fefo = fefoStatus(t.expires_at);
    if (t.sku_code) bySku[t.sku_code] = bySku[t.sku_code] || { code: t.sku_code, name: t.sku_name, count: 0 };
    if (t.sku_code) bySku[t.sku_code].count++;
  }
  // Для инвентаризации добавляем «сколько ждём по ERP» — веб рисует прогресс по каждому SKU.
  const expected = db
    .prepare('SELECT e.sku_code, e.qty, k.name FROM session_expected e LEFT JOIN skus k ON k.code = e.sku_code WHERE e.session_id = ?')
    .all(sessionId);
  for (const e of expected) {
    bySku[e.sku_code] = bySku[e.sku_code] || { code: e.sku_code, name: e.name, count: 0 };
    bySku[e.sku_code].expected = e.qty;
  }

  const known = tags.filter((t) => t.sku_code).length;
  return {
    reads: tags.reduce((a, t) => a + t.reads, 0),
    unique: tags.length,
    known,
    unknown: tags.length - known,
    expectedTotal: expected.length ? expected.reduce((a, e) => a + e.qty, 0) : null,
    bySku: Object.values(bySku).sort((a, b) => a.code.localeCompare(b.code)),
    recent: tags.slice(0, 20),
  };
}

// ---------- Режим поиска коробки ----------

function targetEpcs(skuId) {
  return db
    .prepare("SELECT epc FROM boxes WHERE sku_id = ? AND status = 'in_stock' ORDER BY expires_at")
    .all(skuId)
    .map((r) => r.epc);
}

// sessionId -> { targets:Set, lastSeen, lastPeriod, lastSent, timer }
const findState = new Map();

// RSSI -> уровень близости 0..1. -80 dBm и ниже — далеко, -35 и выше — рядом.
export function proximity(rssi) {
  if (rssi == null) return 1; // RC522 не даёт RSSI, но читает только вплотную (~3 см)
  return Math.min(1, Math.max(0, (rssi + 80) / 45));
}

function handleFind(session, tags) {
  let st = findState.get(session.id);
  if (!st) {
    st = { targets: new Set(targetEpcs(session.target_sku_id)), lastSeen: 0, lastPeriod: 0, lastSent: 0, timer: null };
    findState.set(session.id, st);
  }
  const hits = tags.filter((t) => st.targets.has(String(t.epc).toUpperCase()));
  if (!hits.length) return;

  const best = hits.reduce((a, b) => ((b.rssi ?? 0) > (a.rssi ?? 0) ? b : a));
  const level = proximity(best.rssi);
  // Чем ближе, тем чаще писк: период от 1000 мс (далеко) до 80 мс (вплотную).
  const periodMs = Math.round(1000 - 920 * level);
  st.lastSeen = Date.now();

  const now = Date.now();
  if (Math.abs(periodMs - st.lastPeriod) > st.lastPeriod * 0.1 || now - st.lastSent > 1000) {
    hub.sendCmd(session.device_id, { cmd: 'beep', periodMs, level: Math.round(level * 100), epc: best.epc });
    st.lastPeriod = periodMs;
    st.lastSent = now;
  }

  const box = db
    .prepare('SELECT b.*, k.code AS sku_code, k.name AS sku_name FROM boxes b JOIN skus k ON k.id = b.sku_id WHERE b.epc = ?')
    .get(best.epc);
  hub.emit('find:update', { sessionId: session.id, epc: best.epc, rssi: best.rssi, level, periodMs, box });

  // Цель пропала из эфира на 1.5 с — замолкаем.
  clearTimeout(st.timer);
  st.timer = setTimeout(() => {
    hub.sendCmd(session.device_id, { cmd: 'beep', periodMs: 0, level: 0 });
    st.lastPeriod = 0;
    hub.emit('find:update', { sessionId: session.id, epc: null, rssi: null, level: 0, periodMs: 0, box: null });
  }, 1500);
}

// ---------- Отчёты ----------

// Отчёт по сессии: у завершённой — сохранённый при завершении, у активной — считаем сейчас.
export function sessionReport(id) {
  const row = db.prepare('SELECT mode, report FROM sessions WHERE id = ?').get(id);
  if (!row) return null;
  if (row.report) return { ...JSON.parse(row.report), session: getSession(id) };
  return row.mode === 'inventory' ? inventoryReport(id) : countReport(id);
}

function seenTags(sessionId) {
  return db
    .prepare(
      `SELECT r.epc, COUNT(*) AS reads, MAX(r.rssi) AS max_rssi,
              b.id AS box_id, b.status AS box_status, b.batch, b.expires_at, b.location,
              k.code AS sku_code, k.name AS sku_name
       FROM reads r LEFT JOIN boxes b ON b.epc = r.epc LEFT JOIN skus k ON k.id = b.sku_id
       WHERE r.session_id = ? GROUP BY r.epc`
    )
    .all(sessionId);
}

// Сверка инвентаризации: найдено / не хватает / лишнее.
export function inventoryReport(sessionId) {
  const session = getSession(sessionId);
  const seen = seenTags(sessionId);
  const seenSet = new Set(seen.map((t) => t.epc));

  const found = seen.filter((t) => t.sku_code && t.box_status === 'in_stock');
  const extra = seen
    .filter((t) => !(t.sku_code && t.box_status === 'in_stock'))
    .map((t) => ({ ...t, reason: !t.box_id ? 'unknown' : !t.sku_code ? 'unbound' : t.box_status }));

  const missing = db
    .prepare(
      `SELECT b.epc, b.batch, b.expires_at, b.location, k.code AS sku_code, k.name AS sku_name
       FROM boxes b JOIN skus k ON k.id = b.sku_id WHERE b.status = 'in_stock' ORDER BY k.code, b.epc`
    )
    .all()
    .filter((b) => !seenSet.has(b.epc));

  const expected = Object.fromEntries(
    db.prepare('SELECT sku_code, qty FROM session_expected WHERE session_id = ?').all(sessionId).map((r) => [r.sku_code, r.qty])
  );

  const bySku = db
    .prepare('SELECT code, name FROM skus ORDER BY code')
    .all()
    .map((k) => {
      const f = found.filter((t) => t.sku_code === k.code).length;
      const m = missing.filter((t) => t.sku_code === k.code).length;
      const e = expected[k.code] ?? 0;
      return { code: k.code, name: k.name, expected: e, found: f, missingBoxes: m, diff: f - e };
    })
    .filter((r) => r.expected || r.found || r.missingBoxes);

  for (const list of [found, extra, missing]) for (const t of list) t.fefo = fefoStatus(t.expires_at);

  return {
    session,
    warehouse: config.warehouse,
    totals: {
      expected: bySku.reduce((a, r) => a + r.expected, 0),
      found: found.length,
      missing: missing.length,
      extra: extra.length,
      skuWithDiff: bySku.filter((r) => r.diff !== 0).length,
    },
    bySku,
    found,
    missing,
    extra,
  };
}

// Простой подсчёт: что и сколько.
export function countReport(sessionId) {
  const session = getSession(sessionId);
  const seen = seenTags(sessionId);
  const groups = {};
  for (const t of seen) {
    t.fefo = fefoStatus(t.expires_at);
    const key = t.sku_code || '—';
    groups[key] = groups[key] || { code: t.sku_code, name: t.sku_name || 'Неизвестные метки', qty: 0, boxes: [] };
    groups[key].qty++;
    groups[key].boxes.push(t);
  }
  return {
    session,
    total: seen.length,
    bySku: Object.values(groups).sort((a, b) => (a.code || 'zzz').localeCompare(b.code || 'zzz')),
  };
}

// Строки для ERP: по каждому SKU — сколько ожидали и сколько насчитали.
export function inventoryPayload(report) {
  return {
    docType: 'inventory',
    sessionId: report.session.id,
    warehouse: report.warehouse,
    startedAt: report.session.started_at,
    finishedAt: report.session.finished_at,
    lines: report.bySku.map((r) => ({ sku: r.code, expected: r.expected, counted: r.found, diff: r.diff })),
    missingEpcs: report.missing.map((t) => t.epc),
    unknownEpcs: report.extra.map((t) => t.epc),
  };
}
