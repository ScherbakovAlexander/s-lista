// Робот-ученик для проверки в браузере: подменяет микрофон синтетическим голосом и проходит упражнения сам.
// В консоли: await import('/tests/robot.js'); await installBot(); затем открыть упражнение и autopilot().
window.W8 = ms => new Promise(r => setTimeout(r, ms));
window.ttl = () => document.querySelector('.ask')?.innerText;
window.click = t => { const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(t)&&!b.disabled); b?.click(); return !!b; };
const { W8, ttl, click } = window;
window.installBot = async () => {
  const W = window; W.errs = []; addEventListener('error', e => errs.push(e.message)); addEventListener('unhandledrejection', e => errs.push('rej ' + (e.reason?.stack||e.reason))); const ce=console.error; console.error=(...a)=>{errs.push(a.map(x=>x?.stack||JSON.stringify(x)).join(' '));ce(...a)};
  const {audio} = await import('/js/audio.js'), {Stage} = await import('/js/ui.js'), {RUN} = await import('/js/exercises.js');
  const bot = W.bot = {off:0, log:[], range:[45,64], male:true};
  navigator.mediaDevices.getUserMedia = async () => { const c = audio.ctx, d = c.createMediaStreamDestination(), g = c.createGain(), o = c.createOscillator(), f=c.createBiquadFilter(); o.type='sawtooth'; f.frequency.value=1400; g.gain.value=0; const v=c.createOscillator(), vg=c.createGain(); v.frequency.value=5.3; vg.gain.value=25; v.connect(vg).connect(o.detune); o.connect(f).connect(g).connect(d); o.start(); v.start(); Object.assign(bot,{o,g,c}); return d.stream; };
  bot.sing = m => { const t=bot.c.currentTime; bot.o.frequency.setTargetAtTime(440*2**((m+bot.off-69)/12), t, .02); bot.g.gain.setTargetAtTime(.15,t,.02); }; bot.hush = () => bot.c && bot.g.gain.setTargetAtTime(0,bot.c.currentTime,.02);
  const h0 = Stage.prototype.hold; Stage.prototype.hold = function(m,o){ const me=bot.cur={m}; bot.hush(); const od=o.onDone; const r=h0.call(this,m,{...o,onDone:x=>{ me.done=1; if(bot.cur===me){bot.hush();bot.cur=null;} od(x);} }); return r; };
  for (const k in RUN) { const f=RUN[k]; RUN[k]=async(ui,E,c,it)=>{ bot.ex={k,c,it}; const t=performance.now(); const r=await f(ui,E,c,it); bot.log.push([k,it?.id||'',r==null?r:+r.toFixed?.(2),Math.round((performance.now()-t)/1000)]); return r; }; }
  bot.singAll = async (notes,shift,b=.5) => { for (const n of notes){ if(n.rest){bot.hush(); await new Promise(r=>setTimeout(r,n.d*b*1000)); continue;} bot.sing(n.midi+shift); await new Promise(r=>setTimeout(r,n.d*b*1000-60)); bot.hush(); await new Promise(r=>setTimeout(r,60)); } };
  setInterval(()=>{ const x=bot.cur; if(x&&!x.done&&!audio.sounding&&bot.c){ const m=x.m; if(!bot.lim|| (m>=bot.range[0]&&m<=bot.range[1])) bot.sing(m); } },150);
  return 'ok';
};
window.autopilot = async (stop) => {
  const {audio}=await import('/js/audio.js'), {name}=await import('/js/music.js'), {CARDS}=await import('/js/cards.js'); let singing=false;
  bot.run=true; bot.state='';
  while(bot.run && !(stop&&stop())){ await W8(250);
    const x=bot.ex, say=[...document.querySelectorAll('.say')].map(e=>e.innerText).join(), T=ttl()||''; const btn=t=>[...document.querySelectorAll('.stage button')].find(b=>b.textContent.trim()===t&&!b.disabled);
    if(T.startsWith('Теперь чуть')){ if(bot.cur&&(bot.cur.m<bot.range[0]||bot.cur.m>bot.range[1])) click('Дальше неудобно')||click('Уже неудобно'); continue; }
    if(!x) { if(btn('Дальше')) btn('Дальше').click(); continue; }
    if(say.includes('Пойте, когда')&&!singing&&!audio.sounding){ singing=true; const n=x.c.song? (x.c.song.all):x.c.notes; await bot.singAll(bot.mut?bot.mut(n):n,bot.lastShift??x.c.shift,.55); singing=false; await W8(700); continue; }
    const wrong = Math.random()<(bot.err||0);
    if(x.k==='hear'){ const o=[...document.querySelectorAll('[data-opt]:not(:disabled)')]; if(o.length&&!btn('Дальше')){ const lab=x.c.kind==='dir3'?{'-1':'Вниз',0:'Возвращается',1:'Вверх'}:{'-1':'Ниже',0:'Такой же',1:'Выше'}; await W8(300); click(lab[x.c.ans]); continue; } }
    if(x.k==='name'){ const o=document.querySelector('[data-opt]:not(:disabled)'); if(o&&!btn('Дальше')){ const all=[...document.querySelectorAll('[data-opt]')]; (wrong?all.find(b=>b.innerText!==name(x.c.id)):all.find(b=>b.innerText===name(x.c.id))).click(); continue; } }
    if(x.k==='find'&&!btn('Дальше')){ document.querySelectorAll('[data-opt]')[x.c.options.indexOf(x.c.id)]?.click(); continue; }
    if(x.k==='seq'&&!btn('Дальше')){ const i=[...document.querySelectorAll('.staff .n')].findIndex(g=>g.classList.contains('on')); if(i>=0) [...document.querySelectorAll('[data-opt]')].find(b=>b.innerText===name(x.c.notes[i].id))?.click(); continue; }
    if(x.k==='dir'&&!btn('Дальше')){ click({'-1':'Вниз',0:'Возвращается',1:'Вверх'}[x.c.ans]); continue; }
    if((x.k==='match'||x.k==='rlisten')&&!btn('Дальше')){ await W8(600); document.querySelectorAll('[data-opt]')[x.c.options.indexOf(x.c.notes)]?.click(); continue; }
    if(x.k==='tap'&&!btn('Дальше')&&document.querySelector('.pad')?.innerText==='Приготовьтесь'&&audio.seq){ const s=audio.seq; let t=0; for(const n of x.c.notes){ if(!n.rest){ const at=s.start+t*s.beat+.05+Math.random()*.06; while(audio.now()<at) await W8(5); dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true})); } t+=n.d; } await W8(800); continue; }
    if(x.k==='tap'&&!btn('Дальше')) continue;
    if(x.k==='song'&&say.startsWith('Приготовьтесь')&&!singing&&audio.seq){ singing=true; const s=audio.seq, sh=bot.lastShift??x.c.shift??0; let t=0; for(const n of x.c.song.all){ while(audio.seq===s&&audio.now()<s.start+t*s.beat+.1) await W8(10); n.rest?bot.hush():bot.sing(n.midi+sh); t+=n.d; } while(audio.seq===s) await W8(20); bot.hush(); singing=false; continue; }
    if(x.k==='song'){ const g=document.querySelector('.acts .go'); if(g&&!bot.cur) {g.click(); await W8(500);} continue; }
    if(x.k==='voice'||bot.cur&&!bot.cur.done&&['sight','leap'].includes(x.k)) { continue; }
    if(x.k==='hum'){ bot.sing(54); await W8(900); if(/проснулся/.test(say)){bot.hush(); btn('Дальше')?.click(); await W8(400);} continue; }
    if((x.k==='intro'||x.k==='name')&&bot.cur&&!bot.cur.done) continue;
    const g=document.querySelector('.acts .go:not(:disabled)'); if(g&&!/Готово|занятие|главную|занятия/.test(g.innerText)){ await W8(500); g.isConnected&&g.click(); }
    else if(g&&/первое занятие|На главную/.test(g.innerText)) { bot.run=false; }
  }
  return ttl();
};
