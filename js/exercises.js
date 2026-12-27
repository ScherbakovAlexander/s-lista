// Упражнения. Каждое получает экран, движок и содержание, а возвращает оценку 0…1 (или null, если пропущено).
import { audio } from './audio.js';
import { mic } from './mic.js';
import { Staff } from './notation.js';
import { segment, judge, judgeTaps, judgeTimed, med, diff } from './pitch.js';
import { name, fullName, cap, place, parse, note, onsets, sung, midi, plural } from './music.js';
import { el, $, sleep, esc, Roll } from './ui.js';
import { tonicOf } from './engine.js';
import { CARDS } from './cards.js';

const sheet = ui => { const b = el('<div class="sheet"><div class="staffbox"></div></div>'); ui.mid.append(b); return b.firstElementChild; };
const staff = (ui, notes, o = {}) => { const s = new Staff(sheet(ui), notes, o); ui.off(() => s.destroy()); return s; };
const TH = ['первая', 'вторая', 'третья', 'четвёртая', 'пятая', 'шестая', 'седьмая', 'восьмая', 'девятая', 'десятая'];
const TH4 = ['первую', 'вторую', 'третью', 'четвёртую', 'пятую', 'шестую', 'седьмую', 'восьмую', 'девятую', 'десятую'];
const th = (i, n, a = TH) => i === n - 1 && n > 3 ? (a === TH ? 'последняя' : 'последнюю') : a[i] || `${i + 1}-${a === TH ? 'я' : 'ю'}`;
const and = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' и ' + a.at(-1);
const voiceOn = () => mic.state === 'on';
const again = (label, fn) => ({ label, do: fn, space: 1 });
const labelsFor = E => !!E.s.set.labels;

/** Без микрофона: ученик слушает образец и оценивает себя сам. */
async function selfCheck(ui, replay, text = 'Спойте вслух, затем послушайте образец и сравните.') {
  ui.fb('info', text);
  return ui.choose([again('Послушать образец', replay), { label: 'Пока нет', v: .3 }, { label: 'Почти', v: .7 }, { label: 'Совпало', v: 1, go: 1 }]);
}
function options(ui, items, onPick, cls = '') {
  const box = el(`<div class="opts ${cls}"></div>`); ui.mid.append(box);
  items.forEach((it, i) => { const b = el(`<button data-opt="${i}">${it.html ?? it.label}</button>`); b.onclick = () => onPick(it, b, box); it.b = b; box.append(b); });
  return box;
}
const lock = (items, good, bad) => items.forEach(i => { i.b.disabled = true; if (i === good) i.b.classList.add('right'); else if (i === bad) i.b.classList.add('wrong'); });

// ——— Разминка ———
async function hum(ui, E) {
  ui.begin('Разбудим голос', voiceOn() ? 'Сядьте свободно, вдохните и потяните «м-м-м» или «а-а-а» на любой удобной высоте.' : 'Сядьте свободно, вдохните и три раза потяните «м-м-м» на удобной высоте.');
  if (!voiceOn()) { ui.mid.innerHTML = '<div class="big">м-м-м</div>'; await ui.next(); return 1; }
  const sc = ui.scope('Слушаю вас'); let acc = 0, last = 0, lead = false;
  ui.off(mic.sub(fr => {
    const dt = Math.min(.1, fr.t - (last || fr.t)); last = fr.t; sc.push(fr); if (fr.midi != null) acc += dt;
    sc.text(acc > 3 ? '✓ Голос проснулся' : fr.midi != null ? 'Слышу вас, тяните' : acc > .3 ? 'Вдохните и ещё раз' : 'Слушаю вас', acc > 3 ? 'ok' : '');
    if (acc > 3 && !lead) { lead = true; ui.fb('ok', 'Хорошо. Голос слышно ясно.'); }
  }));
  await ui.next(); return 1;
}
async function hear(ui, E, c) {
  const Q = { updown: ['Второй звук выше или ниже первого?', [['Ниже', -1], ['Выше', 1]]], same: ['Как звучит второй звук?', [['Ниже', -1], ['Такой же', 0], ['Выше', 1]]], dir3: ['Куда идёт мелодия?', [['Вниз', -1], ['Возвращается', 0], ['Вверх', 1]]] }[c.kind];
  let tries = 0, plays = 0; const notes = c.seq.map(m => ({ midi: m, d: 1.4 }));
  ui.begin(Q[0], 'Слушайте столько раз, сколько нужно.');
  const dots = el(`<div class="beats rise">${c.seq.map((_, i) => `<span>${i + 1}</span>`).join('')}</div>`); ui.mid.append(dots);
  const play = () => { plays++; return audio.play(notes, { bpm: 84, onNote: i => [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i)) }).then(() => [...dots.children].forEach(d => d.classList.remove('on'))); };
  const items = Q[1].map(([label, v]) => ({ label, v }));
  const pr = ui.choose([again('Послушать ещё раз', play)]);
  options(ui, items, it => { if (it.v === c.ans) ui.done(it); else { tries++; it.b.classList.add('wrong'); it.b.disabled = true; ui.fb('off', 'Послушайте ещё раз и сравните.'); play(); if (tries >= items.length - 1) ui.done(items.find(i => i.v === c.ans)); } }, 'words');
  await sleep(350); play(); const it = await pr;
  lock(items, it);
  // показываем то, что звучало: высота кружков = высота звуков
  const lo = Math.min(...c.seq), hi = Math.max(...c.seq); [...dots.children].forEach((d, i) => { d.style.transition = 'transform .5s'; d.style.transform = `translateY(${hi > lo ? 26 - (c.seq[i] - lo) / (hi - lo) * 52 : 0}px)`; });
  ui.fb(tries ? 'info' : 'ok', { updown: c.ans > 0 ? 'Второй звук выше.' : 'Второй звук ниже.', same: c.ans > 0 ? 'Второй звук выше.' : c.ans < 0 ? 'Второй звук ниже.' : 'Звуки одинаковые.', dir3: c.ans > 0 ? 'Мелодия идёт вверх.' : c.ans < 0 ? 'Мелодия идёт вниз.' : 'Мелодия ушла и вернулась на то же место.' }[c.kind]);
  E.markSkill('hear', tries ? .2 : 1, { hints: plays > 3 ? 1 : 0 });
  await ui.next('Дальше', [again('Послушать ещё раз', play)]); return tries ? .3 : 1;
}
async function voice(ui, E, c) {
  let sum = 0;
  for (let k = 0; k < c.seq.length; k++) {
    let m = c.seq[k], plays = 0, mine = false; const rec = [];
    ui.begin('Послушайте и повторите голосом', `Звук ${k + 1} из ${c.seq.length}. Тяните «а-а», пока линия голоса не ляжет на ноту.`);
    const play = () => { plays++; return audio.one(m, 1.7); };
    if (!voiceOn()) { play(); const v = await selfCheck(ui, play, 'Повторите звук голосом, затем послушайте ещё раз и сравните.'); E.markSkill('pitch', v * .8); sum += v; continue; }
    const sc = ui.scope('Слушайте…'); let h; const t0 = performance.now(); let offered = false;
    const go = () => { h?.stop(); h = ui.hold(m, { tol: E.tol, sc, onState: (r, fr) => { if (fr.midi != null) { rec.push(fr.midi); if (rec.length > 40) rec.shift(); } if (!offered && (plays > 2 || r.wrong > 3.5 || performance.now() - t0 > 16000)) { offered = true; acts(); } }, onDone: () => ui.done('ok') }); };
    // если попасть не выходит — берём ноту, которую ученик поёт сейчас, и учимся совпадать с ней
    const take = () => { if (rec.length < 8) { ui.fb('info', 'Потяните любую удобную ноту, я подберу её на рояле.'); return; } m = Math.round(med(rec.slice(-25))); mine = true; ui.fb('info', 'Вот ваша нота на рояле. Послушайте и продолжайте её тянуть.'); play(); go(); };
    let res; const acts = () => { const d = ui.done; const p = ui.choose([again('Послушать ещё раз', () => { play(); go(); }), offered && { label: 'Начать с моей ноты', do: take }, { label: 'Пропустить', v: 'skip', quiet: 1 }]); if (res) p.then(res); return p; };
    const p = new Promise(r => { res = r; }); acts(); play(); go();
    const v = await p; h.stop();
    if (v === 'ok') { sc.text('✓ Совпадает', 'ok'); ui.fb('ok', mine ? 'Голос и рояль звучат вместе. Это и есть «попасть в ноту».' : 'Совпадает.'); const s = mine ? .6 : plays > 2 ? .8 : 1; E.markSkill('pitch', s); sum += s; await sleep(1000); if (ui.dead) return null; }
    else E.markSkill('pitch', .2);
  }
  return sum / c.seq.length;
}

