// The title screen: the five cups on the table, something nasty dripping into the Chalice,
// and a running tally of how often they really do poison it.
import { Settings } from './system.js';
import { sfx } from './sound.js';
import { burst, ring } from './fx.js';

const KEY = 'tapc.chalice.v1';
export const Chalice = {
  d: (() => { try { return Object.assign({ n: 0, p: 0 }, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) { return { n: 0, p: 0 }; } })(),
  add(bad) { this.d.n++; if (bad) this.d.p++; try { localStorage.setItem(KEY, JSON.stringify(this.d)); } catch (_) {} },
  pct() { return this.d.n ? Math.round(this.d.p / this.d.n * 100) : null; },
  line() {
    const p = this.pct(); if (p == null) return '';
    return this.d.n < 4 ? `${this.d.p} time${this.d.p === 1 ? '' : 's'} out of ${this.d.n}, so far.` : p >= 95 ? `${p}% of the time. We did warn you.` : p >= 60 ? `${p}% of the time, so far.` : p >= 40 ? `Well, ${p}% of the time.` : `Only ${p}% of the time lately. Suspicious.`;
  },
};

const ORDER = ['wooden', 'martini', 'chalice', 'mojito', 'sake'];
const POUR = { martini: ['#d8f0a0', '#f4ffd8'], mojito: ['#bfe89a', '#e9ffd8'], chalice: ['#a565ff', '#d3b0ff', '#5bff8f'], sake: ['#fff6e0', '#ffffff'], wooden: ['#ffe0a0', '#fff6da'] };
let timer = null, built = false, taps = 0;
const calm = () => document.documentElement.dataset.motion === 'reduced';

function build() {
  const box = document.getElementById('titleCups'); if (!box || built) return; built = true;
  box.innerHTML = ORDER.map(n => `<button class="tcup ${n}" data-n="${n}" aria-label="${n}"><i class="shad"></i><img src="img/drinks/${n}.webp" alt=""></button>`).join('') + '<i class="tdrop"></i>';
  box.querySelectorAll('.tcup').forEach(b => b.addEventListener('pointerdown', () => tap(b)));
}
// Tap a cup: it rings like what it's made of, and rocks its neighbours
function tap(b) {
  const n = b.dataset.n; setTimeout(() => sfx.clink(n), 0);
  const all = [...b.parentNode.querySelectorAll('.tcup')], i = all.indexOf(b);
  all.forEach((c, k) => { const d = Math.abs(k - i); if (d > 1) return; c.classList.remove('rock', 'nudge'); c.getBoundingClientRect(); c.classList.add(d ? 'nudge' : 'rock'); });
  const r = b.getBoundingClientRect();
  burst(r.left + r.width / 2, r.top + r.height * .12, { count: 9, colors: POUR[n], shape: n === 'chalice' ? 'bubble' : 'drop', speed: [1.2, 3.6], dir: -Math.PI / 2, spread: .8, gravity: .16, size: [2, 4.5], life: [24, 44] });
  if (n === 'chalice' && ++taps === 5) { taps = 0; const g = document.getElementById('gag'); if (g) { g.textContent = 'Stop poking it. That’s how accidents happen.'; setTimeout(gag, 3200); } }
}
function gag() { const g = document.getElementById('gag'); if (g) g.textContent = Chalice.line(); }
// A drop falls, and the Chalice takes it badly
function drip() {
  const box = document.getElementById('titleCups'), d = box && box.querySelector('.tdrop'), c = box && box.querySelector('.tcup.chalice'); if (!d || !c || document.hidden) return;
  const b = box.getBoundingClientRect(), r = c.getBoundingClientRect(), rim = r.top + r.height * .13;
  d.style.left = r.left - b.left + r.width / 2 + 'px'; d.style.setProperty('--fall', rim - b.top + 'px');
  d.classList.remove('go'); d.getBoundingClientRect(); d.classList.add('go');
  setTimeout(() => {
    if (document.documentElement.dataset.screen !== 'menu') return;
    ring(r.left + r.width / 2, rim, '#b98cff', 26, 2.5);
    burst(r.left + r.width / 2, rim, { count: 12, colors: POUR.chalice, shape: 'bubble', speed: [.4, 1.7], dir: -Math.PI / 2, spread: .8, gravity: -.03, size: [2, 5], life: [40, 76], jitter: r.width * .16 });
    c.classList.remove('plip'); c.getBoundingClientRect(); c.classList.add('plip');
    if (Settings.get('sound') && !document.getElementById('sheet').classList.contains('show')) sfx.drip();
  }, 1010);
}
export function startTitle() {
  build(); gag(); clearInterval(timer);
  if (calm()) return;
  timer = setInterval(drip, 6400); setTimeout(() => { if (timer) drip(); }, 1500);
}
export function stopTitle() { clearInterval(timer); timer = null; }
