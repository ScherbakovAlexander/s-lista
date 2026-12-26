// Музыкальная теория: ноты, длительности, разбор записи, подгонка под голос.
export const NAMES = ['до', 'ре', 'ми', 'фа', 'соль', 'ля', 'си'];
const SEMI = [0, 2, 4, 5, 7, 9, 11], LET = 'CDEFGAB';
const DUR = { w: 4, h: 2, q: 1, e: .5, s: .25 };
export const KEYS = { C: {}, G: { F: 1 }, F: { B: -1 } };

const cache = {};
/** 'F#4' → { id, step, acc, midi }. step — номер ступени без знаков: C4 = 28, нижняя линейка E4 = 30. */
export function pitch(id) {
  if (cache[id]) return cache[id];
  const m = /^([A-G])([#b]?)(\d)$/.exec(id);
  if (!m) throw new Error('Нота? ' + id);
  const i = LET.indexOf(m[1]), o = +m[3], acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return cache[id] = { id, letter: m[1], step: o * 7 + i, acc, midi: 12 * (o + 1) + SEMI[i] + acc };
}
export const midi = id => pitch(id).midi;
export const name = id => { const p = pitch(id); return NAMES[p.step % 7] + (p.acc > 0 ? '-диез' : p.acc < 0 ? '-бемоль' : ''); };
export const fullName = id => name(id) + ({ 3: ' малой октавы', 4: '', 5: ' второй октавы' }[Math.floor(pitch(id).step / 7)] ?? '');
export const cap = s => s[0].toUpperCase() + s.slice(1);

const ORD = ['первой', 'второй', 'третьей', 'четвёртой', 'пятой'];
/** Словами: где нота стоит на стане. */
export function place(id) {
  const k = pitch(id).step - 30;
  if (k === -4) return 'на второй добавочной линейке под станом';
  if (k === -3) return 'под добавочной линейкой, ниже стана';
  if (k === -2) return 'на маленькой добавочной линейке под станом';
  if (k === -1) return 'сразу под первой линейкой';
  if (k === 9) return 'сразу над пятой линейкой';
  if (k > 9) return 'выше стана';
  if (k % 2 === 0) return 'на ' + ORD[k / 2] + ' линейке';
  const a = (k - 1) / 2;
  return `между ${ORD[a]} и ${ORD[a + 1]} линейками`;
}

/** 'C4q D4e. Rq' → [{ id, midi, step, acc, d, rest }]; w h q e — целая, половинная, четвертная, восьмая. */
export function parse(str) {
  return str.replace(/\|/g, ' ').trim().split(/\s+/).map(t => {
    const m = /^(R|[A-G][#b]?\d)([whqes])(\.?)$/.exec(t);
    if (!m) throw new Error('Запись? ' + t);
    const d = DUR[m[2]] * (m[3] ? 1.5 : 1);
    return m[1] === 'R' ? { rest: true, d } : { id: m[1], ...pick(pitch(m[1])), d };
  });
}
const pick = ({ midi, step, acc }) => ({ midi, step, acc });
export const note = (id, d = 1) => ({ id, ...pick(pitch(id)), d });
export const sung = notes => notes.filter(n => !n.rest);
export const sig = notes => notes.map(n => (n.rest ? 'R' : n.id) + n.d).join(' ');
/** Начала нот в долях. */
export function onsets(notes) { let t = 0; return notes.map(n => { const o = t; t += n.d; return o; }); }
export const total = notes => notes.reduce((s, n) => s + n.d, 0);

/** Насколько полутонов сдвинуть звучание, чтобы октава до–до легла в середину удобного диапазона. */
export function baseShift({ lo, hi }) {
  const s = Math.round((lo + hi) / 2 - 66);
  for (const k of [0, -12]) if (Math.abs(s - k) <= 3) return k;
  return s;
}
/** Сдвиг для конкретной мелодии: обычный, если она помещается в голос; иначе ближайший подходящий. */
export function fitShift(notes, base, { lo, hi }) {
  const m = sung(notes).map(n => n.midi), a = Math.min(...m), b = Math.max(...m);
  if (b - a > hi - lo) return Math.round((lo + hi) / 2 - (a + b) / 2);
  if (a + base < lo) return lo - a;
  if (b + base > hi) return hi - b;
  return base;
}
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
}
const RU = ['до', 'до-диез', 'ре', 'ми-бемоль', 'ми', 'фа', 'фа-диез', 'соль', 'ля-бемоль', 'ля', 'си-бемоль', 'си'];
const OCT = { 1: 'контроктавы', 2: 'большой октавы', 3: 'малой октавы', 4: 'первой октавы', 5: 'второй октавы', 6: 'третьей октавы' };
export const midiName = m => { m = Math.round(m); return RU[((m % 12) + 12) % 12] + ' ' + (OCT[Math.floor(m / 12) - 1] || ''); };