/** Ведём по нотам: курсор ждёт, пока текущая нота прозвучит верно. */
function follow(ui, E, st, notes, shift, { playEach = false, sc, from = 0, only = null, extra = [] } = {}) {
  const idx = only || notes.map((n, i) => i).filter(i => !notes[i].rest); let k = from, hints = 0, skipped = 0, h, hinted = false; const first = [];
  const line = el('<div class="say" role="status">Слушаю вас</div>'); if (!sc) ui.mid.append(line); sc ||= { aim() {}, push() {}, text(t, k = '') { line.textContent = t; line.className = 'say ' + k; } };
  return new Promise(res => {
    const cur = () => notes[idx[k]];
    const listenNow = () => {
      h?.stop(); const i = idx[k], prev = k > 0 ? notes[idx[k - 1]] : null, t0 = performance.now(); let miss = 0, dir = 0; hinted = false;
      st.cursor(i);
      h = ui.hold(cur().midi + shift, { tol: E.tol, need: Math.min(.55, .3 + cur().d * .1), rearm: !playEach && prev?.midi === cur().midi, sc,
        onState: r => { if (r.d != null) st.voice(i, r.d, r.state === 'ok'); else if (r.state === 'silent') st.voice(null); if (r.wrong > .7 && !miss) { miss = 1; dir = Math.sign(r.d); first[k] = dir > 0 ? 'high' : 'low'; } if (!hinted && (r.wrong > 3 || performance.now() - t0 > 11000)) { hinted = true; ui.fb('info', 'Можно послушать эту ноту: кнопка «Подсказать ноту».'); } },
        onDone: () => { st.voice(null); st.mark(i, 'ok'); if (hinted) ui.fb(); step(); } });
    };
    const step = () => { if (++k >= idx.length) { st.cursor(null); setTimeout(() => ui.done({ score: Math.max(0, 1 - (skipped + first.filter(Boolean).length * .35) / idx.length), hints, skipped, first }), 500); } else { playEach && audio.one(cur().midi + shift, 1.1); listenNow(); } };
    const hint = () => { hints++; audio.one(cur().midi + shift, 1.2); };
    if (playEach) audio.one(cur().midi + shift, 1.1); listenNow();
    ui.choose([again(playEach ? 'Послушать ноту ещё раз' : 'Подсказать ноту', () => playEach ? audio.one(cur().midi + shift, 1.2) : hint()), { label: 'Пропустить ноту', do: () => { st.mark(idx[k], 'miss'); skipped++; step(); }, quiet: 1 }, ...extra]).then(r => { h?.stop(); line.remove(); res(r); });
  });
}
/** Ученик поёт фразу целиком, разбор — в конце. */
function perform(ui, E, st, notes, shift) {
  const S = sung(notes), fr = []; let lastV = null, started = false, un, chk = 0;
  return new Promise(res => {
    const fin = () => { un(); const r = judge(S.map(n => n.midi + shift), beatsOf(notes), segment(fr), { tol: Math.max(45, E.tol) }); ui.done(r); };
    const say = el('<div class="say" role="status">Пойте, когда будете готовы</div>'); ui.mid.append(say);
    un = ui.off(mic.sub(f => {
      fr.push(f); if (fr.length > 6000) fr.shift();
      if (f.midi != null) { lastV = f.t; if (!started) { started = true; } say.textContent = 'Слышу вас'; }
      else if (started && f.t - lastV > .8) say.textContent = 'Можно не спешить. Когда закончите — «Готово»';
      if (started && f.t - lastV > 1.3 && f.t - chk > .5) { chk = f.t; if (segment(fr).length >= S.length) fin(); }
    }));
    ui.choose([{ label: 'Готово', do: fin, go: 1 }, { label: 'Начать сначала', do: () => { fr.length = 0; started = false; say.textContent = 'Пойте, когда будете готовы'; } }]).then(r => { say.remove(); res(r); });
  });
}
/** Длительность ноты вместе с паузой после неё. */
const beatsOf = notes => { const b = []; notes.forEach(n => { if (n.rest) { if (b.length) b[b.length - 1] += n.d; } else b.push(n.d); }); return b; };

export function sayResult(r, n, dur) {
  if (r.empty) return ['info', 'Голос не расслышан. Сядьте поближе к микрофону и попробуйте ещё раз.'];
  const t = [], bad = r.notes.map((x, i) => [x, i]).filter(([x]) => !x.hit);
  if (!bad.length) t.push(Math.abs(r.offset) > 1.4 ? `Рисунок мелодии верный, но начали вы ${r.offset > 0 ? 'выше' : 'ниже'} заданной ноты.` : Math.abs(r.offset) > .5 ? `Все ноты на местах. Вся мелодия звучала чуть ${r.offset > 0 ? 'выше' : 'ниже'}, чем рояль.` : 'Все ноты совпали.');
  else {
    const ok = r.notes.map((x, i) => x.hit ? th(i, n) : null).filter(Boolean);
    if (ok.length && ok.length <= 4) t.push(`${cap(and(ok))} ${ok.length > 1 ? 'ноты совпали' : 'нота совпала'}.`); else if (ok.length) t.push(`${ok.length} из ${n} ${plural(n, 'ноты', 'нот', 'нот')} совпали.`);
    const [x, i] = bad[0]; t.push(x.missed ? `${cap(th(i, n))} нота не прозвучала.` : `${cap(th(i, n, TH4))} спойте ${Math.abs(x.d) < 1.5 ? 'немного ' : ''}${x.d > 0 ? 'ниже' : 'выше'}.`);
  }
  if (dur && r.dur?.length && bad.length <= 1) { const d = r.dur[0]; t.push(`Обратите внимание на длительность: ${th(d.i, n)} нота ${d.short ? 'тянется дольше' : 'короче'}.`); }
  return [bad.length ? 'off' : 'ok', t.join(' ')];
}
function paint(st, notes, r) { let k = 0; notes.forEach((n, i) => { if (n.rest) return; const x = r.notes[k++]; st.mark(i, x.hit ? 'ok' : x.missed ? 'miss' : x.d > 0 ? 'high' : 'low'); }); }

