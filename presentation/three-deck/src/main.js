import { createScene } from './scene.js';
import { to, cfg, ease } from './tween.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches || /[?&]still/.test(location.search);
const slides = $$('.slide');
let G = null;
try {
  G = createScene($('canvas'));
} catch (e) {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', '<p class="nogl">3D is off in this browser. Turn on hardware acceleration or open the file in Chrome.</p>');
}
// Без WebGL слайды остаются читаемыми: все обращения к сцене уходят в пустой объект.
const noop = () => {};
const { view, st, orbit } = G || { view: {}, st: {}, orbit: {} };
const A = G || { setFocus: noop, setBlink: noop, setScreen: noop, counts: () => ({ found: 245, missing: 5, unknown: 3, near: 0 }), main: { position: {}, rotation: {}, scale: {} }, old: { position: {}, rotation: {}, scale: {} } };

// ---------- Звук ----------
let ac;
function play(notes, gain = 0.05) {
  ac ||= new (window.AudioContext || window.webkitAudioContext)();
  ac.resume();
  let t = ac.currentTime + 0.02;
  for (const [hz, ms] of notes) {
    if (hz) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square'; o.frequency.value = hz; g.gain.value = gain;
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + ms / 1000);
    }
    t += ms / 1000;
  }
}

// ---------- Камера и исходное состояние ----------
const BASE = { explode: 0, xray: 0, power: 0, signal: 0, idle: 0, yaw: 0, pitch: 0, field: 0, tagOn: 0, trig: 0, table: 0, hero: 0, rack: 0, reality: 0, beam: 0, phone: 0, yard: 0, scan: 1, red: 0, green: 0, yellow: 0, uhf: 0 };
let D = 1.5;
const cam = (px, py, pz, tx, ty, tz, shift = 0.18, lift = 0, d = D) => to(view, { px, py, pz, tx, ty, tz, shift, lift }, d);
const set = (o, d = 1.1, opt) => to(st, o, d, opt);
let cleanup = [];
const later = (f, ms) => { const t = setTimeout(f, reduced ? 0 : ms); cleanup.push(() => clearTimeout(t)); };
const every = (f, ms) => { const t = setInterval(f, ms); cleanup.push(() => clearInterval(t)); };
const press = (box, i) => $$('button', box).forEach((b, j) => b.setAttribute('aria-pressed', j === i));
const ctl = (n) => $(`[data-ctl=${n}]`);
const group = (n, fn) => $$('button', ctl(n)).forEach((b, i) => b.addEventListener('click', () => { press(ctl(n), i); fn(i, b); }));
const fill = (r) => r.style.setProperty('--p', `${((r.value - r.min) / (r.max - r.min)) * 100}%`);
let picked = null;

