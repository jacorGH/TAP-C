// Phone app plumbing: settings, sound, haptics, screen wake lock, zoom/selection guards,
// Add to Home Screen hint, offline service worker.

const KEY = 'tapc.settings.v1';
export const Settings = {
  data: { sound: 0.7, music: 0.4, haptics: true, peek: false, name: '', fast: false, muted: false, persona: 'barnaby', bestOf: 1, variants: [], timer: 0, tutorialDone: false, players: 2, teams: false },
  load() { try { Object.assign(this.data, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) {} return this.data; },
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (_) {} },
  get(k) { return this.data[k]; },
  set(k, v) { this.data[k] = v; this.save(); },
};

// ---------- Sound (synthesized, works offline) ----------
let ac = null, master = null;
export function unlockAudio() {
  if (!ac) {
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.connect(ac.destination); } catch (_) { return; }
  }
  if (ac.state === 'suspended') ac.resume();
  master.gain.value = vol();
  Ambience.start();
}
const vol = () => (Settings.get('muted') ? 0 : Settings.get('sound'));
export function setVolume(v) { Settings.set('sound', v); Settings.set('muted', false); if (master) master.gain.value = vol(); }
export function setMuted(m) { Settings.set('muted', m); if (master) master.gain.value = vol(); Ambience.level(); }

// ---------- Tavern ambience: plucked strings, fire crackle and room murmur, all generated ----------
const NOTE = (n) => 220 * Math.pow(2, (n - 57) / 12); // MIDI number -> Hz (A3 = 57)
// D dorian-ish progression, one chord per bar: Dm, C, Bb, C / Dm, F, C, Dm
const CHORDS = [[50, 57, 62, 65, 69], [48, 55, 60, 64, 67], [46, 53, 58, 62, 65], [48, 55, 60, 64, 67], [50, 57, 62, 65, 69], [41, 53, 57, 60, 65], [48, 55, 60, 64, 67], [50, 57, 62, 65, 69]];
const plucks = new Map();
function pluckBuf(n) { // Karplus-Strong string, cached per note
  if (plucks.has(n)) return plucks.get(n);
  const sr = ac.sampleRate, dur = 2.6, len = Math.floor(sr * dur);
  const buf = ac.createBuffer(1, len, sr), d = buf.getChannelData(0);
  const period = Math.max(2, Math.round(sr / NOTE(n)));
  const ring = new Float32Array(period);
  for (let i = 0; i < period; i++) ring[i] = Math.random() * 2 - 1;
  let idx = 0;
  for (let i = 0; i < len; i++) {
    const nx = (idx + 1) % period;
    const v = (ring[idx] + ring[nx]) * 0.4985;
    d[i] = ring[idx]; ring[idx] = v; idx = nx;
  }
  plucks.set(n, buf);
  return buf;
}
let roomBuf = null;
function brownNoise() {
  if (roomBuf) return roomBuf;
  const len = ac.sampleRate * 4, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.2; }
  return (roomBuf = buf);
}
export const Ambience = {
  on: false, bus: null, timer: null, beat: 0, next: 0,
  level() { if (this.bus) this.bus.gain.setTargetAtTime(Settings.get('muted') ? 0 : Settings.get('music') * 0.55, ac.currentTime, 0.4); },
  start() {
    if (!ac || this.on || !Settings.get('music')) { this.level(); return; }
    this.on = true;
    this.bus = ac.createGain(); this.bus.gain.value = 0; this.bus.connect(ac.destination);
    const verb = ac.createDelay(); verb.delayTime.value = 0.23; const fb = ac.createGain(); fb.gain.value = 0.28;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    verb.connect(fb); fb.connect(lp); lp.connect(verb); lp.connect(this.bus);
    this.dry = ac.createGain(); this.dry.gain.value = 1; this.dry.connect(this.bus); this.dry.connect(verb);
    // room tone
    const room = ac.createBufferSource(); room.buffer = brownNoise(); room.loop = true;
    const rf = ac.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 380;
    const rg = ac.createGain(); rg.gain.value = 0.09;
    room.connect(rf); rf.connect(rg); rg.connect(this.bus); room.start();
    this.next = ac.currentTime + 0.3; this.beat = 0;
    this.level();
    this.timer = setInterval(() => this.tick(), 120);
  },
  stop() { if (!this.on) return; clearInterval(this.timer); try { this.bus.disconnect(); } catch (_) {} this.on = false; this.bus = null; },
  tick() {
    if (!ac || ac.state !== 'running') return;
    const beatLen = 0.52;
    while (this.next < ac.currentTime + 0.4) {
      const t = this.next, bar = Math.floor(this.beat / 6) % CHORDS.length, b = this.beat % 6, ch = CHORDS[bar];
      if (b === 0) this.pluck(ch[0] - 12, t, 0.5);
      if (b === 0 || Math.random() < 0.62) this.pluck(ch[1 + Math.floor(Math.random() * 4)] + (Math.random() < 0.25 ? 12 : 0), t + (Math.random() * 0.03), 0.22 + Math.random() * 0.12);
      if (Math.random() < 0.5) this.crackle(t + Math.random() * beatLen);
      this.beat++; this.next += beatLen;
    }
  },
  pluck(n, t, g) {
    const src = ac.createBufferSource(); src.buffer = pluckBuf(n);
    const gg = ac.createGain(); gg.gain.value = g;
    const tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 1800 + Math.random() * 900;
    src.connect(tone); tone.connect(gg); gg.connect(this.dry); src.start(t);
  },
  crackle(t) {
    const len = Math.floor(ac.sampleRate * 0.02), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const src = ac.createBufferSource(); src.buffer = buf;
    const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500 + Math.random() * 3000;
    const g = ac.createGain(); g.gain.value = 0.05 + Math.random() * 0.12;
    src.connect(f); f.connect(g); g.connect(this.bus); src.start(t);
  },
};
export function setMusic(v) { Settings.set('music', v); if (v && !Ambience.on) Ambience.start(); Ambience.level(); }
document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.visibilityState === 'hidden') ac.suspend(); else ac.resume(); });