async function echo(ui, E, c) {
  ui.begin('Послушайте и повторите мелодию', `${c.notes.length} ${plural(c.notes.length, 'звук', 'звука', 'звуков')} подряд. Пойте не спеша, на «ля».`);
  const dots = el(`<div class="beats">${c.notes.map((_, i) => `<span>${i + 1}</span>`).join('')}</div>`); ui.mid.append(dots); let plays = 0;
  const lit = i => [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i));
  const play = async () => { plays++; await audio.play(c.notes, { shift: c.shift, bpm: 66, onNote: lit }); lit(-1); };
  let score;
  await sleep(250); if (ui.dead) return null;
  if (!voiceOn()) { play(); score = await selfCheck(ui, play); }
  else {
    for (let t = 0; t < 3; t++) {
      ui.choose([]); await play(); if (ui.dead) return null; ui.fb();
      const r = await perform(ui, E, null, c.notes, c.shift); const [k, msg] = sayResult(r, c.notes.length); score = r.hits / c.notes.length * (Math.abs(r.offset) > 1.4 ? .7 : 1); ui.fb(k, msg);
      if (score >= .99 || t === 2) break;
      const v = await ui.choose([{ label: 'Послушать и спеть ещё раз', v: 'again', go: 1 }, { label: 'Дальше', v: 'next' }]); if (v === 'next') break;
    }
  }
  E.markSkill('echo', score, { tries: Math.min(3, plays) });
  dots.remove(); ui.mid.querySelector('.say')?.remove(); const st = staff(ui, c.notes, { free: true, labels: c.notes.every(n => E.s.notes[n.id]) });
  ui.ask('Так эта мелодия записана нотами', '');
  await ui.next('Дальше', [again('Послушать', () => audio.play(c.notes, { shift: c.shift, bpm: 66, onNote: i => st.cursor(i) }).then(() => st.cursor(null)))]);
  return score;
}

