// Экран занятия: заголовок, центр, отклик, кнопки. Плюс индикатор голоса.
import { audio } from './audio.js';
import { mic } from './mic.js';
import { Hold, diff } from './pitch.js';
import { KEYS } from './music.js';
import { GLYPHS } from './glyphs.js';

export const $ = (s, r = document) => r.querySelector(s);
export const el = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const PARTS = { warm: 'Разминка', read: 'Чтение нот', rhythm: 'Ритм', sight: 'Пение с листа', song: 'Мелодия' };

export class Stage {
  constructor(root, { exit, exitLabel = 'Прервать', items } = {}) {
    this.root = root; this.offs = []; this.items = items; this.dead = false;
    document.body.classList.add('lesson');
    root.innerHTML = `<div class="stage"><div class="top"><div class="parts"></div><button class="quiet">${exitLabel}</button></div><div class="ask" aria-live="polite"></div><div class="mid"></div><div class="fb" role="status"></div><div class="acts"></div></div>`;
    $('.top button', root).onclick = () => { this.destroy(); exit(); };
    this.askEl = $('.ask', root); this.mid = $('.mid', root); this.fbEl = $('.fb', root); this.actEl = $('.acts', root);
    this.key = e => {
      if (this.dead || document.querySelector('dialog[open]')) return;
      if (e.repeat) { if (this.onKey && e.key === ' ') e.preventDefault(); return; }
      if (this.onKey?.(e)) { e.preventDefault(); return; }
      const inBtn = e.target.closest?.('button,[role=button]');
      if (e.key === 'Enter' && !inBtn) $('.acts .go:not(:disabled)', root)?.click();
      else if (e.key === ' ' && !inBtn) { const b = $('[data-space]:not(:disabled)', root); if (b) { e.preventDefault(); b.click(); } }
      else if (/^[1-9]$/.test(e.key)) { const b = root.querySelectorAll('[data-opt]')[e.key - 1]; if (b && !b.disabled) b.click(); }
    };
    addEventListener('keydown', this.key);
  }
  /** Ход занятия — по частям, без счёта заданий. */
  progress(list, at) {
    const seq = []; list.forEach((it, i) => { let g = seq.find(s => s.b === it.block); if (!g) seq.push(g = { b: it.block, n: 0, d: 0 }); g.n++; if (i < at) g.d++; });
    $('.parts', this.root).innerHTML = seq.map(g => `<div class="${list[at]?.block === g.b ? 'now' : ''}"><i><b style="width:${g.d / g.n * 100}%"></b></i><span>${PARTS[g.b] || ''}</span></div>`).join('');
  }
  begin(title, sub = '', mid = '') {
    this.clean(); this.ask(title, sub); this.mid.innerHTML = mid; this.fb(); this.actEl.innerHTML = ''; this.onKey = null; scrollTo(0, 0);
  }
  ask(title, sub = '') { this.askEl.innerHTML = `<h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}`; }
  fb(kind, html) { this.fbEl.className = 'fb ' + (kind || ''); this.fbEl.innerHTML = kind ? `<span class="ic" aria-hidden="true">${{ ok: '✓', off: '→', info: '♪' }[kind]}</span><p>${html}</p>` : ''; }
  off(fn) { this.offs.push(fn); return fn; }
  clean() { this.offs.splice(0).forEach(f => f()); audio.stop(); }
  /** Кнопки: { label, v } завершают ожидание, { label, do } — действуют и остаются. go — главная, space — клавиша «пробел». */
  choose(list) {
    this.actEl.innerHTML = '';
    return new Promise(res => {
      this.done = v => { this.done = () => {}; if (!this.dead) res(v); };
      for (const b of list.filter(Boolean)) {
        const x = el(`<button class="${b.go ? 'go' : b.quiet ? 'quiet' : ''}"${b.space ? ' data-space' : ''}>${b.label}</button>`);
        x.onclick = e => { if (e.detail) x.blur(); /* после мыши пробел не должен нажимать ту же кнопку */ b.do ? b.do(x) : this.done(b.v); }; this.actEl.append(x);
      }
    });
  }
  next(label = 'Дальше', extra = []) { return this.choose([...extra, { label, v: 'next', go: 1 }]); }
  destroy() { this.dead = true; this.clean(); removeEventListener('keydown', this.key); document.body.classList.remove('lesson'); }

