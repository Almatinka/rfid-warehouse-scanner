// Демо-режим: подмена клиента mqtt. Брокер живёт в памяти вкладки:
// симулятор публикует метки и статус, сервер получает их через broker.onPublish,
// а команды сервера (start/stop/beep) доходят до подписчиков как обычные сообщения.
const subscribers = new Map(); // топик -> Set(клиент)

class Client {
  constructor(id) {
    this.id = id;
    this.handlers = new Map();
    setTimeout(() => this.fire('connect'));
  }
  on(event, fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event).add(fn);
    return this;
  }
  fire(event, ...args) {
    for (const fn of this.handlers.get(event) || []) fn(...args);
  }
  subscribe(topic) {
    if (!subscribers.has(topic)) subscribers.set(topic, new Set());
    subscribers.get(topic).add(this);
  }
  publish(topic, payload, opts, cb) {
    const done = typeof opts === 'function' ? opts : cb;
    setTimeout(() => broker.onPublish?.(topic, String(payload), this));
    done?.();
  }
}

export const broker = {
  onPublish: null,
  // Сообщение от «сервера» всем, кто подписан на топик
  deliver(topic, payload) {
    for (const c of subscribers.get(topic) || []) setTimeout(() => c.fire('message', topic, String(payload)));
  },
};

export function connect(_url, opts = {}) {
  return new Client(opts.clientId || 'client');
}

export default { connect };