// ——— Чтение нот ———
async function card(ui, E, c, it) {
  const k = CARDS[it.id]; E.s.cards[it.id] = 1; if (!k) return null;
  ui.begin(k.t, '', ''); const box = el(`<div class="sheet"><div class="staffbox"></div>${k.p.map(p => `<p>${p}</p>`).join('')}</div>`);
  let play; ui.mid.append(box);
  if (k.n) { const notes = parse(k.n), shift = k.line ? 0 : E.shiftFor(notes), st = new Staff(box.firstElementChild, notes, { free: !k.time, time: k.time, key: k.key, line: k.line, labels: k.labels, lyrics: k.lyrics }); ui.off(() => st.destroy());
    play = async () => { await audio.play(notes, { shift: k.line ? E.shift : shift, bpm: 72, ticks: !!k.line, meter: k.time?.[0] || 4, onNote: i => st.cursor(i) }); st.cursor(null); }; }
  await ui.next('Понятно', [play && again('Послушать', play)]); return null;
}
async function intro(ui, E, c) {
  if (!c) return null; const id = c.id, sh = E.shiftFor([note(id)]), n = note(id, 4);
  ui.begin(`Новая нота — ${name(id)}`, `Она стоит ${place(id)}.`); const st = staff(ui, [n], { free: true, labels: true, room: true });
  const play = () => { st.cursor(0); return audio.one(n.midi + sh, 2).then(() => st.cursor(null)); };
  await sleep(300); if (ui.dead) return null; play();
  if (voiceOn()) {
    const sc = ui.scope('Послушайте и спойте её'); ui.hold(n.midi + sh, { tol: E.tol + 5, sc, onDone: () => { st.mark(0, 'ok'); ui.fb('ok', `Это ${name(id)}. Вы её спели.`); } });
  } else ui.fb('info', `Послушайте и пропойте вслух: «${name(id)}».`);
  await ui.next('Дальше', [again('Послушать ещё раз', play)]);
  E.introduce(id);
  if (c.prev) {
    ui.begin('Сравните', `${cap(name(c.prev))} — ${place(c.prev)}. ${cap(name(id))} — ${place(id)}.`); const two = [note(c.prev, 2), note(id, 2)], s2 = staff(ui, two, { free: true, labels: true }), s = E.shiftFor(two), pl = () => audio.play(two, { shift: s, bpm: 80, onNote: i => s2.cursor(i) }).then(() => s2.cursor(null));
    pl(); await ui.next('Понятно', [again('Послушать обе', pl)]);
  }
  return null;
}
/** Подсказка: все изученные ноты с названиями. */
function crib(ui, E, close) {
  const d = el('<dialog><h2>Ваши ноты</h2><div class="staffbox" style="margin:14px 0"></div><button class="go">Вернуться</button></dialog>'); document.body.append(d); d.showModal();
  const s = new Staff($('.staffbox', d), E.pool().map(i => note(i)), { free: true, labels: true }); $('button', d).onclick = () => d.close(); d.onclose = () => { s.destroy(); d.remove(); };
  ui.off(() => d.open && d.close());
}
async function nameNote(ui, E, c, it) {
  const id = c.id, sh = E.shiftFor([note(id)]); let hints = 0, wrong = null, tries = 0;
  ui.begin('Какая это нота?'); const st = staff(ui, [note(id, 4)], { free: true, room: true });
  const items = c.options.map(o => ({ label: name(o), o })), good = items.find(i => i.o === id);
  const pr = ui.choose([{ label: 'Подсказка', do: () => { hints++; crib(ui, E); } }]);
  options(ui, items, x => { if (x !== good) { tries++; wrong ||= x; } ui.done(x); });
  const x = await pr, ok = x === good; lock(items, good, x); audio.one(midi(id) + sh, 1.5);
  E.markNote(id, ok, hints); E.markSkill('read', ok ? 1 : 0, { hints });
  if (ok) ui.fb('ok', `Это ${name(id)}, ${place(id)}.`);
  else {
    E.mixUp(id, x.o); E.again({ ...it, note: id });
    st.destroy(); st.host.closest('.sheet').remove(); const two = [note(id, 4), note(x.o, 4)], box = sheet(ui); ui.mid.prepend(box.closest('.sheet')); const s2 = new Staff(box, two, { free: true, labels: true, gap: 1.6 }); ui.off(() => s2.destroy());
    ui.fb('off', `Это ${name(id)}: ${place(id)}. А ${name(x.o)} — ${place(x.o)}.`);
  }
  const sing = ok && voiceOn() && (E.s.sessions < 3 || Math.random() < .4);
  if (sing) {
    ui.ask(`Верно, ${name(id)}. Теперь спойте её`, 'Или нажмите «Дальше».'); ui.mid.querySelector('.opts').remove(); const sc = ui.scope('Слушаю вас');
    ui.hold(midi(id) + sh, { tol: E.tol, sc, onDone: () => { st.mark(0, 'ok'); sc.text('✓ Совпадает', 'ok'); E.markSkill('pitch', 1); } });
  }
  await ui.next('Дальше', [again('Послушать', () => audio.one(midi(id) + sh, 1.5))]); return ok ? 1 - hints * .2 : 0;
}
async function find(ui, E, c, it) {
  const id = c.id, notes = c.options.map(o => note(o, 4)), k = c.options.indexOf(id); let hints = 0;
  ui.begin(`Найдите ноту ${name(id)}`, 'Нажмите на неё или на кнопку с её номером.');
  const st = staff(ui, notes, { free: true, hit: true, room: true, gap: 1.5 }); const items = notes.map((_, i) => ({ label: String(i + 1), i }));
  const pr = ui.choose([{ label: 'Подсказка', do: () => { hints++; crib(ui, E); } }]);
  const bind = () => st.gs.forEach((g, i) => { g.onclick = () => ui.done(items[i]); g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ui.done(items[i]); } }; }); bind(); st.onDraw = bind;
  options(ui, items, x => ui.done(x));
  const x = await pr, ok = x.i === k, other = c.options[x.i]; st.onDraw = null; st.gs.forEach(g => { g.onclick = null; }); lock(items, items[k], x); st.mark(k, 'ok'); if (!ok) st.mark(x.i, 'miss');
  const sh = E.shiftFor([note(id)]); audio.one(midi(id) + sh, 1.5); E.markNote(id, ok, hints); E.markSkill('read', ok ? 1 : 0, { hints });
  if (ok) ui.fb('ok', `Да, это ${name(id)}: ${place(id)}.`); else { E.mixUp(id, other); E.again({ ...it, note: id }); ui.fb('off', `${cap(name(id))} — ${place(id)}, номер ${k + 1}. Вы выбрали ноту ${name(other)}: она ${place(other)}.`); }
  await ui.next('Дальше', [again('Послушать', () => audio.one(midi(id) + sh, 1.5))]); return ok ? 1 - hints * .2 : 0;
}
async function seq(ui, E, c) {
  const sh = E.shiftFor(c.notes); let i = 0, bad = 0, hints = 0, miss = false;
  ui.begin('Прочитайте ноты по порядку', 'Называйте ту ноту, что в рамке.'); const st = staff(ui, c.notes, { free: true, room: true, gap: 1.3 }); st.cursor(0);
  const items = c.options.map(o => ({ label: name(o), o }));
  const pr = ui.choose([{ label: 'Подсказка', do: () => { hints++; crib(ui, E); } }]);
  options(ui, items, x => {
    const id = c.notes[i].id;
    if (name(x.o) !== name(id)) { miss = true; bad++; E.mixUp(id, x.o); ui.fb('off', `Это не ${name(x.o)}: ${name(x.o)} — ${place(x.o)}. А эта нота ${place(id)}.`); return; }
    E.markNote(id, !miss, hints); audio.one(midi(id) + sh, .9); st.mark(i, 'ok'); ui.fb(); miss = false; if (++i === c.notes.length) { st.cursor(null); ui.done(1); } else st.cursor(i);
  });
  await pr; items.forEach(x => { x.b.disabled = true; }); const score = Math.max(0, 1 - bad / c.notes.length); E.markSkill('read', score, { hints }); ui.fb('ok', bad ? 'Все ноты прочитаны. К трудным ещё вернёмся.' : 'Все ноты прочитаны верно.');
  const all = () => audio.play(c.notes, { shift: sh, bpm: 76, onNote: k => st.cursor(k) }).then(() => st.cursor(null));
  await ui.next('Дальше', [again('Послушать всё', all)]); return score;
}
async function dir(ui, E, c) {
  const sh = E.shiftFor(c.notes); ui.begin('Куда движется мелодия?', 'Посмотрите на ноты слева направо.'); const st = staff(ui, c.notes, { free: true });
  const items = [['Вниз', -1], ['Возвращается', 0], ['Вверх', 1]].map(([label, v]) => ({ label, v })), good = items.find(i => i.v === c.ans);
  const pr = ui.choose([]); options(ui, items, x => ui.done(x), 'words'); const x = await pr, ok = x === good; lock(items, good, x);
  E.markSkill('read', ok ? 1 : .2); const play = () => audio.play(c.notes, { shift: sh, bpm: 80, onNote: i => st.cursor(i) }).then(() => st.cursor(null)); play();
  ui.fb(ok ? 'ok' : 'off', c.ans > 0 ? 'Ноты поднимаются по стану — и звук становится выше.' : c.ans < 0 ? 'Ноты спускаются по стану — и звук становится ниже.' : 'Последняя нота стоит там же, где первая: мелодия вернулась.');
  await ui.next('Дальше', [again('Послушать', play)]); return ok ? 1 : 0;
}
async function match(ui, E, c) {
  ui.begin('Какая запись прозвучала?', 'Слушайте и следите, куда идут ноты.'); let plays = 0;
  const play = () => { plays++; return audio.play(c.notes, { shift: c.shift, bpm: 66 }); };
  const items = c.options.map((o, i) => ({ html: `<span>Запись ${i + 1}</span><div class="staffbox"></div>`, o })), good = items.find(i => i.o === c.notes);
  const pr = ui.choose([again('Послушать ещё раз', play)]); options(ui, items, x => ui.done(x), 'cards');
  items.forEach(x => { x.st = new Staff($('.staffbox', x.b), x.o, { free: true, scale: .8 }); ui.off(() => x.st.destroy()); }); await sleep(300); play();
  const x = await pr, ok = x === good; lock(items, good, x); E.markSkill('match', ok ? 1 : 0, { hints: plays > 3 ? 1 : 0 });
  const show = async () => { await audio.play(c.notes, { shift: c.shift, bpm: 60, onNote: i => good.st.cursor(i) }); good.st.cursor(null); };
  const other = async () => { await audio.play(x.o, { shift: c.shift, bpm: 60, onNote: i => x.st.cursor(i) }); x.st.cursor(null); };
  ui.fb(ok ? 'ok' : 'off', ok ? 'Верно, запись совпадает со звуком.' : `Прозвучала запись ${items.indexOf(good) + 1}. Сравните их на слух.`); if (!ok) show();
  await ui.next('Дальше', ok ? [again('Послушать', show)] : [again('Прозвучавшая', show), { label: 'Ваш выбор', do: other }]); return ok ? 1 : 0;
}

