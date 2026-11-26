// Мост USB-serial -> MQTT для текущего железа: Arduino Uno + RC522 (13.56 МГц).
// Uno не умеет Wi-Fi, поэтому его «интернет» — этот скрипт на ноутбуке.
// Для сервера мост выглядит как обычное устройство: те же топики rfid/<deviceId>/...
//
// Протокол по serial (115200, строки с \n):
//   Uno -> мост:  READY | UID:04A1B2C3 | BTN:1 | BTN:0
//   мост -> Uno:  START:<mode> | STOP | BEEP:<periodMs>
//
//   node index.js --list                         показать serial-порты
//   node index.js --port /dev/tty.usbmodem1101   работать с Uno
//   node index.js --stdin                        без железа: вводите UID с клавиатуры
import mqtt from 'mqtt';
import readline from 'node:readline';

const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : def;
};
const flag = (name) => process.argv.includes('--' + name);

const DEVICE = arg('device', 'uno-01');
const URL = arg('url', process.env.MQTT_URL || 'mqtt://localhost:1883');
const BAUD = Number(arg('baud', 115200));
const T = (s) => `rfid/${DEVICE}/${s}`;
const log = (...a) => console.log(`[bridge ${DEVICE}]`, ...a);

// serialport — нативный модуль, он optional: без него мост работает в режиме --stdin.
async function loadSerial() {
  try {
    const { SerialPort } = await import('serialport');
    const { ReadlineParser } = await import('@serialport/parser-readline');
    return { SerialPort, ReadlineParser };
  } catch {
    console.error('Пакет serialport не установлен. Выполните: npm install -w bridge serialport @serialport/parser-readline');
    process.exit(1);
  }
}

if (flag('list')) {
  const { SerialPort } = await loadSerial();
  const ports = await SerialPort.list();
  for (const p of ports) console.log(p.path, p.manufacturer || '', p.vendorId ? `VID:${p.vendorId}` : '');
  if (!ports.length) console.log('Порты не найдены. Uno подключена?');
  process.exit(0);
}

// --- Источник строк: serial или клавиатура ---
let writeToDevice = (line) => log('→ Uno:', line);
let lines;

if (flag('stdin')) {
  log('режим --stdin: введите UID (например 04A1B2C3) и Enter');
  lines = readline.createInterface({ input: process.stdin });
  lines.on('line', (l) => l.trim() && onLine(l.startsWith('UID:') || l.startsWith('BTN:') ? l : 'UID:' + l.trim()));
} else {
  const path = arg('port');
  if (!path) {
    console.error('Укажите порт: --port /dev/tty.usbmodemXXXX (список: --list) или запустите с --stdin');
    process.exit(1);
  }
  const { SerialPort, ReadlineParser } = await loadSerial();
  const port = new SerialPort({ path, baudRate: BAUD });
  port.on('error', (e) => log('ошибка порта:', e.message));
  port.on('open', () => log(`порт ${path} открыт @${BAUD}`));
  lines = port.pipe(new ReadlineParser({ delimiter: '\n' }));
  lines.on('data', (l) => onLine(l.trim()));
  writeToDevice = (line) => port.write(line + '\n');
}

// --- MQTT ---
const client = mqtt.connect(URL, {
  clientId: DEVICE,
  will: { topic: T('status'), payload: JSON.stringify({ online: false }), retain: true, qos: 1 },
});
const status = { online: true, fw: 'uno-rc522-bridge', reader: 'RC522 13.56 МГц', trigger: false, mode: 'idle' };
const publishStatus = () => client.publish(T('status'), JSON.stringify(status), { retain: true, qos: 1 });

client.on('connect', () => {
  log('MQTT подключён:', URL);
  client.subscribe(T('cmd'));
  publishStatus();
});

client.on('message', (topic, payload) => {
  let cmd;
  try {
    cmd = JSON.parse(payload.toString());
  } catch {
    return;
  }
  if (cmd.cmd === 'start') {
    status.mode = cmd.mode;
    writeToDevice('START:' + cmd.mode);
  } else if (cmd.cmd === 'stop') {
    status.mode = 'idle';
    writeToDevice('STOP');
  } else if (cmd.cmd === 'beep') {
    writeToDevice('BEEP:' + (cmd.periodMs || 0));
  }
  publishStatus();
});

// Строка от Uno -> MQTT.
function onLine(line) {
  if (line.startsWith('UID:')) {
    const uid = line.slice(4).replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
    if (!uid) return;
    // У RC522 нет RSSI — отправляем null, сервер это понимает.
    client.publish(T('tags'), JSON.stringify({ ts: Date.now(), tags: [{ epc: uid, rssi: null }] }));
    log('метка', uid);
  } else if (line.startsWith('BTN:')) {
    status.trigger = line === 'BTN:1';
    publishStatus();
  } else if (line === 'READY') {
    log('Uno готова');
    if (status.mode !== 'idle') writeToDevice('START:' + status.mode);
  } else if (line) {
    log('Uno:', line); // отладочный вывод скетча
  }
}
