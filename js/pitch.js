// Высота голоса: YIN, сглаживание, удержание ноты, разбор спетой мелодии. Всё считается в браузере.
export const toMidi = hz => 69 + 12 * Math.log2(hz / 440);
export const toHz = m => 440 * 2 ** ((m - 69) / 12);

const FMIN = 65, FMAX = 1100;
/** YIN по окну отсчётов. → { hz, clarity 0…1, rms } (hz = 0, если тона нет) */
export function detect(raw, rate) {
  const k = Math.max(1, Math.round(rate / 24000)), n = Math.floor(raw.length / k), sr = rate / k;
  const x = detect.b?.length === n ? detect.b : (detect.b = new Float32Array(n));
  let mean = 0;
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < k; j++) s += raw[i * k + j]; mean += x[i] = s / k; }
  mean /= n; let e = 0;
  for (let i = 0; i < n; i++) { x[i] -= mean; e += x[i] * x[i]; }
  const rms = Math.sqrt(e / n);
  if (rms < .0015) return { hz: 0, clarity: 0, rms };
  const T = Math.min(Math.ceil(sr / FMIN), n >> 1), w = n - T;
  const d = detect.d?.length === T + 1 ? detect.d : (detect.d = new Float32Array(T + 1));
  d[0] = 1; let run = 0;
  for (let t = 1; t <= T; t++) {
    let s = 0;
    for (let i = 0; i < w; i++) { const q = x[i] - x[i + t]; s += q * q; }
    run += s; d[t] = run ? s * t / run : 1;
  }
  const t0 = Math.max(2, Math.floor(sr / FMAX)); let tau = 0;
  for (let t = t0; t < T; t++) if (d[t] < .14) { while (t + 1 < T && d[t + 1] < d[t]) t++; tau = t; break; }
  if (!tau) { let best = 1; for (let t = t0; t < T; t++) if (d[t] < best) { best = d[t]; tau = t; } if (best > .3) return { hz: 0, clarity: 1 - best, rms }; }
  const a = d[tau - 1], b = d[tau], c = d[tau + 1] ?? b, den = a - 2 * b + c;
  return { hz: sr / (tau + (den ? (a - c) / (2 * den) : 0)), clarity: 1 - b, rms };
}

/** Сырые оценки → устойчивый голос: порог шума, медиана, защита от скачков на октаву. */
export class Tracker {
  constructor() { this.reset(); }
  reset() { this.h = []; this.floor = .004; this.sil = 0; }
  push(t, { hz, clarity, rms }) {
    const loud = rms > Math.max(.005, this.floor * 2.2);
    const v = loud && hz > 0 && clarity > .8;
    if (!v) this.floor += (Math.min(rms, .03) - this.floor) * .04;
    if (!v) { if (++this.sil > 2) this.h = []; return { t, midi: null, rms }; }
    this.sil = 0; let m = toMidi(hz);
    const prev = this.h.length >= 3 ? med(this.h) : null;
    if (prev != null && Math.abs(Math.abs(m - prev) - 12) < .8 && (this.jump = (this.jump || 0) + 1) < 6) m += m > prev ? -12 : 12;
    else this.jump = 0;
    this.h.push(m); if (this.h.length > 5) this.h.shift();
    return { t, midi: this.h.length < 3 ? null : med(this.h), rms };
  }
}
export const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; };

/** Отклонение от цели в полутонах; октава не важна — мужской и женский голос поют одну ноту по-разному. */
export function diff(m, target) {
  const d = m - target;
  return Math.abs(d) <= 7 ? d : ((d % 12) + 18) % 12 - 6;
}

/** Ждём, пока голос продержится на цели need секунд. Паузы на вдох не сбрасывают результат, вибрато усредняется. */
export class Hold {
  constructor(target, { tol = 55, need = .6, rearm = false } = {}) {
    Object.assign(this, { target, tol: tol / 100, need, wait: rearm ? .7 : 0 });
    this.buf = []; this.acc = 0; this.last = null; this.off = 0; this.wrong = 0; this.gap = 0;
  }
  feed(fr) {
    const dt = this.last == null ? 0 : Math.min(.1, fr.t - this.last); this.last = fr.t;
    this.peak = Math.max((this.peak || 0) * .97, fr.rms);
    if (fr.midi == null) {
      this.gap += dt; if (this.gap > .06) this.wait = 0;
      if (this.gap > .15) this.buf = [];
      return { state: 'silent', progress: this.acc / this.need, done: false };
    }
    this.gap = 0;
    if (this.wait > 0) { if (fr.rms < this.peak * .5) this.wait = 0; else { this.wait -= dt; return { state: 'wait', progress: 0, done: false }; } }
    this.buf.push([fr.t, diff(fr.midi, this.target)]);
    while (this.buf[0][0] < fr.t - .3) this.buf.shift();
    const d = this.buf.reduce((s, b) => s + b[1], 0) / this.buf.length, ok = Math.abs(d) <= this.tol;
    if (this.buf.length < 3 || fr.t - this.buf[0][0] < .1) return { state: 'wait', d, progress: this.acc / this.need, done: false };
    if (ok) { this.acc += dt; this.wrong = 0; } else { this.acc = Math.max(0, this.acc - dt * .7); this.wrong += dt; }
    this.off = d;
    return { state: ok ? 'ok' : d > 0 ? 'high' : 'low', d, wrong: this.wrong, progress: Math.min(1, this.acc / this.need), done: this.acc >= this.need };
  }
}