// ——— Ритм ———
const beatRow = m => el(`<div class="beats">${Array.from({ length: m }, (_, i) => `<span>${i + 1}</span>`).join('')}</div>`);
const lightBeat = (row, k) => [...row.children].forEach((d, i) => d.classList.toggle('on', i === k));
async function rlisten(ui, E, c) {
  ui.begin('Какой ритм прозвучал?', 'Сначала отсчёт, затем рисунок.'); const row = beatRow(c.meter); ui.mid.append(row); let plays = 0;
  const play = async () => { plays++; await audio.play(c.notes, { shift: E.shift, bpm: c.bpm, count: 1, meter: c.meter, onBeat: (b, k) => lightBeat(row, k) }); lightBeat(row, -1); };
  const items = c.options.map((o, i) => ({ html: `<span>Ритм ${i + 1}</span><div class="staffbox"></div>`, o })), good = items.find(i => i.o === c.notes);
  const pr = ui.choose([again('Послушать ещё раз', play)]); options(ui, items, x => ui.done(x), 'cards');
  items.forEach(x => { x.st = new Staff($('.staffbox', x.b), x.o, { line: true, time: [c.meter, 4], scale: .85 }); ui.off(() => x.st.destroy()); }); await sleep(300); play();
  const x = await pr, ok = x === good; lock(items, good, x); E.markRhythm('rread', ok, c.tier);
  const show = async () => { await audio.play(c.notes, { shift: E.shift, bpm: c.bpm * .85, count: 1, ticks: true, meter: c.meter, onBeat: (b, k) => lightBeat(row, k), onNote: i => good.st.cursor(i) }); good.st.cursor(null); lightBeat(row, -1); };
  ui.fb(ok ? 'ok' : 'off', ok ? 'Верно.' : `Прозвучал ритм ${items.indexOf(good) + 1}. Проследите за ним по нотам.`); if (!ok) show(); else audio.stop();
  await ui.next('Дальше', [again('Послушать с показом', show)]); return ok ? 1 : 0;
}
/** Одна нота — одна полоска, длина полоски — длительность. Внутри номера счёта. Слева разгон: такт до первой ноты, по нему уже идёт линия времени. */
function lanes(notes, meter) {
  const parts = [{ lead: true, d: meter }, ...notes]; let t = -meter; const from = [];
  const box = el(`<div class="lanes" aria-hidden="true">${parts.map(n => { let h = ''; from.push(t); for (let b = Math.ceil(t - 1e-6); b < t + n.d - 1e-6; b++) h += `<b data-b="${b}">${(b + meter) % meter + 1}</b>`; t += n.d; return `<span class="${n.lead ? 'lead' : n.rest ? 'rest' : ''}" style="flex:${n.d} 1 0">${h}</span>`; }).join('')}<i hidden></i></div>`);
  box.style.maxWidth = Math.round((t + meter) * 100) + 'px'; const sp = [...box.querySelectorAll('span')], head = box.querySelector('i');
  box.beat = k => box.querySelectorAll('b').forEach(x => x.classList.toggle('on', +x.dataset.b === k)); box.note = i => sp.forEach((x, k) => x.classList.toggle('on', k === i + 1)); box.off = () => { box.beat(NaN); box.note(-9); head.hidden = true; };
  /** Вести линию времени, пока звучит seq. */
  box.run = seq => {
    const step = () => {
      if (audio.seq !== seq || !box.isConnected) return; const x = (audio.now() - audio.lag() - seq.start) / seq.beat; let k = from.findLastIndex(f => f <= x); if (k < 0) k = 0;
      const p = Math.max(0, Math.min(1, (x - from[k]) / parts[k].d)), next = sp[k + 1] ? sp[k + 1].offsetLeft : sp[k].offsetLeft + sp[k].offsetWidth;
      head.style.transform = `translateX(${sp[k].offsetLeft + p * (next - sp[k].offsetLeft)}px)`; head.hidden = false; requestAnimationFrame(step);
    }; step();
  }; return box;
}
async function tap(ui, E, c, it) {
  let bpm = c.bpm, tries = 0, res = null; const on = []; let t = 0; c.notes.forEach((n, i) => { if (!n.rest) on.push([t, i]); t += n.d; });
  const count = `Здесь ${on.length} ${plural(on.length, 'нота', 'ноты', 'нот')} — ${on.length} ${plural(on.length, 'удар', 'удара', 'ударов')}.${c.notes.some(n => n.d > 1 && !n.rest) ? ' На длинной полоске ударьте один раз и подождите.' : ''}`;
  ui.begin('Послушайте ритм', `${count} Можно стучать вместе с примером.`);
  const st = staff(ui, c.notes, { line: true, time: [c.meter, 4], room: true }), row = lanes(c.notes, c.meter), pad = el('<button class="pad">Сейчас будет пример</button>'); ui.mid.append(row, pad);
  let hit = null, first = null, last = 0, turnNo = 0; const now = () => audio.now() - audio.lag();
  // Стучать можно всегда. Вне записи удар сам начинает попытку; запоздалые удары и удары после успеха ничего не стирают.
  const press = () => {
    pad.classList.add('hit'); setTimeout(() => pad.classList.remove('hit'), 110); const quiet = performance.now() - last > 1500; last = performance.now();
    if (hit) hit(now()); else if (quiet && !res?.ok) { first = now(); ui.done('tap'); }
  };
  pad.onpointerdown = e => { e.preventDefault(); if (!pad.disabled) press(); };
  ui.onKey = e => { if (e.key !== ' ' && !(e.key === 'Enter' && hit)) return false; if (!hit && e.target !== pad && e.target.closest?.('button')) return false; press(); return true; };
  const check = taps => judgeTaps(on.map(x => x[0]), taps, 60 / bpm, .34 - E.s.skills.rtap.lv * .1);
  /** Один проход: разгон и ритм. sound — пример, by — момент удара, которым ученик начал сам, без разгона. */
  const pass = async ({ sound = false, by = null, judged = true } = {}) => {
    const my = ++turnNo, taps = by == null ? [] : [by]; hit = judged ? x => taps.push(x) : null; st.clear(); row.off(); pad.disabled = !judged;
    const p = audio.play(c.notes, { shift: E.shift, silent: !sound, bpm, count: by == null ? 1 : 0, meter: c.meter, ticks: !sound && by == null && E.s.set.tick, tail: 60 / bpm * .6, onNote: i => { row.note(i); if (sound) st.cursor(i); },
      onBeat: b => { row.beat(b); pad.textContent = b < 0 ? (sound ? 'Сейчас будет пример' : 'Приготовьтесь') : !sound ? 'Стучите здесь или пробелом' : judged ? 'Слушайте или стучите вместе' : 'Слушайте'; } });
    const seq = audio.seq; if (seq) row.run(seq); await p; if (my !== turnNo) return null; // уже идёт другой проход
    if (!sound) while (!ui.dead && taps.length && now() - taps.at(-1) < Math.max(.9, 96 / bpm) && taps.length < on.length) await sleep(60);
    hit = null; if (taps.length) last = Math.max(last, performance.now() - 600); st.cursor(null); row.off(); if (ui.dead || !judged) return null;
    const own = check(taps.filter(x => !seq || x >= seq.start - seq.beat * .6)); if (own.ok) return own; const all = check(taps); return all.ok ? all : own; // начал раньше линии — не ошибка
  };
  const turn = () => { ui.ask('Теперь простучите сами', count); ui.fb(); return pass(); };
  const round = async () => { ui.actEl.innerHTML = ''; ui.fb(); ui.ask('Послушайте ритм', `${count} Можно стучать вместе с примером.`); const r = await pass({ sound: true }); return ui.dead || r.ok ? r : turn(); };
  await sleep(300); if (ui.dead) return null; let v = 'round';
  for (;;) {
    audio.stop(); if (v === 'slow') bpm = Math.max(40, bpm - 8); ui.actEl.innerHTML = '';
    if (v === 'tap' && first != null) { const by = first; first = null; ui.fb(); res = await pass({ by }); } else res = await (v === 'tap' ? turn() : round());
    if (ui.dead) return null; if (res.got !== 0) tries++; ui.ask(res.ok ? 'Ритм получился' : 'Попробуйте ещё раз', count); pad.disabled = res.ok; pad.textContent = res.ok ? 'Ритм простучан' : 'Стучите — начнём с вашего удара';
    if (res.count) ui.fb('off', !res.got ? 'Ударов не было. Попробуйте прямо сейчас.' : `Ударов ${res.count > 0 ? 'больше' : 'меньше'}, чем нот: ${res.got} вместо ${on.length}. ${tries > 1 ? 'Попробуем медленнее.' : ''}`);
    else {
      on.forEach(([, i], k) => st.mark(i, res.ok || res.notes[k] ? 'ok' : 'dur'));
      if (res.ok) ui.fb('ok', res.ratio < .82 ? 'Рисунок верный. Вы шли чуть быстрее метронома.' : res.ratio > 1.2 ? 'Рисунок верный. Вы шли чуть медленнее метронома.' : 'Ритм совпал.');
      else { const b = res.bad; st.mark(on[b.i][1], 'dur'); ui.fb('off', `${cap(th(b.i, on.length))} нота должна быть ${b.short ? 'дольше' : 'короче'}. ${tries > 1 ? 'Попробуем медленнее.' : 'Послушайте ещё раз.'}`); }
    }
    if (!res.ok && tries > 1) bpm = Math.max(40, Math.round(bpm * .88));
    const replay = async () => { const r = res; ui.fb(); await pass({ sound: true, judged: false }); if (!ui.dead && res === r && !hit) pad.textContent = 'Ритм простучан'; };
    v = await ui.choose([res.ok ? again('Послушать ещё раз', replay) : { label: 'Послушать ещё раз', v: 'round' }, { label: 'Медленнее', v: 'slow' }, { label: 'Дальше', v: 'next', go: res.ok }, { label: res.ok ? 'Простучать ещё раз' : 'Простучать', v: 'tap', go: !res.ok }]);
    if (v === 'next') break;
  }
  tries = Math.max(1, tries); E.markRhythm('rtap', res.ok, c.tier, tries); if (!res.ok && !it.easy) E.again({ ...it, easy: 1 }, 2); return res.ok ? Math.max(.6, 1 - (tries - 1) * .15) : .3;
}

