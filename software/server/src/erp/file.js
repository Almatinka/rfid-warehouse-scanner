// Файловый обмен: остатки читаются из CSV, результаты пишутся в JSON + CSV.
// Подходит, когда ERP умеет только «загрузить файл» (многие самописные системы, 1С через обработку).
//
//   server/data/erp-exchange/in/stock.csv        <- кладёт ERP:  sku;qty
//   server/data/erp-exchange/out/*.json, *.csv   -> забирает ERP
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

const dir = path.join(config.dataDir, 'erp-exchange');
const inDir = path.join(dir, 'in');
const outDir = path.join(dir, 'out');

// Разбор CSV вида "sku;qty" или "sku,qty" (первая строка — заголовок).
export function parseStockCsv(text) {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  const sep = lines[0].includes(';') ? ';' : ',';
  const header = lines[0].split(sep).map((h) => h.trim().toLowerCase());
  const iSku = header.indexOf('sku');
  const iQty = header.indexOf('qty');
  if (iSku < 0 || iQty < 0) throw new Error('В CSV нужны колонки sku и qty');
  return lines.slice(1).map((l) => {
    const cells = l.split(sep).map((c) => c.trim());
    return { sku: cells[iSku], qty: Number(cells[iQty]) || 0 };
  });
}

export function toCsv(rows, columns) {
  const esc = (v) => (v == null ? '' : /[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [columns.join(';'), ...rows.map((r) => columns.map((c) => esc(r[c])).join(';'))].join('\n');
}

function writeOut(name, payload, csvRows, columns) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, name + '.json'), JSON.stringify(payload, null, 2));
  fs.writeFileSync(path.join(outDir, name + '.csv'), '﻿' + toCsv(csvRows, columns)); // BOM — чтобы Excel понял UTF-8
  return { docNumber: name, files: [name + '.json', name + '.csv'], dir: outDir };
}

export const fileAdapter = {
  async fetchExpectedStock() {
    const file = path.join(inDir, 'stock.csv');
    if (!fs.existsSync(file)) throw new Error(`Нет файла ${file}. Положите CSV с колонками sku;qty`);
    return parseStockCsv(fs.readFileSync(file, 'utf8'));
  },
  async sendInventoryResult(payload) {
    return writeOut(`inventory-${payload.sessionId}`, payload, payload.lines, ['sku', 'expected', 'counted', 'diff']);
  },
  async sendMovement(movement) {
    return writeOut(`issue-${Date.now()}`, movement, movement.lines, ['sku', 'qty']);
  },
};
