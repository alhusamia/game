// Procedural Web Audio: synth helpers, mute button (M).

// ---------- sound: synthesized with Web Audio, no files needed ----------
export const AC = new (window.AudioContext || window.webkitAudioContext)();
export const out = AC.createBiquadFilter(); out.type = 'lowpass'; out.frequency.value = 20000; // also used to muffle sound underwater
const master = AC.createGain(); out.connect(master); master.connect(AC.destination);
const muteBtn = document.createElement('button'); muteBtn.id = 'mute'; muteBtn.title = 'Sound on/off (M)'; document.body.append(muteBtn);
let muted = localStorage.getItem('muted') === '1';
const applyMute = () => { master.gain.value = muted ? 0 : .6; muteBtn.textContent = muted ? '🔇' : '🔊'; };
muteBtn.onclick = () => { muted = !muted; localStorage.setItem('muted', muted ? '1' : '0'); applyMute(); muteBtn.blur(); };
addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat) muteBtn.onclick(); });
applyMute();
const unlock = () => { if (AC.state !== 'running') AC.resume(); }; // browsers only allow sound after a click or key press
addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
const noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
{ const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
function env(g, t, vol, attack, dur) { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur); }
export function tone(freq, dur = .2, { to, type = 'sine', vol = .25, delay = 0, attack = .005 } = {}) {
  if (muted || AC.state !== 'running') return;
  const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  env(g, t, vol, attack, dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + .05);
}
export function noise(dur = .3, { freq = 1000, to, type = 'lowpass', vol = .3, delay = 0, attack = .005, q = 1 } = {}) {
  if (muted || AC.state !== 'running') return;
  const t = AC.currentTime + delay, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  env(g, t, vol, attack, dur); s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + dur + .05);
}
export const chord = (notes, gap = .08, o = {}) => notes.forEach((n, i) => tone(n, o.dur || .3, { ...o, delay: i * gap }));
// a continuous sound (engine, wind, siren...) whose volume / filter / pitch is steered every frame
export function loop(kind, { type = 'sawtooth', filter = 'lowpass', freq = 100, cutoff = 800, q = 1 } = {}) {
  const src = kind === 'noise' ? AC.createBufferSource() : AC.createOscillator();
  if (kind === 'noise') { src.buffer = noiseBuf; src.loop = true; } else { src.type = type; src.frequency.value = freq; }
  const f = AC.createBiquadFilter(); f.type = filter; f.frequency.value = cutoff; f.Q.value = q;
  const g = AC.createGain(); g.gain.value = 0;
  src.connect(f).connect(g).connect(out); src.start();
  return { set(vol, cut, fr) { const t = AC.currentTime; g.gain.setTargetAtTime(vol, t, .08); if (cut) f.frequency.setTargetAtTime(cut, t, .08); if (fr && src.frequency) src.frequency.setTargetAtTime(fr, t, .08); } };
}
