// Симулятор ручного сканера ESP32 + R200.
// Ведёт себя как настоящее устройство: подключается к MQTT, публикует статус,
// слушает команды и при «нажатом курке» шлёт пачки EPC + RSSI.
//
//   node index.js [--device sim-01] [--url mqtt://localhost:1883] [--manual] [--sound]
//     --manual  курок «нажимается» клавишей Enter (по умолчанию проход стартует сам)
//     --sound   в режиме поиска пищать терминальным звонком (\a)
import mqtt from 'mqtt';
import readline from 'node:readline';
import { buildBoxes, makeEpc, LOST_SERIALS, FOREIGN_EPCS } from '../server/src/seed-data.js';

const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : def;
};
const flag = (name) => process.argv.includes('--' + name);

const DEVICE = arg('device', process.env.DEVICE_ID || 'sim-01');
const URL = arg('url', process.env.MQTT_URL || 'mqtt://localhost:1883');
const MANUAL = flag('manual');
const SOUND = flag('sound');
const TICK_MS = 200; // R200 в режиме multi-poll отдаёт пачку примерно 5 раз в секунду

const T = (s) => `rfid/${DEVICE}/${s}`;
const log = (...a) => console.log(`[${DEVICE}]`, ...a);

// ---------- Модель склада ----------

// Все коробки, кроме «потерянных» — их физически нет на стеллаже.
const freshShelf = () => buildBoxes().filter((b) => !LOST_SERIALS.includes(b.serial));
const shelfBoxes = freshShelf();
// Пара коробок стоит за металлической стойкой — читаются плохо и могут быть пропущены.
const HARD_TO_READ = new Set([shelfBoxes[10].epc, shelfBoxes[33].epc]);

// Раскладываем метки вдоль прохода: x — метры от начала стеллажа.
// Полки в несколько ярусов, поэтому на метр приходится 6–7 коробок.
const AISLE_LEN = shelfBoxes.length * 0.15;
const aisle = [];
function fillAisle() {
  aisle.length = 0;
  shelfBoxes.forEach((b, i) => aisle.push({ epc: b.epc, x: i * 0.15 + (b.serial % 3) * 0.1 }));
  FOREIGN_EPCS.forEach((epc, i) => aisle.push({ epc, x: 4 + i * 9.3 }));
}
fillAisle();
// Зона отгрузки: сюда уезжают посчитанные паллеты. Инвентаризация стеллажа их не видит, поиск — находит.
const dock = [];

// RSSI по расстоянию: ~-35 dBm вплотную, ~-63 dBm на 4 м, плюс шум.
function rssiAt(d) {
  const noise = (Math.random() - 0.5) * 6;
  return Math.round(-35 - 25 * Math.log10(Math.max(d, 0.1) / 0.3) + noise);
}

// Вероятность прочитать метку за один тик: падает с расстоянием, дальше 4.5 м — ноль.
function readChance(epc, d) {
  if (d > 4.5) return 0;
  const base = HARD_TO_READ.has(epc) ? 0.04 : 0.55;
  return base * (1 - d / 4.8);
}

// ---------- Состояние устройства ----------

const state = { mode: 'idle', session: null, trigger: false, battery: 87, seq: 0, targets: [], doc: null, bindIndex: 0, newSerial: Date.now() };
let scenario = null; // таймер текущего сценария
let beep = { periodMs: 0, level: 0, timer: null, lastPrint: 0 };

const client = mqtt.connect(URL, {
  clientId: DEVICE,
  // Last Will: если симулятор упадёт, брокер сам опубликует online:false.
  will: { topic: T('status'), payload: JSON.stringify({ online: false }), retain: true, qos: 1 },
});

function publishStatus() {
  client.publish(
    T('status'),
    JSON.stringify({
      online: true,
      fw: 'sim-1.0 (эмуляция ESP32 + R200)',
      reader: 'R200 (sim)',
      battery: state.battery,
      mode: state.mode,
      trigger: state.trigger,
      wifiRssi: -55,
    }),
    { retain: true, qos: 1 }
  );
}

function publishTags(tags) {
  if (!tags.length) return;
  client.publish(T('tags'), JSON.stringify({ seq: ++state.seq, ts: Date.now(), tags }));
}

const LED = { idle: 'выкл', inventory: 'синий', count: 'зелёный', find: 'фиолетовый', bind: 'белый' };

