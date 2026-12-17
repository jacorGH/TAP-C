// Phone app plumbing: settings, sound, haptics, screen wake lock, zoom/selection guards,
// Add to Home Screen hint, offline service worker.

const KEY = 'tapc.settings.v1';
export const Settings = {
  data: { sound: 0.7, haptics: true, peek: false, name: '', level: 'normal', fast: false, muted: false },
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
}
const vol = () => (Settings.get('muted') ? 0 : Settings.get('sound'));
export function setVolume(v) { Settings.set('sound', v); Settings.set('muted', false); if (master) master.gain.value = vol(); }
export function setMuted(m) { Settings.set('muted', m); if (master) master.gain.value = vol(); }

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
  splash() { noise(0.35, { f: 1200, q: 0.6, gain: 0.3, attack: 0.01 }); noise(0.2, { f: 3000, gain: 0.15, at: 0.08 }); },
  reveal() { tone(196, 0.5, { type: 'triangle', gain: 0.07, to: 294 }); },
  pop() { tone(880, 0.08, { gain: 0.1, to: 1200 }); },
  cancel() { tone(300, 0.18, { type: 'square', gain: 0.06, to: 120 }); },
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
  let last = 0;
  document.addEventListener('touchend', e => {
    const now = Date.now();
    if (now - last < 300 && !e.target.closest('input,textarea')) e.preventDefault();
    last = now;
  }, { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1) { e.preventDefault(); return; } if (!e.target.closest('.scroll, input')) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', e => e.preventDefault());
}

// ---------- Home Screen hint + offline ----------
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function initServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
