// Прогресс, интервальное повторение, подбор трудности и план занятия. Без DOM — проверяется тестами.
import { pitch, note, baseShift, fitShift, sig, sung, name } from './music.js';
import { melody, rhythm, otherRhythm, variants, pick, weighted, shuffle, rnd, R } from './gen.js';
import { SONGS, song } from './songs.js';

/** Порядок знакомства с нотами. */
export const ORDER = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F#4', 'Bb4', 'F5', 'G5', 'B3', 'A3'];
export const SKILLS = { read: 'Чтение нот', hear: 'Различение высоты', match: 'Слух и запись', pitch: 'Повторение звука', echo: 'Повторение мелодий', leap: 'Интервалы голосом', rread: 'Чтение ритма', rtap: 'Исполнение ритма', sight: 'Пение с листа' };
export const AREAS = [
  { t: 'Чтение нот', k: ['read'], d: 'Узнавать ноты на стане' },
  { t: 'Музыкальный слух', k: ['hear', 'match'], d: 'Слышать, куда идёт мелодия' },
  { t: 'Ритм', k: ['rread', 'rtap'], d: 'Читать и простукивать длительности' },
  { t: 'Интонация', k: ['pitch', 'echo', 'leap'], d: 'Попадать голосом в ноту' },
  { t: 'Пение с листа', k: ['sight'], d: 'Петь по нотам незнакомую мелодию' },
];
export const STAGES = ['Звук и нота', 'Первые мелодии', 'Гамма и ритм', 'Интервалы', 'Самостоятельное чтение', 'Закрепление'];
export const STAGE_TEXT = [
  'Первые ноты на стане, высокие и низкие звуки, ровный ритм.',
  'Пять нот, движение мелодии вверх и вниз, короткие фразы.',
  'Все семь нот октавы, паузы и восьмые.',
  'Скачки между нотами и возвращение к главной ноте.',
  'Незнакомые мелодии без сопровождения, диезы и бемоли.',
  'Простые произведения с листа и повторение пройденного.',
];

/** Ступени пения с листа. notes — сколько нот нужно знать, tier — какой ритм освоен. */
export const SIGHT = [null,
  { notes: 3, pool: 3, n: [3, 4], open: true, leap: 1, t: 'три соседние ноты' },
  { notes: 3, pool: 3, n: [4, 5, 6], open: true, leap: 1, t: 'пять нот рядом' },
  { notes: 5, pool: 5, n: [5, 6], leap: 1, t: 'мелодии в пределах пяти нот' },
  { notes: 5, pool: 5, bars: 2, tier: 2, leap: 1, t: 'два такта, четвертные и половинные' },
  { notes: 5, pool: 5, bars: 2, tier: 2, leap: 2, t: 'первые шаги через ноту' },
  { notes: 6, pool: 6, bars: 2, tier: 3, leap: 2, waltz: true, t: 'разные размеры' },
  { notes: 8, pool: 8, bars: 2, tier: 4, leap: 2, dur: true, waltz: true, t: 'октава и паузы' },
  { notes: 8, pool: 8, bars: 3, tier: 5, leap: 2, dur: true, waltz: true, t: 'восьмые ноты' },
  { notes: 8, pool: 8, bars: 4, tier: 5, leap: 4, dur: true, waltz: true, t: 'скачки на кварту и квинту' },
  { notes: 12, keys: ['G', 'F'], bars: 4, tier: 5, leap: 3, dur: true, waltz: true, t: 'диезы и бемоли при ключе' },
  { notes: 12, keys: ['G', 'F', 'Dm'], bars: 4, tier: 6, leap: 4, dur: true, waltz: true, t: 'разные тональности' },
  { notes: 12, keys: ['C', 'G', 'F', 'Dm'], bars: 6, tier: 6, leap: 4, dur: true, waltz: true, t: 'длинные мелодии' },
];
export const TOP = SIGHT.length - 1;
const KEYPOOL = {
  C: { key: 'C', tonic: 'C4', pool: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'] },
  G: { key: 'G', tonic: 'G4', pool: ['D4', 'E4', 'F#4', 'G4', 'A4', 'B4', 'C5', 'D5'] },
  F: { key: 'F', tonic: 'F4', pool: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'Bb4', 'C5'] },
  Dm: { key: 'F', tonic: 'D4', pool: ['D4', 'E4', 'F4', 'G4', 'A4', 'Bb4', 'C5', 'D5'] },
};
export const tonicOf = k => KEYPOOL[k].tonic;

