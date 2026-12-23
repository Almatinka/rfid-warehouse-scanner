// Встроенный MQTT-брокер (aedes) — не нужно ставить Mosquitto.
// Сервер не подключается к брокеру как клиент, а слушает его события напрямую.
//
// Топики:
//   rfid/<deviceId>/tags    устройство -> сервер   { "seq": 1, "tags": [{ "epc": "E280...", "rssi": -52 }] }
//   rfid/<deviceId>/status  устройство -> сервер   { "online": true, "fw": "...", "battery": 87, "trigger": false } (retained)
//   rfid/<deviceId>/cmd     сервер -> устройство   { "cmd": "start" | "stop" | "beep", ... }
import net from 'node:net';
import { Aedes } from 'aedes';
import { updateDevice } from './hub.js';
import { ingestTags, resumeSession } from './sessions.js';

export async function startMqtt(port) {
  const broker = await Aedes.createBroker();
  const server = net.createServer(broker.handle);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, resolve);
  });

  broker.on('publish', (packet, client) => {
    if (!client) return; // свои же публикации (команды) пропускаем
    const m = packet.topic.match(/^rfid\/([^/]+)\/(tags|status)$/);
    if (!m) return;
    const [, deviceId, kind] = m;

    let data;
    try {
      data = JSON.parse(packet.payload.toString());
    } catch {
      console.warn(`[mqtt] не JSON в ${packet.topic}:`, packet.payload.toString().slice(0, 80));
      return;
    }

    if (kind === 'status') {
      updateDevice(deviceId, data);
      resumeSession(deviceId, data);
    } else if (Array.isArray(data.tags)) {
      updateDevice(deviceId, { online: true });
      ingestTags(deviceId, data.tags.filter((t) => t && t.epc));
    }
  });

  broker.on('clientDisconnect', (client) => console.log('[mqtt] отключился', client.id));
  broker.on('client', (client) => console.log('[mqtt] подключился', client.id));

  // Отправка команды на устройство.
  function sendCmd(deviceId, payload) {
    broker.publish({ topic: `rfid/${deviceId}/cmd`, payload: Buffer.from(JSON.stringify(payload)), qos: 0, retain: false }, () => {});
  }

  return { broker, server, sendCmd };
}
