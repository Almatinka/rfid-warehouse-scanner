// Демо-режим: подмена socket.io-client. Сервер в той же вкладке шлёт события
// через serverSide.emit(), веб подписывается как обычно: socket.on('devices', ...).
const listeners = new Map();

const socket = {
  connected: true,
  on(event, fn) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(fn);
    return socket;
  },
  off(event, fn) {
    listeners.get(event)?.delete(fn);
    return socket;
  },
  emit() {
    return socket;
  },
};

// Копия данных через JSON — как будто они пришли по сети, без общих ссылок с «сервером»
export const serverSide = {
  emit(event, data) {
    const copy = data === undefined ? undefined : JSON.parse(JSON.stringify(data));
    queueMicrotask(() => {
      for (const fn of listeners.get(event) || []) fn(copy);
    });
  },
};

export function io() {
  return socket;
}

export default io;
