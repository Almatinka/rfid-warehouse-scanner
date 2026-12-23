// Одна сцена на всю презентацию. Единица — 1 см, размеры настоящие: сканер 19 см, коробка 38 см.
import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { STL, IMG } from 'virtual:assets';
import { tick, to } from './tween.js';

const C = { floor: 0xe6e8ec, ink: 0x1d1f23, cobalt: 0x2f5bd3, kraft: 0xc99c6b, ok: 0x2e9d5b, bad: 0xc8321f, warn: 0xd98a12 };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.floor);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const cam = new THREE.PerspectiveCamera(28, 16 / 9, 2, 14000);

  const sun = new THREE.DirectionalLight(0xffffff, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = 5;
  scene.add(sun, sun.target);

  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
  const mesh = (g, m, parent, shadow = true) => {
    const x = new THREE.Mesh(g, m);
    x.castShadow = x.receiveShadow = shadow;
    parent?.add(x);
    return x;
  };
  const canvasTex = (w, h, draw) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    // Надписи рисуются до загрузки шрифта, поэтому повторяем, когда он готов
    document.fonts?.load('600 40px Geist').then(() => { c.getContext('2d').clearRect(0, 0, w, h); draw(c.getContext('2d'), w, h); t.needsUpdate = true; });
    return t;
  };

  // ---------- Сканер: корпус из настоящих STL, модули — по их посадочным размерам ----------
  const scanner = new THREE.Group();
  const S = new THREE.Group(); // координаты CAD: миллиметры, z вверх
  S.rotation.x = -Math.PI / 2;
  S.scale.setScalar(0.1);
  scanner.add(S);
  scene.add(scanner);
  const load = (n) => {
    const b = Uint8Array.from(atob(STL[n]), (c) => c.charCodeAt(0)).buffer;
    const g = new STLLoader().parse(b);
    g.deleteAttribute('normal');
    return toCreasedNormals(mergeVertices(g, 0.01), 0.5);
  };
  const shellMat = mat(C.ink, { roughness: 0.5 });
  const trigMat = mat(C.cobalt, { roughness: 0.45 });
  const parts = {};
  const part = (name, explode, build) => {
    const g = new THREE.Group();
    g.userData.explode = V(...explode);
    build(g);
    S.add(g);
    return (parts[name] = g);
  };
  part('body', [0, 0, 0], (g) => mesh(load('body_model'), shellMat, g));
  part('lid', [0, 0, 62], (g) => mesh(load('lid_model'), shellMat, g));
  part('grip', [0, 0, -34], (g) => mesh(load('handle_model'), shellMat, g));
  part('cap', [12, 0, -64], (g) => mesh(load('cap_model'), shellMat, g));
  part('trigger', [34, 0, -34], (g) => mesh(load('trigger_model'), trigMat, g));

  const metal = mat(0xc9ccd1, { metalness: 0.9, roughness: 0.32 });
  const chip = mat(0x17181b, { roughness: 0.45 });
  const pins = mat(0xd9b45b, { metalness: 0.9, roughness: 0.35 });
  const box = (g, s, p, m) => {
    const b = mesh(new THREE.BoxGeometry(...s), m, g);
    b.position.set(...p);
    return b;
  };
  part('board', [0, 0, 26], (g) => {
    box(g, [69, 50, 1.6], [38.5, 0, 8.2], mat(0x2b6b4a));
  });
  part('esp32', [0, 34, 44], (g) => {
    box(g, [51, 27, 1.6], [28.4, -8.9, 9.9], mat(0x15171c, { roughness: 0.4 }));
    box(g, [18, 16, 3], [43, -8.9, 12.2], metal);
    box(g, [7.5, 8, 2.8], [5.4, -8.9, 12], metal);
    box(g, [6, 6, 1.4], [20, -8.9, 11.4], chip);
    for (const y of [-21, 3.2]) for (let i = 0; i < 15; i++) box(g, [1.1, 1.1, 5], [8 + i * 2.6, y, 11.5], pins);
  });
  part('tp4056', [-22, -30, 44], (g) => {
    box(g, [26, 17, 1.4], [15.7, 14.1, 9.7], mat(0x2450a8, { roughness: 0.4 }));
    box(g, [7, 9, 3.2], [4.8, 14.1, 11.6], metal);
    box(g, [5, 4, 1.4], [17, 14.1, 11], chip);
  });
  part('mt3608', [20, -30, 44], (g) => {
    box(g, [36, 17, 1.4], [50.7, 14.1, 9.7], mat(0x2450a8, { roughness: 0.4 }));
    const l = mesh(new THREE.CylinderGeometry(4.6, 4.6, 4.4, 24), chip, g);
    l.rotation.x = Math.PI / 2;
    l.position.set(56, 14, 12.4);
    box(g, [9, 5, 6], [42, 17, 13.2], mat(0x3a78c9));
  });
  const ant = canvasTex(560, 1024, (x, w, h) => {
    x.fillStyle = '#17479c'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#d9e4ff'; x.lineWidth = 7;
    for (let i = 0; i < 4; i++) x.strokeRect(34 + i * 15, 330 + i * 15, w - 68 - i * 30, 640 - i * 30);
    x.lineWidth = 9;
    for (let i = 1; i < 6; i++) for (const s of [-1, 1]) { x.beginPath(); x.arc(w / 2, 650, i * 27, s * Math.PI / 2 - 0.65, s * Math.PI / 2 + 0.65); x.stroke(); }
    x.fillStyle = '#fff'; x.font = '600 44px Geist'; x.textAlign = 'center'; x.fillText('RFID-RC522', w / 2, 290);
    x.fillStyle = '#101216'; x.fillRect(200, 80, 150, 110);
    x.fillStyle = '#d9b45b'; for (let i = 0; i < 8; i++) { x.beginPath(); x.arc(70 + i * 60, 34, 13, 0, 7); x.fill(); }
  });
  part('rc522', [40, 0, 0], (g) => {
    const b = box(g, [1.6, 66, 40], [90.3, 1.5, 23.4], mat(0x17479c, { roughness: 0.4 }));
    const f = mesh(new THREE.PlaneGeometry(40, 66), new THREE.MeshStandardMaterial({ map: ant, roughness: 0.4 }), g, false);
    f.rotation.set(Math.PI / 2, Math.PI / 2, 0); f.rotation.order = 'YXZ';
    f.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, 1), V(0, 1, 0).negate(), V(1, 0, 0)));
    f.position.set(91.2, 1.5, 23.4);
    b.userData.f = f;
  });
  // Концепт следующей версии: плоская UHF-антенна около 12 см вместо платы RC522
  part('uhf', [40, 0, 0], (g) => {
    mesh(new RoundedBoxGeometry(5, 124, 124, 3, 2), mat(0x2a2d33, { roughness: 0.5 }), g).position.set(98, 0, 34);
    mesh(new RoundedBoxGeometry(7, 116, 116, 4, 3), mat(0xf3f4f6, { roughness: 0.45 }), g).position.set(102.5, 0, 34);
    box(g, [6, 50, 36], [93.5, 0, 24], mat(0x2a2d33));
  });
  part('battery', [0, 62, -34], (g) => {
    const c = new THREE.Group();
    mesh(new THREE.CylinderGeometry(9, 9, 62, 40), mat(0x2f9e8a, { roughness: 0.35 }), c);
    mesh(new THREE.CylinderGeometry(8.6, 8.6, 65, 40), metal, c);
    mesh(new THREE.CylinderGeometry(3, 3, 67.5, 24), metal, c);
    c.rotation.set(Math.PI / 2, 0, 0);
    const t = new THREE.Group();
    t.rotation.y = -THREE.MathUtils.degToRad(15);
    t.position.set(57, 0, -90);
    t.add(c); g.add(t);
  });
  part('button', [20, 0, -34], (g) => mesh(load('c_button'), chip, g));
  part('buzzer', [0, 0, 44], (g) => mesh(load('c_buzzer'), mat(0x101113, { roughness: 0.35 }), g));
  const ledMat = {};
  const LED = { red: ['c_led-9', 0xd42a1c], green: ['c_led0', 0x1f9d4d], yellow: ['c_led9', 0xe5b515] };
  part('leds', [0, 0, 52], (g) => {
    for (const [k, [n, col]] of Object.entries(LED)) {
      ledMat[k] = mat(col, { emissive: col, emissiveIntensity: 0, roughness: 0.6 });
      mesh(load(n), ledMat[k], g);
    }
  });
  const ledLight = new THREE.PointLight(0xffffff, 0, 16, 1.6);
  ledLight.position.set(16, 0, 46);
  S.add(ledLight);

  // Провода: питание и сигналы, пути между модулями
  const P = {
    power: [
      [[50, 0, -55], [36, 6, -14], [26, 12, 4], [24, 14, 12]],
      [[24, 14, 12], [30, 24, 18], [38, 20, 18], [42, 14, 14]],
      [[64, 14, 13], [70, 4, 22], [40, 2, 24], [14, -4, 20], [10, 2, 13]],
      [[14, -20, 13], [40, -28, 22], [74, -22, 24], [88, -14, 14]],
    ],
    signal: [
      [[40, 3, 13], [58, 0, 26], [76, 4, 26], [88, 10, 30]],
      [[46, 0, -36], [36, -2, -12], [30, -8, 4], [30, -20, 13]],
      [[24, 3, 13], [20, 4, 22], [16, 0, 28]],
      [[34, 3, 13], [36, 10, 20], [37, 13, 27]],
    ],
  };
  const wires = { power: new THREE.Group(), signal: new THREE.Group() };
  const runners = [];
  for (const [k, list] of Object.entries(P)) {
    const m = mat(k === 'power' ? C.bad : C.cobalt, { roughness: 0.4, transparent: true, opacity: 0 });
    wires[k].userData.m = m;
    list.forEach((pts, i) => {
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => V(...p)));
      mesh(new THREE.TubeGeometry(curve, 60, 0.9, 10), m, wires[k], false);
      for (let j = 0; j < 2; j++) {
        const dot = mesh(new THREE.SphereGeometry(2, 16, 12), new THREE.MeshBasicMaterial({ color: k === 'power' ? 0xff7a66 : 0x7fa2ff }), wires[k], false);
        // Кнопка и ридер шлют сигнал к ESP32, светодиоды и зуммер — получают
        runners.push({ dot, curve, o: j / 2 + i * 0.13, k });
      }
    });
    S.add(wires[k]);
  }

  // ---------- Стол и коробка с меткой ----------
  const table = mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.2 }), scene);
  table.rotation.x = -Math.PI / 2;
  table.position.set(18, -14.4, 0);
  const kraftTex = canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(90,60,30,${Math.random() * 0.06})`; x.fillRect(Math.random() * w, Math.random() * h, 30 * Math.random(), 1.4); }
    x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(0, h * 0.44, w, h * 0.12);
    x.strokeStyle = 'rgba(70,45,20,.35)'; x.lineWidth = 3; x.strokeRect(1, 1, w - 2, h - 2);
  });
  const hero = new THREE.Group();
  const kraft = mat(C.kraft, { map: kraftTex, roughness: 0.85 });
  mesh(new RoundedBoxGeometry(22, 19, 30, 3, 0.35), kraft, hero);
  const tagTex = canvasTex(512, 512, (x, w) => {
    x.fillStyle = '#fff'; x.beginPath(); x.arc(256, 256, 252, 0, 7); x.fill();
    x.strokeStyle = '#b9702c'; x.lineWidth = 9; x.beginPath();
    for (let a = 0; a < 44; a += 0.05) { const r = 232 - a * 3.1; x.lineTo(256 + r * Math.cos(a), 256 + r * Math.sin(a)); }
    x.stroke(); x.fillStyle = '#1d1f23'; x.fillRect(236, 236, 40, 40);
  });
  const tag = mesh(new THREE.CircleGeometry(1.7, 48), new THREE.MeshStandardMaterial({ map: tagTex, transparent: true, roughness: 0.5 }), hero, false);
  tag.rotation.y = -Math.PI / 2;
  tag.position.set(-11.06, 7, 0);
  const halo = mesh(new THREE.RingGeometry(1.95, 2.25, 48), new THREE.MeshBasicMaterial({ color: C.ok, transparent: true, opacity: 0 }), hero, false);
  halo.rotation.y = -Math.PI / 2;
  halo.position.set(-11.1, 7, 0);
  hero.position.set(27, -4.9, 0);
  scene.add(hero);
  const rings = [0, 1, 2, 3].map(() => {
    const r = mesh(new THREE.TorusGeometry(1, 0.045, 10, 72), new THREE.MeshBasicMaterial({ color: C.cobalt, transparent: true, opacity: 0, depthWrite: false }), scene, false);
    r.rotation.y = Math.PI / 2;
    return r;
  });

  // ---------- Стеллаж: 250 коробок, заполненность мест как в демо-складе ----------
  const rack = new THREE.Group();
  const RX = 1500, FY = -115;
  rack.position.set(RX, FY, 0);
  scene.add(rack);
  const steel = mat(0x37507f, { roughness: 0.5, metalness: 0.2 });
  const beam = mat(0xd9772b, { roughness: 0.55 });
  const shelf = mat(0xcfd3da, { roughness: 0.8 });
  const PLACES = [[24, 15], [25, 17], [24, 14], [26, 18], [22, 13], [28, 24]];
  const BW = 34, BH = 30, BD = 36, BAY = 262;
  const slots = [];
  PLACES.forEach((tiers, b) => {
    const z = (b - 2.5) * BAY;
    tiers.forEach((n, t) => {
      const y = 18 + t * 92;
      mesh(new THREE.BoxGeometry(92, 4, BAY - 8), shelf, rack).position.set(0, y - 2, z);
      for (const x of [-46, 46]) mesh(new THREE.BoxGeometry(5, 9, BAY - 8), beam, rack).position.set(x, y - 4, z);
      for (let i = 0; i < n + 1; i++) {
        const front = i < 14, k = i % 14, col = k % 7, row = Math.floor(k / 7);
        slots.push({ b, t, i, extra: i === n, p: V(front ? -21 : 21, y + BH / 2 + row * (BH + 0.6), z + (col - 3) * 36), r: ((b * 31 + t * 17 + i * 7) % 11) / 11 - 0.5 });
      }
    });
    for (const zz of b ? [z + BAY / 2] : [z - BAY / 2, z + BAY / 2]) for (const x of [-46, 46]) mesh(new THREE.BoxGeometry(8, 190, 8), steel, rack).position.set(x, 95, zz);
  });
  const real = slots.filter((s) => !s.extra);
  const LOST = [[1, 0, 9], [2, 1, 3], [4, 0, 11]]; // физически нет на месте
  const HIDDEN = [[3, 0, 12], [5, 1, 2]]; // стоят за металлической стойкой, метка не ответила
  const UNKNOWN = [[0, 1], [2, 1], [4, 1]]; // чужие коробки на свободных местах
  const at = (l, s) => l.some(([b, t, i]) => b === s.b && t === s.t && (i === undefined || i === s.i));
  const boxes = real.concat(slots.filter((s) => s.extra && at(UNKNOWN, s)));
  const inst = new THREE.InstancedMesh(new RoundedBoxGeometry(BD, BH, BW, 2, 0.6), mat(0xffffff, { map: kraftTex, roughness: 0.85 }), boxes.length);
  inst.castShadow = inst.receiveShadow = true;
  rack.add(inst);
  boxes.forEach((s) => {
    s.base = new THREE.Color(C.kraft).offsetHSL(0, 0, s.r * 0.07);
    s.lost = !s.extra && at(LOST, s);
    s.hidden = !s.extra && at(HIDDEN, s);
    s.color = s.base.clone();
    s.k = s.extra ? 0 : 1;
  });
  const dummy = new THREE.Object3D();
  const outlines = boxes.filter((s) => s.lost).map((s) => {
    const l = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(BD, BH, BW)), new THREE.LineBasicMaterial({ color: C.bad, transparent: true, opacity: 0 }));
    l.position.copy(s.p);
    rack.add(l);
    const f = mesh(new THREE.BoxGeometry(BD, BH, BW), new THREE.MeshBasicMaterial({ color: C.bad, transparent: true, opacity: 0, depthWrite: false }), rack, false);
    f.position.copy(s.p);
    return { s, l, f };
  });
  const ground = mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.ShadowMaterial({ opacity: 0.16 }), scene);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = FY;
  const beamMat = new THREE.MeshBasicMaterial({ color: C.cobalt, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const sweep = mesh(new THREE.PlaneGeometry(130, 200), beamMat, rack, false);
  sweep.position.set(-20, 96, 0);

  // Дальность: сектор на полу от сканера вдоль стеллажа, дуги через каждые 5 м
  const SCAN = V(-150, 118, -1060); // место сканера относительно стеллажа
  const field = new THREE.Group();
  field.position.set(SCAN.x, 1.5, SCAN.z);
  field.rotation.x = -Math.PI / 2;
  rack.add(field);
  const SPAN = (42 * Math.PI) / 180, A0 = -Math.PI / 2 - (12 * Math.PI) / 180; // луч направлен на стеллаж
  const flat = (o) => new THREE.MeshBasicMaterial({ color: C.cobalt, transparent: true, opacity: 0, depthWrite: false, ...o });
  const area = mesh(new THREE.CircleGeometry(1, 64, A0, SPAN), flat(), field, false);
  const waves = [0, 1, 2].map(() => mesh(new THREE.RingGeometry(0.985, 1, 64, 1, A0, SPAN), flat(), field, false));
  const marks = [5, 10, 15, 20].map((m) => {
    const line = mesh(new THREE.RingGeometry(m * 100 - 3, m * 100 + 3, 64, 1, A0, SPAN), flat({ color: 0x6b7280 }), field, false);
    line.position.z = 0.5;
    const t = canvasTex(256, 128, (x) => { x.fillStyle = '#1b1d22'; x.font = '600 84px Geist'; x.textAlign = 'center'; x.fillText(`${m} m`, 128, 92); });
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false }));
    label.scale.set(120, 60, 1);
    const a = A0 - 0.035;
    label.position.set(Math.cos(a) * m * 100, Math.sin(a) * m * 100, 34);
    field.add(label);
    return { line, label };
  });

  // ---------- Телефон ----------
  const phone = new THREE.Group();
  mesh(new RoundedBoxGeometry(7.5, 15.6, 0.8, 8, 0.38), mat(0x1a1b1f, { roughness: 0.3, metalness: 0.3 }), phone);
  const texLoader = new THREE.TextureLoader();
  const screens = {};
  for (const [k, u] of Object.entries(IMG)) if (k.startsWith('app-')) {
    const t = (screens[k.slice(4)] = texLoader.load(u));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 16;
  }
  const rr = new THREE.Shape(), rw = 3.5, rh = 7.575, rad = 0.55;
  rr.moveTo(-rw + rad, -rh).lineTo(rw - rad, -rh).absarc(rw - rad, -rh + rad, rad, -Math.PI / 2, 0).lineTo(rw, rh - rad).absarc(rw - rad, rh - rad, rad, 0, Math.PI / 2)
    .lineTo(-rw + rad, rh).absarc(-rw + rad, rh - rad, rad, Math.PI / 2, Math.PI).lineTo(-rw, -rh + rad).absarc(-rw + rad, -rh + rad, rad, Math.PI, Math.PI * 1.5);
  const sg = new THREE.ShapeGeometry(rr, 10);
  const uv = sg.attributes.uv, sp = sg.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (sp.getX(i) + rw) / (2 * rw), (sp.getY(i) + rh) / (2 * rh));
  const screenMat = new THREE.MeshBasicMaterial({ map: screens.stock, toneMapped: false });
  mesh(sg, screenMat, phone, false).position.z = 0.42;
  phone.position.set(-2, 0, 42);
  scene.add(phone);

  // ---------- Путь коробки: приёмка, стеллаж, отгрузка, списание ----------
  const yard = new THREE.Group();
  yard.position.set(0, FY, 4200);
  scene.add(yard);
  const truck = (x, dir) => {
    const g = new THREE.Group();
    const w = mat(0xf7f8fa, { roughness: 0.5 }), rub = mat(0x222428, { roughness: 0.9 });
    const add = (s, p, m, r = 3) => { const q = mesh(new RoundedBoxGeometry(...s, 3, r), m, g); q.position.set(...p); return q; };
    add([190, 7, 120], [0, 34, 0], mat(0x3a3f49));
    add([190, 118, 5], [0, 96, -58], w, 2); add([190, 6, 120], [0, 156, 0], w, 2); add([5, 118, 120], [-93, 96, 0], w, 2);
    add([74, 100, 116], [-138, 74, 0], mat(C.cobalt, { roughness: 0.45 }), 9);
    add([4, 40, 96], [-175.5, 94, 0], mat(0x20242c, { roughness: 0.2 }), 1);
    for (const wx of [-140, 40]) for (const wz of [-46, 46]) { const c = mesh(new THREE.CylinderGeometry(19, 19, 14, 32), rub, g); c.rotation.x = Math.PI / 2; c.position.set(wx, 19, wz); }
    g.position.x = x; g.rotation.y = dir < 0 ? Math.PI : 0;
    yard.add(g); return g;
  };
  truck(-400, 1);
  const out = truck(400, -1);
  out.children[1].position.z = 58; // открытая сторона к зрителю
  const bay = new THREE.Group();
  for (const x of [-116, 116]) for (const z of [-36, 36]) mesh(new THREE.BoxGeometry(8, 200, 8), steel, bay).position.set(x, 100, z);
  for (const y of [24, 112]) {
    mesh(new THREE.BoxGeometry(224, 4, 80), shelf, bay).position.set(0, y - 2, 0);
    for (const z of [-38, 38]) mesh(new THREE.BoxGeometry(224, 9, 5), beam, bay).position.set(0, y - 4, z);
  }
  bay.position.z = -20;
  yard.add(bay);
  const crate = (x, y, z, col = C.kraft) => {
    const c = mesh(new RoundedBoxGeometry(36, 30, 36, 2, 0.6), mat(col, { map: kraftTex, roughness: 0.85 }), yard);
    c.position.set(x, y, z);
    return c;
  };
  [[-90, 39], [-50, 39], [30, 39], [70, 39], [-90, 127], [-10, 127], [70, 127], [-90, 158], [70, 70]].forEach(([x, y]) => crate(x, y, -20));
  [-460, -420].forEach((x) => crate(x, 53, -14));
  const bin = new THREE.Group();
  const bm = mat(0x7b828e, { roughness: 0.7 });
  for (const [s, p] of [[[96, 5, 66], [0, 6, 0]], [[96, 52, 4], [0, 30, -32]], [[96, 34, 4], [0, 21, 32]], [[4, 52, 66], [-47, 30, 0]], [[4, 52, 66], [47, 30, 0]]]) mesh(new THREE.BoxGeometry(...s), bm, bin).position.set(...p);
  bin.position.set(190, 0, 150);
  yard.add(bin);
  const main = crate(-380, 53, 0, 0xd9ac7a);
  const strip = mesh(new THREE.BoxGeometry(36.6, 30.6, 8), mat(C.cobalt), main);
  strip.castShadow = false;
  const old = crate(-10, 39, -20, 0xc9502f);

  // ---------- Состояние ----------
  const view = { px: -20, py: 12, pz: 60, tx: 5, ty: -4, tz: 0, shift: 0.18, lift: 0, fov: 28 };
  const st = { explode: 0, xray: 0, power: 0, signal: 0, idle: 1, yaw: 0, pitch: 0, field: 0, gap: 6, tagOn: 0, trig: 0, table: 1, hero: 1, rack: 0, reality: 0, sweep: -1, sweepOn: 0, beam: 0, phone: 0, flip: 0, yard: 0, scan: 1, red: 0, green: 0, yellow: 0, uhf: 0, reach: 0, reachOn: 0 };
  const orbit = { x: 0, y: 0, tx: 0, ty: 0 };
  let focus = null, blink = 0, count = { found: 0, missing: 0, unknown: 0, near: 0 };

  const light = () => {
    // Тени: область следует за тем, что сейчас в кадре
    const far = st.rack > 0.5 || st.yard > 0.5, r = far ? (st.yard > 0.5 ? 640 : 950) : 46;
    const c = st.yard > 0.5 ? V(0, 0, 4200) : far ? V(RX, 0, 0) : V(14, -6, 0);
    sun.target.position.copy(c);
    sun.position.copy(c).add(far ? (st.yard > 0.5 ? V(-500, 1100, 900) : V(-1100, 1100, -500)) : V(-26, 62, 40));
    if (sun.userData.r !== r) {
      sun.userData.r = r;
      Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: far ? 3600 : 180 });
      sun.shadow.normalBias = far ? 1.2 : 0.05;
      sun.shadow.camera.updateProjectionMatrix();
    }
  };

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
  }
  addEventListener('resize', resize);
  resize();

  const tmp = new THREE.Color(), GREEN = new THREE.Color(0x4fae74), RED = new THREE.Color(C.bad), AMBER = new THREE.Color(C.warn);
  let T = 0;
  function frame(dt) {
    T += dt;
    tick(dt);
    // камера
    const tall = cam.aspect < 1, fit = tall ? 1 : Math.max(1, 1.6 / cam.aspect);
    orbit.x += (orbit.tx - orbit.x) * Math.min(1, dt * 8);
    orbit.y += (orbit.ty - orbit.y) * Math.min(1, dt * 8);
    const t = V(view.tx, view.ty, view.tz), d = V(view.px, view.py, view.pz).sub(t).multiplyScalar(tall ? (st.rack > 0.5 || st.yard > 0.5 ? (st.reachOn ? 2.8 : 3.4) : 2.5) : fit);
    const s = new THREE.Spherical().setFromVector3(d);
    s.theta += orbit.x; s.phi = THREE.MathUtils.clamp(s.phi + orbit.y, 0.15, 2.4);
    cam.position.setFromSpherical(s).add(t);
    cam.lookAt(t);
    cam.fov = view.fov;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    cam.setViewOffset(w, h, tall ? 0 : -view.shift * w, tall ? -h * 0.24 : view.lift * h, w, h);
    light();

    // сканер
    scanner.visible = st.scan > 0.01;
    scanner.rotation.y = st.yaw + (st.idle ? Math.sin(T * 0.5) * 0.09 * st.idle : 0);
    scanner.rotation.z = st.pitch;
    scanner.position.set(0, Math.sin(T * 0.9) * 0.18 * st.idle, 0);
    scanner.scale.setScalar(1);
    if (st.reachOn) { // рядом со стеллажом сканер увеличен, иначе его не видно
      scanner.position.set(RX + SCAN.x, FY + SCAN.y, SCAN.z);
      scanner.scale.setScalar(8);
      scanner.rotation.y = -Math.PI / 2;
    }
    for (const [n, g] of Object.entries(parts)) {
      g.position.copy(g.userData.explode).multiplyScalar(st.explode);
      if (n === 'trigger') g.position.x -= st.trig * 1.6;
      if (n === 'uhf') { g.visible = st.uhf > 0.01; g.position.x += (1 - st.uhf) * 70; }
      if (n === 'rc522') { g.visible = st.uhf < 0.99; g.position.z += st.uhf * 60; g.scale.setScalar(Math.max(0.001, 1 - st.uhf)); }
      const f = focus && !focus.includes(n) ? 0.25 : 1;
      g.userData.f = (g.userData.f ?? 1) + (f - (g.userData.f ?? 1)) * Math.min(1, dt * 7);
      const k = 1 + (focus && focus.includes(n) ? 0.07 : 0);
      g.userData.s = (g.userData.s ?? 1) + (k - (g.userData.s ?? 1)) * Math.min(1, dt * 7);
    }
    const op = 1 - st.xray * 0.86;
    for (const m of [shellMat]) {
      const tr = op < 0.99;
      if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !tr; m.needsUpdate = true; for (const n of ['body', 'lid', 'grip', 'cap']) parts[n].children[0].castShadow = !tr; }
      m.opacity = op;
    }
    const on = blink ? (Math.sin(T * 7) > 0 ? 1 : 0) : 1;
    for (const k of ['red', 'green', 'yellow']) { ledMat[k].emissiveIntensity = st[k] * on * 1.8; ledMat[k].color.set(LED[k][1]).multiplyScalar(0.22 + 0.78 * st[k] * on); }
    ledLight.color.setRGB(st.red + st.yellow, st.green * 0.8 + st.yellow * 0.7, 0.05);
    ledLight.intensity = (st.red + st.green + st.yellow ? 7 : 0) * on * Math.max(st.red, st.green, st.yellow);
    for (const k of ['power', 'signal']) { wires[k].visible = st[k] > 0.01; wires[k].userData.m.opacity = st[k]; }
    for (const r of runners) if (wires[r.k].visible) { r.curve.getPointAt((T * 0.45 + r.o) % 1, r.dot.position); r.dot.scale.setScalar(st[r.k]); }

    // поле и метка
    hero.visible = table.visible = false;
    if (st.hero > 0.01) { hero.visible = true; hero.position.x = 9.4 + st.gap + 11.06; hero.scale.setScalar(st.hero); }
    if (st.table > 0.01) { table.visible = true; table.material.opacity = 0.2 * st.table; }
    halo.material.opacity = st.tagOn * (0.65 + 0.35 * Math.sin(T * 6));
    rings.forEach((r, i) => {
      const p = (T * 0.55 + i / 4) % 1;
      r.visible = st.field > 0.01;
      r.position.set(9.6 + p * 4.4, 2.1, 0);
      r.scale.setScalar(1.3 + p * 2.6);
      r.material.opacity = st.field * (1 - p) * 0.9;
    });

    // стеллаж
    rack.visible = st.rack > 0.01;
    if (rack.visible) {
      const front = -830 + st.sweep * 1660;
      count = { found: 0, missing: 0, unknown: 0, near: 0 };
      boxes.forEach((b, i) => {
        const passed = st.sweepOn && b.p.z < front;
        const show = b.extra ? (st.sweepOn ? 1 : 0) : b.lost ? 1 - st.reality : 1;
        b.k += (show - b.k) * Math.min(1, dt * 6);
        dummy.position.copy(b.p);
        dummy.rotation.y = b.r * 0.05;
        dummy.scale.setScalar(Math.max(0.0001, b.k));
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        const near = st.reachOn && !b.extra && b.p.distanceTo(SCAN) < st.reach;
        if (near) count.near++;
        const target = near ? GREEN : !passed ? b.base : b.extra ? AMBER : b.hidden ? RED : GREEN;
        b.color.lerp(target, Math.min(1, dt * 9));
        inst.setColorAt(i, tmp.copy(b.color));
        if (passed) b.extra ? count.unknown++ : b.lost || b.hidden ? count.missing++ : count.found++;
      });
      inst.instanceMatrix.needsUpdate = inst.instanceColor.needsUpdate = true;
      for (const o of outlines) { const v = st.sweepOn && o.s.p.z < front ? 1 : 0; o.l.material.opacity += (v - o.l.material.opacity) * Math.min(1, dt * 8); o.f.material.opacity = o.l.material.opacity * 0.35; }
      field.visible = !!st.reachOn;
      area.scale.setScalar(Math.max(0.01, st.reach));
      area.material.opacity = 0.16;
      waves.forEach((w, i) => { const p = (T * 0.35 + i / 3) % 1; w.scale.setScalar(Math.max(0.01, p * st.reach)); w.material.opacity = (1 - p) * 0.7; });
      for (const m of marks) m.line.material.opacity = 0.45;
      sweep.position.z = front;
      beamMat.opacity = st.beam * 0.28;
      sweep.visible = st.beam > 0.01;
    }
    ground.visible = st.rack > 0.3 || st.yard > 0.3;
    phone.visible = st.phone > 0.01;
    phone.scale.setScalar(Math.max(0.001, st.phone));
    phone.rotation.y = 0.2 + Math.sin(T * 0.6) * 0.03 + st.flip;
    yard.visible = st.yard > 0.01;
    renderer.render(scene, cam);
  }

  // экранная точка модуля — для подписи
  const screenOf = (name) => {
    const b = new THREE.Box3().setFromObject(parts[name]);
    const p = b.getCenter(V(0, 0, 0)).project(cam);
    return [(p.x + 1) / 2, (1 - p.y) / 2];
  };
  return {
    view, st, orbit, frame, resize, screenOf, main, old, renderer,
    setFocus: (f) => {
      focus = f;
      for (const [n, g] of Object.entries(parts)) g.traverse((o) => {
        if (!o.isMesh || o.material === shellMat) return;
        o.material.emissive?.set(f?.includes(n) && n !== 'leds' ? C.cobalt : 0);
        if (n === 'leds') for (const [k, [, c]] of Object.entries(LED)) ledMat[k].emissive.set(c);
        else o.material.emissiveIntensity = f?.includes(n) ? 0.55 : 0;
      });
    },
    setBlink: (b) => (blink = b),
    counts: () => count,
    setScreen(k) {
      if (screenMat.map === screens[k]) return;
      to(st, { flip: -Math.PI / 2 }, 0.22, { done: () => { screenMat.map = screens[k]; st.flip = Math.PI / 2 - 0.4; to(st, { flip: 0 }, 0.5); } });
    },
  };
}
