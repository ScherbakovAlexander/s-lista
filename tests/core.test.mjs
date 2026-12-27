import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, onsets, total, midi, pitch, fitShift, baseShift, place, sung, name } from '../js/music.js';
import { layout } from '../js/notation.js';
import { detect, Tracker, Hold, segment, judge, judgeTaps, judgeTimed, toHz, diff } from '../js/pitch.js';
import { melody, rhythm, roughness, variants, rnd, CELLS } from '../js/gen.js';
import { SONGS } from '../js/songs.js';
import { Engine, fresh, revive, SIGHT, ORDER, TOP } from '../js/engine.js';

const seed = n => { rnd.f = () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 2 ** 32; }; };

// ——— искусственный голос: гармоники, вибрато, шум, подъезды ———
function sing(list, { sr = 48000, vib = 0, noise = 0, amp = .12, glide = .05 } = {}) {
  const N = Math.round(list.reduce((s, n) => s + n.d, 0) * sr), x = new Float32Array(N); let i = 0, ph = 0, cur = null;
  for (const n of list) {
    const L = Math.round(n.d * sr);
    for (let j = 0; j < L && i < N; j++, i++) {
      const t = j / sr; let a = 0;
      if (n.m != null) {
        if (cur == null) cur = n.m - .8; cur += (n.m - cur) * (1 - Math.exp(-1 / (glide * .4 * sr)));
        ph += 2 * Math.PI * toHz(cur + vib * Math.sin(2 * Math.PI * 5.5 * t)) / sr;
        const env = Math.min(1, t / .03, (n.d - t) / .03);
        a = amp * env * (Math.sin(ph) + .7 * Math.sin(2 * ph) + .5 * Math.sin(3 * ph) + .25 * Math.sin(4 * ph)) / 1.5;
      } else cur = null;
      x[i] = a + noise * (Math.random() * 2 - 1);
    }
  }
  return x;
}
function track(x, sr = 48000, hop = 1024) { const T = new Tracker(), out = []; for (let i = 0; i + 4096 <= x.length; i += hop) out.push(T.push((i + 4096) / sr, detect(x.subarray(i, i + 4096), sr))); return out; }

test('высота определяется точнее 6 центов от баса до сопрано', () => {
  for (let m = 40; m <= 81; m++) for (const sr of [44100, 48000]) {
    const r = detect(sing([{ m, d: .5 }], { sr, glide: 1e-4 }).subarray(9000, 13096), sr);
    assert.ok(Math.abs(69 + 12 * Math.log2(r.hz / 440) - m) < .06, `${m}@${sr}: ${r.hz} вместо ${toHz(m)}`);
  }
});
test('тишина и шум — не голос', () => {
  assert.ok(track(sing([{ d: 2 }])).every(f => f.midi == null));
  assert.ok(track(sing([{ d: 2 }], { noise: .05 })).filter(f => f.midi != null).length < 4);
});
test('удержание: вибрато и пауза на вдох не мешают, чужая октава подходит, соседняя нота — нет', () => {
  const run = (list, target, o = {}) => { const h = new Hold(target, { tol: 55 }); let r; for (const f of track(sing(list, o))) { r = h.feed(f); if (r.done) return r; } return r; };
  assert.ok(run([{ m: 60, d: 1.2 }], 60, { vib: .5, noise: .004 }).done);
  assert.ok(run([{ m: 60, d: .55 }, { d: .5 }, { m: 60, d: .8 }], 60).done);
  assert.ok(run([{ m: 48, d: 1.2 }], 60).done);
  const lo = run([{ m: 59, d: 2 }], 60); assert.ok(!lo.done); assert.equal(lo.state, 'low');
  const hi = run([{ m: 61, d: 2 }], 60); assert.ok(!hi.done); assert.equal(hi.state, 'high');
  assert.ok(Math.abs(diff(47, 60) + 1) < 1e-9);
});
test('спетая мелодия: верно, ошибка, пропуск, слитные повторы, общий сдвиг', () => {
  const T = [60, 62, 64, 62, 60], B = [1, 1, 1, 1, 2];
  const go = (ms, o, b = B) => judge(T, B, segment(track(sing(ms.map((m, i) => ({ m, d: .55 * (b[i] ?? 1) })), o))));
  assert.equal(go(T).hits, 5); assert.equal(go(T, { vib: .4, noise: .004 }).hits, 5);
  assert.deepEqual(go(T).dur, []);
  const bad = go([60, 62, 65, 62, 60]); assert.equal(bad.hits, 4); assert.ok(!bad.notes[2].hit && bad.notes[2].d > .5);
  assert.equal(go([60, 62, 62.02, 60].map((m, i) => [60, 62, 62, 60][i]), {}, [1, 1, 1, 2]).notes.filter(n => n.missed || !n.hit).length >= 1, true);
  const flat = go(T.map(m => m - .8)); assert.equal(flat.hits, 5); assert.ok(flat.offset < -.6 && flat.offset > -1);
  const man = go(T.map(m => m - 12)); assert.equal(man.hits, 5); assert.ok(Math.abs(man.offset) < .2);
  const rep = judge([64, 62, 60, 60], [1, 1, 1, 1], segment(track(sing([{ m: 64, d: .5 }, { m: 62, d: .5 }, { m: 60, d: 1 }])))); assert.equal(rep.hits, 4);
  assert.ok(judge(T, B, []).empty);
  const slow = go(T, {}, [1, 1, 2.6, 1, 2]); assert.equal(slow.hits, 5); assert.ok(slow.dur.some(d => d.i === 2 && !d.short), JSON.stringify(slow.dur));
});
test('повторяющиеся ноты с перерывом разделяются', () => {
  const s = segment(track(sing([{ m: 60, d: .5 }, { d: .15 }, { m: 60, d: .5 }, { d: .15 }, { m: 62, d: .5 }]))); assert.equal(s.length, 3);
});
test('ритм: задержка и свой темп не мешают, неверный рисунок виден', () => {
  const on = [0, 1, 2, 2.5, 3], b = .9;
  assert.ok(judgeTaps(on, on.map(x => x * b + .4), b).ok);
  assert.ok(judgeTaps(on, on.map((x, i) => x * b * 1.2 + (i % 2 ? .05 : -.04)), b).ok);
  assert.ok(!judgeTaps(on, [0, 1, 2, 3, 4].map(x => x * b), b).ok);
  assert.equal(judgeTaps(on, [0, 1, 2], b).count, -1);
  assert.ok(!judgeTaps([0, 1, 2], [0, 1, 3], 1).ok);   // половинная вместо четвертной
  assert.ok(judgeTaps([0, 1, 2, 3], [0, .95, 2.05, 3], 1).ok);
});