/** Кадры голоса → спетые ноты [{ t0, t1, midi }]. Переходы между нотами и короткие срывы отбрасываются. */
export function segment(frames, { jump = .7, minLen = .13, gap = .1, conf = .09 } = {}) {
  const segs = []; let cur = null, cand = [], lastV = null, peak = 0, dip = false;
  const close = () => { if (cur) segs.push(cur); cur = null; cand = []; };
  for (const fr of frames) {
    if (fr.midi == null) { if (cur && fr.t - lastV > gap) close(); continue; }
    lastV = fr.t; peak = Math.max(peak * .96, fr.rms || 0);
    if (cur && fr.rms) { if (fr.rms < peak * .4) dip = true; else if (dip && fr.rms > peak * .7) { dip = false; if (fr.t - cur.t0 > minLen) close(); } }
    if (!cur) { cur = { fr: [fr] }; cur.t0 = fr.t; continue; }
    const m = med(cur.fr.slice(-14).map(x => x.midi));
    if (Math.abs(fr.midi - m) > jump) {
      if (cand.length && Math.abs(fr.midi - cand.at(-1).midi) > 1.5) cand = [];
      cand.push(fr);
      if (fr.t - cand[0].t >= conf) { const c = cand; close(); cur = { fr: c, t0: c[0].t }; }
    } else { cand = []; cur.fr.push(fr); }
  }
  close();
  return segs.map(s => {
    const f = s.fr, t1 = f.at(-1).t, len = t1 - s.t0;
    // середина ноты: без подъезда в начале и спада в конце
    const mid = f.filter(x => x.t >= s.t0 + Math.min(.12, len * .3) && x.t <= t1 - Math.min(.08, len * .15));
    const v = (mid.length ? mid : f).map(x => x.midi), c = med(v);
    return { t0: s.t0, t1, midi: c, spread: Math.max(...v) - Math.min(...v) };
  }).filter(s => s.t1 - s.t0 >= minLen)
    // подъезд: короткий кусок, из которого голос сразу переехал в долгую ноту
    .filter((s, i, a) => !(s.t1 - s.t0 < .2 && s.spread > .6 && a[i + 1] && a[i + 1].t0 - s.t1 < .06));
}

function dp(targets, segs, off) {
  const n = targets.length, m = segs.length, D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(1e9)), B = D.map(r => new Array(r.length));
  D[0][0] = 0;
  const set = (i, j, c, b) => { if (c < D[i][j]) { D[i][j] = c; B[i][j] = b; } };
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const c = D[i][j]; if (c > 1e8) continue;
    if (i < n) set(i + 1, j, c + 1.3, 'skip');
    if (j < m) set(i, j + 1, c + (segs[j].t1 - segs[j].t0 < .22 ? .25 : .8), 'extra');
    if (i < n && j < m) set(i + 1, j + 1, c + Math.min(1.6, Math.abs(segs[j].midi - off - targets[i]) * .9), 'match');
    // две одинаковые ноты подряд спеты слитно
    if (i < n && i > 0 && j > 0 && targets[i] === targets[i - 1] && (B[i][j] === 'match' || B[i][j] === 'cont')) set(i + 1, j, c + .15, 'cont');
  }
  const map = []; let i = n, j = m;
  while (i || j) { const b = B[i][j]; if (b === 'match') map[--i] = --j; else if (b === 'cont') map[--i] = j - 1; else if (b === 'skip') map[--i] = null; else j--; }
  return { cost: D[n][m], map };
}

/**
 * Сравнить спетое с мелодией. targets — высоты (MIDI), beats — длительности в долях.
 * offset — общий сдвиг строя: мелодия может быть верной, но чуть ниже или от другой ноты.
 */
