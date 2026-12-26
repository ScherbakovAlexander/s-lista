// Экран занятия: заголовок, центр, отклик, кнопки. Плюс индикатор голоса.
import { audio } from './audio.js';
import { mic } from './mic.js';
import { Hold } from './pitch.js';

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
    const box = el(`<div class="scope"><canvas></canvas></div>`), say = el(`<div class="say" role="status">${text}</div>`); this.mid.append(box, say);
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
export function dialog(html, buttons) {
  return new Promise(res => {
    const d = el(`<dialog>${html}<div class="acts" style="position:static;background:none;padding-bottom:0"></div></dialog>`); const end = v => { if (d.open) d.close(); d.remove(); res(v); };
    buttons.forEach(b => { const x = el(`<button class="${b.go ? 'go' : ''}">${b.label}</button>`); x.onclick = () => end(b.v); $('.acts', d).append(x); });
    d.onclose = () => end(null); document.body.append(d); d.showModal();
  });
}
