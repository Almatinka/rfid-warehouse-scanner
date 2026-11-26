// Демо-режим: минимальный объект process для серверного кода, симулятора и mock-ERP.
// Импортируется первым в backend.js, до загрузки серверных модулей.
globalThis.process ??= {
  env: {},
  argv: [],
  stdin: { isTTY: false },
  stdout: { write() {} },
  on() {},
  exit() {},
};
