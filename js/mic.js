// Микрофон: звук разбирается прямо в браузере, ничего не записывается и никуда не отправляется.
import { detect, Tracker } from './pitch.js';
import { audio } from './audio.js';

let stream, node, src, data, raf, subs = new Set(), tr = new Tracker(), lastT = 0, muteTill = 0;
export const mic = {
  state: 'off', // off · on · denied · none
  async start() {
    if (this.state === 'on' && stream?.active) return true;
    if (!navigator.mediaDevices?.getUserMedia) { this.state = 'none'; return false; }
    try {
      await audio.wake();
      try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch { /* нет в этом браузере */ }
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } });
      src = audio.ctx.createMediaStreamSource(stream); node = audio.ctx.createAnalyser(); node.fftSize = 4096; node.smoothingTimeConstant = 0; src.connect(node);
      data = new Float32Array(4096); this.state = 'on'; tr.reset();
      stream.getTracks().forEach(t => t.onended = () => { if (this.state === 'on') { this.stop(); this.state = 'off'; } });
      clearInterval(raf); raf = setInterval(loop, 20); return true;
    } catch (e) { this.state = e.name === 'NotFoundError' || e.name === 'DevicesNotFoundError' ? 'none' : 'denied'; return false; }
  },
  stop() { clearInterval(raf); src?.disconnect(); stream?.getTracks().forEach(t => { t.onended = null; t.stop(); }); stream = null; if (this.state === 'on') this.state = 'off'; try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* — */ } },
  /** cb({ t, midi|null, rms }) ~50 раз в секунду, пока не звучит инструмент. over — слушать и поверх рояля: только если он в наушниках. */
  sub(cb, { over = false } = {}) { const s = { cb, over }; subs.add(s); tr.h = []; return () => subs.delete(s); },
};
function loop() {
  if (!subs.size || !node) return;
  const t = audio.ctx.currentTime; if (t === lastT) return; lastT = t;
  // окно анализа 90 мс: ждём, пока из него уйдёт хвост рояля
  if (audio.sounding) muteTill = t + .22;
  const quiet = !audio.sounding && t >= muteTill, to = [...subs].filter(s => quiet || s.over); if (!to.length) { tr.h = []; return; }
  node.getFloatTimeDomainData(data);
  const fr = tr.push(t, detect(data, audio.ctx.sampleRate));
  for (const s of to) s.cb(fr);
}
