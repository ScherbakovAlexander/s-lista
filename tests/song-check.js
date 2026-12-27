// Проверка экрана песни в браузере: const { sing } = await import('/tests/song-check.js'); await sing('luna', [0, …отклонения]).
await import('/tests/robot.js'); await installBot();
const { Engine, fresh } = await import('/js/engine.js'), { RUN } = await import('/js/exercises.js'), { SONGS } = await import('/js/songs.js'), { Stage } = await import('/js/ui.js'), { audio } = await import('/js/audio.js'), { mic } = await import('/js/mic.js');
await audio.wake(); await mic.start(); let ui, E; const q = s => document.querySelector(s);
export const bt = t => [...document.querySelectorAll('.stage button')].find(b => b.innerText === t);
export const open = async (id, set = {}) => { ui?.destroy(); E = new Engine(fresh()); E.s.mic = true; Object.assign(E.s.set, set); E.s.range = { lo: 46, hi: 64 }; for (const i of ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5']) E.introduce(i); for (const n of SONGS.find(s => s.id === id).all) if (!n.rest) E.introduce(n.id); ui = new Stage(q('#app'), { exit() {} }); RUN.song(ui, E, { song: SONGS.find(s => s.id === id) }, { type: 'song' }); await W8(300); };
/** until — остановиться на этой доле, чтобы снять экран; иначе допеть. */
export const sing = async (id, offs = [0], { mode = 'Спеть без рояля', until = Infinity, late = .15, set } = {}) => {
  await open(id, set); const s = SONGS.find(x => x.id === id), sh = E.shiftFor(s.all); bt(mode).click(); while (!q('.say').innerText.startsWith('Приготовьтесь')) await W8(10);
  const a = audio.seq; let t = 0, k = 0; for (const n of s.all) { while (audio.seq === a && audio.now() < a.start + t * a.beat + late) { await W8(5); if ((audio.now() - a.start) / a.beat > until) return state(); } if (n.rest) bot.hush(); else { const o = offs[k++ % offs.length]; o == null ? bot.hush() : bot.sing(n.midi + sh + o); } t += n.d; }
  while (!bt('Дальше')) await W8(20); bot.hush(); await W8(500); return state();
};
export const state = () => ({ say: q('.say').innerText, fb: q('.fb').innerText.replace(/\s+/g, ' '), marks: [...document.querySelectorAll('.mk')].map(e => e.textContent).join(''), errs, scrollY, width: document.documentElement.scrollWidth });
/** Момент «Первая нота»: бегунок обязан быть виден ещё до отсчёта. */
export const firstNote = async (id, off = 0) => { await open(id); const s = SONGS.find(x => x.id === id); bt('Спеть без рояля').click(); bot.sing(s.all.find(n => !n.rest).midi + E.shiftFor(s.all) + off); await W8(900); return state(); };
