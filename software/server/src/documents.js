// Складские документы: приход, отгрузка, списание, перемещение.
// Черновик собирает метки, проведение меняет остатки. Сначала документ принимает ERP, потом — мы.
import { db } from './db.js';
import { hub } from './hub.js';
import { erp } from './erp/index.js';
import { config } from './config.js';
import { fail, fefoStatus, putInStock, takeFromStock, changeLocation, oneAtATime } from './stock.js';

export const DOC_TYPES = {
  receipt: { prefix: 'ПР', erp: 'receipt' },
  shipment: { prefix: 'ОТ', erp: 'issue' },
  writeoff: { prefix: 'СП', erp: 'writeoff' },
  move: { prefix: 'ПМ', erp: null }, // остаток по складу не меняется — ERP не сообщаем
};

const posting = new Set(); // документы, которые сейчас проводятся: метки в них не добавляем

export function cleanEpc(value) {
  const epc = String(value ?? '').replace(/[\s:-]/g, '').toUpperCase();
  if (!/^[0-9A-F]{8,64}$/.test(epc)) throw fail(400, `«${value}» не похоже на EPC: нужно от 8 символов 0–9 и A–F`);
  return epc;
}

function cleanDate(value) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) throw fail(400, `Неверная дата: ${value}`);
  return value;
}

function nextNumber(type) {
  const { prefix } = DOC_TYPES[type];
  const { n } = db.prepare('SELECT MAX(CAST(substr(number, 4) AS INTEGER)) AS n FROM documents WHERE type = ?').get(type);
  return `${prefix}-${String((n || 0) + 1).padStart(6, '0')}`;
}

const rowOf = (id) => db.prepare('SELECT * FROM documents WHERE id = ?').get(id);

function draftOf(id) {
  const doc = rowOf(id);
  if (!doc) throw fail(404, 'Документ не найден');
  if (doc.status !== 'draft') throw fail(409, `Документ ${doc.number} уже проведён, менять его нельзя`);
  if (posting.has(doc.id)) throw fail(409, `Документ ${doc.number} сейчас проводится`);
  return doc;
}

const changed = (id) => hub.emit('document:changed', { id: Number(id) });

// ---------- Создание и правка ----------

export function createDocument({ type, partner, note, toLocation, lines = [] }) {
  if (!DOC_TYPES[type]) throw fail(400, 'Неизвестный вид документа');
  if (type === 'move' && !toLocation?.trim()) throw fail(400, 'Укажите, куда перемещаем');
  if (type === 'writeoff' && !note?.trim()) throw fail(400, 'Укажите причину списания');
  const id = db.transaction(() => {
    const docId = db
      .prepare('INSERT INTO documents (type, number, partner, note, to_location, erp_key) VALUES (?, ?, ?, ?, ?, ?)')
      .run(type, nextNumber(type), partner?.trim() || null, note?.trim() || null, toLocation?.trim() || null, crypto.randomUUID())
      .lastInsertRowid;
    lines.forEach((l) => insertLine(docId, type, l));
    return Number(docId);
  })();
  return getDocument(id);
}

