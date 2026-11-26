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
};

// Загрузка данных с перезапросом: const { data, reload } = useApi('/skus')
export function useApi(url) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const reload = useCallback(() => {
    if (!url) return;
    api.get(url).then(setData, (e) => setError(e.message));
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
export const shortEpc = (epc) => (epc && epc.length > 12 ? '…' + epc.slice(-8) : epc);