const DAY = 864e5;
export const today = (now = Date.now()) => { const d = new Date(now); return d.getFullYear() * 1e4 + (d.getMonth() + 1) * 100 + d.getDate(); };
const skill = () => ({ lv: .1, n: 0, hist: [] });

export function fresh() {
  return {
    v: 1, created: Date.now(), diag: false, range: { lo: 53, hi: 69 }, shift: null, mic: null,
    notes: {}, skills: Object.fromEntries(Object.keys(SKILLS).map(k => [k, skill()])),
    tier: 1, tierRun: [], sight: { lv: 1, help: 1, run: 0, miss: 0, days: [] }, cards: {}, songs: {}, confuse: {},
    recent: [], sessions: 0, days: [], last: null, session: null, lastSkill: null,
    set: { text: 1, staff: 1, tol: 1, bpm: 66, tick: true, labels: false, speakers: false },
  };
}
/** Дополняет сохранённый прогресс недостающими полями; чужой файл — ошибка. */
export function revive(o) {
  if (!o || typeof o !== 'object' || o.v !== 1 || typeof o.notes !== 'object' || typeof o.skills !== 'object') throw new Error('Это не файл прогресса «С листа»');
  const f = fresh(), s = { ...f, ...o, set: { ...f.set, ...o.set }, sight: { ...f.sight, ...o.sight }, skills: { ...f.skills, ...o.skills } };
  for (const id in s.notes) if (!ORDER.includes(id)) delete s.notes[id];
  s.sight.lv = Math.min(TOP, Math.max(1, s.sight.lv | 0)); s.sight.help = Math.min(4, Math.max(1, s.sight.help | 0));
  s.tier = Math.min(6, Math.max(1, s.tier | 0));
  if (!(s.range?.hi > s.range?.lo)) s.range = f.range;
  return s;
}

export class Engine {
  constructor(state, save = () => {}, clock = Date.now) { this.s = state || fresh(); this.save = save; this.now = clock; }

  // ——— голос ———
  get shift() { return this.s.shift ?? baseShift(this.s.range); }
  shiftFor(notes) { return fitShift(notes, this.shift, this.s.range); }
  /** Допуск интонации в центах: от 60 у новичка до 35. */
  get tol() { return Math.round((60 - 25 * Math.max(this.s.skills.pitch.lv, this.s.skills.sight.lv * .8)) * this.s.set.tol); }