client.on('connect', () => {
  log(`подключён к ${URL}`);
  client.subscribe(T('cmd'));
  publishStatus();
  setInterval(publishStatus, 10000); // «heartbeat»
});
client.on('error', (e) => log('ошибка MQTT:', e.message));

client.on('message', (topic, payload) => {
  let cmd;
  try {
    cmd = JSON.parse(payload.toString());
  } catch {
    return;
  }
  if (cmd.cmd === 'start') {
    stopScenario();
    state.mode = cmd.mode;
    state.session = cmd.session;
    state.targets = cmd.targets || [];
    state.doc = cmd.doc || null; // receive | pick — сканирование в складской документ
    log(`▶ сессия №${cmd.session}, режим «${cmd.mode}», светодиод: ${LED[cmd.mode]}`);
    publishStatus();
    if (MANUAL) log('   нажмите Enter — «курок»');
    else setTimeout(runScenario, 1000);
  } else if (cmd.cmd === 'stop') {
    log(`■ сессия №${cmd.session} остановлена`);
    stopScenario();
    state.mode = 'idle';
    setBeep(0, 0);
    publishStatus();
  } else if (cmd.cmd === 'reset') {
    // Загрузили синтетический склад заново — полки тоже возвращаем в исходный вид.
    fillAisle();
    dock.length = 0;
  } else if (cmd.cmd === 'beep') {
    setBeep(cmd.periodMs, cmd.level);
  }
});

if (MANUAL && process.stdin.isTTY) {
  readline.createInterface({ input: process.stdin }).on('line', () => {
    if (state.mode !== 'idle') runScenario();
  });
}

// ---------- Зуммер ----------

function setBeep(periodMs, level) {
  clearInterval(beep.timer);
  beep.periodMs = periodMs;
  beep.level = level;
  if (!periodMs) return;
  beep.timer = setInterval(() => {
    if (SOUND) process.stdout.write('\x07');
    // Печатаем не каждый писк, а раз в полсекунды — иначе консоль утонет.
    if (Date.now() - beep.lastPrint > 500) {
      const bar = '█'.repeat(Math.round(level / 10)).padEnd(10, '░');
      log(`🔊 бип каждые ${String(periodMs).padStart(4)} мс  ${bar} ${level}%`);
      beep.lastPrint = Date.now();
    }
  }, periodMs);
}

// ---------- Сценарии ----------

function stopScenario() {
  clearInterval(scenario);
  scenario = null;
  if (state.trigger) {
    state.trigger = false;
    publishStatus();
  }
}

function runScenario() {
  stopScenario();
  state.trigger = true;
  publishStatus();
  const run = { inventory: walkAisle, count: scanPallet, find: approachTarget, bind: presentNewTag, receive: unloadTruck, pick: pickBoxes }[state.doc || state.mode];
  if (run) run();
}

// Инвентаризация: оператор идёт вдоль стеллажа с зажатым курком.
function walkAisle() {
  const speed = 1.6; // м/с — быстрый шаг
  let pos = -2;
  const seen = new Set();
  log(`🚶 проход вдоль стеллажа ${AISLE_LEN.toFixed(0)} м`);
  scenario = setInterval(() => {
    pos += (speed * TICK_MS) / 1000;
    const tags = [];
    for (const t of aisle) {
      const d = Math.hypot(t.x - pos, 1.2); // стеллаж в 1.2 м от прохода
      if (Math.random() < readChance(t.epc, d)) {
        tags.push({ epc: t.epc, rssi: rssiAt(d) });
        seen.add(t.epc);
      }
    }
    publishTags(tags);
    if (pos > AISLE_LEN + 2) {
      log(`✔ проход завершён: прочитано ${seen.size} уникальных меток (курок отпущен)`);
      stopScenario();
    }
  }, TICK_MS);
}