function noise(dur, { f = 2000, q = 1, type = 'bandpass', gain = 0.4, attack = 0.005, at = 0 } = {}) {
  if (!ac || !vol()) return;
  const t = ac.currentTime + at;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource(); src.buffer = buf;
  const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(fl); fl.connect(g); g.connect(master); src.start(t); src.stop(t + dur + 0.02);
  return fl;
}
function tone(freq, dur, { type = 'sine', gain = 0.25, at = 0, to = null, attack = 0.01 } = {}) {
  if (!ac || !vol()) return;
  const t = ac.currentTime + at;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
export const sfx = {
  card() { noise(0.09, { f: 3200, q: 0.8, gain: 0.35 }); },
  place() { noise(0.07, { f: 1400, q: 1.2, gain: 0.45 }); tone(140, 0.08, { gain: 0.15 }); },
  pick() { noise(0.05, { f: 4200, q: 1, gain: 0.2 }); },
  slide() { noise(0.25, { f: 900, q: 0.7, gain: 0.25, attack: 0.05 }); },
  flip() { noise(0.06, { f: 2600, gain: 0.3 }); noise(0.06, { f: 2000, gain: 0.25, at: 0.07 }); },
  gulp() { tone(320, 0.12, { to: 160, gain: 0.3 }); tone(300, 0.12, { to: 150, gain: 0.25, at: 0.16 }); },
  pour() { const f = noise(0.7, { f: 700, q: 2, gain: 0.25, attack: 0.08 }); if (f) f.frequency.exponentialRampToValueAtTime(2200, ac.currentTime + 0.7); },
  acid() { noise(0.6, { f: 5000, type: 'highpass', gain: 0.25, attack: 0.02 }); tone(90, 0.3, { type: 'sawtooth', gain: 0.12 }); },
  poison() { for (let i = 0; i < 4; i++) tone(200 + Math.random() * 200, 0.09, { to: 500, gain: 0.15, at: i * 0.09 }); },
  heal() { [523, 659, 784].forEach((f, i) => tone(f, 0.35, { gain: 0.16, at: i * 0.08, type: 'triangle' })); },
  cure() { [784, 988, 1175].forEach((f, i) => tone(f, 0.3, { gain: 0.13, at: i * 0.07, type: 'triangle' })); },
  purify() { tone(1400, 0.6, { to: 2200, gain: 0.08 }); noise(0.5, { f: 6000, type: 'highpass', gain: 0.08 }); },
  nothing() { tone(240, 0.15, { gain: 0.1 }); },
  tick() { tone(150, 0.25, { to: 70, type: 'square', gain: 0.12 }); },
  turn() { tone(660, 0.12, { gain: 0.12 }); tone(880, 0.16, { gain: 0.12, at: 0.1 }); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.45, { gain: 0.16, at: i * 0.12, type: 'triangle' })); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.5, { gain: 0.15, at: i * 0.16, type: 'sawtooth' })); },
  heart() { tone(70, 0.16, { gain: 0.35, to: 50 }); tone(70, 0.16, { gain: 0.28, to: 50, at: 0.22 }); },
  drumroll(dur = 1.3) { const n = Math.floor(dur / 0.055); for (let i = 0; i < n; i++) noise(0.05, { f: 180 + i * 4, q: 0.9, gain: 0.08 + 0.3 * (i / n), at: i * 0.055 }); tone(60, 0.4, { gain: 0.35, at: dur, to: 40 }); },
  stamp() { tone(90, 0.25, { gain: 0.45, to: 45 }); noise(0.12, { f: 600, q: 0.6, gain: 0.5 }); },
  whoosh() { const f = noise(0.45, { f: 400, q: 1.4, gain: 0.25, attack: 0.15 }); if (f) f.frequency.exponentialRampToValueAtTime(2600, ac.currentTime + 0.45); },
  emote() { tone(660, 0.08, { type: 'triangle', gain: 0.12 }); tone(990, 0.12, { type: 'triangle', gain: 0.1, at: 0.07 }); },
  splash() { noise(0.35, { f: 1200, q: 0.6, gain: 0.3, attack: 0.01 }); noise(0.2, { f: 3000, gain: 0.15, at: 0.08 }); },
  reveal() { tone(196, 0.5, { type: 'triangle', gain: 0.07, to: 294 }); },
  pop() { tone(880, 0.08, { gain: 0.1, to: 1200 }); },
  cancel() { tone(300, 0.18, { type: 'square', gain: 0.06, to: 120 }); },
  riffle() { for (let i = 0; i < 14; i++) noise(0.025, { f: 3500 + Math.random() * 1500, q: 1.5, gain: 0.18, at: i * 0.035 }); },
  deal() { noise(0.06, { f: 2800, q: 0.9, gain: 0.22 }); },
  trophy() { [784, 988, 1319].forEach((f, i) => tone(f, 0.4, { gain: 0.13, at: i * 0.09, type: 'triangle' })); },
  tick5() { tone(1000, 0.05, { type: 'square', gain: 0.05 }); },
  error() { tone(180, 0.12, { type: 'square', gain: 0.08 }); },
};