  // ——— ноты ———
  known() { return ORDER.filter(id => this.s.notes[id]); }
  pool() { return this.known().sort((a, b) => pitch(a).midi - pitch(b).midi); }
  nextNote() { return ORDER.find(id => !this.s.notes[id]); }
  introduce(id) { this.s.notes[id] = { n: 0, last5: [], s: .4, due: this.now(), run: 0, days: [], born: this.now() }; }
  firm(id) { const x = this.s.notes[id]; if (!x || x.n < 4) return false; const g = x.last5.filter(Boolean).length; return g >= Math.min(4, x.last5.length) || (x.n >= 12 && g >= 3); }
  /** Новую ноту даём, когда все прежние узнаются уверенно, и не раньше чем дойдёт очередь по пению. */
  canAdd(limitAhead = 3) {
    const k = this.known(); if (k.length < 3) return true;
    if (!this.nextNote() || !k.every(id => this.firm(id))) return false;
    const lv = this.s.sight.lv, need = SIGHT[lv].notes, next = SIGHT[Math.min(TOP, lv + 1)].notes; return k.length < Math.max(need + limitAhead, next) || lv === TOP;
  }
  noteWeight(id) {
    const x = this.s.notes[id]; if (!x) return 0;
    const late = (this.now() - x.due) / DAY, newness = x.n < 5 ? 1.6 : 0;
    const err = x.last5.filter(v => !v).length * .5;
    return .25 + newness + err + (late > 0 ? .7 + Math.min(1, late * .3) : 0);
  }
  pickNote(not = []) { const k = this.known().filter(i => !not.includes(i)); return weighted(k.length ? k : this.known(), i => this.noteWeight(i)); }
  markNote(id, ok, hint = 0) {
    const x = this.s.notes[id]; if (!x) return;
    const t = this.now(), gap = Math.max(0, (t - (x.seen || t)) / DAY), d = today(t);
    x.n++; x.seen = t; x.last5 = [...x.last5, ok && !hint ? 1 : 0].slice(-5);
    if (!x.days.includes(d)) x.days = [...x.days, d].slice(-12);
    if (ok) { x.run++; x.s = Math.min(60, x.s * (1 + Math.min(1.5, gap / x.s) * (hint ? .4 : 1)) + (x.run === 1 ? .1 : 0)); }
    else { x.run = 0; x.s = Math.max(.3, x.s / 2.5); }
    x.due = t + x.s * DAY;
  }

  // ——— навыки ———
  /** score 0…1; подсказки и лишние попытки уменьшают вклад. */
  markSkill(k, score, { hints = 0, tries = 1 } = {}) {
    const x = this.s.skills[k], v = Math.max(0, score - hints * .2 - (tries - 1) * .15);
    x.n++; x.lv = Math.max(0, Math.min(1, x.lv + (v >= .75 ? .045 : v >= .5 ? .005 : -.06)));
    x.hist = [...x.hist, { v: +v.toFixed(2), d: today(this.now()) }].slice(-24);
  }
  /** 0 не начато · 1 знакомство · 2 получается · 3 уверенно · 4 освоено. По результатам в разные дни, а не по одному удачному разу. */
  level(k) {
    const h = this.s.skills[k].hist; if (!h.length) return 0;
    const tail = h.slice(-12), avg = tail.reduce((s, x) => s + x.v, 0) / tail.length, days = new Set(h.filter(x => x.v >= .6).map(x => x.d)).size;
    if (h.length >= 16 && avg >= .85 && days >= 5) return 4;
    if (h.length >= 10 && avg >= .75 && days >= 3) return 3;
    if (h.length >= 4 && avg >= .6) return 2;
    return 1;
  }
  area(a) { const l = a.k.map(k => this.level(k)).filter(Boolean); return l.length ? Math.max(1, Math.floor(l.reduce((x, y) => x + y, 0) / l.length)) : 0; }
  stage() { const l = this.s.sight.lv, n = this.known().length; return l >= 12 ? 6 : l >= 10 ? 5 : l >= 9 ? 4 : l >= 6 ? 3 : l >= 3 || n >= 5 ? 2 : 1; }

  // ——— ритм ———
  markRhythm(kind, ok, tier, tries = 1) {
    this.markSkill(kind, ok ? 1 : .3, { tries });
    if (kind !== 'rtap' || tier < this.s.tier) return;
    this.s.tierRun = [...this.s.tierRun, { ok: ok && tries < 3 ? 1 : 0, d: today(this.now()) }].slice(-6);
  }
  rhythmReady() { const r = this.s.tierRun, need = this.s.tier === 1 ? 2 : 4; return this.s.tier < 6 && this.s.tier <= (SIGHT[Math.min(TOP, this.s.sight.lv + 1)].tier || 1) && r.length >= need && r.slice(-5).filter(x => x.ok).length >= Math.min(need, 4) && r.at(-1).ok; }
  tierUp() { this.s.tier++; this.s.tierRun = []; }

