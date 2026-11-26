// Демо-режим (сборка для Vercel): сервер, mock-ERP и симулятор сканера работают прямо во вкладке.
// Используется тот же код, что и на ноутбуке (server/src, mock-erp, simulator) — Node-зависимости
// подменены в vite.config.js. Запросы веба к /api и к mock-ERP перехватываются здесь, в fetch().
import './process.js';
import { broker } from 'mqtt';
import { serverSide } from 'socket.io-client';
import { apps, dispatch } from 'express';

// Серверные модули грузим после process.js — им нужен process.env
const { db } = await import('../../../server/src/db.js');
const { seedIfEmpty } = await import('../../../server/src/seed.js');
const { hub, devices, updateDevice } = await import('../../../server/src/hub.js');
const { ingestTags } = await import('../../../server/src/sessions.js');
const { api } = await import('../../../server/src/routes.js');
const { config } = await import('../../../server/src/config.js');

seedIfEmpty(db);

// Socket.IO -> шина в памяти
hub.io = serverSide;

// MQTT: тот же разбор, что в server/src/mqtt.js
broker.onPublish = (topic, payload) => {
  const m = topic.match(/^rfid\/([^/]+)\/(tags|status)$/);
  if (!m) return;
  const [, deviceId, kind] = m;
  let data;
  try {
    data = JSON.parse(payload);
  } catch {
    return;
  }
  if (kind === 'status') {
    updateDevice(deviceId, data);
  } else if (Array.isArray(data.tags)) {
    updateDevice(deviceId, { online: true });
    ingestTags(deviceId, data.tags.filter((t) => t && t.epc));
  }
};
hub.sendCmd = (deviceId, payload) => broker.deliver(`rfid/${deviceId}/cmd`, JSON.stringify(payload));

// mock-ERP и симулятор запускаются как модули: mock-ERP вызывает app.listen(4100), симулятор подключается к «брокеру»
await import('../../../mock-erp/index.js');
await import('../../../simulator/index.js');

const MOCK_ERP_ORIGIN = new URL(config.mockErpUrl).origin;
const realFetch = window.fetch.bind(window);

async function toRequest(input, init = {}) {
  const url = new URL(typeof input === 'string' ? input : input.url, location.href);
  const method = (init.method || 'GET').toUpperCase();
  const raw = init.headers instanceof Headers ? Object.fromEntries(init.headers) : init.headers || {};
  const headers = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k.toLowerCase(), String(v)]));
  let body = init.body;
  if (body instanceof Blob) body = await body.text();
  if (typeof body === 'string' && (headers['content-type'] || '').includes('json')) {
    try {
      body = JSON.parse(body);
    } catch {
      /* оставляем строкой */
    }
  }
  return { url, method, headers, body: body ?? {}, query: Object.fromEntries(url.searchParams) };
}

window.fetch = async (input, init) => {
  const href = typeof input === 'string' ? input : input?.url;
  const url = new URL(href, location.href);
  let router = null;
  let path = url.pathname;
  if (url.origin === location.origin && path.startsWith('/api/')) {
    router = api;
    path = path.slice(4);
  } else if (url.origin === MOCK_ERP_ORIGIN) {
    router = apps.get(Number(url.port));
  }
  if (!router) return realFetch(input, init);

  const req = await toRequest(input, init);
  const out = await dispatch(router, { ...req, path });
  return new Response(out.body, { status: out.status, headers: out.headers });
};

console.info('[demo] сервер, mock-ERP и симулятор sim-01 запущены в браузере; устройств:', devices.size);
