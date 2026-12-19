// Bruitages et musique procéduraux (Web Audio) — aucune ressource externe.
let ctx = null, master = null, musicGain = null, muted = false;
let musicTimer = null, step = 0;

export function ensureAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = +get('vol-master', 0.8);
    master.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = +get('vol-music', 0.45);
    musicGain.connect(master);
  }
  if (ctx.state === 'suspended') ctx.resume();
  if (!musicTimer) startMusic();
  return true;
}
function get(k, d) { const v = localStorage.getItem('zba-' + k); return v === null ? d : v; }
export function setVolume(kind, v) {
  localStorage.setItem('zba-vol-' + kind, v);
  if (kind === 'master' && master) master.gain.value = v;
  if (kind === 'music' && musicGain) musicGain.gain.value = v;
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : +get('vol-master', 0.8); }

function tone(freq, t0, dur, type = 'sine', vol = 0.2, dest, slideTo) {
  if (!ctx || muted) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(dest || master); o.start(t0); o.stop(t0 + dur + 0.05);
}
function noise(t0, dur, vol, freq = 1200, dest) {
  if (!ctx || muted) return;
  const len = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(); s.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(dest || master); s.start(t0);
}
const now = () => ctx ? ctx.currentTime : 0;

export const sfx = {
  punch() { const t = now(); noise(t, 0.12, 0.5, 700); tone(160, t, 0.12, 'sine', 0.4, null, 60); },
  kick() { const t = now(); noise(t, 0.16, 0.55, 500); tone(120, t, 0.18, 'sine', 0.45, null, 45); },
  whoosh() { noise(now(), 0.14, 0.18, 1800); },
  zap() { const t = now(); tone(1400 + Math.random() * 600, t, 0.18, 'sawtooth', 0.12, null, 180); noise(t, 0.15, 0.25, 3000); },
  boom() { const t = now(); noise(t, 0.5, 0.7, 220); tone(90, t, 0.5, 'sine', 0.6, null, 30); },
  special() { const t = now(); [523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.07, 0.22, 'triangle', 0.16)); },
  win() { const t = now(); [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, t + i * 0.13, 0.3, 'triangle', 0.18)); },
  lose() { const t = now(); [392, 330, 262, 196].forEach((f, i) => tone(f, t + i * 0.16, 0.3, 'triangle', 0.16)); },
  pop() { tone(700 + Math.random() * 300, now(), 0.07, 'sine', 0.12, null, 300); },
  cheer() { const t = now(); for (let i = 0; i < 8; i++) noise(t + Math.random() * 0.4, 0.1, 0.08, 900 + i * 150); },
};

// Boucle funk électronique originale : basse + arpège + hi-hat, 112 BPM.
const BASS = [110, 110, 0, 110, 130.8, 0, 98, 98, 110, 110, 0, 110, 146.8, 0, 123.5, 98];
const ARP = [440, 523.3, 659.3, 880, 659.3, 523.3, 587.3, 783.99];
function startMusic() {
  const spb = 60 / 112 / 2; // croches
  musicTimer = setInterval(() => {
    if (!ctx || muted) return;
    const t = now() + 0.02, s = step % 16;
    const b = BASS[s];
    if (b) tone(b, t, spb * 0.9, 'triangle', 0.22, musicGain);
    if (s % 2 === 0) tone(ARP[(step >> 1) % 8 < 0 ? 0 : ((step >> 1) % 8)], t, spb * 0.6, 'sine', 0.07, musicGain);
    if (s % 4 === 2) noise(t, 0.05, 0.05, 6000, musicGain);
    if (s % 4 === 0) tone(150, t, 0.08, 'sine', 0.25, musicGain, 55);
    step++;
  }, spb * 1000);
}