  // ——— пение с листа ———
  sightCap() { let m = 1; for (let l = 1; l <= TOP; l++) if (this.known().length >= SIGHT[l].notes && this.s.tier >= (SIGHT[l].tier || 1)) m = l; else break; return m; }
  /** Два успеха — меньше помощи; две неудачи — больше помощи, а затем проще материал. */
  markSight(lv, help, score, hints = 0) {
    const g = this.s.sight; this.markSkill('sight', score * (help >= 3 ? 1 : .8), { hints: hints * .5 });
    if (lv !== g.lv || help < g.help) return null;
    const good = score >= .75 && hints <= 1;
    if (good) {
      g.run++; g.miss = 0; const d = today(this.now()); if (help === 4 && !g.days.includes(d)) g.days.push(d);
      if (help < 4 && g.run >= (g.lv === 1 ? 1 : 2)) { g.help++; g.run = 0; return 'less-help'; }
      const [run, days] = g.lv === 1 ? [3, 1] : g.lv < 4 ? [3, 2] : [5, 3];
      if (help === 4 && g.run >= run && g.days.length >= days && g.lv < Math.min(TOP, this.sightCap())) { g.lv++; g.help = 2; g.run = 0; g.days = []; return 'level'; }
    } else if (score < .5 || hints > 2) {
      g.miss++; g.run = 0;
      if (g.miss >= 2) { g.miss = 0; if (g.help > 1) { g.help--; return 'more-help'; } if (g.lv > 1) { g.lv--; g.help = 2; g.days = []; return 'easier'; } }
    } else g.run = Math.max(0, g.run - 1);
    return null;
  }
  makeMelody(lv) {
    const L = SIGHT[lv], o = L.keys ? KEYPOOL[pick(L.keys)] : { key: 'C', tonic: 'C4', pool: KEYPOOL.C.pool.slice(0, L.pool) };
    const meter = L.bars ? (L.waltz && rnd.f() < .35 ? 3 : 4) : 4;
    const notes = melody({ ...o, leap: L.leap, n: L.n && pick(L.n), open: L.open, bars: L.bars, meter, tier: Math.min(L.tier || 1, this.s.tier), avoid: this.s.recent });
    this.s.recent = [...this.s.recent, sig(notes)].slice(-80);
    return { notes, key: o.key, tonic: o.tonic, time: L.bars ? [meter, 4] : null, free: !L.bars };
  }

  // ——— мелодии ———
  songState(id) { return this.s.songs[id] || { heard: 0, along: 0, alone: 0, best: 0 }; }
  songMark(id, k, score) { const x = this.s.songs[id] = { ...this.songState(id) }; if (k === 'alone') { x.alone++; x.best = Math.max(x.best, score); } else x[k]++; x.last = this.now(); }
  /** Чего не хватает для песни. */
  songNeeds(s) { return s.ids.filter(id => !this.s.notes[id]); }
  songOpen(s) { return !this.songNeeds(s).length; }
  nextSong() {
    const open = SONGS.filter(s => this.songOpen(s)); if (!open.length) return SONGS[0];
    const un = open.filter(s => this.songState(s.id).best < .8);
    const began = un.filter(s => this.songState(s.id).last).sort((a, b) => a.lvl - b.lvl)[0];
    if (began && this.songState(began.id).alone < 4) return began;
    return un.find(s => !this.songState(s.id).last) || open.sort((a, b) => (this.songState(a.id).last || 0) - (this.songState(b.id).last || 0))[0];
  }

  // ——— карточки с объяснениями: только когда понятие понадобилось ———
  cardFor(block) {
    const s = this.s, k = this.known().length, c = s.cards;
    const L = {
      read: [['stave', true], ['steps', k >= 3 && s.sessions >= 1], ['scale', k >= 8], ['sharp', k >= 11], ['flat', k >= 12]],
      rhythm: [['quarter', true], ['half', s.tier >= 2], ['whole', s.tier >= 3], ['three', s.tier >= 3 && c.whole], ['rest', s.tier >= 4], ['eighth', s.tier >= 5], ['dotted', s.tier >= 6]],
      sight: [['howsing', true], ['tonic', s.sight.lv >= 3], ['third', s.sight.lv >= 5], ['stable', s.sight.lv >= 7], ['fifth', s.sight.lv >= 9], ['key', s.sight.lv >= 10]],
    }[block] || [];
    return L.find(([id, need]) => need && !c[id])?.[0];
  }