  /** Блок «голос»: линия высоты и подпись. */
  scope(text = '') {
    const box = el(`<div class="scope"><canvas></canvas></div>`), say = el(`<div class="say" role="status">${text}</div>`); this.mid.append(say, box);
    return this.sc = new Scope($('canvas', box), say);
  }
  /** Слушать, пока голос не продержится на ноте. onDone вызывается один раз. */
  hold(target, { tol, need = .6, rearm = false, sc, onState, onDone }) {
    const h = new Hold(target, { tol, need, rearm }); let last = 0, shown = '', fin = false; sc?.aim(target, tol);
    const un = this.off(mic.sub(fr => {
      const r = h.feed(fr); sc?.push(fr, r); onState?.(r, fr);
      const [kind, txt] = saying(r); if (sc && (txt !== shown && (fr.t - last > .3 || kind === 'ok'))) { last = fr.t; shown = txt; sc.text(txt, kind); }
      if (r.done && !fin) { fin = true; un(); onDone(r); }
    }));
    return { stop: un, h };
  }
}
export function saying(r) {
  if (r.state === 'silent') return ['', r.progress > .1 ? 'Можно вдохнуть и продолжить' : 'Слушаю вас'];
  if (r.state === 'wait') return ['', 'Слышу вас'];
  if (r.state === 'ok') return ['ok', '✓ Совпадает'];
  const far = Math.abs(r.d) > 2.2;
  return ['off', r.d > 0 ? (far ? '↓ Спойте ниже' : '↓ Спойте немного ниже') : far ? '↑ Спойте выше' : '↑ Спойте немного выше'];
}

