// Крошечный движок анимаций: одно свойство — одна активная анимация, новая заменяет старую.
const live = new Map();
export const cfg = { instant: false };
export const ease = {
  io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  out: (t) => 1 - (1 - t) ** 4,
};
export function to(obj, props, dur = 1, { delay = 0, e = ease.io, done } = {}) {
  let m = live.get(obj);
  if (!m) live.set(obj, (m = new Map()));
  for (const [k, v] of Object.entries(props)) {
    if (cfg.instant) { m.delete(k); obj[k] = v; }
    else m.set(k, { from: null, to: v, t: -delay, dur, e, done });
  }
  if (cfg.instant) done?.();
}
export function tick(dt) {
  for (const [obj, m] of live) {
    for (const [k, a] of m) {
      a.t += dt;
      if (a.t < 0) continue;
      if (a.from === null) a.from = obj[k];
      const p = Math.min(1, a.t / a.dur);
      obj[k] = a.from + (a.to - a.from) * a.e(p);
      if (p === 1) { m.delete(k); a.done?.(); }
    }
    if (!m.size) live.delete(obj);
  }
}