// Подсчёт: паллета с коробками трёх SKU перед отгрузкой. Обходим её 6 секунд.
function scanPallet() {
  const pallet = [
    ...shelfBoxes.filter((b) => b.skuId === 7), // все IRP-1
    ...shelfBoxes.filter((b) => b.skuId === 5).slice(0, 4), // 4 коробки PLV-250
    ...shelfBoxes.filter((b) => b.skuId === 9).slice(1, 3), // 2 коробки SGU-380 (просроченную первую не берём)
  ];
  const seen = new Set();
  let t = 0;
  log(`📦 подсчёт паллеты: ${pallet.length} коробок`);
  scenario = setInterval(() => {
    t += TICK_MS;
    const tags = pallet
      .filter(() => Math.random() < 0.5)
      .map((b) => ({ epc: b.epc, rssi: rssiAt(0.4 + Math.random() * 1.0) }));
    tags.forEach((x) => seen.add(x.epc));
    publishTags(tags);
    if (t >= 6000) {
      log(`✔ паллета посчитана: ${seen.size} меток, увезли в зону отгрузки`);
      // Паллета больше не стоит у стеллажа — при следующей инвентаризации её не будет.
      for (const b of pallet) {
        const i = aisle.findIndex((x) => x.epc === b.epc);
        if (i >= 0) dock.push(...aisle.splice(i, 1));
      }
      stopScenario();
    }
  }, TICK_MS);
}

// Поиск: оператор ищет коробку, то приближаясь, то отходя.
function approachTarget() {
  // Ищем и на стеллаже, и в зоне отгрузки (если паллету уже посчитали и отвезли).
  const target = state.targets.find((epc) => [...aisle, ...dock].some((t) => t.epc === epc));
  if (!target) {
    log('🔍 искомых коробок нет ни на стеллаже, ни в зоне отгрузки — писка не будет');
    return;
  }
  const atDock = dock.some((t) => t.epc === target);
  const neighbours = (atDock ? dock : aisle).filter((t) => t.epc !== target).slice(0, 6);
  let t = 0;
  log(`🔍 ищем ${target}${atDock ? ' (в зоне отгрузки)' : ''}`);
  scenario = setInterval(() => {
    t += TICK_MS / 1000;
    // Расстояние: за ~15 с от 9 м до 0.3 м, с «блужданием» туда-сюда.
    const d = Math.max(0.25, 9 - t * 0.6 + Math.sin(t * 1.3) * 1.2);
    const tags = [];
    if (d < 7 && Math.random() < 0.8) tags.push({ epc: target, rssi: rssiAt(d) });
    for (const n of neighbours) if (Math.random() < 0.2) tags.push({ epc: n.epc, rssi: rssiAt(2 + Math.random() * 3) });
    publishTags(tags);
  }, TICK_MS);
}

// Привязка: оператор подносит сканер вплотную к новой коробке.
// Новая метка — по очереди одна из «чужих» (их нет в базе). На фоне — пара дальних меток.
function presentNewTag() {
  const epc = FOREIGN_EPCS[state.bindIndex++ % FOREIGN_EPCS.length];
  let t = 0;
  log(`🏷  поднесли метку ${epc}`);
  scenario = setInterval(() => {
    t += TICK_MS;
    const tags = [{ epc, rssi: rssiAt(0.1) }];
    if (Math.random() < 0.3) tags.push({ epc: aisle[t % aisle.length].epc, rssi: rssiAt(3.5) });
    publishTags(tags);
    if (t >= 2000) stopScenario();
  }, TICK_MS);
}

// Подносим коробки к сканеру по одной, каждые 0,8 с.
function presentOneByOne(epcs, onBox) {
  let t = 0;
  scenario = setInterval(() => {
    t += TICK_MS;
    const i = Math.floor((t - TICK_MS) / 800);
    if (i >= epcs.length) return stopScenario();
    if (t % 800 === TICK_MS) onBox?.(epcs[i]);
    publishTags([{ epc: epcs[i], rssi: rssiAt(0.1) }]);
  }, TICK_MS);
}

// Приход: разгружаем шесть новых коробок. После разгрузки они стоят на полке.
function unloadTruck() {
  const epcs = Array.from({ length: 6 }, () => makeEpc(++state.newSerial));
  log(`🚚 приход: ${epcs.length} новых коробок`);
  presentOneByOne(epcs, (epc) => aisle.push({ epc, x: Math.random() * AISLE_LEN }));
}

// Сбор по документу: берём то, что подсказал сервер. Коробки уезжают с полки.
function pickBoxes() {
  const here = state.targets.filter((epc) => [...aisle, ...dock].some((t) => t.epc === epc));
  if (!here.length) log('📦 нечего собирать: сервер не назвал коробки или их нет на полке');
  presentOneByOne(here, (epc) => {
    for (const place of [aisle, dock]) {
      const i = place.findIndex((x) => x.epc === epc);
      if (i >= 0) place.splice(i, 1);
    }
  });
}

process.on('SIGINT', () => {
  client.publish(T('status'), JSON.stringify({ online: false }), { retain: true }, () => process.exit(0));
});
