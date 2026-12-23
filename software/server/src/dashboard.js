// Сводка для главной страницы: остатки, движение за две недели, места хранения.
import { db } from './db.js';
import { fefoStatus } from './stock.js';

const DAYS = 14;
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function listMovements(limit) {
  return db
    .prepare(
      `SELECT m.id, m.epc, m.type, m.delta, m.from_location, m.to_location, m.note, m.at, m.document_id,
              d.number AS document_number, d.partner, k.code AS sku_code, k.name AS sku_name
       FROM movements m LEFT JOIN documents d ON d.id = m.document_id LEFT JOIN skus k ON k.id = m.sku_id
       ORDER BY m.at DESC, m.id DESC LIMIT ?`
    )
    .all(limit);
}

export function listLocations() {
  const boxes = db.prepare("SELECT location, expires_at FROM boxes WHERE status = 'in_stock'").all();
  const rows = db.prepare('SELECT name, capacity FROM locations ORDER BY name').all();
  return rows.map((l) => {
    const here = boxes.filter((b) => b.location === l.name);
    return { ...l, boxes: here.length, expired: here.filter((b) => fefoStatus(b.expires_at) === 'expired').length };
  });
}

export function dashboard() {
  const boxes = db.prepare("SELECT expires_at, location FROM boxes WHERE status = 'in_stock'").all();
  const fefo = boxes.map((b) => fefoStatus(b.expires_at));

  // Дни считаем по местному времени сервера, а не по UTC: иначе вечерняя отгрузка уедет на завтра.
  const days = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (DAYS - 1 - i));
    return { date: dayKey(d), in: 0, out: 0 };
  });
  const byDay = new Map(days.map((d) => [d.date, d]));
  const since = new Date(Date.now() - (DAYS + 1) * 86400000).toISOString();
  for (const m of db.prepare("SELECT at, delta FROM movements WHERE at >= ? AND delta <> 0 AND type NOT IN ('correction', 'opening')").all(since)) {
    const day = byDay.get(dayKey(new Date(m.at)));
    if (day) day[m.delta > 0 ? 'in' : 'out']++;
  }

  const low = db
    .prepare(
      `SELECT k.id, k.code, k.name, k.min_qty, COUNT(b.id) AS boxes
       FROM skus k LEFT JOIN boxes b ON b.sku_id = k.id AND b.status = 'in_stock'
       WHERE k.archived = 0 AND k.min_qty > 0 GROUP BY k.id HAVING COUNT(b.id) < k.min_qty
       ORDER BY 1.0 * COUNT(b.id) / k.min_qty`
    )
    .all();

  const dataset = db.prepare("SELECT value FROM settings WHERE key = 'dataset'").get()?.value;
  return {
    synthetic: dataset === 'synthetic',
    live: dataset === 'live',
    boxes: boxes.length,
    skus: db.prepare("SELECT COUNT(DISTINCT sku_id) AS n FROM boxes WHERE status = 'in_stock'").get().n,
    soon: fefo.filter((f) => f === 'soon').length,
    expired: fefo.filter((f) => f === 'expired').length,
    noLocation: boxes.filter((b) => !b.location).length,
    days,
    low,
    locations: listLocations(),
    drafts: db.prepare("SELECT COUNT(*) AS n FROM documents WHERE status = 'draft'").get().n,
  };
}
