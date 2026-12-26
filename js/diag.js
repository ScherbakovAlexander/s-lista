// Первая встреча: звук, микрофон, удобный диапазон, слух, память на мелодию, ритм. До пяти минут, без оценок.
import { audio } from './audio.js';
import { mic } from './mic.js';
import { med, judge, segment } from './pitch.js';
import { Stage, el, sleep } from './ui.js';
import { midiName, baseShift, note } from './music.js';
import { RUN } from './exercises.js';

const PRESET = [['Низкий', 'как у большинства мужчин', { lo: 43, hi: 60 }], ['Средний', 'высокий мужской или низкий женский', { lo: 50, hi: 67 }], ['Высокий', 'как у большинства женщин', { lo: 55, hi: 72 }]];

/** Удобный диапазон. С микрофоном — по голосу, без него — выбор из трёх. → {lo, hi} */
export async function findRange(ui, E) {
  if (mic.state !== 'on') {
    ui.begin('Какой у вас голос?', 'Послушайте звуки и выберите тот, который легче спеть. Потом это можно изменить в настройках.');
    const box = el('<div class="opts words"></div>'); ui.mid.append(box); let r = PRESET[1][2];
    PRESET.forEach(([t, d, v]) => { const b = el(`<button data-opt>${t}<br><span class="soft" style="font-weight:400">${d}</span></button>`); b.onclick = () => { r = v; [...box.children].forEach(x => x.classList.toggle('on', x === b)); const m = (v.lo + v.hi) / 2 | 0; audio.play([m - 3, m, m + 3].map(midi => ({ midi, d: 1 })), { bpm: 70 }); }; box.append(b); });
    box.children[1].classList.add('on'); await ui.next(); return r;
  }
  ui.begin('Потяните удобный звук', 'Спойте «а-а-а» спокойным голосом, не высоко и не низко. Просто как хочется.');
  let sc = ui.scope('Слушаю вас'); const got = [];
  ui.off(mic.sub(f => { sc.push(f); if (f.midi != null) got.push(f.midi); const p = got.length / 90; sc.text(p >= 1 ? '✓ Спасибо, слышу хорошо' : f.midi != null ? 'Слышу вас, тяните ещё' : 'Слушаю вас', p >= 1 ? 'ok' : ''); if (p >= 1) setTimeout(() => ui.done('ok'), 700); }));
  let v = await ui.choose([{ label: 'Меня не слышно', v: 'no' }]);
  if (v === 'no' && got.length < 40) { mic.stop(); mic.state = 'denied'; return findRange(ui, E); }
  const base = Math.round(med(got)); let lo = base, hi = base;
  for (const dir of [-1, 1]) for (let k = 1; k <= 5; k++) {
    const m = base + dir * k * 2;
    ui.begin(dir < 0 ? 'Теперь чуть ниже' : 'Теперь чуть выше', 'Послушайте и повторите. Если уже неудобно, скажите об этом: напрягаться не нужно.');
    sc = ui.scope('Слушайте…'); const play = () => audio.one(m, 1.3); play();
    const h = ui.hold(m, { tol: 75, need: .45, sc, onDone: () => ui.done('ok') });
    v = await ui.choose([{ label: 'Послушать ещё раз', do: play, space: 1 }, { label: 'Уже неудобно', v: 'stop', go: 1 }]); h.stop();
    if (v !== 'ok') break; sc.text('✓ Удобно', 'ok'); if (dir < 0) lo = m; else hi = m; await sleep(600); if (ui.dead) return null;
  }
  // крайние ноты берутся с запасом; слишком узкий диапазон расширяем вокруг середины
  const c = (lo + hi) / 2; if (hi - lo < 12) { lo = Math.floor(c - 6); hi = Math.ceil(c + 6); } return { lo, hi };
}

