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
  status      TEXT NOT NULL DEFAULT 'in_stock',  -- in_stock | shipped | missing (не нашли при инвентаризации)
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- Сессия сканирования: один проход оператора в одном режиме.
CREATE TABLE IF NOT EXISTS sessions (
  id            INTEGER PRIMARY KEY,
  mode          TEXT NOT NULL,            -- inventory | count | find | bind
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
`);
