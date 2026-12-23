// Tiny sound effects made with the Web Audio API, no sound files needed.

let ctx = null, muted = false;

export function unlockAudio() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; } }
  if (ctx && ctx.state === 'suspended') ctx.resume();
}
export function toggleMute() { muted = !muted; return muted; }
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
