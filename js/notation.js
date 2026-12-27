// Нотный стан в SVG. Промежуток между линейками = 10 единиц; линейки y = 0…40.
import { GLYPHS as G } from './glyphs.js';
import { KEYS, pitch, name } from './music.js';

const yOf = step => 40 - (step - 30) * 5;
const W = { 4: 66, 3: 60, 2: 48, 1.5: 42, 1: 36, .75: 28, .5: 25, .25: 20 };
const HEAD = 11.8, f = v => +v.toFixed(2);
const gl = (n, x, y, cls = '') => `<path class="${cls}" transform="translate(${f(x)} ${f(y)})" d="${G[n].d}"/>`;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

/**
 * layout(notes, opts) → { svg, w, h, pos }
 * opts: width — сколько единиц помещается по ширине; clef, time [4,4], key, free (без тактов), labels (названия нот),
 * lyrics [слоги], line (ритм на одной линейке), hit (ноты нажимаются), pickup (доли затакта), room (место для отметок сверху)
 */
export function layout(notes, o = {}) {
  const width = o.width || 400, line = !!o.line, clef = o.clef !== false && !line, key = KEYS[o.key || 'C'];
  const bpb = o.time ? o.time[0] * 4 / o.time[1] : 0;
  // 1. Такты
  const bars = []; let bar = [], t = 0, need = o.pickup || bpb;
  notes.forEach((n, i) => {
    bar.push({ n, i, t }); t += n.d;
    if (!o.free && bpb && t >= need - 1e-6) { bars.push(bar); bar = []; t = 0; need = bpb; }
    else if (o.free && o.chunk && bar.length >= o.chunk) { bars.push(bar); bar = []; }
  });
  if (bar.length) bars.push(bar);
  // 2. Ширина нот; знаки альтерации — если их нет при ключе и они ещё не стояли в этом такте
  let si = 0;
  for (const b of bars) {
    const seen = {};
    for (const e of b) {
      const n = e.n; e.w = (W[n.d] || 36) * (o.gap || 1);
      if (n.rest) continue;
      if (!line) {
        const letter = pitch(n.id).letter, cur = seen[n.step] ?? key[letter] ?? 0;
        if (n.acc !== cur) { e.acc = n.acc > 0 ? 'sharp' : n.acc < 0 ? 'flat' : 'natural'; e.pre = G[e.acc].w + 3; seen[n.step] = n.acc; }
        if (o.labels) e.label = name(n.id);
      }
      if (o.lyrics) e.lyr = o.lyrics[si];
      si++;
      const txt = Math.max((e.label || '').length * 5.2, (e.lyr || '').length * 5.7);
      e.w = Math.max(e.w, txt + 7) + (e.pre || 0);
    }
  }
  // 3. Раскладка тактов по строкам
  const ks = Object.keys(key).length;
  const head = first => (clef ? 34 + (ks ? 14 : 0) : 6) + (o.time && first && !o.free ? 24 : 0) + (notes.length === 1 ? 36 : o.free && !line ? 14 : 6);
  const bw = b => b.reduce((s, e) => s + e.w, 0) + 12;
  const rows = []; let row = null;
  for (const b of bars) {
    const w = bw(b);
    if (row && row.used + w <= width) { row.bars.push(b); row.used += w; }
    else rows.push(row = { bars: [b], used: head(!rows.length) + w });
  }
  // последняя строка с одиноким тактом некрасива — подтягиваем такт сверху
  if (rows.length > 1) {
    const L = rows.at(-1), P = rows.at(-2);
    if (L.bars.length === 1 && P.bars.length > 2) { const b = P.bars.pop(); P.used -= bw(b); L.bars.unshift(b); L.used += bw(b); }
  }
  const maxUsed = Math.max(...rows.map(r => r.used)), full = rows.length > 1 ? Math.max(width, maxUsed) : maxUsed;
  // 4. Рисуем
  const steps = notes.filter(n => !n.rest).map(n => line ? 34 : n.step);
  const top = Math.max(o.room ? 30 : clef ? 19 : 12, -yOf(Math.max(38, ...steps)) + 14 + (o.room ? 20 : 0));
  const low = Math.max(40, yOf(Math.min(...steps, 40)) + 6);
  const labY = low + 15, lyrY = labY + (o.labels ? 14 : 5);
  const rowH = top + (o.lyrics ? lyrY + 8 : o.labels ? labY + 6 : Math.max(low + 8, clef ? 62 : 0));
  const out = [], pos = [];
  rows.forEach((r, ri) => {
    const y0 = ri * rowH + top, h0 = head(ri === 0);
    const k = Math.min(rows.length > 1 && ri === rows.length - 1 ? 1.45 : 9, (full - h0 - r.bars.length * 12) / (r.used - h0 - r.bars.length * 12));
    const rw = h0 + (r.used - h0 - r.bars.length * 12) * k + r.bars.length * 12, s = [];
    if (line) s.push(`<path class="ln" d="M${o.time && ri === 0 ? h0 - 6 : 0} 20H${f(rw)}"/>`);
    else for (let i = 0; i < 5; i++) s.push(`<path class="ln" d="M0 ${i * 10}H${f(rw)}"/>`);
    let x = 5;
    if (clef) { s.push(gl('clef', x, 30, 'ink')); x += 31; }
    if (clef && key.F) s.push(gl('sharp', x, yOf(38), 'ink'));
    if (clef && key.B) s.push(gl('flat', x, yOf(34), 'ink'));
    if (clef && ks) x += 14;
    if (o.time && ri === 0 && !o.free) { s.push(gl('t' + o.time[0], x, 10, 'ink'), gl('t' + o.time[1], x, 30, 'ink')); }
    x = h0;
    r.bars.forEach((b, bi) => {
      // группы восьмых: пара внутри одной доли — под одним ребром
      const beamed = new Set();
      b.forEach((e, j) => {
        const q = b[j + 1]; e.x = x + (e.pre || 0); x += e.w * k;
        if (q && e.n.d === .5 && q.n.d === .5 && !e.n.rest && !q.n.rest && Math.abs((e.t + (o.pickup && ri === 0 && bi === 0 ? bpb - o.pickup : 0)) % 1) < 1e-6) { e.beam = q; beamed.add(e).add(q); }
      });
      for (const e of b) if (e.beam) {
        const q = e.beam, a = line ? 34 : e.n.step, c = line ? 34 : q.n.step, up = line || (a + c) / 2 < 34;
        const dx = up ? HEAD - .7 : .7, ya = yOf(a), yc = yOf(c), sl = Math.max(-8, Math.min(8, (yc - ya) * .5));
        let b1, b2;
        if (up) { b1 = Math.min(ya - 32, yc - 32 - sl); b2 = b1 + sl; } else { b1 = Math.max(ya + 32, yc + 32 - sl); b2 = b1 + sl; }
        e.up = q.up = up; e.stem = b1; q.stem = b2;
        const x1 = e.x + dx - .65, x2 = q.x + dx + .65, th = up ? 5 : -5;
        s.push(`<path class="ink" d="M${f(x1)} ${f(b1)}L${f(x2)} ${f(b2)}V${f(b2 + th)}L${f(x1)} ${f(b1 + th)}Z"/>`);
      }
      for (const e of b) {
        const n = e.n, g = [];
        const step = line ? 34 : n.step, y = n.rest ? 20 : yOf(step);
        if (n.rest) {
          const nm = n.d >= 4 ? 'restWhole' : n.d >= 2 ? 'restHalf' : n.d >= 1 ? 'restQuarter' : 'rest8';
          g.push(gl(nm, e.x, nm === 'restWhole' ? 10 : 20, 'ink'));
        } else {
          if (!line) {
            for (let l = 28; l >= step; l -= 2) g.push(`<path class="led" d="M${f(e.x - 5)} ${yOf(l)}h${HEAD + 10}"/>`);
            for (let l = 40; l <= step; l += 2) g.push(`<path class="led" d="M${f(e.x - 5)} ${yOf(l)}h${HEAD + 10}"/>`);
          }
          if (e.acc) g.push(gl(e.acc, e.x - G[e.acc].w - 3, y, 'ink'));
          g.push(gl(n.d >= 4 ? 'whole' : n.d >= 2 ? 'half' : 'black', e.x, y, 'ink'));
          if (n.d < 4) {
            const up = e.up ?? (line || step < 34), sx = e.x + (up ? HEAD - .7 : .7);
            const end = e.stem ?? (up ? Math.min(y - 34, line ? 99 : 20) : Math.max(y + 34, 20));
            g.push(`<path class="stem" d="M${f(sx)} ${f(y + (up ? -1.8 : 1.8))}V${f(end)}"/>`);
            if (n.d < 1 && !beamed.has(e)) g.push(gl(up ? 'flagUp' : 'flagDown', sx - .6, end, 'ink'));
          }
          if ([3, 1.5, .75].includes(n.d)) g.push(`<circle class="ink" cx="${f(e.x + HEAD + (n.d === 3 ? 6 : 6))}" cy="${f(y - (step % 2 ? 0 : 5) * (line ? 1 : 1))}" r="2.1"/>`);
          if (e.label) g.push(`<text class="lab" x="${f(e.x + HEAD / 2)}" y="${labY}">${e.label}</text>`);
          if (e.lyr) g.push(`<text class="lyr" x="${f(e.x + HEAD / 2)}" y="${lyrY}">${esc(e.lyr)}</text>`);
        }
        const cx = e.x + (n.rest ? 5 : HEAD / 2);
        const hit = o.hit ? `<rect class="hit" x="${f(cx - e.w * k / 2 + 2)}" y="${-top + 2}" width="${f(e.w * k - 4)}" height="${rowH - 4}" rx="6"/>` : '';
        s.push(`<g class="n" data-i="${e.i}"${o.hit ? ` tabindex="0" role="button" aria-label="Нота ${e.i + 1}"` : ''}>${hit}` +
          `<rect class="cur" x="${f(cx - 13)}" y="${f(Math.min(-8, y - 12))}" width="26" height="${f(Math.max(48, y + 12) - Math.min(-8, y - 12))}" rx="7"/>${g.join('')}</g>`);
        pos[e.i] = { x: cx, y: y + y0, row: ri, y0, markY: y0 - top + 19 };
      }
      const last = ri === rows.length - 1 && bi === r.bars.length - 1;
      if (last) s.push(`<path class="stem" d="M${f(rw - 6)} ${line ? 5 : 0}V${line ? 35 : 40}"/><path class="end" d="M${f(rw - 1.6)} ${line ? 5 : 0}V${line ? 35 : 40}"/>`);
      else if (!o.free) s.push(`<path class="stem" d="M${f(x + 2)} ${line ? 5 : 0}V${line ? 35 : 40}"/>`);
      x += 12;
    });
    out.push(`<g transform="translate(0 ${f(y0)})">${s.join('')}</g>`);
  });
  const w = f(full + 1), h = f(rows.length * rowH);
  return { w, h, pos, svg: `<svg class="staff" viewBox="-1 0 ${w} ${h}" role="${o.hit ? 'group' : 'img'}" aria-label="Нотный стан"><g class="body">${out.join('')}</g><g class="over"></g></svg>` };
}

