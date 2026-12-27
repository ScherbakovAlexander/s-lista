import { Engine, fresh, revive, AREAS, STAGES, STAGE_TEXT, SKILLS, SIGHT } from './engine.js';
import { audio } from './audio.js';
import { mic } from './mic.js';
import { Staff } from './notation.js';
import { SONGS } from './songs.js';
import { note, name, cap, plural, midiName, midi } from './music.js';
import { Stage, $, el, dialog, esc } from './ui.js';
import { RUN, songScreen } from './exercises.js';
import { diagnose, findRange, askMic } from './diag.js';

const KEY = 'slista.v1', root = $('#app');
const load = () => { try { const t = localStorage.getItem(KEY); return t ? revive(JSON.parse(t)) : fresh(); } catch (e) { console.warn(e); return fresh(); } };
let E, busy = false, st = [];
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(E.s)); } catch (e) { console.warn('Прогресс не сохранён', e); } };
E = new Engine(load(), save);
const look = () => { document.documentElement.style.setProperty('--z', E.s.set.text); Staff.zoom = E.s.set.staff; };
// прогресс изменился в другой вкладке — берём свежий, если здесь не идёт занятие
addEventListener('storage', e => { if (e.key === KEY && !busy) { E.s = load(); look(); home(); } });

function page(at, html) {
  st.splice(0).forEach(s => s.destroy()); audio.stop(); busy = false; mic.stop(); document.body.classList.remove('lesson');
  const nav = [['practice', 'Свободная практика', practice], ['songs', 'Мои мелодии', songs], ['progress', 'Прогресс', progress], ['settings', 'Настройки', settings]];
  root.innerHTML = `<nav class="head"><button class="brand">С листа</button>${at === 'home' ? '' : '<button class="quiet" data-h>Главная</button>'}${nav.filter(n => at !== 'home' || n[0] === 'progress' || n[0] === 'settings').map(n => `<button class="quiet" data-n="${n[0]}"${n[0] === at ? ' aria-current="page"' : ''}>${n[1]}</button>`).join('')}</nav>${html}`;
  $('.brand').onclick = home; if ($('[data-h]')) $('[data-h]').onclick = home; nav.forEach(n => { const b = $(`[data-n="${n[0]}"]`); if (b) b.onclick = n[2]; }); scrollTo(0, 0);
}

// ——— Главная ———
function home() {
  const s = E.s, n = E.stage(), r = E.resumable(), first = !s.diag;
  page('home', first ? `<section class="home"><div class="sheet"><h1>Научитесь петь по нотам</h1><p>Занятия с самого начала, по 15–20 минут. Вы видите ноту, поёте её, а сайт слышит голос и подсказывает: выше или ниже.</p><button class="go" id="go">Начать</button><p class="soft">Сначала короткое знакомство: подберём удобную для вас высоту.</p><div class="staffbox" style="margin-top:14px"></div></div></section>`
    : `<section class="home"><div class="sheet"><div class="stage-no">Этап ${n} из ${STAGES.length}</div><h1>${STAGES[n - 1]}</h1><p>${STAGE_TEXT[n - 1]}</p><button class="go" id="go">${r ? 'Продолжить занятие' : 'Начать занятие'}</button>${s.lastSkill ? `<p class="soft">Последнее освоенное: ${esc(s.lastSkill.replace(/^./, c => c.toLowerCase()))}</p>` : `<p class="soft">Около 20 минут. Прервать можно в любой момент.</p>`}${E.known().length ? '<div class="mynotes"><h3>Ваши ноты</h3><p class="soft">Нажмите на ноту, чтобы её услышать.</p><div class="staffbox"></div></div>' : ''}</div><div class="row"><button id="pr">Свободная практика</button><button id="so">Мои мелодии</button></div></section>`);
  $('#go').onclick = () => first ? (busy = true, diagnose(root, E, home, lesson)) : lesson();
  if (!first) { $('#pr').onclick = practice; $('#so').onclick = songs; }
  const box = $('.staffbox'); if (!box) return;
  const notes = first ? ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'].map(i => note(i)) : E.pool().map(i => note(i));
  const S = new Staff(box, notes, { free: true, labels: true, hit: true }); st.push(S);
  const bind = () => S.gs.forEach((g, i) => { const f = async () => { await audio.wake(); S.cursor(i); await audio.one(notes[i].midi + (first ? 0 : E.shift), 1.2); if (S.cur === i) S.cursor(null); }; g.onclick = f; g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } }; }); bind(); S.onDraw = bind;
}