test('ноты стоят на своих местах', () => {
  assert.equal(midi('C4'), 60); assert.equal(midi('A4'), 69); assert.equal(midi('F#4'), 66); assert.equal(midi('Bb4'), 70);
  const y = id => layout(parse(id + 'q'), { free: true }).pos[0], base = y('E4'); // нижняя линейка y=40
  const g = layout(parse('E4q G4q B4q D5q F5q C4q'), { free: true, width: 900 }).pos.map(p => p.y - p.y0);
  assert.deepEqual(g, [40, 30, 20, 10, 0, 50]); assert.ok(base);
  assert.equal(place('C4'), 'на маленькой добавочной линейке под станом'); assert.equal(place('G4'), 'на второй линейке'); assert.equal(place('F4'), 'между первой и второй линейками'); assert.equal(place('F5'), 'на пятой линейке');
});
test('знаки при ключе не повторяются у ноты, бекар ставится', () => {
  const n = (s, key) => (layout(parse(s), { key, free: true }).svg.match(/<g class="n".*?<\/g>/gs) || []).join('');
  const sharp = layout(parse('F#4q'), { free: true }).svg.length, inKey = layout(parse('F#4q'), { key: 'G', free: true });
  assert.ok(sharp); assert.ok(n('F#4q', 'G').length < n('F#4q', 'C').length); assert.ok(n('F4q', 'G').length > n('F#4q', 'G').length); assert.ok(inKey);
});
test('перенос на строки: все ноты нарисованы', () => { for (const s of SONGS) for (const width of [160, 240, 420]) { const L = layout(s.all, { width, time: s.time, key: s.key, pickup: s.pickup, lyrics: s.allWords, room: true }); assert.equal(L.pos.filter(Boolean).length, s.all.length); assert.ok(!/NaN|undefined/.test(L.svg), s.id); } });

test('мелодии библиотеки: такты полные, слоги совпадают с нотами', () => {
  assert.ok(SONGS.length >= 10);
  for (const s of SONGS) {
    const bpb = s.time[0]; let t = s.pickup ? bpb - s.pickup : 0;
    for (const n of s.all) { const left = bpb - t % bpb; assert.ok(n.d <= left + 1e-9, `${s.id}: нота через черту на доле ${t}`); t += n.d; }
    const rem = t % bpb; assert.ok(rem < 1e-9 || (s.pickup && Math.abs(rem - (bpb - s.pickup)) < 1e-9), s.id + ' неполный такт ' + rem);
    s.words?.forEach((w, i) => assert.equal(w.length, sung(s.phrases[i]).length, `${s.id} фраза ${i + 1}`));
    s.ids.forEach(id => assert.ok(ORDER.includes(id), s.id + ' ' + id));
    assert.ok(Math.max(...sung(s.all).map(n => n.midi)) - Math.min(...sung(s.all).map(n => n.midi)) <= 14, s.id);
  }
});
test('ячейки ритма заполняют такт', () => { const V = { w: 4, 'h.': 3, h: 2, 'q.': 1.5, q: 1, e: .5, R: 1, r: 2 }; for (const m in CELLS) for (const t in CELLS[m]) for (const c of CELLS[m][t]) assert.equal(c.split(' ').reduce((s, x) => s + V[x], 0), +m, c); });

