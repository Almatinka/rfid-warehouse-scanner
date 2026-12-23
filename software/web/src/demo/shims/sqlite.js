// Демо-режим: подмена better-sqlite3 на sql.js (SQLite, собранный в WebAssembly).
// Повторяет ту часть синхронного API better-sqlite3, которой пользуется сервер:
// prepare().run/get/all, exec, pragma, transaction. База живёт в памяти вкладки
// и сохраняется в localStorage, чтобы данные переживали перезагрузку страницы.
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

const SQL = await initSqlJs({ locateFile: () => wasmUrl });

const toBase64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

function loadSaved(key) {
  try {
    const b64 = localStorage.getItem(key);
    return b64 ? fromBase64(b64) : null;
  } catch {
    return null;
  }
}

class Statement {
  constructor(owner, sql) {
    this.owner = owner;
    this.sql = sql;
  }

  // better-sqlite3 принимает параметры списком; undefined и boolean sql.js не понимает
  bind(args) {
    const list = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    return list.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
  }

  run(...args) {
    const { db } = this.owner;
    const st = db.prepare(this.sql);
    try {
      st.run(this.bind(args));
    } finally {
      st.free();
    }
    const changes = db.getRowsModified();
    const lastInsertRowid = db.exec('SELECT last_insert_rowid()')[0]?.values[0][0] ?? 0;
    this.owner.changed();
    return { changes, lastInsertRowid };
  }

  get(...args) {
    const st = this.owner.db.prepare(this.sql);
    try {
      st.bind(this.bind(args));
      return st.step() ? st.getAsObject() : undefined;
    } finally {
      st.free();
    }
  }

  all(...args) {
    const st = this.owner.db.prepare(this.sql);
    const rows = [];
    try {
      st.bind(this.bind(args));
      while (st.step()) rows.push(st.getAsObject());
    } finally {
      st.free();
    }
    return rows;
  }
}

export default class Database {
  constructor(file) {
    this.key = 'demo:sqlite:v2:' + file; // v2 — склад с документами; данные первой версии не читаем
    const saved = loadSaved(this.key);
    this.db = saved ? new SQL.Database(saved) : new SQL.Database();
    this.saveTimer = null;
  }

  pragma(text) {
    try {
      this.db.exec('PRAGMA ' + text);
    } catch {
      /* journal_mode = WAL в памяти не нужен */
    }
  }

  exec(sql) {
    this.db.exec(sql);
    this.changed();
    return this;
  }

  prepare(sql) {
    return new Statement(this, sql);
  }

  transaction(fn) {
    return (...args) => {
      this.db.exec('BEGIN');
      try {
        const result = fn(...args);
        this.db.exec('COMMIT');
        this.changed();
        return result;
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }
    };
  }

  // Сохраняем не на каждую запись, а пачкой: чтение меток идёт 5 раз в секунду
  changed() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(this.key, toBase64(this.db.export()));
      } catch {
        /* приватный режим или переполнение — демо работает и без сохранения */
      }
    }, 1000);
  }
}