// ——— Пение ———
const HELP = [null, ['Слушаю и повторяю', 'Рояль играет ноту, вы повторяете её голосом.'], ['Пою вместе', 'Сначала спойте вместе с роялем, потом — сами по нотам.'], ['Пою с подсказками', 'Рояль даёт первую ноту. Дальше ведите голос по нотам сами.'], ['Пою самостоятельно', 'Рояль даст настройку и первую ноту. Спойте всю мелодию, не спеша.']];
/** Пение вместе с роялем. Слушаем голос и отмечаем каждую ноту; с колонками (настройка) рояль попадает в микрофон, поэтому не слушаем. → { done, ok, n } | null */
async function along(ui, E, st, notes, shift, play) {
  const live = voiceOn() && !E.s.set.speakers, got = {}; let cur = -1, since = 0, shown = 0; st.clear();
  const close = () => { if (cur < 0) return; const v = got[cur] || [], d = v.length >= 5 ? med(v) : null; st.voice(null); st.mark(cur, d == null ? 'miss' : Math.abs(d) <= E.tol / 100 + .15 ? 'ok' : d > 0 ? 'high' : 'low'); got[cur] = d; cur = -1; };
  const un = live ? ui.off(mic.sub(fr => {
    if (cur < 0 || fr.midi == null || fr.t - since < .25) return; const d = diff(fr.midi, notes[cur].midi + shift), v = got[cur] ||= []; v.push(d);
    if (v.length >= 5 && fr.t - shown > .15) { shown = fr.t; const m = med(v.slice(-9)); st.voice(cur, m, Math.abs(m) <= E.tol / 100 + .15); }
  }, { over: true })) : null;
  const done = await play({ count: 1, onNote: i => { if (live) close(); if (notes[i].rest) return; st.cursor(i); if (live) { cur = i; since = audio.now(); } } });
  if (!live) return { done }; if (done) close(); un(); st.voice(null); if (ui.dead) return null;
  const S = sung(notes).length; return { done, n: S, heard: Object.values(got).filter(d => typeof d === 'number').length, ok: Object.values(st.marks).filter(k => k === 'ok').length };
}
const ALONG_DEAF = 'Рояль звучит из колонок, поэтому голос сейчас не проверяется. Просто пойте.';
const alongResult = r => !r.heard ? ['info', 'Голоса не было слышно. Попробуйте ещё раз или пойте дальше без рояля.'] : r.ok === r.n ? ['ok', 'Все ноты совпали с роялем.'] : ['info', `Совпало нот: ${r.ok} из ${r.n}. Стрелка над нотой показывает, куда вести голос.`];
async function sight(ui, E, c) {
  const { notes, shift } = c, S = sung(notes), opts = { time: c.time, key: c.key, free: c.free, room: true, labels: labelsFor(E) }; let help = c.help, hints = 0, score = 0, bpm = E.s.set.bpm;
  ui.begin(HELP[help][0], HELP[help][1]); const st = staff(ui, notes, opts);
  const play = async (o = {}) => { const f = await audio.play(notes, { shift, bpm, meter: c.time?.[0] || 4, onNote: i => st.cursor(notes[i].rest ? st.cur ?? null : i), ...o }); st.cursor(null); return f; };
  const tune = () => { const t = midi(tonicOf(c.key === 'G' ? 'G' : c.key === 'F' ? (c.tonic === 'D4' ? 'Dm' : 'F') : 'C')) + shift, minor = c.tonic === 'D4' && c.key === 'F'; return audio.play([{ midi: t, d: 1 }, { midi: t + (minor ? 3 : 4), d: 1 }, { midi: t + 7, d: 1 }, { midi: t, d: 1.5 }, { rest: true, d: .5 }, { midi: S[0].midi + shift, d: 2 }], { bpm: 104 }); };
  if (!voiceOn()) {
    if (help <= 2) await play(); else await audio.one(S[0].midi + shift, 1.5); if (ui.dead) return null;
    score = await selfCheck(ui, () => play()); E.markSight(c.lv, help, score * .9, 0); return score;
  }
  if (help === 2) {
    await sleep(400);
    for (;;) {
      if (ui.dead) return null; const ph = !E.s.set.speakers; ui.choose([]);
      ui.ask(HELP[2][0], 'После отсчёта пойте вместе с роялем, следя за рамкой.'); ui.fb('info', ph ? 'Сайт слушает вас и отмечает каждую ноту.' : ALONG_DEAF);
      const r = await along(ui, E, st, notes, shift, o => play({ bpm: bpm * .85, ...o })); if (ui.dead) return null;
      if (ph) ui.fb(...alongResult(r)); else ui.fb('info', 'Дальше споёте без рояля — там сайт слушает и показывает, попали ли вы в ноту.');
      const v = await ui.choose([{ label: 'Ещё раз вместе', v: 'more', space: 1 }, { label: 'Спеть без рояля', v: 'alone', go: 1 }]); if (v === 'alone') break;
    }
    ui.fb(); st.clear(); ui.ask('Теперь без рояля', 'Сайт слушает. Рамка ждёт, пока вы споёте ноту. Темп любой.');
  }
  if (help < 4) {
    if (help > 1) { await sleep(200); ui.choose([]); st.cursor(0); await audio.one(S[0].midi + shift, 1.5); if (ui.dead) return null; }
    const r = await follow(ui, E, st, notes, shift, { playEach: help === 1 }); score = r.score; hints = help === 1 ? 0 : r.hints;
    ui.fb(score >= .75 ? 'ok' : 'info', r.skipped ? 'Мелодия пройдена. Пропущенные ноты послушаем ещё.' : hints ? `Вы спели всю мелодию. Подсказок: ${hints}.` : score > .95 ? 'Вы спели всю мелодию по нотам, все ноты сразу на месте.' : 'Вы спели всю мелодию по нотам.');
  } else {
    let best = null;
    for (let t = 0; t < 3; t++) {
      st.clear(); ui.choose([]); await sleep(200); await tune(); if (ui.dead) return null;
      const r = await perform(ui, E, st, notes, shift); const [k, msg] = sayResult(r, S.length, c.dur); if (!r.empty) paint(st, notes, r); ui.fb(k, msg);
      const s = (r.hits / S.length) * (Math.abs(r.offset) > 1.4 ? .75 : 1) * (c.dur && r.dur?.length > 1 ? .85 : 1) - t * .1; best = Math.max(best ?? 0, s); if (r.hits === S.length || t === 2) break;
      const v = await ui.choose([again('Послушать мелодию', () => play()), { label: 'Дальше', v: 'next' }, { label: 'Спеть ещё раз', v: 'again', go: 1 }]); if (v === 'next') break;
    }
    score = Math.max(0, best);
  }
  const ch = E.markSight(c.lv, help, score, hints), note2 = { 'less-help': 'В следующий раз подсказок будет меньше.', level: 'Следующие мелодии будут немного сложнее.', 'more-help': 'В следующий раз рояль поможет больше.', easier: 'Дальше возьмём мелодии попроще и закрепим.' }[ch];
  if (note2) ui.fbEl.querySelector('p').append(' ' + note2);
  if (score >= .75) for (const n of S) if (E.s.notes[n.id]) E.s.notes[n.id].seen = Date.now();
  await ui.next('Дальше', [again('Послушать мелодию', () => play())]); return score;
}
async function leap(ui, E, c) {
  const a = Math.abs(c.steps), IV = ['', 'соседняя нота (секунда)', 'через одну ноту (терция)', 'через две ноты (кварта)', 'через три ноты (квинта)'][a];
  ui.begin('Спойте обе ноты', `Рояль даст первую. Вторая — ${IV}, ${c.steps > 0 ? 'выше' : 'ниже'}.`); const st = staff(ui, c.notes, { free: true, room: true, gap: 1.6, labels: labelsFor(E) });
  const both = () => audio.play(c.notes, { shift: c.shift, bpm: 80, onNote: i => st.cursor(i) }).then(() => st.cursor(null));
  await sleep(200); st.cursor(0); let score;
  if (!voiceOn()) { audio.one(c.notes[0].midi + c.shift, 1.5); score = await selfCheck(ui, both); }
  else { ui.choose([]); await audio.one(c.notes[0].midi + c.shift, 1.5); if (ui.dead) return null; const r = await follow(ui, E, st, c.notes, c.shift, {}); score = Math.max(0, r.score - r.hints * .25); ui.fb('ok', r.hints ? 'Обе ноты спеты. Послушайте, как они звучат вместе с роялем.' : 'Обе ноты на месте.'); }
  E.markSkill('leap', score); await ui.next('Дальше', [again('Послушать обе', both)]); return score;
}