// ——— Занятие ———
async function ready(ui) { await audio.wake(); if (E.s.mic == null) await askMic(ui, E); else if (E.s.mic && !await mic.start()) { ui.begin('Микрофон сейчас недоступен', 'Можно заниматься и без него: вы будете сравнивать свой голос с роялем сами.'); if (await ui.choose([{ label: 'Попробовать ещё раз', v: 1 }, { label: 'Продолжить без микрофона', v: 0, go: 1 }])) { E.s.mic = null; return ready(ui); } } }
async function step(ui, it) { const c = E.make(it), f = RUN[it.type]; if (!f || c === null) return null; return f(ui, E, c, it); }
async function lesson() {
  busy = true; const x = E.resumable() || E.start(), ui = new Stage(root, { exit: () => { save(); home(); } }); ui.progress(x.list, x.at); await ready(ui);
  while (x.at < x.list.length) {
    const it = x.list[x.at]; ui.progress(x.list, x.at); let r = null;
    try { r = await step(ui, it); } catch (e) { console.error(it, e); }   // сбой одного упражнения не обрывает занятие
    if (ui.dead) return; if (r != null) x.log.push({ type: it.type, score: r }); x.at++; save();
  }
  const res = E.finish(); done(ui, res);
}
async function done(ui, r) {
  const got = [], n = r.newNotes; ui.clean(); mic.stop(); $('.top', root).style.visibility = 'hidden';
  if (n.length) got.push(`${n.length > 1 ? 'Новые ноты' : 'Новая нота'}: ${n.map(name).join(', ')}`);
  if (r.sang) got.push(`${r.sang} ${plural(r.sang, 'мелодия спета', 'мелодии спеты', 'мелодий спето')} по нотам и на слух`); if (r.tier) got.push('Новая фигура в ритме'); if (!got.length) got.push('Повторение пройденного');
  const better = [...r.better.map(k => SKILLS[k]), r.sight === 'level' && 'Пение с листа: мелодии стали сложнее', r.sight === 'help' && 'Пение с листа: подсказок нужно меньше'].filter(Boolean);
  ui.begin('Занятие закончено', 'Возвращайтесь завтра или когда будет удобно. Всё сохранено.', `<div class="ends"><div class="sheet"><h3>Сегодня</h3><ul>${got.map(t => `<li>${t}</li>`).join('')}</ul></div>${better.length ? `<div class="sheet"><h3>Стало получаться лучше</h3><ul>${better.map(t => `<li>${t}</li>`).join('')}</ul></div>` : ''}${r.next.length ? `<div class="sheet"><h3>Закрепим в следующий раз</h3><ul>${r.next.map(t => `<li>${cap(t)}</li>`).join('')}</ul></div>` : ''}</div>`);
  const v = await ui.choose([{ label: 'Ещё немного позаниматься', v: 1 }, { label: 'На главную', v: 0, go: 1 }]); ui.destroy(); v ? practice() : home();
}

// ——— Свободная практика ———
function practice() {
  const s = E.s, k = E.known().length;
  const L = [['Чтение нот', 'Узнавать ноты на стане', ['name', 'find', 'seq', 'name', 'find', 'dir'], k >= 3], ['Повторение звука', 'Попадать голосом в ноту рояля', ['voice', 'voice'], true], ['Слух', 'Выше, ниже или одинаково', ['hear', 'hear', 'hear', 'hear', 'hear', 'hear'], true], ['Мелодия на слух', 'Послушать и повторить', ['echo', 'echo', 'echo'], true], ['Ритм', 'Послушать и простучать', ['tap', 'rlisten', 'tap', 'tap'], true], ['Пение с листа', 'Петь по нотам новые мелодии', ['sight', 'sight', 'sight'], k >= 3], ['Интервалы', 'Шаги от одной ноты к другой', ['leap', 'leap', 'leap', 'leap'], s.sight.lv >= 5]];
  page('practice', `<h1>Свободная практика</h1><p class="soft">Любое освоенное упражнение отдельно. На ход занятий это влияет так же, как обычный урок.</p><div class="list">${L.filter(x => x[3]).map((x, i) => `<div class="sheet"><div><h3>${x[0]}</h3><p class="soft">${x[1]}</p></div><button data-i="${i}">Начать</button></div>`).join('')}</div>${L.every(x => x[3]) ? '' : '<p class="soft">Остальные упражнения откроются по ходу занятий.</p>'}`);
  root.querySelectorAll('[data-i]').forEach(b => b.onclick = async () => {
    const [t, , types] = L.filter(x => x[3])[b.dataset.i]; busy = true; const ui = new Stage(root, { exit: () => { save(); practice(); }, exitLabel: 'Закончить' }); await ready(ui);
    for (;;) {
      for (const type of types) { try { await step(ui, { type, rel: 0 }); } catch (e) { console.error(e); } if (ui.dead) return; save(); }
      ui.begin(t, 'Продолжим или закончим?'); if (!await ui.choose([{ label: 'Закончить', v: 0 }, { label: 'Продолжить', v: 1, go: 1 }])) break;
    } ui.destroy(); practice();
  });
}