// ---------- Слайды ----------
const enter = {
  Title() {
    cam(-26, 9, 74, 12, -5, 0, 0.2);
    set({ idle: 1, table: 1, hero: 1, gap: 6, field: 0.8 });
  },
  Problem() {
    press(ctl('reality'), 0);
    $('#spot').textContent = '';
    cam(-560, 330, 420, 1470, -30, -20, -0.02, -0.12, D * 1.3);
    set({ rack: 1, scan: 0 }, 0.8);
    st.sweepOn = 0;
  },
  RFID() {
    cam(14, 5, 72, 13, -2.4, 0, 0.2, 0.08);
    set({ table: 1, hero: 1, field: 1 });
    $('#gap').value = 9;
    gap(true);
  },
  Inside() {
    picked = null;
    press(ctl('parts'), -1);
    cam(34, 14, 66, 6, -4.2, 0, 0.2);
    $('#explode').value = 0; fill($('#explode'));
    set({ explode: 1, yaw: 0.25 }, 1.6, { delay: 0.5 });
  },
  Wiring() {
    press(ctl('wires'), 0);
    wires(0);
    cam(8, 17, 50, 5, -3.6, 0, 0.21);
    set({ xray: 1 }, 0.9, { delay: 0.3 });
  },
  'Real device'() {
    cam(-30, 30, 90, 5, -6, 0, 0.9);
  },
  Signals() {
    cam(-27, 21, 24, 4, -1, 0, 0.2);
    state(0, true);
  },
  'Data path'() {
    cam(4, 7, 84, 12, -5, 0, 0.19, 0.14);
    set({ table: 1, hero: 1, gap: 3, yellow: 1 });
    n8 = 0; $('#n8').textContent = 0;
    $('#msg').textContent = 'topic rfid/scanner-01/tags\nwaiting for the trigger';
  },
  Code() {
    press(ctl('code'), 0);
    code(0);
    cam(40, 8, 58, 6, -4.6, 0, 0.33);
    set({ yellow: 1, idle: 0.6 });
  },
  'Web app'() {
    press(ctl('app'), 0);
    A.setScreen('stock');
    cam(-2, 1, 79, -2, 0, 42, 0.2);
    set({ phone: 1, scan: 0 }, 0.9);
  },
  'One box'() {
    press(ctl('yard'), -1);
    cam(-90, 340, 5600, 0, 62, 4200, 0, -0.08, D * 1.2);
    set({ yard: 1, scan: 0 }, 0.8);
    yardReset();
  },
  'Final version'() {
    press(ctl('version'), 0);
    version(0);
    cam(52, 12, 62, 6, -4.4, 0, 0.27);
  },
  Range() {
    press(ctl('reach'), 0);
    st.reachOn = 1; st.reach = 4; st.uhf = 0;
    reach(0);
    cam(-1170, 502, 346, 1450, -30, -60, -0.035, -0.09, D * 1.3);
    set({ rack: 1 }, 0.8);
  },
  Count() {
    cam(-560, 330, 420, 1470, -30, -20, -0.02, -0.12, D * 1.3);
    set({ rack: 1, scan: 0 }, 0.8);
    st.reality = 1;
    st.sweepOn = 1; st.sweep = -0.02;
    later(run, 1300);
  },
  Status() {
    cam(-26, 6, 74, 6, -5, 0, 0.32);
    set({ idle: 1, green: 1 });
  },
  'Live demo'() {
    cam(-20, 6, 76, 13, -5, 0, 0.2);
    set({ idle: 1, table: 1, hero: 1, gap: 3, field: 1, yellow: 1 });
    set({ tagOn: 1 }, 0.4, { delay: 1.2 });
  },
};

// 2. Записи против полки
group('reality', (i) => {
  set({ reality: i }, 0.01);
  $('#spot').textContent = i ? `Three boxes are gone. Did you see which ones? We count them on slide ${slides.findIndex((s) => s.dataset.name === 'Count') + 1}.` : '';
});

// 3. Расстояние до метки. RC522 отвечает примерно с 2–4 см.
function gap(jump) {
  const r = $('#gap'), v = +r.value, hit = v <= 4;
  fill(r);
  $('#gapv').textContent = `${v.toFixed(1)} cm`;
  const a = $('#answer');
  if (a.classList.contains('hit') !== hit || jump) {
    a.className = `answer${hit ? ' hit' : ''}`;
    a.innerHTML = hit ? '<b>The tag answers</b>ID <code>049E23BBD92A81</code>' : '<b>No answer yet</b>The field is too weak here. Move closer than 4 cm.';
    if (hit && !jump) play([[2700, 45]]);
  }
  set({ gap: v }, jump ? 1.1 : 0.15);
  set({ tagOn: hit ? 1 : 0 }, 0.25);
}
$('#gap').addEventListener('input', () => gap());

// 4. Разбор
group('parts', (i, b) => {
  const p = b.dataset.p.split(',');
  if (picked === b) { picked = null; press(ctl('parts'), -1); A.setFocus(null); explode(); return; }
  picked = b;
  A.setFocus(p);
  if (+$('#explode').value > 60) { $('#explode').value = 0; explode(); }
});
function explode() { const r = $('#explode'); fill(r); set({ explode: 1 - r.value / 100, xray: picked ? r.value / 100 : 0 }, 0.25, { e: ease.out }); }
$('#explode').addEventListener('input', explode);

// 5. Провода
const PINS = [
  [['Battery to TP4056', 'charging and protection'], ['TP4056 to MT3608', '3.7 V'], ['MT3608 to ESP32', '5.0 V, pin VIN'], ['ESP32 to RC522', '3.3 V only, 5 V would damage it']],
  [['RC522', 'SPI: SDA 5, SCK 18, MOSI 23, MISO 19, RST 4'], ['Trigger', 'GPIO 27'], ['LEDs', 'red 32, green 33, yellow 25, each with 220&nbsp;Ω'], ['Buzzer', 'GPIO 26']],
];
function wires(i) {
  set({ power: i ? 0 : 1, signal: i }, 0.5);
  $('#wt').innerHTML = PINS[i].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
}
group('wires', wires);

