// Рояль (семплы Salamander), метроном и расписание воспроизведения.
const FILES = { 39: 'Ds2', 45: 'A2', 51: 'Ds3', 57: 'A3', 63: 'Ds4', 69: 'A4', 75: 'Ds5', 81: 'A5' };
let ctx, master, buf = {}, loading, live = new Set(), busy = 0;

export const audio = {
  get ctx() { return ctx; },
  /** Вызывать из нажатия: браузер разрешает звук только после действия пользователя. */
  async wake() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
      master = ctx.createGain(); master.gain.value = 1.5; master.connect(comp).connect(ctx.destination);
    }
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 600))]).catch(() => {});
    loading ||= Promise.all(Object.entries(FILES).map(async ([m, f]) => {
      try { const r = await fetch(`audio/${f}.mp3`); if (r.ok) buf[m] = await ctx.decodeAudioData(await r.arrayBuffer()); } catch { /* останется синтезированный звук */ }
    }));
    await Promise.race([loading, new Promise(r => setTimeout(r, 4000))]);
  },
  now: () => ctx ? ctx.currentTime : 0,
  lag: () => ctx ? Math.min(.3, ctx.outputLatency || ctx.baseLatency || 0) : 0,
  /** Инструмент ещё звучит? Тогда микрофон слышит его, а не голос. */
  get sounding() { return ctx ? ctx.currentTime < busy : false; },
  note(m, at = ctx.currentTime, dur = 1, vel = .8) {
    const g = ctx.createGain(), end = at + dur, keys = Object.keys(buf).map(Number); let src, off;
    if (keys.length) {
      const k = keys.reduce((a, b) => Math.abs(b - m) < Math.abs(a - m) ? b : a);
      src = ctx.createBufferSource(); src.buffer = buf[k]; src.playbackRate.value = 2 ** ((m - k) / 12); src.connect(g);
      g.gain.setValueAtTime(vel, at); off = .12;
    } else {
      src = ctx.createOscillator(); src.type = 'triangle'; src.frequency.value = 440 * 2 ** ((m - 69) / 12); src.connect(g);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vel * .4, at + .01); g.gain.exponentialRampToValueAtTime(.05, at + dur); off = .06;
    }
    g.gain.setTargetAtTime(0, end, off / 2); g.connect(master); src.start(at); src.stop(end + off * 4);
    const v = { src, g }; live.add(v); src.onended = () => { live.delete(v); g.disconnect(); };
    busy = Math.max(busy, end + off * 1.6);
  },
  tick(at, strong) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(strong ? 1500 : 1050, at); o.frequency.exponentialRampToValueAtTime(strong ? 700 : 520, at + .04);
    g.gain.setValueAtTime(strong ? .3 : .17, at); g.gain.exponentialRampToValueAtTime(.001, at + .07);
    o.connect(g).connect(master); o.start(at); o.stop(at + .08); const v = { src: o, g }; live.add(v); o.onended = () => live.delete(v);
  },
  stop() {
    this.seq?.cancel(); this.seq = null; if (!ctx) return; const t = ctx.currentTime;
    for (const v of live) { try { v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, .025); v.src.stop(t + .15); } catch { /* уже остановлен */ } }
    live.clear(); busy = Math.min(busy, t + .15);
  },
  /** Проиграть ноты. onNote(i) — в момент звучания. count — тактов отсчёта, ticks — метроном. → Promise<true, если доиграли> */
  play(notes, { shift = 0, bpm = 72, onNote, onBeat, count = 0, ticks = false, meter = 4, silent = false, pickup = 0, tail = .15 } = {}) {
    this.stop(); if (!ctx) return Promise.resolve(false);
    const b = 60 / bpm, t0 = ctx.currentTime + .12, lead = count * meter - (pickup && count ? pickup : 0), start = t0 + Math.max(0, lead) * b, ev = [];
    let t = 0;
    notes.forEach((n, i) => { const at = start + t * b; if (!n.rest && !silent) this.note(n.midi + shift, at, n.d * b * .97, .78); ev.push([at, () => onNote?.(i, n)]); t += n.d; });
    const beats = Math.round(lead + t);
    for (let i = 0; i < beats; i++) { const at = t0 + i * b, k = ((i - lead + (pickup ? meter - pickup : 0)) % meter + meter) % meter; if (ticks || i < lead) this.tick(at, k === 0); ev.push([at, () => onBeat?.(i - lead, k)]); }
    const end = start + t * b; ev.sort((x, y) => x[0] - y[0]);
    return new Promise(res => {
      let i = 0, dead = false, id; const lag = this.lag(), me = { start, beat: b, cancel() { if (!dead) { dead = true; clearInterval(id); res(false); } } };
      this.seq = me;
      id = setInterval(() => { const n = ctx.currentTime - lag; while (i < ev.length && ev[i][0] <= n) { ev[i++][1](); if (dead) return; } if (n >= end + tail) { dead = true; clearInterval(id); if (this.seq === me) this.seq = null; res(true); } }, 12);
    });
  },
  one(m, dur = 1.3) { return this.play([{ midi: m, d: dur }], { bpm: 60, tail: 0 }); },
};
