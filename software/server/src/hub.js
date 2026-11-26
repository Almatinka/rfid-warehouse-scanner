// Общая «шина»: ссылки на Socket.IO и функцию отправки команд на устройство.
// Заполняется в index.js при старте, чтобы модули не импортировали друг друга по кругу.
export const hub = {
  io: null,
  // sendCmd(deviceId, payload) — публикует JSON в rfid/<deviceId>/cmd
  sendCmd: (_deviceId, _payload) => {},
  emit(event, data) {
    this.io?.emit(event, data);
  },
};

// Устройства, которые мы видели в MQTT. Хранится в памяти: после перезапуска сервера
// устройство снова пришлёт retained-статус, и запись восстановится.
export const devices = new Map();

export function updateDevice(deviceId, status) {
  const prev = devices.get(deviceId) || { id: deviceId };
  devices.set(deviceId, { ...prev, ...status, id: deviceId, lastSeen: new Date().toISOString() });
  hub.emit('devices', [...devices.values()]);
}
