// Демо-режим: заглушки модулей Node, которые импортирует серверный код.
// fs хранит «файлы» в localStorage — так mock-ERP сохраняет свою базу между перезагрузками.
const FS = 'demo:fs:v2:'; // v2 — остатки mock-ERP под новый склад

const fs = {
  mkdirSync() {},
  existsSync: (p) => {
    try {
      return localStorage.getItem(FS + p) !== null;
    } catch {
      return false;
    }
  },
  readFileSync(p) {
    let v = null;
    try {
      v = localStorage.getItem(FS + p);
    } catch {
      /* нет доступа */
    }
    if (v === null) throw Object.assign(new Error(`ENOENT: ${p}`), { code: 'ENOENT' });
    return v;
  },
  writeFileSync(p, data) {
    try {
      localStorage.setItem(FS + p, String(data));
    } catch {
      /* без сохранения */
    }
  },
  rmSync(p) {
    try {
      localStorage.removeItem(FS + p);
    } catch {
      /* нечего удалять */
    }
  },
};

const norm = (parts) => {
  const out = [];
  for (const part of parts.join('/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return '/' + out.join('/');
};
const path = {
  sep: '/',
  join: (...p) => norm(p),
  resolve: (...p) => norm(p),
  dirname: (p) => norm([p, '..']),
  basename: (p) => p.split('/').filter(Boolean).pop() || '',
  extname: (p) => (p.match(/\.[^./]*$/) || [''])[0],
};

const url = {
  fileURLToPath: (u) => new URL(u).pathname,
  pathToFileURL: (p) => new URL('file://' + p),
};

const readline = {
  createInterface: () => ({ on() { return this; }, close() {} }),
};

export { fs, path, url, readline };