// ——— Мелодии ———
const LVL = ['', 'Самая простая', 'Простая', 'Средняя', 'Посложнее', 'Со знаками'];
function songs() {
  const mark = s => { const x = E.songState(s.id); return x.best >= .8 ? '✓ Спета без рояля' : x.alone ? 'Разучиваем' : x.heard || x.along ? 'Знакомая' : ''; };
  page('songs', `<h1>Мои мелодии</h1><p class="soft">Слушать и петь вместе с роялем можно любую. Петь без рояля — когда знакомы все её ноты.</p><div class="list">${SONGS.map((s, i) => { const need = E.songNeeds(s); return `<div class="sheet"><div><h3>${s.title}</h3><p class="soft">${s.by}</p><p>${LVL[s.lvl]}${mark(s) ? ` · <b>${mark(s)}</b>` : ''}${need.length && need.length < 6 ? ` · впереди ${plural(need.length, 'нота', 'ноты', 'ноты')}: ${need.map(name).join(', ')}` : ''}</p></div><button data-p="${i}">Послушать</button><button class="${need.length ? '' : 'go'}" data-s="${i}">${need.length ? 'Открыть' : 'Разучить'}</button></div>`; }).join('')}</div>`);
  root.querySelectorAll('[data-p]').forEach(b => b.onclick = async () => {
    const on = b.classList.contains('on'); audio.stop(); root.querySelectorAll('[data-p]').forEach(x => { x.textContent = 'Послушать'; x.classList.remove('on'); }); if (on) return;
    const s = SONGS[b.dataset.p]; b.textContent = 'Остановить'; b.classList.add('on'); await audio.wake(); if (await audio.play(s.all, { shift: E.shiftFor(s.all), bpm: 92 }) && b.isConnected) { b.textContent = 'Послушать'; b.classList.remove('on'); }
  });
  root.querySelectorAll('[data-s]').forEach(b => b.onclick = async () => { busy = true; const ui = new Stage(root, { exit: () => { save(); songs(); }, exitLabel: 'К списку' }); await ready(ui); await songScreen(ui, E, { song: SONGS[b.dataset.s] }, {}, { lesson: false }); if (ui.dead) return; ui.destroy(); save(); songs(); });
}

// ——— Прогресс ———
const WORD = ['Ещё впереди', 'Знакомимся', 'Получается', 'Уверенно', 'Освоено'];
function progress() {
  const s = E.s, firm = E.known().filter(i => E.firm(i)), lv = s.sight.lv, d = s.days.length;
  page('progress', `<h1>Прогресс</h1><p class="soft">${s.sessions ? `${s.sessions} ${plural(s.sessions, 'занятие', 'занятия', 'занятий')} за ${d} ${plural(d, 'день', 'дня', 'дней')}.` : 'Здесь появятся результаты после первого занятия.'} Навык считается освоенным, когда он получается в разные дни.</p>
  <div class="list">${AREAS.map((a, i) => { const l = E.area(a); return `<div class="sheet"><div><h3>${a.t}</h3><p class="soft">${i === 0 && s.sessions ? `Знакомых нот: ${E.known().length}, уверенно узнаёте: ${firm.length}` : i === 4 && s.sessions ? `Сейчас: ${SIGHT[lv].t}` : a.d}</p></div><div><b>${WORD[l]}</b><div class="steps" aria-hidden="true">${[1, 2, 3, 4].map(k => `<i class="${k <= l ? 'f' : ''}"></i>`).join('')}</div></div></div>`; }).join('')}</div>`);
}

