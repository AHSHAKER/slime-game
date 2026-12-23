// Tiny sound effects made with the Web Audio API, no sound files needed.

let ctx = null, muted = false;

export function unlockAudio() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; } }
  if (ctx && ctx.state === 'suspended') ctx.resume();
}
export function toggleMute() { muted = !muted; if (typeof refreshMusicVolume === 'function') refreshMusicVolume(); return muted; }
export function isMuted() { return muted; }

function tone(freq, dur, type = 'square', vol = 0.06, slide = 0, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noise(dur, vol = 0.08, hp = 800, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay, len = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf; f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol;
  s.connect(f).connect(g).connect(ctx.destination); s.start(t0);
}

export const sfx = {
  hop: () => tone(260, 0.08, 'sine', 0.04, 160),
  land: () => { tone(120, 0.1, 'triangle', 0.08, -60); noise(0.06, 0.05, 1500); },
  hit: () => { tone(180, 0.07, 'square', 0.05, -90); noise(0.05, 0.06, 2000); },
  hurt: () => { tone(300, 0.18, 'sawtooth', 0.05, -220); },
  chomp: () => { tone(140, 0.08, 'square', 0.06, -40); tone(110, 0.1, 'square', 0.06, -40, 0.12); tone(90, 0.12, 'square', 0.06, -30, 0.26); },
  steal: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.12, 'square', 0.045, 0, i * 0.07)); },
  levelUp: () => { [659, 880].forEach((f, i) => tone(f, 0.1, 'square', 0.04, 0, i * 0.06)); },
  shoot: () => tone(700, 0.08, 'sine', 0.04, -400),
  spore: () => { noise(0.35, 0.05, 400); tone(200, 0.3, 'sine', 0.03, -80); },
  charge: () => { noise(0.25, 0.06, 600); tone(220, 0.2, 'sawtooth', 0.04, 200); },
  screech: () => { tone(1400, 0.25, 'square', 0.03, 600); tone(1700, 0.25, 'square', 0.02, -500); },
  shards: () => { [1200, 1500, 1800].forEach((f, i) => tone(f, 0.15, 'triangle', 0.035, -300, i * 0.03)); },
  orb: () => tone(880 + Math.random() * 200, 0.06, 'sine', 0.03, 300),
  evolve: () => { [392, 523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.2, 'square', 0.045, 0, i * 0.09)); noise(0.8, 0.03, 3000, 0.2); },
  slam: () => { tone(80, 0.5, 'sawtooth', 0.09, -40); noise(0.4, 0.1, 200); },
  roar: () => { tone(90, 0.9, 'sawtooth', 0.08, -30); tone(70, 0.9, 'square', 0.05, -20); noise(0.8, 0.05, 300); },
  gate: () => { noise(1.6, 0.05, 150); tone(60, 1.6, 'triangle', 0.08, 20); },
  heal: () => tone(660, 0.12, 'sine', 0.03, 200),
  down: () => { [400, 300, 200, 120].forEach((f, i) => tone(f, 0.15, 'triangle', 0.05, 0, i * 0.12)); },
  win: () => { [523, 523, 784, 1046, 880, 1046].forEach((f, i) => tone(f, 0.22, 'square', 0.05, 0, i * 0.15)); },
  splash: () => noise(0.15, 0.04, 2500),
  chest: () => { [523, 784, 1046, 1568].forEach((f, i) => tone(f, 0.15, 'triangle', 0.05, 0, i * 0.08)); }
};