// 7. Сигналы: ноты из прошивки
const STATES = [
  ['Inventory', 'compare the shelf with the records', 'y', [[2093, 90], [3136, 180]]],
  ['Count', 'how many and of what', 'g', [[2637, 60], [0, 40], [2637, 60], [0, 40], [2637, 60]]],
  ['Bind tags', 'connect a tag to a product', 'rgy', [[3136, 90], [2637, 90], [3136, 180]]],
  ['No Wi-Fi', 'red and green blink', 'rg', [[2637, 150], [0, 60], [2093, 300]], 1],
  ['No server', 'red stays on', 'r', [[2637, 150], [0, 60], [2093, 300]]],
  ['Sleep', 'after 10 minutes, trigger wakes it', '', [[3136, 100], [2637, 100], [2093, 250]]],
];
ctl('states').innerHTML = STATES.map(([n, h, c]) => `<button><i>${[...'rgy'].map((k) => `<u class="${c.includes(k) ? k : ''}"></u>`).join('')}</i><b>${n}</b>${h}</button>`).join('');
function state(i, quiet) {
  const [, , c, notes, bl] = STATES[i];
  press(ctl('states'), i);
  A.setBlink(bl && !reduced);
  set({ red: +c.includes('r'), green: +c.includes('g'), yellow: +c.includes('y') }, 0.15);
  if (!quiet) play(notes);
}
group('states', (i) => state(i));

