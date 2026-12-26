// Phone app plumbing: settings, haptics, screen wake lock, zoom/selection guards,
// Add to Home Screen hint, offline service worker.

const KEY = 'tapc.settings.v1';
export const Settings = {
  data: { sound: 0.7, music: 0.4, haptics: true, peek: false, name: '', fast: false, muted: false, persona: 'barnaby', bestOf: 1, variants: [], timer: 0, tutorialDone: false, players: 2, teams: false },
  load() { try { Object.assign(this.data, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) {} return this.data; },
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (_) {} },
  get(k) { return this.data[k]; },
  set(k, v) { this.data[k] = v; this.save(); },
};

export function buzz(ms = 15) { if (Settings.get('haptics') && navigator.vibrate) { try { navigator.vibrate(ms); } catch (_) {} } }
// iPhones have no vibration for web apps, but flipping a real switch gives a small tick. So on iPhone every button
// carries an invisible one that flips along with your tap. It never swallows the tap itself.
const TICKY = '.btn, .icon-btn, .toggle, .seg button, .rung, .persona, .cos, .g-card, .g-cup, .g-char, .emo';
function addTick(b) {
  if (b._tick) return; b._tick = true;
  const l = document.createElement('label'); l.className = 'hap'; l.setAttribute('aria-hidden', 'true');
  l.innerHTML = '<input type="checkbox" switch tabindex="-1">';
  l.firstChild.addEventListener('click', (e) => e.stopPropagation());
  b.appendChild(l);
}
export function initTicks() {
  if (!isIOS() || !Settings.get('haptics')) return;
  const sweep = (n) => { if (n.nodeType !== 1) return; if (n.matches(TICKY)) addTick(n); n.querySelectorAll(TICKY).forEach(addTick); };
  sweep(document.body);
  new MutationObserver(ms => ms.forEach(m => { m.addedNodes.forEach(sweep); if (m.target.matches && m.target.matches(TICKY) && !m.target.querySelector('.hap')) { m.target._tick = false; addTick(m.target); } })).observe(document.body, { childList: true, subtree: true });
}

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
    if (!interactive && e.cancelable && now - last < 300 && Math.hypot(x - lx, y - ly) < 40) e.preventDefault();
    last = now; lx = x; ly = y;
  }, { passive: false });
  document.addEventListener('touchmove', e => { if (!e.cancelable) return; if (e.touches.length > 1) { e.preventDefault(); return; } if (!e.target.closest('.scroll, input')) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', e => e.preventDefault());
  // the keyboard can leave the page nudged upward on iPhone: put it back once typing is done
  document.addEventListener('focusout', () => setTimeout(() => { const a = document.activeElement; if (!a || a === document.body || !a.matches('input')) window.scrollTo(0, 0); }, 80));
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
