// Журнал обменов с ERP: таблица erp_log + событие 'erp:log' в веб.
import { db } from '../db.js';
import { hub } from '../hub.js';

const insert = db.prepare(
  'INSERT INTO erp_log (adapter, action, ok, summary, request, response) VALUES (?, ?, ?, ?, ?, ?)'
);

export function logExchange({ adapter, action, ok, summary, request, response }) {
  const id = insert.run(
    adapter,
    action,
    ok ? 1 : 0,
    summary,
    request ? JSON.stringify(request) : null,
    response ? JSON.stringify(response) : null
  ).lastInsertRowid;
  hub.emit('erp:log', db.prepare('SELECT * FROM erp_log WHERE id = ?').get(id));
}