// 8. Путь данных
const UIDS = ['049E23BBD92A81', '049723BBD92A81', '042329BBD92A81'];
let n8 = 0, holdT = null, seq = 0;
function send() {
  if (n8 >= UIDS.length) { $('#msg').textContent = 'topic rfid/scanner-01/tags\nall three boxes are counted\na second read of the same tag adds nothing'; return; }
  const uid = UIDS[n8++];
  play([[2700, 45]]);
  set({ tagOn: 1 }, 0.1); set({ tagOn: 0 }, 0.3, { delay: 0.35 });
  $('#msg').textContent = `topic rfid/scanner-01/tags\n{ "seq": ${++seq},\n  "tags": [ { "epc": "${uid}",\n              "rssi": null } ] }`;
  const c = $('#chain'), nodes = $$('div', c), step = c.clientWidth / 5, n = n8, pk = $$('.packet', c)[n8 - 1];
  if (!reduced) pk.animate([{ transform: 'translateX(0)', opacity: 1 }, { transform: `translateX(${step * 3}px)`, opacity: 1 }], { duration: 900, easing: 'linear' });
  [0, 1, 2, 3].forEach((k) => later(() => {
    nodes[k].classList.add('lit');
    if (k === 3) $('#n8').textContent = n;
    later(() => nodes[k].classList.remove('lit'), 420);
  }, k * 300));
}
function hold(on) {
  if (on === !!holdT || slides[cur]?.dataset.name !== 'Data path') return;
  $('#hold').classList.toggle('down', on);
  set({ trig: on ? 1 : 0, field: on ? 1 : 0 }, 0.12);
  if (on) { send(); holdT = setInterval(send, 1000); } else { clearInterval(holdT); holdT = null; }
}
$('#hold').addEventListener('pointerdown', (e) => { e.target.setPointerCapture(e.pointerId); hold(true); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) $('#hold').addEventListener(t, () => hold(false));
addEventListener('blur', () => hold(false));

// 9. Код
const SRC = `void publishBatch() {
  if (batch.empty()) return;

  JsonDocument doc;
  doc["seq"] = ++seq;
  JsonArray tags = doc["tags"].to<JsonArray>();
  for (auto& kv : batch) {
    JsonObject t = tags.add<JsonObject>();
    t["epc"] = kv.first;          // tag ID
  }

  size_t n = serializeJson(doc, buf, sizeof(buf));
  mqtt.publish(topicTags.c_str(), buf, n);
  batch.clear();
}`.split('\n');
$('#src').append(...SRC.map((l) => Object.assign(document.createElement('span'), { textContent: l || ' ' })));
const HL = [[1, 1], [3, 9], [11, 13]];
function code(i) { $$('#src span').forEach((s, j) => s.classList.toggle('hl', j >= HL[i][0] && j <= HL[i][1])); }
group('code', code);

// 10. Приложение
group('app', (i, b) => A.setScreen(b.dataset.s));

// 11. Путь коробки
const LINES = [['Receipt', 'Rack, lower shelf', '+1'], ['Move', 'Rack, upper shelf', '0'], ['Shipment', 'Client', '−1']];
let done = 0, busy = false;
const m = A.main, o = A.old;
function yardReset() {
  done = 0; busy = false;
  Object.assign(m.position, { x: -380, y: 53, z: 0 });
  Object.assign(o.position, { x: -10, y: 39, z: -20 });
  $('#ledger').innerHTML = '<li><span>Document</span><span>Place</span><em></em></li>';
  $('#yardp').textContent = 'Follow the box with the blue tape. The red one on the lower shelf has expired.';
}
const line = (a) => $('#ledger').insertAdjacentHTML('beforeend', `<li><b>${a[0]}</b><span>${a[1]}</span><em>${a[2]}</em></li>`);
function path(obj, pts, end) {
  busy = true;
  let i = 0;
  const next = () => { const p = pts[i++]; p ? to(obj.position, { x: p[0], y: p[1], z: p[2] }, p[3] || 0.55, { e: ease.io, done: once(next) }) : ((busy = false), end()); };
  next();
}
const once = (f) => { let u; return () => { if (!u) { u = 1; f(); } }; };
const MOVES = [
  () => path(m, [[-380, 60, 130, 0.6], [30, 60, 130, 0.9], [-10 + 0, 71, 60, 0.4], [-10, 71, -18, 0.4]], () => { line(LINES[0]); $('#yardp').textContent = 'The box is in stock. The accounting system gets the same document.'; }),
  () => path(m, [[-10, 71, 70, 0.4], [30, 127, 70, 0.6], [30, 127, -20, 0.4]], () => { line(LINES[1]); $('#yardp').textContent = 'New place, same stock. The journal keeps both places.'; }),
  () => path(m, [[30, 127, 80, 0.4], [200, 60, 140, 0.7], [390, 62, 140, 0.6], [390, 53, 0, 0.5]], () => { line(LINES[2]); $('#yardp').textContent = 'The box left. Its history stays in the journal.'; }),
];
group('yard', (i) => {
  if (busy) return;
  if (i < 3) {
    if (i !== done) { yardReset(); press(ctl('yard'), i); for (let k = 0; k < i; k++) line(LINES[k]); if (i) Object.assign(m.position, i === 1 ? { x: -10, y: 71, z: -18 } : { x: 30, y: 127, z: -20 }); done = i; }
    MOVES[done++]();
  } else {
    Object.assign(o.position, { x: -10, y: 39, z: -20 });
    path(o, [[-10, 45, 70, 0.4], [215, 60, 130, 0.8]], () => {
      $('#yardp').textContent = 'Refused: the box has expired. It can only be written off.';
      if (slides[cur].dataset.name === 'One box') play([[2093, 80], [0, 50], [2093, 80]]);
      later(() => path(o, [[190, 90, 150, 0.4], [190, 26, 150, 0.5]], () => line(['Write-off', 'Expired', '−1'])), 1100);
    });
  }
});

// 12. Прототип и следующая версия
function version(i) {
  set({ uhf: i }, 0.9);
  $('#vs').className = i ? 'b' : 'a';
}
group('version', version);

// 13. Дальность. Идеальная модель: коробка отвечает, если она ближе радиуса.
const REACH = [
  [4, '<b>Prototype.</b> RC522 reads only a tag that almost touches the scanner. A person walks to every box.'],
  [500, '<b>UHF at 5 m.</b> The nearest boxes answer together, without a line of sight.'],
  [1000, '<b>UHF at 10 m.</b> One pull of the trigger covers half of the rack.'],
  [2000, '<b>UHF at 20 m.</b> In an open space the whole rack answers from one place.'],
];
function reach(i) {
  set({ reach: REACH[i][0] }, i ? 1.6 : 0.5, { e: ease.out });
  set({ uhf: i ? 1 : 0 }, 0.5);
  $('#reachp').innerHTML = REACH[i][1];
  if (!G) $('#cr').textContent = '';
}
group('reach', reach);

// 14. Подсчёт
function run() {
  st.sweepOn = 1; st.sweep = -0.02;
  set({ beam: 1 }, 0.3);
  set({ sweep: 1.02 }, 7, { e: (t) => t, done: () => set({ beam: 0 }, 0.4) });
}
$('#run').addEventListener('click', run);

// ---------- Навигация ----------
let cur = -1;
const seen = new Set();
const shelf = $('.shelf');
slides.forEach((s, i) => {
  const b = document.createElement('button');
  b.setAttribute('aria-label', `${i + 1}. ${s.dataset.name}`);
  b.title = s.dataset.name;
  b.onclick = () => show(i);
  shelf.append(b);
});
function show(i) {
  i = Math.max(0, Math.min(slides.length - 1, i));
  if (i === cur) return;
  cleanup.forEach((f) => f()); cleanup = [];
  if (cur >= 0) hold(false);
  cur = i; seen.add(i);
  slides.forEach((s, j) => { s.classList.toggle('on', j === i); s.inert = j !== i; });
  $$('button', shelf).forEach((b, j) => { b.setAttribute('aria-current', j === i); b.className = seen.has(j) ? '' : 'todo'; });
  $('.where').textContent = `${slides[i].dataset.name}, ${i + 1} of ${slides.length}`;
  $('.notes').textContent = slides[i].dataset.notes;
  A.setFocus(null); A.setBlink(0); picked = null;
  Object.assign(orbit, { tx: 0, ty: 0 });
  busy = false;
  cfg.instant = reduced;
  set(BASE, 0.9);
  st.sweepOn = st.reachOn = 0;
  enter[slides[i].dataset.name]();
  // На узком экране текст занимает всё место, 3D здесь только мешал бы читать
  if (innerWidth < innerHeight && ['Real device', 'Data path', 'Code', 'Status'].includes(slides[i].dataset.name)) set({ scan: 0, hero: 0, table: 0 }, 0.01);
  history.replaceState(null, '', `#${i + 1}`);
}
addEventListener('hashchange', () => show(+location.hash.slice(1) - 1 || 0));
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const range = e.target.type === 'range';
  const k = e.key;
  if (k === ' ' && slides[cur].dataset.name === 'Data path') { e.preventDefault(); if (!e.repeat) hold(true); return; }
  if ((k === 'ArrowRight' && !range) || k === 'PageDown' || (k === ' ' && e.target.tagName !== 'BUTTON')) { e.preventDefault(); show(cur + 1); }
  else if ((k === 'ArrowLeft' && !range) || k === 'PageUp') { e.preventDefault(); show(cur - 1); }
  else if (k === 'Home' && !range) show(0);
  else if (k === 'End' && !range) show(slides.length - 1);
  else if (e.code === 'KeyN') $('.notes').hidden = !$('.notes').hidden;
  else if (e.code === 'KeyF') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
});
addEventListener('keyup', (e) => e.key === ' ' && hold(false));