/** Мелодия из библиотеки: слушать, петь вместе, петь самостоятельно; темп, высота, фрагмент. */
export async function songScreen(ui, E, c, it, { lesson = true } = {}) {
  const s = c.song, st0 = E.songState(s.id), P = s.phrases.length; let part = -1, bpm = E.s.set.bpm + 6, tr = 0, labels = E.s.set.labels, score = null, step = st0.heard ? 1 : 0, st;
  const notes = () => part < 0 ? s.all : s.phrases[part], words = () => part < 0 ? s.allWords : s.words?.[part], shift = () => E.shiftFor(s.all) + tr;
  const canSing = E.songOpen(s); ui.begin(esc(s.title), esc(s.by));
  const line = el('<div class="say" role="status"></div>'), host = el('<div class="sheet notewin"><div class="staffbox"></div></div>'), graph = el('<div class="sheet roll"></div>'), tools = el('<div class="tools"></div>'); const songTop = el('<div class="songtop"></div>'); songTop.append(line, ui.fbEl); ui.mid.append(songTop, host, graph, tools); const roll = new Roll(graph); ui.root.classList.add('songmode'); ui.off(() => { roll.destroy(); ui.root.classList.remove('songmode'); }); ui.mid.style.justifyContent = 'flex-start'; // подсказка и разбор всегда на виду, даже если ноты прокручены
  ui.off(() => { ui.mid.style.justifyContent = ''; ui.actEl.before(ui.fbEl); });
  const say = (t = '', k = '') => { line.textContent = t; line.className = 'say ' + k; };
  const draw = () => { bad = []; st?.destroy(); st = new Staff(host.firstElementChild, notes(), { time: s.time, key: s.key, pickup: s.pickup, lyrics: words(), labels, room: true, scale: .85 }); const n = notes(); roll.set(n, { labels: labels || !words() ? (labels ? sung(n).map(x => name(x.id)) : []) : words(), lead: s.time[0] - (s.pickup || 0), meter: s.time[0], tol: Math.max(50, E.tol), key: s.key }); roll.shift = shift(); fitAll(); }; ui.off(() => st.destroy());
  // Ноты и график делят место между подсказкой и кнопками: целые строки нот сверху, остальное — графику.
  const fitAll = () => {
    if (!st || ui.dead || !host.isConnected) return; const cv = roll.cv, extra = graph.offsetHeight - cv.clientHeight, free = innerHeight - (host.getBoundingClientRect().top + scrollY) - ui.actEl.offsetHeight - 16, room = free - extra - Math.max(innerHeight < 620 ? 110 : 170, Math.min(300, free * .5));
    const base = st.rowPx() / st.o.scale * .85, sc = Math.max(.5, Math.min(.85, .85 * (room - 8) / base)); if (Math.abs(sc - st.o.scale) > .02) { st.o.scale = sc; st.draw(); }
    const rh = st.rowPx(), all = Math.round(st.svg.getBoundingClientRect().height / rh), k = Math.max(1, Math.min(all, Math.floor((room - 8) / rh))); host.style.height = Math.ceil(k * rh + 8) + 'px';
    cv.style.height = Math.max(innerHeight < 620 ? 110 : 150, Math.min(360, free - extra - k * rh - 8)) + 'px'; roll.fit(); roll.paint(); if (st.cur != null) st.reveal(st.cur);
  };
  let raf = 0; const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fitAll); }); ro.observe(ui.actEl); ro.observe(songTop); addEventListener('resize', fitAll); ui.off(() => { ro.disconnect(); removeEventListener('resize', fitAll); });
  // running — что сейчас идёт. Смена фразы, темпа или высоты на ходу начинает то же самое сначала, уже по-новому.
  let running = null, bad = [];
  // Бегунок голоса живёт всё время, пока открыта песня: и до отсчёта, и поверх рояля в наушниках.
  ui.off(mic.sub(f => { if (running !== 'fix' && !(E.s.set.speakers && audio.sounding)) { roll.shift = shift(); roll.push(f); } }, { over: true }));
  const row = () => {
    tools.innerHTML = ''; const b = (l, f, on, title) => { const x = el(`<button class="${on ? 'on' : ''}"${on != null ? ` aria-pressed="${!!on}"` : ''}${title ? ` title="${title}"` : ''}>${l}</button>`); x.onclick = e => { if (e.detail) x.blur(); const was = running; audio.stop(); ui.fb(); f(was); row(); if (was) ui.done(was === 'fix' ? 'stop' : 'redo'); }; tools.append(x); };
    if (P > 1) { b('Вся мелодия', () => { part = -1; draw(); }, part < 0); s.phrases.forEach((_, i) => b(`Фраза ${i + 1}`, () => { part = i; draw(); }, part === i)); }
    const tempo = d => was => { bpm = Math.max(40, Math.min(120, bpm + d)); if (!was) ui.fb('info', `Темп: ${bpm} ударов в минуту.`); }; b('Медленнее', tempo(-8)); b('Быстрее', tempo(8));
    const pitch = d => was => { tr = Math.max(-12, Math.min(12, tr + d)); if (!was) { ui.fb('info', `Мелодия будет звучать на полтона ${d < 0 ? 'ниже' : 'выше'}. Ноты в записи те же.`); audio.one(sung(notes())[0].midi + shift(), 1); } }; b('Ниже', pitch(-1), null, 'Звучать на полтона ниже'); b('Выше', pitch(1), null, 'Звучать на полтона выше');
    b('Названия нот', () => { labels = !labels; draw(); }, labels);
  };
  draw(); row();
  // Ноты сверху ведёт рамка, под ними на графике — нужная высота и голос. Конец строки открывает следующую заранее.
  const play = async o => {
    const n = notes(), my = st, ear = voiceOn() && (running === 'alone' || !E.s.set.speakers);
    const p = audio.play(n, { shift: shift(), bpm, meter: s.time[0], pickup: s.pickup || 0, onNote: i => { if (n[i].rest) return; my.cursor(i); const next = my.pos[i + 1]; if (next && next.row !== my.pos[i].row) setTimeout(() => my.cur === i && my.reveal(i + 1), n[i].d * 60 / bpm * 500); }, ...o });
    const seq = audio.seq; if (!seq) return p; roll.shift = shift(); roll.run(seq); graph.classList.toggle('deaf', !ear);
    const f = await p; if (roll.seq === seq) roll.halt(); my.cursor(null); return f;
  };
  /** Спеть всё подряд в темпе. Рамка идёт сама, сайт только слушает; разбор — после. → результат | null, если прервали */
  const alone = async tk => {
    const n = notes(), S = sung(n), my = st, first = n.findIndex(x => !x.rest); my.cursor(first); roll.shift = shift(); roll.ready(); graph.classList.toggle('deaf', !voiceOn()); say(voiceOn() ? 'Первая нота — подпойте' : 'Первая нота');
    if (!await audio.one(S[0].midi + shift(), 1.4) || !tk.on) { my.cursor(null); roll.halt(); return null; }
    const fr = [], un = voiceOn() ? ui.off(mic.sub(f => fr.push(f))) : null, p = play({ silent: true, count: 1, ticks: !E.s.set.speakers, tail: .55, onBeat: (b, k) => say(b < 0 ? `Приготовьтесь: ${k + 1}` : 'Пойте за рамкой') }), { start, beat } = audio.seq; my.cursor(first);
    const f = await p; un?.(); if (!f || !tk.on) return null; if (!un) return {};
    const starts = []; let t = 0; n.forEach(x => { if (!x.rest) starts.push(start + t * beat); t += x.d; });
    return judgeTimed(S.map(x => x.midi + shift()), starts, S.map(x => x.d * beat), fr, { tol: Math.max(50, E.tol) });
  };
  const fix = async () => {
    const n = notes(); ui.fb('info', 'Повторяйте за роялем каждую неточную ноту.');
    return follow(ui, E, st, n, shift(), { playEach: true, only: bad, sc: { aim() {}, push: (fr, r) => roll.probe(st.cur, r?.d, r?.state === 'ok'), text: say }, extra: [{ label: 'Закончить разбор', v: 'stop' }] });
  };
  let v = null;
  for (;;) {
    v ||= await ui.choose([{ label: 'Послушать', v: 'hear', go: step === 0, space: 1 }, { label: 'Петь вместе', v: 'along', go: step === 1 }, canSing && { label: score == null ? 'Спеть без рояля' : 'Спеть ещё раз', v: 'alone', go: step === 2 }, bad.length > 0 && { label: 'Разобрать', v: 'fix' }, { label: lesson ? 'Дальше' : 'К списку', v: 'next', go: step > 2 || (!canSing && step > 1) }]);
    if (v === 'next') break;
    if (v === 'fix') { running = v; const r = await fix(); running = null; if (ui.dead) return null; audio.stop(); say(); st.cursor(null); roll.hot = null; roll.marks = { ...st.marks }; roll.paint(); if (r !== 'stop') { bad = []; step = 2; ui.fb('ok', 'Разобрали. Теперь спойте всё ещё раз подряд.'); } else ui.fb(); v = null; continue; }
    ui.fb(); st.clear(); bad = []; st._row = null; running = v; const tk = { on: true }, ph = voiceOn() && !E.s.set.speakers;
    const ctl = ui.choose([{ label: 'Начать сначала', v: 'redo', space: 1 }, { label: 'Остановить', v: 'stop' }]);
    const job = v === 'hear' ? play() : v === 'along' ? along(ui, E, st, notes(), shift(), o => play({ onBeat: (b, k) => say(b < 0 ? `Приготовьтесь: ${k + 1}` : !voiceOn() || ph ? 'Пойте вместе с роялем' : 'Пойте. С колонками голос не проверяется'), ...o })) : alone(tk);
    const r = await Promise.race([ctl.then(cmd => ({ cmd })), job.then(x => ({ x }))]); tk.on = false; if (r.cmd) { audio.stop(); await job; }
    running = null; if (ui.dead) return null; say(); if (r.cmd) { st.clear(); roll.clear(); roll.paint(); if (r.cmd === 'stop') v = null; continue; }
    const x = r.x, was = v; v = null;
    if (was === 'hear' && x) { E.songMark(s.id, 'heard'); step = Math.max(step, 1); }
    else if (was === 'along' && x?.done) { E.songMark(s.id, 'along'); step = Math.max(step, 2); if (ph) { roll.marks = { ...st.marks }; roll.paint(); roll.win.scrollLeft = 0; st.reveal(notes().findIndex(y => !y.rest)); } ui.fb(ph ? alongResult(x)[0] : 'info', (ph ? alongResult(x)[1] + ' ' : '') + (canSing ? 'Попробуйте теперь без рояля. Можно по одной фразе.' : 'Самостоятельно споём, когда познакомимся с нотами: ' + E.songNeeds(s).map(name).join(', ') + '.')); }
    else if (was === 'alone' && x) {
      const n = notes(), len = sung(n).length; let sc;
      if (!x.notes) sc = await selfCheck(ui, () => play());
      else {
        const [k, m] = sayResult(x, len); sc = x.hits / len; if (x.empty) { ui.fb(k, m); continue; }
        paint(st, n, x); roll.marks = { ...st.marks }; roll.paint(); roll.win.scrollLeft = 0; st.reveal(n.findIndex(y => !y.rest)); let q = 0; bad = n.map((y, i) => y.rest || x.notes[q++].hit ? -1 : i).filter(i => i >= 0);
        ui.fb(k, (bad.length > 1 ? `Совпало ${x.hits} из ${len}. Жёлтые ноты — мимо.` : m) + (x.lag >= .4 ? ' Вступайте чуть раньше, вместе с рамкой.' : '')); scrollTo({ top: 0, behavior: 'smooth' });
      }
      score = Math.max(score ?? 0, sc); E.songMark(s.id, 'alone', part < 0 || P === 1 ? sc : sc * .75); step = sc >= .99 ? 3 : 2;
    }
    E.save();
  }
  return score;
}
export const RUN = { hum, hear, voice, echo, card, intro, name: nameNote, find, seq, dir, match, rlisten, tap, sight, leap, song: songScreen };