  // ——— план занятия ———
  /** Список заданий. Содержание каждого создаётся в момент показа, поэтому учитывает ответы внутри занятия. */
  plan() {
    const s = this.s, first = !s.sessions, P = [], add = (block, type, o = {}) => P.push({ block, type, ...o });
    // 1. разминка
    add('warm', 'hum'); add('warm', 'hear'); add('warm', 'voice');
    if (!first) add('warm', s.skills.pitch.lv > .25 ? 'echo' : 'voice');
    add('warm', 'hear');
    // 2. чтение
    let c = this.cardFor('read'); if (c) add('read', 'card', { id: c });
    if (this.known().length < 3) { add('read', 'intro'); add('read', 'intro'); ['name', 'find', 'name', 'name'].forEach(t => add('read', t)); add('read', 'intro'); ['name', 'find', 'name', 'name', 'dir'].forEach(t => add('read', t)); }
    else {
      const nw = this.canAdd(); ['name', 'find'].forEach(t => add('read', t));
      if (nw) { add('read', 'intro'); add('read', 'name', { fresh: 1 }); }
      add('read', 'seq'); if (nw) add('read', 'name', { fresh: 1 }); add('read', 'name'); add('read', pick(['dir', 'seq', 'find']));
      if (this.known().length >= 5) add('read', 'seq');
    }
    // 3. ритм
    if (this.rhythmReady()) this.tierUp();
    c = this.cardFor('rhythm'); if (c) add('rhythm', 'card', { id: c });
    if (!first) add('rhythm', 'rlisten'); add('rhythm', 'tap'); add('rhythm', 'tap'); 
    // 4. пение с листа: закрепление, текущее, новое
    c = this.cardFor('sight'); if (c) add('sight', 'card', { id: c });
    if (s.sight.lv > 1) add('sight', 'sight', { rel: -1 });
    add('sight', 'sight', { rel: 0 }); add('sight', 'sight', { rel: 0 });
    if (s.sight.lv >= 5) add('sight', 'leap'); else if (s.sight.lv >= 2) add('sight', 'match');
    add('sight', 'sight', { rel: 0 });
    // 5. произведение
    add('song', 'song');
    return P;
  }
  start() {
    const list = this.plan();
    this.s.session = { at: 0, list, day: today(this.now()), notes: this.known().length, lv: Object.fromEntries(Object.keys(SKILLS).map(k => [k, this.level(k)])), tier: this.s.tier, sight: { ...this.s.sight }, log: [] };
    this.save(); return this.s.session;
  }
  /** Незаконченное занятие продолжаем в тот же день. */
  resumable() { const x = this.s.session; return x && x.day === today(this.now()) && x.at > 0 && x.at < x.list.length ? x : null; }
  /** Ошибка возвращается через несколько заданий. */
  again(item, after = 3) { const x = this.s.session; if (!x) return; const same = x.list.filter(i => i.retry).length; if (same >= 4) return; let i = Math.min(x.at + after, x.list.length); while (i > x.at + 1 && x.list[i - 1]?.block !== item.block) i--; x.list.splice(i, 0, { ...item, retry: 1 }); }
  finish() {
    const s = this.s, x = s.session, d = today(this.now()); s.sessions++; if (!s.days.includes(d)) s.days = [...s.days, d].slice(-400); s.last = this.now();
    const newNotes = this.known().slice(x.notes);
    const better = Object.keys(SKILLS).filter(k => this.level(k) > x.lv[k] && this.level(k) >= 2);
    const res = { newNotes, better, tier: s.tier > x.tier, sight: s.sight.lv > x.sight.lv ? 'level' : s.sight.lv === x.sight.lv && s.sight.help > x.sight.help ? 'help' : null, sang: x.log.filter(l => ['sight', 'song', 'echo'].includes(l.type) && l.score >= .75).length, next: [] };
    res.next = this.weak([...better, ...(res.sight ? ['sight'] : [])]);
    if (newNotes.length) s.lastSkill = 'Новые ноты: ' + newNotes.map(name).join(', '); if (better.length) s.lastSkill = SKILLS[better[0]]; if (res.sight === 'level') s.lastSkill = 'Пение с листа: ' + SIGHT[s.sight.lv - 1].t;
    s.session = null; this.save(); return res;
  }
  weak(skip = []) {
    const out = [], n = this.known().filter(id => !this.firm(id)).slice(0, 3); if (n.length) out.push((n.length > 1 ? 'ноты: ' : 'нота ') + n.map(name).join(', '));
    const k = Object.keys(SKILLS).filter(k => k !== 'read' && !skip.includes(k) && this.s.skills[k].hist.length).map(k => [k, this.s.skills[k].hist.slice(-6).reduce((a, x, i, l) => a + x.v / l.length, 0)]).sort((a, b) => a[1] - b[1]);
    if (k[0]) out.push(SKILLS[k[0][0]].toLowerCase()); if (k[1] && k[1][1] < .8) out.push(SKILLS[k[1][0]].toLowerCase());
    return out;
  }