/** Линия голоса за последние секунды относительно нужной ноты. */
export class Scope {
  constructor(cv, say) { this.cv = cv; this.say = say; this.tr = []; this.target = null; this.fit(); this.paint(); }
  fit() { const r = devicePixelRatio || 1; this.w = this.cv.clientWidth || 600; this.h = this.cv.clientHeight || 160; this.cv.width = this.w * r; this.cv.height = this.h * r; this.c = this.cv.getContext('2d'); this.c.setTransform(r, 0, 0, r, 0, 0); }
  aim(m, tol) { this.target = m; this.tol = tol / 100; this.tr = []; this.prog = 0; this.paint(); }
  text(t, kind = '') { this.say.textContent = t; this.say.className = 'say ' + kind; }
  push(fr, r) {
    let d = null; if (fr.midi != null) { d = this.target == null ? fr.midi - (this.mid ??= fr.midi) : r?.d ?? ((fr.midi - this.target + 78) % 12 - 6); if (this.target != null && Math.abs(fr.midi - this.target) <= 7) d = fr.midi - this.target; }
    this.tr.push([fr.t, d, r?.state === 'ok']); while (this.tr[0][0] < fr.t - 4) this.tr.shift(); this.prog = r?.progress || 0; this.paint();
  }
  paint() {
    if (!this.cv.isConnected) return; if (Math.abs(this.cv.clientWidth - this.w) > 4) this.fit();
    const { c, w, h } = this, R = 5, y = d => h / 2 - Math.max(-R, Math.min(R, d)) * (h / 2 - 12) / R, L = 86;
    c.clearRect(0, 0, w, h); c.font = '700 17px "PT Sans", sans-serif'; c.textBaseline = 'middle'; c.fillStyle = '#5b545c';
    if (this.target != null) {
      const a = y(this.tol), b = y(-this.tol);
      c.fillText('выше', 0, 16); c.fillText('ниже', 0, h - 16); c.fillStyle = '#6e1a35'; c.fillText('нота', 0, h / 2);
      c.fillStyle = '#f3e4e6'; c.fillRect(L, a, w - L, b - a); c.fillStyle = '#b9d9e6'; c.fillRect(L, a, (w - L) * Math.min(1, this.prog), b - a);
      c.strokeStyle = '#6e1a35'; c.lineWidth = 2; c.beginPath(); c.moveTo(L, h / 2); c.lineTo(w, h / 2); c.stroke();
    }
    if (!this.tr.length) return; const t1 = this.tr.at(-1)[0], x = t => w - 16 - (t1 - t) / 4 * (w - L - 20);
    c.lineCap = c.lineJoin = 'round'; let p = null;
    for (const s of this.tr) { if (s[1] == null) { p = null; continue; } if (p) { c.strokeStyle = s[2] || this.target == null ? '#0a5f86' : '#96500a'; c.lineWidth = 5; c.beginPath(); c.moveTo(x(p[0]), y(p[1])); c.lineTo(x(s[0]), y(s[1])); c.stroke(); } p = s; }
    const z = this.tr.at(-1); if (z[1] != null) { c.fillStyle = z[2] || this.target == null ? '#0a5f86' : '#96500a'; c.beginPath(); c.arc(x(z[0]), y(z[1]), 11, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.stroke(); }
  }
}
/** Дорожка песни на нотном стане: полосы — нужная высота каждой ноты, линия — голос, вертикаль — сейчас. После пения остаётся для разбора. */
export class Roll {
  constructor(host) {
    this.host = host; host.innerHTML = '<div class="legend"><span><i class="need"></i>нужная высота</span><span class="mine"><i></i>ваш голос</span></div><div class="rollwin"><canvas role="img" aria-label="График: нужная высота нот и ваш голос"></canvas></div>';
    this.win = host.lastElementChild; this.cv = $('canvas', host); this.tr = []; this.marks = {}; this.now = null; this.hot = null;
    this.ro = new ResizeObserver(() => { if (this.bars && Math.abs(this.win.clientWidth - this.W) > 4) { this.fit(); this.paint(); } }); this.ro.observe(host); this.win.onscroll = () => this.paint();
  }
  /** notes — запись, labels — подписи по спетым нотам, lead — доли отсчёта слева. */
  set(notes, { labels = [], lead = 4, meter = 4, tol = 55, key = 'C' }) {
    let t = 0, k = 0; this.bars = []; notes.forEach((n, i) => { if (!n.rest) this.bars.push({ i, t, d: n.d, m: n.midi, label: labels[k++] || '' }); t += n.d; });
    this.len = t; this.lead = lead; this.meter = meter; this.tol = tol / 100; this.key = KEYS[key] || {}; this.pad = this.bars.some(b => b.label) ? 36 : 16;
    // Опоры: где на стане стоит каждая ступень тональности. Между ними высота идёт плавно.
    this.an = []; for (let o = 1; o < 8; o++) 'CDEFGAB'.split('').forEach((l, i) => this.an.push([12 * (o + 1) + [0, 2, 4, 5, 7, 9, 11][i] + (this.key[l] || 0), o * 7 + i]));
    const st = this.bars.map(b => this.step(b.m)); this.lo = Math.min(29, ...st) - 1.3; this.hi = Math.max(40.6, ...st.map(x => x + .8)); this.clear(); this.fit(); this.paint();
  }
  step(m) { const a = this.an; let i = 1; while (i < a.length - 1 && a[i][0] < m) i++; const [p, q] = [a[i - 1], a[i]]; return p[1] + (m - p[0]) / (q[0] - p[0]) * (q[1] - p[1]); }
  clear() { this.live = null; this.tr = []; this.marks = {}; this.now = null; this.hot = null; this.win.scrollLeft = 0; }
  fit() {
    const r = devicePixelRatio || 1; this.W = this.win.clientWidth || 600; this.w = Math.max(this.W, (this.len + this.lead) * 42); this.h = this.cv.clientHeight || 190;
    this.cv.style.width = this.w + 'px'; this.cv.width = this.w * r; this.cv.height = this.h * r; this.c = this.cv.getContext('2d'); this.c.setTransform(r, 0, 0, r, 0, 0); this.u = (this.w - 14) / (this.len + this.lead);
  }
  x(t) { return 4 + (t + this.lead) * this.u; }
  y(m) { return this.ys(this.step(m)); }
  ys(s) { return 10 + (this.hi - Math.max(this.lo, Math.min(this.hi, s))) / (this.hi - this.lo) * (this.h - this.pad); }
  at(t) { let b = this.bars[0]; for (const q of this.bars) if (q.t <= t) b = q; return b; }
  /** Вести линию времени, пока звучит seq. */
  run(seq) {
    this.clear(); this.seq = seq;
    const step = () => { if (audio.seq !== seq || this.seq !== seq || !this.cv.isConnected) return; this.now = (audio.now() - audio.lag() - seq.start) / seq.beat; if (this.w > this.W + 4) this.win.scrollLeft = this.x(this.now) - this.W * .35; this.paint(); requestAnimationFrame(step); }; step();
  }
  halt() { this.seq = null; this.now = null; this.paint(); }
  /** Звучит первая нота: полоса выделена, бегунок уже слушает. */
  ready() { this.seq = null; this.clear(); this.now = 0; this.paint(); }
  /** Кадр голоса; d — отклонение от нужной ноты в полутонах. */
  push(fr) {
    if (!this.bars) return; const t = this.seq ? (fr.t - audio.lag() - this.seq.start) / this.seq.beat : 0, b = this.at(t), rec = this.seq && t >= -.2;
    if (fr.midi == null) { this.live = null; if (rec) this.tr.push(null); else this.paint(); return; }
    // мимо ноты октаву выбираем по соседней точке, иначе хвост прошлой ноты на скачке рисуется в чужой октаве
    const d = diff(fr.midi, b.m + this.shift), ok = Math.abs(d) <= this.tol, z = this.live; let y = b.m + d; if (!ok && z) y += 12 * Math.round((z[0] - y) / 12);
    this.live = [y, ok]; if (rec) this.tr.push([t, y, ok]); else if (!this.seq) this.paint();
  }
  /** Разбор одной ноты: время стоит, видно только, насколько голос выше или ниже. */
  probe(i, d, ok) { const b = this.bars.find(q => q.i === i); this.hot = b && { b, d, ok }; if (b && this.w > this.W + 4) this.win.scrollLeft = this.x(b.t) - this.W * .4; this.paint(); }
  paint() {
    if (!this.bars) return; const { c, w, h } = this, R = 7, dot = (x, y, ok) => { c.fillStyle = ok ? '#0a5f86' : '#96500a'; c.beginPath(); c.arc(x, y, 10, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.stroke(); };
    c.clearRect(0, 0, w, h); c.lineWidth = 1; c.strokeStyle = '#e4dedc';
    for (let t = 0; t <= this.len + .01; t += this.meter) { c.beginPath(); c.moveTo(this.x(t), 0); c.lineTo(this.x(t), h); c.stroke(); }
    const sp = (h - this.pad) / (this.hi - this.lo); c.strokeStyle = '#8c858b'; c.lineWidth = 1.3;
    for (const s of [30, 32, 34, 36, 38]) { c.beginPath(); c.moveTo(0, this.ys(s)); c.lineTo(w, this.ys(s)); c.stroke(); }
    // добавочные линейки под и над станом
    for (const b of this.bars) { const s = Math.round(this.step(b.m)), add = q => { c.beginPath(); c.moveTo(this.x(b.t) - 4, this.ys(q)); c.lineTo(this.x(b.t + b.d) + 1, this.ys(q)); c.stroke(); }; for (let q = 28; q >= s; q -= 2) add(q); for (let q = 40; q <= s; q += 2) add(q); }
    const cur = this.hot ? this.hot.b : this.now >= 0 && this.now != null ? this.at(this.now) : null, sx = this.win.scrollLeft;
    for (const b of this.bars) {
      const x = this.x(b.t) + 1.5, bw = b.d * this.u - 3, y = this.y(b.m), half = Math.max(6, (this.y(b.m - this.tol) - this.y(b.m + this.tol)) / 2), k = this.marks[b.i];
      c.beginPath(); c.roundRect(x, y - half, bw, half * 2, Math.min(R, bw / 2)); c.fillStyle = k === 'ok' ? '#c5e0eb' : k ? '#f6dcb8' : b === cur ? '#dfb3bf' : '#efdfe2'; c.globalCompositeOperation = 'multiply'; c.fill(); c.globalCompositeOperation = 'source-over'; c.strokeStyle = k === 'ok' ? '#0a5f86' : k ? '#96500a' : '#6e1a35'; c.lineWidth = b === cur ? 3 : 1.5; c.stroke();
      if (b.label) { c.font = '400 16px "PT Sans", sans-serif'; if (c.measureText(b.label).width < bw + 6) { c.fillStyle = '#1d1a1f'; c.textBaseline = 'alphabetic'; c.fillText(b.label, x + 2, h - 6); } }
    }
    c.lineCap = c.lineJoin = 'round'; c.lineWidth = 4.5; let p = null;
    for (const s of this.tr) { if (!s) { p = null; continue; } if (p && s[0] - p[0] < .3) { c.strokeStyle = s[2] ? '#0a5f86' : '#96500a'; c.beginPath(); c.moveTo(this.x(p[0]), this.y(p[1])); c.lineTo(this.x(s[0]), this.y(s[1])); c.stroke(); } p = s; }
    // ключ стоит на месте, пока дорожка едет; на узком экране уезжает вместе с ней, чтобы не закрывать голос
    const g = sp / 5, ks = Object.entries(this.key), stay = (34 + ks.length * 11) * g < this.W * .16, glyph = (n, x, s) => { c.save(); c.translate((stay ? sx : 0) + x, this.ys(s)); c.scale(g, g); c.fillStyle = '#1d1a1f'; c.fill(new Path2D(GLYPHS[n].d)); c.restore(); };
    if (stay && sx > 2) { const e = (34 + ks.length * 11) * g; c.fillStyle = '#fffefb'; c.fillRect(sx, 0, e, h); c.strokeStyle = '#8c858b'; c.lineWidth = 1.3; for (const s of [30, 32, 34, 36, 38]) { c.beginPath(); c.moveTo(sx, this.ys(s)); c.lineTo(sx + e, this.ys(s)); c.stroke(); } }
    glyph('clef', 3, 32); ks.forEach(([l, a], i) => glyph(a > 0 ? 'sharp' : 'flat', (32 + i * 10) * g, a > 0 ? 38 : 34));
    if (this.now != null) { const x = this.x(Math.min(this.now, this.len)); c.strokeStyle = '#6e1a35'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    if (this.live && !this.hot) dot(this.now == null ? this.x(0) - 16 : this.x(Math.min(this.now, this.len)), this.y(this.live[0]), this.live[1]);
    if (this.hot?.d != null) dot(this.x(this.hot.b.t + this.hot.b.d / 2), this.y(this.hot.b.m + this.hot.d), this.hot.ok);
  }
  destroy() { this.seq = null; this.ro.disconnect(); }
}
export function dialog(html, buttons) {
  return new Promise(res => {
    const d = el(`<dialog>${html}<div class="acts" style="position:static;background:none;padding-bottom:0"></div></dialog>`); const end = v => { if (d.open) d.close(); d.remove(); res(v); };
    buttons.forEach(b => { const x = el(`<button class="${b.go ? 'go' : ''}">${b.label}</button>`); x.onclick = () => end(b.v); $('.acts', d).append(x); });
    d.onclose = () => end(null); document.body.append(d); d.showModal();
  });
}