test('сгенерированные мелодии: ноты из набора, без лишних скачков, конец на тонике', () => {
  seed(7); let sum = 0, cnt = 0;
  for (let lv = 1; lv <= TOP; lv++) {
    const e = new Engine(fresh()); SIGHT[lv].notes && ORDER.slice(0, SIGHT[lv].notes).forEach(i => e.introduce(i)); e.s.tier = SIGHT[lv].tier || 1; e.s.sight.lv = lv;
    const seen = new Set();
    for (let k = 0; k < 60; k++) {
      const m = e.makeMelody(lv), s = sung(m.notes); seen.add(s.map(n => n.id + n.d).join());
      for (let i = 1; i < s.length; i++) assert.ok(Math.abs(s[i].step - s[i - 1].step) <= SIGHT[lv].leap, `ступень ${lv}: ${s.map(n => n.id)}`);
      if (lv > 2) assert.equal(pitch(m.tonic).step % 7, s.at(-1).step % 7, `ступень ${lv} не на тонике`);
      if (m.time) assert.equal(total(m.notes) % m.time[0], 0);
      const range = Math.max(...s.map(n => n.midi)) - Math.min(...s.map(n => n.midi)); assert.ok(range <= 12);
      assert.ok(s.every(n => e.s.notes[n.id]), 'незнакомая нота на ступени ' + lv);
      sum += roughness(s.map(n => n.id), { tonic: m.tonic, leap: SIGHT[lv].leap, pool: [...new Set(s.map(n => n.id))] }); cnt++;
    }
    assert.ok(seen.size >= (lv === 1 ? 6 : lv === 2 ? 15 : 25), `ступень ${lv}: разных ${seen.size}`);
  }
  assert.ok(sum / cnt < 2.5, 'средняя шероховатость ' + sum / cnt);
});
test('варианты записи отличаются от прозвучавшего', () => { seed(3); const P = ORDER.slice(0, 5); for (let i = 0; i < 200; i++) { const m = melody({ pool: P, tonic: 'C4', n: 3, leap: 2 }), v = variants(m, P, 2); assert.ok(v.length >= 1); v.forEach(x => assert.notEqual(x.map(n => n.id).join(), m.map(n => n.id).join())); } });
test('транспонирование попадает в голос', () => {
  assert.equal(baseShift({ lo: 45, hi: 62 }), -12); assert.equal(baseShift({ lo: 57, hi: 74 }), 0);
  for (const [lo, hi] of [[40, 57], [45, 62], [50, 65], [55, 72], [57, 77]]) for (const s of SONGS) { const n = sung(s.all), k = fitShift(n, baseShift({ lo, hi }), { lo, hi }), a = n.map(x => x.midi + k); if (Math.max(...a) - Math.min(...a) <= hi - lo) assert.ok(Math.min(...a) >= lo && Math.max(...a) <= hi, s.id); }
});