  // ——— содержание заданий ———
  /** Звуки для упражнений без нот — вокруг середины голоса. */
  near(spread) { const { lo, hi } = this.s.range, m = Math.round((lo + hi) / 2); return Math.max(lo, Math.min(hi, m - 1 + R(2 * spread + 1) - spread)); }
  make(it) {
    const s = this.s, sk = s.skills, pool = this.pool();
    switch (it.type) {
      case 'hear': {
        const lv = sk.hear.lv, kinds = lv < .3 ? ['updown'] : lv < .5 ? ['updown', 'same'] : ['updown', 'same', 'dir3'];
        const kind = pick(kinds), gap = Math.max(1, Math.round(9 - 9 * lv) + R(3) - 1), a = this.near(3);
        if (kind === 'dir3') { const st = Math.max(1, Math.round(3 - 2 * lv)), d = pick([1, -1]), z = this.near(2), seq = rnd.f() < .7 ? [z, z + d * st, z + 2 * d * st] : [z, z + d * st * 2, z]; return { kind, seq, ans: Math.sign(seq[2] - seq[0]) }; }
        const d = kind === 'same' && rnd.f() < .4 ? 0 : pick([1, -1]) * gap;
        return { kind, seq: [a, a + d], ans: Math.sign(d) };
      }
      case 'voice': {
        const sp = 1 + Math.round(sk.pitch.lv * 5), n = 3, seq = []; while (seq.length < n) { const m = this.near(sp); if (m !== seq.at(-1)) seq.push(m); } return { seq };
      }
      case 'echo': {
        const lv = sk.echo.lv, n = lv < .35 ? 2 : lv < .65 ? 3 : 4, base = KEYPOOL.C.pool.slice(0, 5);
        const notes = n === 2 ? (() => { const i = R(4); return shuffle([base[i], base[i + 1]]).map(x => note(x)); })() : melody({ pool: base, tonic: 'C4', n, leap: lv > .5 ? 2 : 1 }).map(x => ({ ...x, d: 1 }));
        return { notes, shift: this.shiftFor(notes) };
      }
      case 'intro': { const id = this.nextNote(); return id ? { id, prev: this.known().slice(-1)[0] } : null; }
      case 'name': case 'find': {
        const newest = this.known().at(-1), id = it.note && s.notes[it.note] ? it.note : it.fresh ? newest : this.pickNote([this.lastNote].filter(() => pool.length > 2)); this.lastNote = id;
        const max = it.type === 'find' ? 4 : pool.length >= 7 ? 7 : 5;
        const cand = pool.filter(p => it.type === 'find' ? p !== id : name(p) !== name(id));
        const uniq = it.type === 'find' ? cand : [...new Map(cand.map(p => [name(p), p])).values()];
        const near = uniq.sort((a, b) => this.conf(id, b) - this.conf(id, a) || Math.abs(pitch(a).step - pitch(id).step) - Math.abs(pitch(b).step - pitch(id).step) + rnd.f() - .5);
        const n = Math.min(max, it.type === 'find' ? 2 + Math.round(sk.read.lv * 3) : 3 + Math.round(sk.read.lv * 5));
        const ids = [id, ...near.slice(0, n - 1)];
        return { id, options: it.type === 'find' ? shuffle(ids) : ids.sort((a, b) => pitch(a).step % 7 - pitch(b).step % 7 || pitch(a).midi - pitch(b).midi) };
      }
      case 'seq': { const n = 3 + Math.round(sk.read.lv * 2), ids = []; while (ids.length < n) { const id = this.pickNote([ids.at(-1)]); ids.push(id); } return { notes: ids.map(i => note(i)), options: [...new Map(pool.map(p => [name(p), p])).values()].sort((a, b) => pitch(a).step % 7 - pitch(b).step % 7 || pitch(a).acc - pitch(b).acc) }; }
      case 'dir': {
        const up = rnd.f() < .5, n = 3 + R(2), i0 = R(Math.max(1, pool.length - n + 1)); let ids = pool.slice(i0, i0 + Math.min(n, pool.length)); if (!up) ids = ids.reverse();
        if (rnd.f() < .3) { const m = pick(pool.slice(1)), q = pool[pool.indexOf(m) - 1]; return { notes: [m, q, m].map(x => note(x)), ans: 0 }; }
        return { notes: ids.map(i => note(i)), ans: up ? 1 : -1 };
      }
      case 'match': {
        const p = pool.filter(i => !pitch(i).acc), lv = sk.match.lv, m = melody({ pool: p.slice(0, 8), tonic: 'C4', n: lv > .5 ? 4 : 3, leap: 2 }).map(x => ({ ...x, d: 1 }));
        return { notes: m, options: shuffle([m, ...variants(m, p, lv > .4 ? 2 : 1)]), shift: this.shiftFor(m) };
      }
      case 'leap': {
        const p = KEYPOOL.C.pool.slice(0, SIGHT[s.sight.lv].pool || 8), max = s.sight.lv >= 9 ? 4 : 2, k = 1 + R(Math.min(max, 1 + Math.round(sk.leap.lv * 4))), i = R(p.length - k);
        const pr = rnd.f() < .5 ? [p[i], p[i + k]] : [p[i + k], p[i]], notes = pr.map(x => note(x, 2));
        return { notes, steps: pitch(pr[1]).step - pitch(pr[0]).step, shift: this.shiftFor(notes) };
      }
      case 'rlisten': case 'tap': {
        const tier = it.type === 'tap' ? s.tier : Math.max(2, s.tier), t = it.easy ? Math.max(1, tier - 1) : tier, meter = t >= 3 && rnd.f() < .35 ? 3 : 4, bars = t === 1 ? 1 : sk.rtap.lv > .4 && it.type === 'tap' ? 2 : 1;
        const o = { tier: t, meter, bars }, notes = rhythm(o);
        return { notes, meter, tier: t, bpm: s.set.bpm, options: it.type === 'rlisten' ? shuffle([notes, otherRhythm(notes, o)]) : null };
      }
      case 'sight': {
        const lv = Math.max(1, Math.min(s.sight.lv + (it.rel || 0), this.sightCap())), help = lv < s.sight.lv ? Math.max(3, s.sight.help) : s.sight.help, m = this.makeMelody(lv);
        return { ...m, lv, help, dur: SIGHT[lv].dur, shift: this.shiftFor(m.notes) };
      }
      case 'song': return { song: it.id ? song(it.id) : this.nextSong() };
      default: return {};
    }
  }
  conf(a, b) { return this.s.confuse[a + '>' + b] || 0; }
  mixUp(a, b) { const k = a + '>' + b; this.s.confuse[k] = Math.min(5, (this.s.confuse[k] || 0) + 1); }
}