export function judge(targets, beats, segs, { tol = 55 } = {}) {
  if (!segs.length) return { empty: true, notes: targets.map(() => ({ hit: false })), hits: 0, offset: 0 };
  let best = null;
  const oct = 12 * Math.round((med(segs.map(s => s.midi)) - med(targets)) / 12);
  for (const o of [oct, oct - 12, oct + 12]) for (let k = -12; k <= 12; k++) {
    const r = dp(targets, segs, o + k * .5), c = r.cost + Math.abs(k * .5) * .22 + (o !== oct ? .1 : 0);
    if (!best || c < best.c - 1e-9) best = { c, off: o + k * .5, oct: o, map: r.map };
  }
  // уточняем сдвиг по совпавшим нотам
  const ds = best.map.map((j, i) => j == null ? null : segs[j].midi - targets[i] - best.off).filter(d => d != null && Math.abs(d) < .9);
  const fine = ds.length ? med(ds) : 0, abs = best.off + fine - best.oct, comp = Math.abs(abs) < .3 ? 0 : abs;
  const notes = best.map.map((j, i) => {
    if (j == null) return { hit: false, missed: true };
    const d = segs[j].midi - best.oct - targets[i] - comp;
    return { hit: Math.abs(d) * 100 <= tol, d, seg: j };
  });
  const hits = notes.filter(n => n.hit).length, on = [], bt = []; let t = 0;
  // ритм: отношение промежутков между началами нот к записанным, темп — любой
  notes.forEach((n, i) => { if (n.seg != null && (i === 0 || notes[i - 1].seg !== n.seg)) { on.push([i, segs[n.seg].t0]); bt.push(t); } t += beats[i]; });
  const dur = []; let unit = null;
  if (on.length >= 3) {
    const r = on.slice(1).map((o, i) => (o[1] - on[i][1]) / (bt[i + 1] - bt[i])); unit = med(r);
    r.forEach((v, i) => { const q = v / unit; if (q < .6) dur.push({ i: on[i][0], short: true }); else if (q > 1.75) dur.push({ i: on[i][0], short: false }); });
    const L = on.at(-1); if (L[0] === targets.length - 1) { const s = segs[notes[L[0]].seg]; if (beats.at(-1) >= 2 && (s.t1 - s.t0) < unit * beats.at(-1) * .4) dur.push({ i: L[0], short: true }); }
  }
  return { notes, hits, offset: comp, dur, unit, extra: segs.length - new Set(notes.map(n => n.seg).filter(s => s != null)).size };
}

/**
 * Пение в темпе: каждая нота сверяется со своим отрезком времени. starts и lens — секунды, frames — [{ t, midi }].
 * Небольшое опоздание всего голоса (lag) и другой строй (offset) не считаются ошибками нот.
 */
export function judgeTimed(targets, starts, lens, frames, { tol = 55 } = {}) {
  const fr = frames.filter(f => f.midi != null), n = targets.length; if (fr.length < 5) return { empty: true, notes: targets.map(() => ({ hit: false, missed: true })), hits: 0, offset: 0, lag: 0 };
  let best = null;
  for (let lag = 0; lag <= .5; lag += .08) {
    const ds = targets.map((m, i) => { const a = starts[i] + lag + Math.min(.18, lens[i] * .25), b = starts[i] + lag + lens[i] - .03, v = fr.filter(f => f.t >= a && f.t <= b).map(f => diff(f.midi, m)); return v.length < Math.max(4, (b - a) * 10) ? null : med(v); /* звучала хотя бы пятую часть */ });
    const heard = ds.filter(d => d != null), mid = heard.length ? med(heard) : 0;
    for (const off of [0, mid]) {
      const hits = ds.filter(d => d != null && Math.abs(d - off) * 100 <= tol).length; if (off && (Math.abs(off) < .4 || hits < Math.max(2, n * .75))) continue;
      const sc = hits + heard.length * .01 - lag * .1 - (off ? .5 : 0); if (!best || sc > best.sc + 1e-9) best = { sc, ds, off, lag, hits };
    }
  }
  return { notes: best.ds.map(d => d == null ? { hit: false, missed: true } : { hit: Math.abs(d - best.off) * 100 <= tol, d: d - best.off }), hits: best.hits, offset: best.off, lag: best.lag };
}

/** Простукивание ритма. on — начала нот в долях, taps — секунды, beat — длина доли. Общая задержка и небольшой сдвиг темпа не важны. */
export function judgeTaps(on, taps, beat, tol = .3) {
  const n = on.length;
  if (taps.length !== n) return { ok: false, count: Math.sign(taps.length - n), got: taps.length, notes: [] };
  if (n < 2) return { ok: true, count: 0, notes: [true], ratio: 1 };
  const mx = on.reduce((a, b) => a + b) / n, my = taps.reduce((a, b) => a + b) / n; let sxy = 0, sxx = 0;
  on.forEach((x, i) => { sxy += (x - mx) * (taps[i] - my); sxx += (x - mx) ** 2; });
  const b = sxy / sxx, ratio = b / beat, res = on.map((x, i) => (taps[i] - my - b * (x - mx)) / b);
  const gaps = on.slice(1).map((x, i) => (taps[i + 1] - taps[i]) / b / (x - on[i]));
  const w = gaps.map((g, i) => Math.abs(Math.log(g)) * Math.min(1, on[i + 1] - on[i])), bad = w.indexOf(Math.max(...w));
  const long = gaps.filter((g, i) => on[i + 1] - on[i] >= 1), even = !long.length || Math.max(...long) / Math.min(...long) < 1.65;
  const ok = b > 0 && even && res.every(r => Math.abs(r) <= tol) && gaps.every(g => g > .5 && g < 1.8) && ratio > .55 && ratio < 1.8;
  return { ok, count: 0, notes: res.map(r => Math.abs(r) <= tol), ratio, bad: ok ? null : { i: bad, short: gaps[bad] < 1 } };
}
