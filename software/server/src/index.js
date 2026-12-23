// Точка входа сервера: HTTP (REST + Socket.IO) на :3300 и MQTT-брокер на :1883.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server as SocketServer } from 'socket.io';
import { config } from './config.js';
import { db } from './db.js';
import { seedIfEmpty } from './seed.js';
import { hub, devices } from './hub.js';
import { startMqtt } from './mqtt.js';
import { api } from './routes.js';

if (seedIfEmpty(db, config.live)) console.log(config.live ? '[db] живой показ: склад пустой, ждём настоящие метки' : '[db] база пустая — загружены демо-данные');

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use('/api', api);

// Если веб собран (npm run build -w web), раздаём его отсюда же — тогда хватает одного порта.
const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
// Демо-сборку (build:demo) не раздаём: в ней вместо сканера симулятор, а выглядит она так же.
const webIndex = path.join(webDist, 'index.html');
const demoBuild = fs.existsSync(webIndex) && fs.readFileSync(webIndex, 'utf8').includes('name="rfid-demo"');
if (demoBuild) console.warn('[http] web/dist собран для Vercel (симулятор), раздавать его не буду. Обычная сборка: npm run build -w web');
if (fs.existsSync(webDist) && !demoBuild) {
  app.use(express.static(webDist));
  app.get(/^\/(?!api|socket\.io).*/, (req, res) => res.sendFile(path.join(webDist, 'index.html')));
}

const httpServer = http.createServer(app);
const io = new SocketServer(httpServer, { cors: { origin: '*' } });
hub.io = io;

io.on('connection', (socket) => {
  // Новому клиенту сразу отдаём текущее состояние.
  socket.emit('devices', [...devices.values()]);
});

try {
  const mqtt = await startMqtt(config.mqttPort);
  hub.sendCmd = mqtt.sendCmd;
  console.log(`[mqtt] брокер слушает tcp://0.0.0.0:${config.mqttPort}`);
} catch (err) {
  console.error(`[mqtt] не удалось занять порт ${config.mqttPort}: ${err.message}. Задайте MQTT_PORT или остановите Mosquitto.`);
  process.exit(1);
}

httpServer.on('error', (err) => {
  console.error(`[http] не удалось занять порт ${config.httpPort}: ${err.message}. Задайте другой: PORT=3301 npm run demo`);
  process.exit(1);
});
httpServer.listen(config.httpPort, () => {
  console.log(`[http] API: http://localhost:${config.httpPort}/api   ERP-адаптер: ${config.erpAdapter}`);
});
