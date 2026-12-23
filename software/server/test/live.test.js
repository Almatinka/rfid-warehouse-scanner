// Живой показ: склад пустой, выдуманных коробок нет, повтор показа возвращает его к началу.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfid-live-'));
Object.assign(process.env, { LIVE: '1', DB_FILE: path.join(dir, 'live.db'), ERP_ADAPTER: 'file', WEBHOOK_URL: '' });
const { db } = await import('../src/db.js');
const { seedIfEmpty } = await import('../src/seed.js');
const { dashboard } = await import('../src/dashboard.js');
const { addItems, getDocument, listDocuments } = await import('../src/documents.js');
const { loadSyntheticWarehouse, restartLive } = await import('../src/synthetic.js');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('живой показ: только считанные метки', async () => {
  assert.equal(seedIfEmpty(db, true), true);
  assert.equal(dashboard().live, true);
  assert.equal(dashboard().boxes, 0);
  const [draft] = listDocuments({});
  addItems(draft.id, ['0411223344AA80']);
  assert.equal(getDocument(draft.id).items.length, 1);
  await assert.rejects(loadSyntheticWarehouse(), /живой показ/);
  await restartLive();
  assert.equal(getDocument(listDocuments({})[0].id).items.length, 0);
  assert.equal(dashboard().boxes, 0);
});
