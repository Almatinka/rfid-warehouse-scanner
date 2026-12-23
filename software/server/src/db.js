// SQLite через better-sqlite3: синхронный API, без ORM — так проще читать.
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';

fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
export const db = new Database(config.dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS products (
  id        INTEGER PRIMARY KEY,
  name      TEXT NOT NULL,
  category  TEXT
);

CREATE TABLE IF NOT EXISTS skus (
  id          INTEGER PRIMARY KEY,
  product_id  INTEGER NOT NULL REFERENCES products(id),
  code        TEXT NOT NULL UNIQUE,      -- артикул, по нему идёт обмен с ERP
  name        TEXT NOT NULL,
  pack        TEXT                        -- вложение: «36 банок»
);

-- Одна коробка = одна RFID-метка.
CREATE TABLE IF NOT EXISTS boxes (
  id          INTEGER PRIMARY KEY,
  epc         TEXT NOT NULL UNIQUE,
  sku_id      INTEGER REFERENCES skus(id),
  batch       TEXT,
  produced_at TEXT,
  expires_at  TEXT,                       -- для FEFO
  location    TEXT,
  status      TEXT NOT NULL DEFAULT 'in_stock',  -- in_stock | shipped | written_off | missing (не нашли при инвентаризации)
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- Сессия сканирования: один проход оператора в одном режиме.
CREATE TABLE IF NOT EXISTS sessions (
  id            INTEGER PRIMARY KEY,
  mode          TEXT NOT NULL,            -- inventory | count | find | bind | receive | pick
  device_id     TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active',   -- active | finished
  target_sku_id INTEGER REFERENCES skus(id),      -- для режима поиска
  started_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  finished_at   TEXT,
  erp_doc       TEXT,                     -- номер документа, который вернула ERP
  report        TEXT                      -- отчёт (JSON), «замороженный» при завершении сессии
);

-- Сырые события чтения: каждое появление метки в пакете от устройства.
CREATE TABLE IF NOT EXISTS reads (
  id          INTEGER PRIMARY KEY,
  session_id  INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  epc         TEXT NOT NULL,
  rssi        INTEGER,                    -- dBm; у RC522 нет RSSI -> NULL
  read_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS reads_session ON reads(session_id, epc);

-- Ожидаемые остатки, «замороженные» на момент старта инвентаризации.
CREATE TABLE IF NOT EXISTS session_expected (
  session_id  INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  sku_code    TEXT NOT NULL,
  qty         INTEGER NOT NULL,
  PRIMARY KEY (session_id, sku_code)
);

-- Последний снимок остатков из ERP.
CREATE TABLE IF NOT EXISTS erp_stock (
  sku_code    TEXT PRIMARY KEY,
  qty         INTEGER NOT NULL,
  synced_at   TEXT NOT NULL
);

-- Журнал обменов с ERP (и вебхуков).
CREATE TABLE IF NOT EXISTS erp_log (
  id          INTEGER PRIMARY KEY,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  adapter     TEXT NOT NULL,
  action      TEXT NOT NULL,              -- fetchStock | sendInventory | sendMovement | webhook | import
  ok          INTEGER NOT NULL,
  summary     TEXT,
  request     TEXT,
  response    TEXT
);

-- Складской документ. Черновик ничего не меняет в остатках, меняет только проведение.
CREATE TABLE IF NOT EXISTS documents (
  id             INTEGER PRIMARY KEY,
  type           TEXT NOT NULL,           -- receipt | shipment | writeoff | move
  number         TEXT NOT NULL UNIQUE,    -- ПР-000001 / ОТ-… / СП-… / ПМ-…
  status         TEXT NOT NULL DEFAULT 'draft',  -- draft | posted
  partner        TEXT,                    -- поставщик или клиент
  note           TEXT,                    -- комментарий, для списания — причина
  to_location    TEXT,                    -- для перемещения
  active_line_id INTEGER,                 -- приход: в какую строку падают отсканированные метки
  erp_key        TEXT NOT NULL,           -- ключ идемпотентности: повторная отправка не задвоит документ в ERP
  erp_doc        TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  posted_at      TEXT
);

-- Строка: в приходе — партия, в отгрузке — план «сколько коробок SKU собрать».
CREATE TABLE IF NOT EXISTS document_lines (
  id          INTEGER PRIMARY KEY,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  sku_id      INTEGER NOT NULL REFERENCES skus(id),
  qty         INTEGER NOT NULL DEFAULT 0, -- 0 = план не задан
  batch       TEXT,
  produced_at TEXT,
  expires_at  TEXT,
  location    TEXT
);

-- Конкретные коробки (метки) в документе.
CREATE TABLE IF NOT EXISTS document_items (
  id          INTEGER PRIMARY KEY,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  line_id     INTEGER REFERENCES document_lines(id) ON DELETE CASCADE,
  epc         TEXT NOT NULL,
  added_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (document_id, epc)
);
CREATE INDEX IF NOT EXISTS document_items_epc ON document_items(epc);

-- Журнал движений: записи только добавляются. Остаток SKU = сумма delta.
CREATE TABLE IF NOT EXISTS movements (
  id            INTEGER PRIMARY KEY,
  epc           TEXT NOT NULL,
  sku_id        INTEGER REFERENCES skus(id),
  type          TEXT NOT NULL,            -- opening | receipt | shipment | writeoff | missing | move | correction
  delta         INTEGER NOT NULL,         -- +1 пришла, -1 ушла, 0 осталась на складе
  document_id   INTEGER REFERENCES documents(id),
  from_location TEXT,
  to_location   TEXT,
  note          TEXT,
  at            TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS movements_epc ON movements(epc);
CREATE INDEX IF NOT EXISTS movements_at ON movements(at);

CREATE TABLE IF NOT EXISTS locations (
  name      TEXT PRIMARY KEY,
  capacity  INTEGER NOT NULL DEFAULT 30   -- сколько коробок помещается
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);
`);

// Столбцы, которых не было в первых версиях базы. Существующие данные не трогаем.
function addColumn(table, column, definition) {
  const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
addColumn('skus', 'min_qty', 'INTEGER NOT NULL DEFAULT 0');
addColumn('skus', 'shelf_life_days', 'INTEGER');
addColumn('skus', 'archived', 'INTEGER NOT NULL DEFAULT 0');
addColumn('sessions', 'document_id', 'INTEGER REFERENCES documents(id)');

// Коробки, заведённые до появления журнала, получают запись «начальный остаток» — один раз.
db.exec(`
INSERT INTO movements (epc, sku_id, type, delta, to_location, note, at)
  SELECT epc, sku_id, 'opening', 1, location, 'Остаток до появления журнала', created_at
  FROM boxes b WHERE status = 'in_stock' AND NOT EXISTS (SELECT 1 FROM movements m WHERE m.epc = b.epc);
INSERT OR IGNORE INTO locations (name) SELECT DISTINCT location FROM boxes WHERE location IS NOT NULL AND location <> '';
`);