export function buzz(ms = 15) { if (Settings.get('haptics') && navigator.vibrate) { try { navigator.vibrate(ms); } catch (_) {} } }

// ---------- Keep the screen awake ----------
let lock = null;
async function grabWake() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || lock) return;
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch (_) {}
}
export function initWakeLock() {
  grabWake();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') grabWake(); });
  ['pointerdown', 'touchend', 'click'].forEach(ev => document.addEventListener(ev, grabWake, { passive: true }));
}

// ---------- No zoom, no text selection, no bounce ----------
export function initTouchGuards() {
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(ev => document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
  document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
  // A fast second tap on empty background would zoom on older iPhones. Buttons and game pieces are left alone,
  // so quick taps on different controls always register.
  let last = 0, lx = 0, ly = 0;
  document.addEventListener('touchend', e => {
    const now = Date.now(), t = e.changedTouches[0];
    const x = t ? t.clientX : 0, y = t ? t.clientY : 0;
    const interactive = e.target.closest('button, input, textarea, select, a, label, .el, .seg, .toggle');
    if (!interactive && now - last < 300 && Math.hypot(x - lx, y - ly) < 40) e.preventDefault();
    last = now; lx = x; ly = y;
  }, { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1) { e.preventDefault(); return; } if (!e.target.closest('.scroll, input')) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', e => e.preventDefault());
}

// ---------- Home Screen hint + offline ----------
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function initServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    const had = !!navigator.serviceWorker.controller; // first visit: nothing to refresh
    navigator.serviceWorker.register('sw.js').then(r => { r.update && r.update().catch(() => {}); }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) document.dispatchEvent(new Event('tapc-updated')); });
  }
}