export async function askMic(ui, E) {
  ui.begin('Можно я буду слышать, как вы поёте?', 'Тогда сайт подскажет, выше или ниже нужной ноты звучит голос.', '<div class="sheet"><p>Браузер спросит разрешение на микрофон. Нажмите «Разрешить».</p><p class="soft">Голос не записывается и никуда не отправляется: звук разбирается прямо на вашем устройстве.</p></div>');
  const v = await ui.choose([{ label: 'Заниматься без микрофона', v: 0 }, { label: 'Включить микрофон', v: 1, go: 1 }]);
  E.s.mic = !!v; if (!v) return false;
  if (await mic.start()) return true;
  ui.begin(mic.state === 'none' ? 'Микрофон не найден' : 'Браузер не дал доступ к микрофону', mic.state === 'none' ? 'Можно подключить его и попробовать ещё раз или заниматься без проверки голоса.' : 'Разрешение можно включить в адресной строке, слева от названия сайта. Или заниматься без проверки голоса.');
  const w = await ui.choose([{ label: 'Без микрофона', v: 0, go: 1 }, { label: 'Попробовать ещё раз', v: 1 }]);
  if (w) return askMic(ui, E); E.s.mic = false; return false;
}

export async function diagnose(root, E, home, startLesson) {
  await audio.wake(); const ui = new Stage(root, { exit: home, exitLabel: 'На главную' });
  ui.begin('Давайте познакомимся', 'Это займёт около пяти минут. Экзамена нет: мне нужно подобрать удобную высоту и первые упражнения.', '<div class="sheet"><p>Сначала проверим звук. Нажмите «Послушать»: должен зазвучать рояль.</p></div>');
  await ui.choose([{ label: 'Послушать', do: () => audio.play([60, 64, 67, 72].map(midi => ({ midi, d: 1 })), { bpm: 100 }), space: 1 }, { label: 'Слышу, дальше', v: 1, go: 1 }]);
  await askMic(ui, E);
  const r = await findRange(ui, E); if (!r) return; E.s.range = r; E.s.shift = baseShift(r); E.save();
  // слух
  let ear = 0; for (const lv of [.05, .3, .55]) { E.s.skills.hear.lv = lv; const c = E.make({ type: 'hear' }); ear += await RUN.hear(ui, E, c, {}) || 0; }
  // память на мелодию
  let mem = 0;
  for (const ids of [['C4', 'D4'], ['E4', 'D4', 'C4']]) { const notes = ids.map(i => note(i)); mem += await RUN.echo(ui, E, { notes, shift: E.shiftFor(notes) }, {}) || 0; }
  // ритм
  const rh = await RUN.tap(ui, E, { notes: [{ ...note('B4'), d: 1 }, { ...note('B4'), d: 1 }, { ...note('B4'), d: 2 }], meter: 4, tier: 0, bpm: 66 }, { easy: 1 }) || 0;
  E.s.skills.hear.lv = ear >= 2.7 ? .4 : ear >= 1.8 ? .2 : .05; E.s.skills.echo.lv = mem >= 1.8 ? .4 : mem >= 1 ? .2 : .05; E.s.skills.pitch.lv = mem >= 1.8 ? .3 : .1; E.s.skills.rtap.lv = rh >= .85 ? .3 : .1;
  if (rh < .6) E.s.set.bpm = 58; E.s.diag = true; E.save();
  const good = []; if (ear >= 2) good.push('вы хорошо слышите, какой звук выше'); if (mem >= 1.4) good.push('вы повторяете короткие мелодии голосом'); if (rh >= .8) good.push('вы держите ровный ритм');
  ui.begin('Всё готово к первому занятию', '', `<div class="sheet"><h3>Ваш удобный диапазон</h3><p>От ${midiName(r.lo)} до ${midiName(r.hi)}. Все мелодии будут звучать на этой высоте.</p>${good.length ? `<h3 style="margin-top:.8rem">Уже получается</h3><p>${good.join('; ').replace(/^./, c => c.toUpperCase())}.</p>` : '<p>Начнём с самых простых звуков и будем двигаться в вашем темпе.</p>'}<p>В первом занятии — три ноты и первая мелодия.</p></div>`);
  const v = await ui.choose([{ label: 'На главную', v: 0 }, { label: 'Начать первое занятие', v: 1, go: 1 }]); ui.destroy(); v ? startLesson() : home();
}