function insertLine(docId, type, l) {
  const sku = db.prepare('SELECT * FROM skus WHERE id = ?').get(l.skuId ?? null);
  if (!sku) throw fail(400, 'Выберите SKU');
  const qty = Number(l.qty) || 0;
  if (!Number.isInteger(qty) || qty < 0) throw fail(400, 'Количество должно быть целым числом');
  if (type === 'shipment') {
    if (!qty) throw fail(400, 'Укажите, сколько коробок отгрузить');
    if (db.prepare('SELECT 1 AS x FROM document_lines WHERE document_id = ? AND sku_id = ?').get(docId, sku.id))
      throw fail(409, `${sku.code} уже есть в плане`);
  }
  const produced = cleanDate(l.producedAt);
  let expires = cleanDate(l.expiresAt);
  // Срок годности известен из карточки SKU — считаем сами, если его не ввели.
  if (!expires && produced && sku.shelf_life_days)
    expires = new Date(Date.parse(produced) + sku.shelf_life_days * 86400000).toISOString().slice(0, 10);
  if (produced && expires && expires < produced) throw fail(400, 'Срок годности раньше даты производства');
  const lineId = db
    .prepare('INSERT INTO document_lines (document_id, sku_id, qty, batch, produced_at, expires_at, location) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(docId, sku.id, qty, l.batch?.trim() || null, produced, expires, l.location?.trim() || null).lastInsertRowid;
  db.prepare('UPDATE documents SET active_line_id = ? WHERE id = ?').run(lineId, docId);
}

export function addLine(id, line) {
  const doc = draftOf(id);
  if (doc.type !== 'receipt' && doc.type !== 'shipment') throw fail(400, 'В этом документе нет строк плана');
  db.transaction(() => insertLine(doc.id, doc.type, line))();
  changed(id);
  return getDocument(id);
}

export function removeLine(id, lineId) {
  const doc = draftOf(id);
  db.transaction(() => {
    db.prepare('DELETE FROM document_items WHERE document_id = ? AND line_id = ?').run(doc.id, lineId);
    db.prepare('DELETE FROM document_lines WHERE document_id = ? AND id = ?').run(doc.id, lineId);
    db.prepare(
      'UPDATE documents SET active_line_id = (SELECT MAX(id) FROM document_lines WHERE document_id = ?) WHERE id = ? AND active_line_id = ?'
    ).run(doc.id, doc.id, lineId);
  })();
  changed(id);
  return getDocument(id);
}

export function setActiveLine(id, lineId) {
  const doc = draftOf(id);
  if (!db.prepare('SELECT 1 AS x FROM document_lines WHERE document_id = ? AND id = ?').get(doc.id, lineId ?? null))
    throw fail(400, 'Сначала добавьте строку: какой товар принимаем');
  db.prepare('UPDATE documents SET active_line_id = ? WHERE id = ?').run(lineId, doc.id);
  changed(id);
}

export function removeItem(id, epc) {
  const doc = draftOf(id);
  db.prepare('DELETE FROM document_items WHERE document_id = ? AND epc = ?').run(doc.id, epc);
  changed(id);
  return getDocument(id);
}

export function deleteDraft(id) {
  const doc = draftOf(id);
  db.transaction(() => {
    db.prepare('UPDATE sessions SET document_id = NULL WHERE document_id = ?').run(doc.id);
    // Удаляем явно, не полагаясь на каскад: в демо-сборке (sql.js) внешние ключи отключаются при сохранении базы.
    db.prepare('DELETE FROM document_items WHERE document_id = ?').run(doc.id);
    db.prepare('DELETE FROM document_lines WHERE document_id = ?').run(doc.id);
    db.prepare('DELETE FROM documents WHERE id = ?').run(doc.id);
  })();
  changed(id);
}

// ---------- Метки в документе ----------

const boxByEpc = db.prepare('SELECT b.*, k.code AS sku_code FROM boxes b LEFT JOIN skus k ON k.id = b.sku_id WHERE b.epc = ?');
const STATUS_TEXT = { shipped: 'уже отгружена', written_off: 'списана', missing: 'числится ненайденной' };

// Можно ли положить коробку в документ. Возвращает { lineId } или { reason }.
function check(doc, epc) {
  const other = db
    .prepare(
      `SELECT d.number FROM document_items i JOIN documents d ON d.id = i.document_id
       WHERE i.epc = ? AND d.status = 'draft' AND d.id <> ?`
    )
    .get(epc, doc.id);
  if (other) return { reason: `уже в черновике ${other.number}` };
  const box = boxByEpc.get(epc);

  if (doc.type === 'receipt') {
    if (!doc.active_line_id) return { reason: 'сначала добавьте строку: какой товар принимаем' };
    if (box?.status === 'in_stock') return { reason: `уже на складе (${box.sku_code || 'без SKU'})` };
    return { lineId: doc.active_line_id };
  }

  if (!box) return { reason: 'метка не привязана к товару' };
  if (box.status !== 'in_stock') return { reason: STATUS_TEXT[box.status] || 'не на складе' };
  if (doc.type !== 'shipment') return { lineId: null };

  if (fefoStatus(box.expires_at) === 'expired') return { reason: `${box.sku_code}: срок истёк, отгружать нельзя` };
  const lines = db.prepare('SELECT * FROM document_lines WHERE document_id = ?').all(doc.id);
  if (!lines.length) return { lineId: null };
  const line = lines.find((l) => l.sku_id === box.sku_id);
  if (!line) return { reason: `${box.sku_code} нет в плане отгрузки` };
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM document_items WHERE line_id = ?').get(line.id);
  if (n >= line.qty) return { reason: `${box.sku_code}: по плану уже собрано ${line.qty}` };
  return { lineId: line.id };
}

export function addItems(id, epcs) {
  const doc = draftOf(id);
  const has = db.prepare('SELECT 1 AS x FROM document_items WHERE document_id = ? AND epc = ?');
  const insert = db.prepare('INSERT INTO document_items (document_id, line_id, epc) VALUES (?, ?, ?)');
  const added = [];
  const rejected = [];
  db.transaction(() => {
    for (const epc of new Set(epcs)) {
      if (has.get(doc.id, epc)) continue; // метка читается много раз — это нормально
      const { lineId, reason } = check(doc, epc);
      if (reason) rejected.push({ epc, reason });
      else {
        insert.run(doc.id, lineId, epc);
        added.push(epc);
      }
    }
  })();
  if (added.length) changed(id);
  return { added, rejected };
}

// Метки со сканера: сессия привязана к документу.
export function scanIntoDocument(id, epcs) {
  const doc = rowOf(id);
  if (!doc || doc.status !== 'draft' || posting.has(doc.id)) return;
  const { added, rejected } = addItems(id, epcs);
  if (added.length || rejected.length) hub.emit('document:scan', { id: Number(id), added, rejected });
}

// ---------- Подбор по FEFO ----------

const available = db.prepare(
  `SELECT b.epc, b.batch, b.expires_at, b.location FROM boxes b
   WHERE b.sku_id = ? AND b.status = 'in_stock'
     AND NOT EXISTS (SELECT 1 FROM document_items i JOIN documents d ON d.id = i.document_id
                     WHERE i.epc = b.epc AND d.status = 'draft' AND d.id <> ?)
   ORDER BY b.expires_at IS NULL, b.expires_at, b.location, b.epc`
);

// Что взять с полок: сначала коробки с самым ранним сроком, просроченные не предлагаем.
function pickList(doc, line) {
  return available.all(line.sku_id, doc.id).filter((b) => fefoStatus(b.expires_at) !== 'expired').slice(0, line.qty);
}

export function pickTargets(id) {
  const doc = rowOf(id);
  if (doc?.type === 'writeoff')
    return db.prepare("SELECT epc, expires_at FROM boxes WHERE status = 'in_stock'").all().filter((b) => fefoStatus(b.expires_at) === 'expired').map((b) => b.epc);
  return doc?.type === 'shipment' ? getDocument(id).lines.flatMap((l) => l.pick.filter((b) => !b.picked).map((b) => b.epc)) : [];
}

// Набрать документ по подсказке FEFO, без сканера.
export function autopick(id) {
  const doc = draftOf(id);
  if (doc.type !== 'shipment') throw fail(400, 'Подбор по срокам есть только в отгрузке');
  const epcs = [];
  for (const l of getDocument(id).lines) epcs.push(...l.pick.filter((b) => !b.picked).map((b) => b.epc).slice(0, l.qty - l.done));
  addItems(id, epcs);
  return getDocument(id);
}

// ---------- Чтение ----------

export function listDocuments({ type, status, limit = 100 } = {}) {
  return db
    .prepare(
      `SELECT d.id, d.type, d.number, d.status, d.partner, d.note, d.to_location, d.erp_doc, d.created_at, d.posted_at,
              (SELECT COUNT(*) FROM document_items i WHERE i.document_id = d.id) AS boxes,
              (SELECT SUM(qty) FROM document_lines l WHERE l.document_id = d.id) AS planned
       FROM documents d WHERE (? IS NULL OR d.type = ?) AND (? IS NULL OR d.status = ?)
       ORDER BY d.status = 'posted', COALESCE(d.posted_at, d.created_at) DESC, d.id DESC LIMIT ?`
    )
    .all(type ?? null, type ?? null, status ?? null, status ?? null, Number(limit) || 100);
}

export function getDocument(id) {
  const doc = rowOf(id);
  if (!doc) throw fail(404, 'Документ не найден');
  const items = db
    .prepare(
      `SELECT i.epc, i.line_id, i.added_at, b.id AS box_id, b.location,
              COALESCE(l.batch, b.batch) AS batch, COALESCE(l.expires_at, b.expires_at) AS expires_at,
              k.id AS sku_id, k.code AS sku_code, k.name AS sku_name
       FROM document_items i
       LEFT JOIN document_lines l ON l.id = i.line_id
       LEFT JOIN boxes b ON b.epc = i.epc
       LEFT JOIN skus k ON k.id = COALESCE(l.sku_id, b.sku_id)
       WHERE i.document_id = ? ORDER BY i.id DESC`
    )
    .all(doc.id)
    .map((t) => ({ ...t, fefo: fefoStatus(t.expires_at) }));

  const lines = db
    .prepare('SELECT l.*, k.code AS sku_code, k.name AS sku_name, k.pack FROM document_lines l JOIN skus k ON k.id = l.sku_id WHERE l.document_id = ? ORDER BY l.id')
    .all(doc.id)
    .map((l) => ({ ...l, done: items.filter((t) => t.line_id === l.id).length }));

  const warnings = [];
  if (doc.type === 'shipment' && doc.status === 'draft') {
    const inDoc = new Set(items.map((t) => t.epc));
    for (const l of lines) {
      l.pick = pickList(doc, l).map((b) => ({ ...b, picked: inDoc.has(b.epc), fefo: fefoStatus(b.expires_at) }));
      if (l.pick.length < l.qty) warnings.push(`${l.sku_code}: на складе доступно только ${l.pick.length} из ${l.qty}`);
      // Взяли коробку со сроком позже, чем у той, что осталась на полке.
      const latest = items.filter((t) => t.line_id === l.id).map((t) => t.expires_at || '9999').sort().at(-1);
      const skipped = l.pick.filter((b) => !b.picked && b.expires_at && b.expires_at < (latest || '')).length;
      if (skipped) warnings.push(`${l.sku_code}: на полке остались коробки с более ранним сроком (${skipped})`);
      if (l.done && l.done < l.qty) warnings.push(`${l.sku_code}: собрано ${l.done} из ${l.qty}`);
    }
  }
  const session = db
    .prepare("SELECT id, device_id FROM sessions WHERE document_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1")
    .get(doc.id);
  const { erp_key, ...pub } = doc;
  return { ...pub, lines, items, warnings, session: session ?? null };
}

// ---------- Проведение ----------

export function postDocument(id) {
  return oneAtATime(async () => {
    const doc = draftOf(id);
    const full = getDocument(id);
    if (!full.items.length) throw fail(400, 'В документе нет ни одной коробки');
    // Пока черновик лежал, коробку могли отгрузить другим документом или у неё вышел срок.
    for (const t of full.items) {
      const { reason } = recheck(doc, t.epc);
      if (reason) throw fail(409, `Метка …${t.epc.slice(-6)}: ${reason}. Уберите её из документа`);
    }

    posting.add(doc.id);
    try {
      let erpDoc = null;
      const docType = DOC_TYPES[doc.type].erp;
      if (docType) {
        const lines = {};
        for (const t of [...full.items].reverse()) {
          lines[t.sku_code] ??= { sku: t.sku_code, name: t.sku_name, qty: 0, epcs: [] };
          lines[t.sku_code].qty++;
          lines[t.sku_code].epcs.push(t.epc);
        }
        const movement = {
          docType, key: doc.erp_key, ref: doc.number, partner: doc.partner, note: doc.note,
          warehouse: config.warehouse, date: new Date().toISOString(), lines: Object.values(lines),
        };
        try {
          erpDoc = (await erp.sendMovement(movement)).docNumber;
        } catch (err) {
          throw fail(502, `ERP не приняла документ, остатки не изменились. ${err.message}`);
        }
      }

      const at = new Date().toISOString();
      const meta = { documentId: doc.id, at, note: doc.note };
      db.transaction(() => {
        for (const t of full.items) {
          if (doc.type === 'receipt') {
            const l = full.lines.find((x) => x.id === t.line_id);
            putInStock(
              { epc: t.epc, skuId: l.sku_id, batch: l.batch, producedAt: l.produced_at, expiresAt: l.expires_at, location: l.location },
              { ...meta, type: 'receipt' }
            );
          } else if (doc.type === 'move') changeLocation(t.epc, doc.to_location, meta);
          else takeFromStock(t.epc, doc.type, meta);
        }
        db.prepare("UPDATE documents SET status = 'posted', posted_at = ?, erp_doc = ? WHERE id = ?").run(at, erpDoc, doc.id);
      })();
    } finally {
      posting.delete(doc.id);
    }
    changed(id);
    hub.emit('stock:changed', {});
    return getDocument(id);
  });
}

// Повторная проверка перед проведением: план уже соблюдён при добавлении, смотрим только на состояние коробки.
function recheck(doc, epc) {
  const box = boxByEpc.get(epc);
  if (doc.type === 'receipt') return box?.status === 'in_stock' ? { reason: 'уже на складе' } : {};
  if (box?.status !== 'in_stock') return { reason: STATUS_TEXT[box?.status] || 'нет на складе' };
  if (doc.type === 'shipment' && fefoStatus(box.expires_at) === 'expired') return { reason: 'срок истёк' };
  return {};
}

// Документ в один шаг: карточка коробки, отгрузка по сессии подсчёта.
// Не прошла проверка — черновик убираем. Не ответила ERP — оставляем: документ мог дойти,
// и повторять его надо с тем же ключом, иначе остаток в ERP спишется дважды.
export async function quickDocument({ epcs, ...head }) {
  const doc = createDocument(head);
  try {
    const { added, rejected } = addItems(doc.id, epcs);
    if (!added.length) throw fail(409, rejected[0] ? `Нельзя провести: ${rejected[0].reason}` : 'Нет коробок для документа');
    return { document: await postDocument(doc.id), rejected };
  } catch (err) {
    if (err.status === 502) throw fail(502, `${err.message}. Черновик ${doc.number} сохранён, проведите его позже`);
    deleteDraft(doc.id);
    throw err;
  }
}