// ——— Настройки ———
function settings() {
  const s = E.s, S = s.set, rows = [
    ['Размер текста', 'text', [[1, 'Обычный'], [1.2, 'Крупнее'], [1.4, 'Самый крупный']]], ['Размер нот', 'staff', [[.85, 'Мельче'], [1, 'Обычный'], [1.25, 'Крупнее'], [1.5, 'Самый крупный']]],
    ['Точность голоса', 'tol', [[1.3, 'Мягко'], [1, 'Обычно'], [.75, 'Строго']], 'Насколько близко к ноте нужно петь.'], ['Темп упражнений', 'bpm', [[54, 'Медленный'], [66, 'Спокойный'], [80, 'Подвижный']]],
    ['Метроном, когда вы стучите ритм', 'tick', [[true, 'Слышен'], [false, 'Только виден']]], ['Названия под нотами в мелодиях', 'labels', [[false, 'Скрыты'], [true, 'Видны']], 'Без названий чтение запоминается лучше.'], ['Где звучит рояль', 'speakers', [[false, 'В наушниках'], [true, 'Из колонок']], 'Из колонок рояль попадает в микрофон, поэтому голос проверяется, только когда рояль молчит.'],
  ];
  page('settings', `<h1>Настройки</h1><div class="set">${rows.map(([t, k, o, d]) => `<div class="sheet"><h3>${t}</h3>${d ? `<p class="soft">${d}</p>` : ''}<div class="pickrow">${o.map((x, i) => `<button data-k="${k}" data-v="${i}" class="${S[k] === x[0] ? 'on' : ''}" aria-pressed="${S[k] === x[0]}">${x[1]}</button>`).join('')}</div></div>`).join('')}
  <div class="sheet"><h3>Голос</h3><p>Удобный диапазон: от ${midiName(s.range.lo)} до ${midiName(s.range.hi)}. Нота «до» звучит как ${midiName(midi('C4') + E.shift)}.</p><div class="pickrow"><button id="cal">Определить заново</button><button id="dn">Всё ниже</button><button id="up">Всё выше</button></div></div>
  <div class="sheet"><h3>Микрофон</h3><p class="soft">Голос не записывается и никуда не отправляется.</p><div class="pickrow"><button id="m1" class="${s.mic ? 'on' : ''}" aria-pressed="${!!s.mic}">Проверять голос</button><button id="m0" class="${s.mic === false ? 'on' : ''}" aria-pressed="${s.mic === false}">Заниматься без него</button></div></div>
  <div class="sheet"><h3>Прогресс</h3><p class="soft">Хранится в этом браузере. Сохраните файл, чтобы перенести занятия на другое устройство.</p><div class="pickrow"><button id="ex">Сохранить в файл</button><button id="im">Загрузить из файла</button><button id="rs">Начать сначала</button></div><input type="file" id="fl" accept=".json,application/json" hidden></div></div>
  <p class="foot">Рояль: семплы Salamander Grand Piano, Alexander Holm, <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>, сокращены до первых секунд. Нотный шрифт Bravura и шрифты PT — по лицензии OFL.</p>`);
  const redo = () => { const y = scrollY; save(); look(); settings(); scrollTo(0, y); };
  root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const r = rows.find(x => x[1] === b.dataset.k); S[r[1]] = r[2][b.dataset.v][0]; redo(); });
  const sh = d => async () => { s.shift = Math.max(-30, Math.min(18, E.shift + d)); s.range = { lo: s.range.lo + d, hi: s.range.hi + d }; redo(); await audio.wake(); audio.one(60 + E.shift, 1.4); }; $('#dn').onclick = sh(-1); $('#up').onclick = sh(1);
  $('#m1').onclick = () => { s.mic = true; redo(); }; $('#m0').onclick = () => { s.mic = false; redo(); };
  $('#cal').onclick = async () => { busy = true; await audio.wake(); const ui = new Stage(root, { exit: settings, exitLabel: 'Отмена' }); await ready(ui); const r = await findRange(ui, E); if (!r) return; s.range = r; s.shift = null; s.shift = E.shift; ui.destroy(); save(); settings(); };
  $('#ex').onclick = () => { const a = el(`<a download="с-листа-${new Date().toISOString().slice(0, 10)}.json"></a>`); a.href = URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' })); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  $('#im').onclick = () => $('#fl').click();
  $('#fl').onchange = async e => { const f = e.target.files[0]; if (!f) return; let o; try { o = revive(JSON.parse(await f.text())); } catch { await dialog('<h2>Файл не подошёл</h2><p>Нужен файл, который был сохранён кнопкой «Сохранить в файл».</p>', [{ label: 'Понятно', go: 1 }]); return; }
    if (await dialog(`<h2>Загрузить прогресс?</h2><p>В файле: ${o.sessions} ${plural(o.sessions, 'занятие', 'занятия', 'занятий')}. Он заменит прогресс в этом браузере.</p>`, [{ label: 'Отмена', v: 0 }, { label: 'Загрузить', v: 1, go: 1 }])) { E.s = o; save(); look(); home(); } };
  $('#rs').onclick = async () => { if (await dialog('<h2>Начать всё сначала?</h2><p>Прогресс в этом браузере сотрётся, вернуть его будет нельзя. Можно сначала сохранить файл.</p>', [{ label: 'Стереть и начать сначала', v: 1 }, { label: 'Оставить как есть', v: 0, go: 1 }])) { E.s = fresh(); save(); look(); home(); } };
}

document.addEventListener('visibilitychange', () => { if (document.hidden) { audio.stop(); save(); } });
look(); home();