// ——— ученик на 90 дней ———
function live({ days = 90, skill = .85, seedN = 1, grow = .001 }) {
  seed(seedN); let now = new Date('2026-01-10T10:00').getTime(); const e = new Engine(fresh(), () => {}, () => now), tr = [];
  for (let d = 0; d < days; d++) {
    const x = e.start(); let q = 0;
    for (; x.at < x.list.length; x.at++) {
      const it = x.list[x.at], c = e.make(it), ok = rnd.f() < Math.min(.97, skill + d * grow); q++; now += 5e4;
      if (it.type === 'intro') { if (c) e.introduce(c.id); }
      else if (it.type === 'card') e.s.cards[it.id] = 1;
      else if (it.type === 'name' || it.type === 'find') { assert.ok(c.options.includes(c.id)); assert.ok(c.options.length >= 2, it.type + c.options); e.markNote(c.id, ok); e.markSkill('read', ok ? 1 : 0); if (!ok) e.again({ ...it, note: c.id }); }
      else if (it.type === 'seq' || it.type === 'dir') { c.notes.forEach(n => e.markNote(n.id, rnd.f() < skill)); e.markSkill('read', ok ? 1 : .3); }
      else if (it.type === 'tap' || it.type === 'rlisten') e.markRhythm(it.type === 'tap' ? 'rtap' : 'rread', ok, c.tier);
      else if (it.type === 'sight') { assert.ok(c.notes.length >= 3); e.markSight(c.lv, c.help, ok ? .9 : .3); }
      else if (it.type === 'song') { assert.ok(c.song); e.songMark(c.song.id, 'alone', ok ? .9 : .5); }
      else if (it.type === 'match') { assert.ok(c.options.length >= 2); e.markSkill('match', ok ? 1 : 0); }
      else if (it.type !== 'hum') e.markSkill({ hear: 'hear', voice: 'pitch', echo: 'echo', leap: 'leap' }[it.type], ok ? 1 : 0);
      x.log.push({ type: it.type, score: ok ? 1 : 0 });
    }
    tr.push({ d: d + 1, q, notes: e.known().length, tier: e.s.tier, sight: e.s.sight.lv, help: e.s.sight.help, stage: e.stage() });
    e.finish(); now += 864e5 - 5e4 * q;
  }
  return { e, tr };
}
test('хороший ученик проходит программу примерно за 12 недель, слабый не застревает и не перегружается', () => {
  const at = (t, d) => t.tr[d - 1];
  for (const sd of [1, 2, 3]) {
    const g = live({ seedN: sd, skill: .88 }), w = live({ seedN: sd, skill: .62 });
    if (process.env.SHOW) for (const [n, t] of [['хороший', g], ['слабый', w]]) console.log(n, [1, 3, 7, 14, 28, 42, 56, 70, 90].map(d => `д${d}: ${at(t, d).notes}н р${at(t, d).tier} п${at(t, d).sight}/${at(t, d).help} э${at(t, d).stage} (${at(t, d).q})`).join(' | '));
    assert.equal(at(g, 1).notes, 3); assert.ok(at(g, 7).notes <= 8); assert.ok(at(g, 84).sight >= 9, 'ступень ' + at(g, 84).sight);
    assert.ok(at(w, 90).sight < at(g, 90).sight); assert.ok(at(w, 90).notes >= 4);
    assert.ok(g.tr.every(x => x.q >= 14 && x.q <= 30));
  }
});
test('прогресс переживает сохранение; чужой файл не принимается', () => {
  const { e } = live({ days: 5 }); const s = revive(JSON.parse(JSON.stringify(e.s))); assert.deepEqual(s, JSON.parse(JSON.stringify(e.s)));
  assert.throws(() => revive({ a: 1 })); assert.throws(() => revive(null)); assert.equal(revive({ v: 1, notes: { X9: {} }, skills: {} }).notes.X9, undefined);
});
test('один удачный раз не делает навык освоенным', () => { const e = new Engine(fresh()); e.markSkill('pitch', 1); assert.equal(e.level('pitch'), 1); for (let i = 0; i < 20; i++) e.markSkill('pitch', 1); assert.ok(e.level('pitch') <= 2, 'всё в один день'); });
test('ошибка возвращается позже в том же разделе', () => { const e = new Engine(fresh()); const x = e.start(), i = x.list.findIndex(t => t.type === 'name'); x.at = i; e.again({ ...x.list[i], note: 'C4' }); const j = x.list.findIndex(t => t.retry); assert.ok(j > i + 1 && x.list[j].block === 'read'); });

test('пение в темпе: ошибки по нотам, опоздание и другой строй прощаются', () => {
  const m = [60, 62, 64, 60], st = [0, .8, 1.6, 2.4], ln = [.8, .8, .8, .8];
  const sing = (off, lag = 0, skip = -1) => { const f = []; for (let t = 0; t < 3.8; t += .02) { const i = Math.floor((t - lag) / .8 + 1e-9); f.push({ t, midi: i < 0 || i > 3 || i === skip ? null : m[i] + (off[i] ?? 0) }); } return judgeTimed(m, st, ln, f, { tol: 55 }); };
  assert.equal(sing([]).hits, 4); assert.equal(sing([], .35).hits, 4);
  const e = sing([0, 0, -1.5]); assert.deepEqual(e.notes.map(x => x.hit), [true, true, false, true]); assert.ok(e.notes[2].d < 0);
  assert.ok(sing([], 0, 1).notes[1].missed);
  const up = sing([2, 2, 2, 2]); assert.equal(up.hits, 4); assert.ok(up.offset > 1.8);
  assert.equal(sing([-12, -12, -12, -12]).hits, 4); assert.ok(judgeTimed(m, st, ln, []).empty);
  const hum = judgeTimed(m, st, ln, Array.from({ length: 180 }, (_, i) => ({ t: i * .02, midi: 60 }))); assert.equal(hum.hits, 2);
});