// ---------- music: small chiptune loops made with oscillators ----------
// Each track is 32 eighth-note steps: a lead line, a bass line and drums.
// Numbers are MIDI notes (60 = middle C); 0 is a rest.
const TRACKS = {
  meadow: { bpm: 112, wave: 'square', lead: [72, 0, 76, 79, 76, 0, 74, 72, 69, 0, 72, 76, 72, 0, 71, 69, 65, 0, 69, 72, 69, 0, 71, 72, 67, 0, 71, 74, 79, 0, 77, 74],
    bass: [48, 48, 55, 55, 45, 45, 52, 52, 41, 41, 48, 48, 43, 43, 50, 50], drums: 'k.h.s.h.k.k.s.h.' },
  frost: { bpm: 88, wave: 'sine', lead: [81, 0, 0, 76, 0, 0, 79, 0, 77, 0, 0, 72, 0, 0, 74, 0, 76, 0, 0, 72, 0, 0, 69, 0, 71, 0, 0, 72, 0, 74, 76, 0],
    bass: [45, 45, 45, 45, 41, 41, 41, 41, 43, 43, 43, 43, 40, 40, 44, 44], drums: 'k.......s.......' },
  ember: { bpm: 100, wave: 'triangle', lead: [64, 0, 67, 0, 68, 0, 67, 64, 0, 0, 63, 0, 64, 0, 0, 0, 64, 0, 67, 0, 71, 0, 72, 71, 68, 0, 67, 0, 64, 0, 63, 0],
    bass: [40, 40, 40, 47, 40, 40, 39, 39, 40, 40, 40, 47, 44, 44, 43, 43], drums: 'k..hk.s.k..hk.ss' },
  boss: { bpm: 144, wave: 'sawtooth', lead: [69, 69, 72, 69, 74, 69, 75, 74, 69, 69, 72, 69, 67, 0, 68, 69, 69, 69, 72, 69, 74, 69, 75, 76, 77, 76, 75, 74, 72, 0, 71, 0],
    bass: [33, 33, 33, 33, 36, 36, 38, 39, 33, 33, 33, 33, 31, 31, 32, 32], drums: 'k.hsk.hsk.hsk.ss' }
};
const music = { name: null, gain: null, step: 0, next: 0, timer: null, on: true };
const freq = n => 440 * Math.pow(2, (n - 69) / 12);

function note(f, t0, dur, type, vol) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(music.gain); o.start(t0); o.stop(t0 + dur + 0.02);
}
function drum(kind, t0) {
  if (kind === 'k') { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(140, t0); o.frequency.exponentialRampToValueAtTime(40, t0 + 0.12); g.gain.setValueAtTime(0.25, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14); o.connect(g).connect(music.gain); o.start(t0); o.stop(t0 + 0.15); return; }
  const len = Math.floor(ctx.sampleRate * (kind === 's' ? 0.12 : 0.04)), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf; f.type = 'highpass'; f.frequency.value = kind === 's' ? 1200 : 6000; g.gain.value = kind === 's' ? 0.12 : 0.05;
  s.connect(f).connect(g).connect(music.gain); s.start(t0);
}
function schedule() {
  const tr = TRACKS[music.name]; if (!tr || !ctx) return;
  const stepDur = 60 / tr.bpm / 2;
  while (music.next < ctx.currentTime + 0.15) {
    const i = music.step % 32, t0 = music.next;
    const l = tr.lead[i]; if (l) note(freq(l), t0, stepDur * (tr.wave === 'sine' ? 2.6 : 0.9), tr.wave, tr.wave === 'sawtooth' ? 0.018 : tr.wave === 'sine' ? 0.05 : 0.025);
    if (i % 2 === 0) { const b = tr.bass[i / 2]; if (b) note(freq(b), t0, stepDur * 1.8, 'triangle', 0.07); }
    const dch = tr.drums[i % 16]; if (dch !== '.') drum(dch === 'h' ? 'h' : dch, t0);
    music.step++; music.next += stepDur;
  }
}
// Switch to a track (or null for silence). Fades between tracks.
export function playMusic(name) {
  if (!ctx || name === music.name) return;
  const t = ctx.currentTime;
  if (music.gain) { const old = music.gain; old.gain.setTargetAtTime(0.0001, t, 0.3); setTimeout(() => old.disconnect(), 1500); }
  music.name = name; music.step = 0; music.next = t + 0.1;
  music.gain = ctx.createGain(); music.gain.gain.value = 0.0001; music.gain.connect(ctx.destination);
  if (name) music.gain.gain.setTargetAtTime(muted || !music.on ? 0.0001 : 0.6, t, 0.4);
  if (!music.timer) music.timer = setInterval(schedule, 40);
}
export function setMusicOn(on) { music.on = on; if (music.gain && ctx) music.gain.gain.setTargetAtTime(muted || !on ? 0.0001 : 0.6, ctx.currentTime, 0.1); }
export function musicOn() { return music.on; }
export function refreshMusicVolume() { setMusicOn(music.on); }
