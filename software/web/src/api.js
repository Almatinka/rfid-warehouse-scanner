// Работа с сервером: REST через fetch и события реального времени через Socket.IO.
import { useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';

// Одно соединение на всё приложение. Адрес тот же, что у страницы (Vite проксирует на сервер :3300).
export const socket = io();

async function request(method, url, body) {
  const res = await fetch('/api' + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Ошибка ${res.status}`);
  return data;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body) => request('POST', url, body || {}),
  put: (url, body) => request('PUT', url, body),
  del: (url) => request('DELETE', url),
};

// Загрузка данных с перезапросом: const { data, reload } = useApi('/skus')
export function useApi(url) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const reload = useCallback(() => {
    if (!url) return;
    api.get(url).then(
      (d) => (setData(d), setError(null)),
      (e) => setError(e.message)
    );
  }, [url]);
  useEffect(reload, [reload]);
  return { data, error, reload, setData };
}

// Подписка на событие Socket.IO на время жизни компонента.
export function useSocket(event, handler) {
  useEffect(() => {
    socket.on(event, handler);
    return () => socket.off(event, handler);
  }, [event, handler]);
}

// Перечитать данные, когда на складе что-то изменилось (в том числе с другого телефона).
export function useStockEvents(reload) {
  useSocket('stock:changed', reload);
  useSocket('document:changed', reload);
}

// Список устройств, приходит по сокету сразу при подключении и при каждом изменении.
export function useDevices() {
  const [devices, setDevices] = useState([]);
  useEffect(() => {
    api.get('/devices').then(setDevices);
  }, []);
  useSocket('devices', setDevices);
  return devices;
}

// Выбранное устройство запоминаем в браузере — это просто удобство.
export function getSavedDevice() {
  try {
    return localStorage.getItem('deviceId') || '';
  } catch {
    return '';
  }
}
export function saveDevice(id) {
  try {
    localStorage.setItem('deviceId', id);
  } catch {
    /* приватный режим — не страшно */
  }
}

export const fmtDateTime = (s) => (s ? new Date(s).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export const fmtDate = (s) => (s ? new Date(s).toLocaleDateString('ru-RU') : '—');
export const daysLeft = (s) => (s ? Math.floor((new Date(s) - Date.now()) / 86400000) : null);
// Местная дата в формате поля <input type="date">
export const isoDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);

// «1 коробка, 2 коробки, 5 коробок»
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
}
export const boxesText = (n) => `${n} ${plural(n, 'коробка', 'коробки', 'коробок')}`;
export const shortEpc = (epc) => (epc && epc.length > 12 ? '…' + epc.slice(-8) : epc);
