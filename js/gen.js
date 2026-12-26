// Генерация ритмов и мелодий. Мелодия строится как фраза: мотив, его повтор, устойчивое окончание.
import { note, pitch, parse, sig, sung, total } from './music.js';

export const rnd = { f: Math.random };
export const R = n => Math.floor(rnd.f() * n);
export const pick = a => a[R(a.length)];
export const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = R(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const weighted = (a, w) => { const s = a.map(w), t = s.reduce((x, y) => x + y, 0); let r = rnd.f() * t; for (let i = 0; i < a.length; i++) if ((r -= s[i]) <= 0) return a[i]; return a.at(-1); };

// Такты по ступеням трудности ритма. R — пауза-четверть, r — половинная пауза.
export const CELLS = {
  4: { 1: ['q q q q'], 2: ['q q h', 'h q q', 'h h'], 3: ['w', 'h. q'], 4: ['q q q R', 'q R q R', 'h q R', 'q q R q'], 5: ['e e q q q', 'q q e e q', 'e e e e q q', 'e e q h', 'q e e h'], 6: ['q. e q q', 'q. e h', 'h r', 'h q. e'] },
  3: { 1: ['q q q'], 2: ['h q'], 3: ['h.', 'q q q'], 4: ['q q R', 'h R'], 5: ['e e q q', 'q e e q', 'h e e'], 6: ['q. e q', 'e e e e q'] },
};
const ENDS = { 4: { 1: ['q q q q'], 2: ['q q h', 'h h'], 3: ['w', 'q q h', 'h h'], 4: ['h q R', 'q q h', 'w'], 5: ['q q h', 'e e q h', 'w'], 6: ['q. e h', 'q q h', 'w'] }, 3: { 1: ['q q q'], 2: ['h q', 'h.'], 3: ['h.'], 4: ['h R', 'h.'], 5: ['h.'], 6: ['h.'] } };
const DV = { w: 4, 'h.': 3, h: 2, 'q.': 1.5, q: 1, e: .5 };
const cell = s => s.split(' ').map(x => x === 'R' ? { rest: true, d: 1 } : x === 'r' ? { rest: true, d: 2 } : { d: DV[x] });

/** Ритмический рисунок: массив тактов. В нём обязательно есть новая для ступени фигура. */
export function rhythmBars({ tier = 1, meter = 4, bars = 1, focus = true }) {
  const C = CELLS[meter], known = []; for (let t = 1; t <= tier; t++) known.push(...C[t]);
  const out = [];
  for (let b = 0; b < bars; b++) {
    if (b === bars - 1 && bars > 1) out.push(pick(ENDS[meter][tier]));
    else if (b === 0) out.push(focus && rnd.f() < .75 ? pick(C[tier]) : pick(known));
    else out.push(b === 2 || rnd.f() < .4 ? out[0] : pick(known));
  }
  return out.map(cell);
}
/** Упражнение на ритм — ноты на одной высоте. */
export function rhythm(o) { return rhythmBars(o).flat().map(c => c.rest ? { rest: true, d: c.d } : note('B4', c.d)); }

const deg = (id, tonic) => ((pitch(id).step - pitch(tonic).step) % 7 + 7) % 7;
const STABLE = [0, 2, 4];

/** Насколько последовательность похожа на песню, а не на случайные ноты. Меньше — лучше. */
export function roughness(ids, { tonic, leap = 1, pool, strong = [], open = false }) {
  const s = ids.map(i => pitch(i).step), n = s.length; let c = 0, rep = 0, leaps = 0, turns = 0;
  for (let i = 1; i < n; i++) {
    const d = s[i] - s[i - 1], a = Math.abs(d);
    if (a > leap) return 99;
    if (a === 0) { rep++; if (i > 1 && s[i - 2] === s[i]) c += 2; }
    if (a >= 2) {
      leaps++; if (!STABLE.includes(deg(ids[i], tonic)) && a > 2) c += 1.5;
      if (a > 2 && i + 1 < n) { const q = s[i + 1] - s[i]; if (Math.sign(q) === Math.sign(d) || Math.abs(q) > 2) c += 2; }
      if (i > 1 && Math.abs(s[i - 1] - s[i - 2]) >= 2 && a > 2) c += 2;
    }
    if (i > 1 && d && s[i - 1] - s[i - 2] && Math.sign(d) !== Math.sign(s[i - 1] - s[i - 2])) turns++;
    if (Math.abs(pitch(ids[i]).midi - pitch(ids[i - 1]).midi) === 6) c += 5;    // тритон
  }
  c += Math.max(0, rep - n * .3) * 1.2 + Math.max(0, turns - n * .45) * 1.2;
  if (leap >= 2) c += Math.abs(leaps - n * (leap > 2 ? .25 : .18)) * .5;
  if (open ? !STABLE.includes(deg(ids[n - 1], tonic)) : deg(ids[n - 1], tonic) !== 0) c += open ? 2 : 6;
  const last = Math.abs(s[n - 1] - s[n - 2]); if (last === 0) c += 1; else if (last > 1) c += deg(ids[n - 2], tonic) === 4 ? .4 : 1.2;
  if (!STABLE.includes(deg(ids[0], tonic))) c += 2.5;
  strong.forEach(i => { if (i && i < n && !STABLE.includes(deg(ids[i], tonic))) c += .35; });
  const u = new Set(s).size; c += Math.max(0, Math.min(pool.length, Math.ceil(n * .55)) - u) * .9;
  const top = Math.max(...s); c += Math.max(0, s.filter((v, i) => v === top && s[i - 1] !== top).length - 2) * .5;
  return c;
}

function walk(pool, n, leap, start) {
  let k = start, dir = rnd.f() < .6 ? 1 : -1; const out = [k];
  while (out.length < n) {
    if (rnd.f() < .28) dir = -dir;
    if (k + dir < 0 || k + dir >= pool.length) dir = -dir;
    const x = rnd.f(), j = x < .1 ? 0 : leap > 1 && x < .3 ? 2 : leap > 2 && x < .4 ? 1 + R(leap) : 1;
    k = Math.max(0, Math.min(pool.length - 1, k + dir * j)); out.push(k);
  }
  return out;
}

/**
 * Мелодия. pool — ноты по возрастанию, tonic — тоника (в любой октаве), leap — наибольший шаг в ступенях,
 * n (без тактов) или bars/meter/tier (с ритмом), avoid — подписи недавних мелодий, чтобы не повторяться.
 */
export function melody({ pool, tonic, leap = 1, n, bars, meter = 4, tier = 1, avoid = [], open = false }) {
  let best = null;
  for (let tr = 0; tr < 260; tr++) {
    let cells = null, len = n;
    if (bars) { if (!best || tr % 26 === 0) melody.c = rhythmBars({ tier, meter, bars, focus: rnd.f() < .7 }); cells = melody.c; len = cells.flat().filter(c => !c.rest).length; if (len < 3) continue; }
    const st = pool.map((p, i) => i).filter(i => STABLE.includes(deg(pool[i], tonic)));
    let idx;
    if (cells && bars >= 2) {
      // мотив первого такта возвращается: точно, выше или ниже на ступень
      const parts = []; idx = [];
      cells.forEach((c, b) => {
        const m = c.filter(x => !x.rest).length, prev = parts.findIndex((p, q) => q !== b - 0 && p.length === m && JSON.stringify(cells[q]) === JSON.stringify(c));
        let part;
        if (prev >= 0 && rnd.f() < .75) { const sh = pick([0, 1, -1, -1]); part = parts[prev].map(k => k + sh); if (part.some(k => k < 0 || k >= pool.length)) part = parts[prev]; }
        else part = walk(pool, m, leap, b ? Math.max(0, Math.min(pool.length - 1, idx.at(-1) + pick([1, -1]))) : pick(st));
        parts.push(part); idx.push(...part);
      });
    } else idx = walk(pool, len, leap, pick(st));
    // приводим окончание к тонике
    if (!open) {
    const ends = pool.map((p, i) => i).filter(i => deg(pool[i], tonic) === 0);
    const e = ends.reduce((a, b) => Math.abs(b - idx.at(-1)) < Math.abs(a - idx.at(-1)) ? b : a);
    idx[len - 1] = e; if (len > 3 && Math.abs(idx[len - 2] - e) !== 1) idx[len - 2] = Math.min(pool.length - 1, Math.max(0, e + (rnd.f() < .7 || e === 0 ? 1 : -1)));
    }
    const ids = idx.map(i => pool[i]);
    let strong = [], out, t = 0, k = 0;
    if (cells) { out = cells.flat().map(c => { if (!c.rest && t % meter === 0) strong.push(k); t += c.d; return c.rest ? { rest: true, d: c.d } : note(ids[k++], c.d); }); }
    else out = ids.map((id, i) => note(id, i === len - 1 ? 2 : 1));
    const c = roughness(ids, { tonic, leap, pool, strong, open }) + rnd.f() * (open ? 2.5 : .8) + (avoid.includes(sig(out)) ? 3 : 0);
    if (!best || c < best.c) best = { c, out };
  }
  return best.out;
}

/** Похожие, но другие варианты записи — для вопроса «что прозвучало?». */
export function variants(notes, pool, count = 1) {
  const res = [], base = notes.map(n => n.id), seen = new Set([base.join()]);
  const pi = base.map(b => pool.indexOf(b));
  for (let t = 0; t < 200 && res.length < count; t++) {
    let v;
    const x = rnd.f();
    if (x < .3) v = [...pi].reverse();
    else if (x < .6) { const a = pi[0]; v = pi.map(k => 2 * a - k); }
    else { v = [...pi]; const i = 1 + R(v.length - 1); v[i] += pick([-2, -1, 1, 2]); }
    if (v.some(k => k < 0 || k >= pool.length)) continue;
    const ids = v.map(k => pool[k]); if (seen.has(ids.join())) continue;
    seen.add(ids.join()); res.push(ids.map((id, i) => note(id, notes[i].d)));
  }
  return res;
}
/** Другой ритм в том же размере. */
export function otherRhythm(notes, o) {
  for (let i = 0; i < 60; i++) { const r = rhythm({ ...o, focus: i % 2 }); if (sig(r) !== sig(notes) && Math.abs(total(r) - total(notes)) < .01) return r; }
  return parse(o.meter === 3 ? 'B4h B4q '.repeat(o.bars || 1) : 'B4h B4h '.repeat(o.bars || 1));
}
export const direction = notes => { const s = sung(notes), d = s.at(-1).midi - s[0].midi; return Math.sign(d); };