export const MARK = { ok: '✓', high: '↓', low: '↑', miss: '–', dur: '↔' };

/** Живой стан: курсор, отметки, положение голоса. */
export class Staff {
  constructor(host, notes, opts = {}) {
    this.host = host; this.notes = notes; this.o = opts; this.marks = {}; this.draw();
    let w = host.clientWidth;
    this.ro = new ResizeObserver(() => { if (host.isConnected && Math.abs(host.clientWidth - w) > 8) { w = host.clientWidth; this.draw(); } });
    this.ro.observe(host);
  }
  draw() {
    const px = (this.host.clientWidth || 800) - 4, user = Staff.zoom || 1;
    let sc = (px < 560 ? 1.55 : px < 800 ? 1.95 : 2.3) * user * (this.o.scale || 1);
    let L = layout(this.notes, { ...this.o, width: px / sc });
    // стан без тактов сам не переносится: на узком экране делим его на строки, а не мельчим
    if (this.o.free) for (let k = Math.ceil(L.w * sc / px), n = this.notes.length; L.w * sc > px * 1.3 && Math.ceil(n / k) > 1; k++) L = layout(this.notes, { ...this.o, width: px / sc, chunk: Math.ceil(n / k) });
    this.host.innerHTML = L.svg; this.pos = L.pos;
    this.svg = this.host.firstElementChild; this.over = this.svg.querySelector('.over');
    sc = Math.min(sc, px / L.w);
    this.svg.style.width = L.w * sc + 'px'; this.svg.style.height = L.h * sc + 'px';
    this.gs = [...this.svg.querySelectorAll('.n')].sort((a, b) => a.dataset.i - b.dataset.i);
    const m = this.marks; this.marks = {}; for (const i in m) this.mark(+i, m[i]);
    if (this.cur != null) this.cursor(this.cur);
    this.onDraw?.();
  }
  cursor(i) {
    this.cur = i; this.gs.forEach((g, k) => g.classList.toggle('on', k === i));
    if (i == null) this.voice(null);
    else if (this.pos[i].row !== this._row) { this._row = this.pos[i].row; const r = this.gs[i].getBoundingClientRect(), win = this.host.closest('.notewin'); if (win) this.reveal(i); else if (r.top < 90 || r.bottom > innerHeight - 130) this.gs[i].scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }
  /** Высота одной строки на экране. */
  rowPx() { return this.svg.getBoundingClientRect().height / (1 + Math.max(...this.pos.map(p => p?.row || 0))); }
  /** Показать строку ноты i в окне с нотами, не двигая страницу. */
  reveal(i) { const win = this.host.closest('.notewin'), g = this.gs[i]; if (!win || !g || win.scrollHeight < win.clientHeight + 4) return; const m = win.getBoundingClientRect(), s = this.svg.getBoundingClientRect(), k = s.height / this.svg.viewBox.baseVal.height; win.scrollTo({ top: Math.max(0, s.top - m.top + win.scrollTop + (this.pos[i].markY - 19) * k - 4), behavior: 'smooth' }); }
  mark(i, kind) {
    this.marks[i] = kind; const g = this.gs[i]; if (!g) return;
    g.classList.remove('m-ok', 'm-high', 'm-low', 'm-miss', 'm-dur');
    this.over.querySelector(`[data-m="${i}"]`)?.remove();
    if (!kind) return;
    g.classList.add('m-' + kind);
    this.over.insertAdjacentHTML('beforeend', `<text class="mk m-${kind}" data-m="${i}" x="${this.pos[i].x}" y="${this.pos[i].markY}">${MARK[kind]}</text>`);
  }
  clear() { Object.keys(this.marks).forEach(i => this.mark(+i, null)); this.marks = {}; this.cursor(null); }
  /** Куда вести голос на ноте i: стрелка над станом, чтобы не закрывать ноты. d — отклонение в полутонах; попал — рамка синеет. */
  voice(i, d = 0, ok = false) {
    this.over.querySelector('.voice')?.remove(); this.gs.forEach((g, k) => g.classList.toggle('sung', ok && k === i));
    this.over.querySelectorAll('[data-m]').forEach(m => { m.style.display = i != null && +m.dataset.m === i ? 'none' : ''; }); // живая стрелка вместо прошлой отметки
    if (i != null && !ok) this.over.insertAdjacentHTML('beforeend', `<text class="mk m-${d > 0 ? 'high' : 'low'} voice" x="${this.pos[i].x}" y="${this.pos[i].markY}">${MARK[d > 0 ? 'high' : 'low']}</text>`);
  }
  destroy() { this.ro.disconnect(); }
}