// Вращение мышью, свайп на телефоне листает
const cv = $('canvas');
let drag = null;
cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, ox: orbit.tx, oy: orbit.ty, sx: e.clientX }; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', (e) => {
  if (!drag || (e.pointerType === 'touch' && innerWidth < innerHeight)) return;
  const far = st.rack > 0.5 || st.yard > 0.5 ? 0.25 : 1;
  orbit.tx = drag.ox - (e.clientX - drag.x) * 0.006 * far;
  orbit.ty = Math.max(-0.9 * far, Math.min(0.7 * far, drag.oy - (e.clientY - drag.y) * 0.004 * far));
});
cv.addEventListener('pointerup', (e) => {
  if (drag && e.pointerType === 'touch' && innerWidth < innerHeight && Math.abs(e.clientX - drag.sx) > 50) show(cur + (e.clientX < drag.sx ? 1 : -1));
  drag = null;
});

// ---------- Кадр ----------
const lab = $('.tagline');
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  G.frame(reduced ? dt * 0.0001 + (cfg.instant ? 0.05 : 0) : dt);
  const c = G.counts();
  if (slides[cur].dataset.name === 'Count') { $('#cf').textContent = c.found; $('#cm').textContent = c.missing; $('#cu').textContent = c.unknown; }
  if (slides[cur].dataset.name === 'Range') $('#cr').textContent = c.near;
  if (picked) {
    const [x, y] = G.screenOf(picked.dataset.p.split(',')[0]);
    lab.textContent = $('b', picked).textContent;
    lab.style.left = `${x * 100}%`; lab.style.top = `${y * 100}%`;
  }
  lab.classList.toggle('on', !!picked);
  requestAnimationFrame(loop);
}
window.__deck = { show, st, view, run, get n() { return slides.length; } };
(document.fonts?.ready || Promise.resolve()).then(() => {
  cfg.instant = true;
  D = 0.01;
  show(+location.hash.slice(1) - 1 || 0);
  D = 1.5;
  cfg.instant = reduced;
  if (G) requestAnimationFrame(loop);
});
