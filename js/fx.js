// Screen effects: particles on a full-screen canvas, screen shake, colored flashes.
// The canvas only animates while something is on it.

const cv = document.createElement('canvas');
cv.id = 'fx';
document.getElementById('app').appendChild(cv);
const ctx = cv.getContext('2d');
let parts = [], rings = [], running = false, dpr = 1;

function size() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  cv.style.width = innerWidth + 'px'; cv.style.height = innerHeight + 'px';
}
size();
addEventListener('resize', size);

const R = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// shape: dot | plus | bubble | spark | drop | square | star
const calm = () => document.documentElement.dataset.motion === 'reduced'; // the Reduced motion setting
export function burst(x, y, o = {}) {
  const n = Math.ceil((o.count || 20) * (calm() ? 0.3 : 1));
  for (let i = 0; i < n; i++) {
    const ang = o.dir != null ? o.dir + R(-o.spread || -0.6, o.spread || 0.6) : R(0, Math.PI * 2);
    const sp = R(o.speed?.[0] ?? 1, o.speed?.[1] ?? 4);
    parts.push({
      x: x + R(-(o.jitter || 0), o.jitter || 0), y: y + R(-(o.jitter || 0), o.jitter || 0),
      vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp + (o.lift || 0),
      g: o.gravity ?? 0.12, drag: o.drag ?? 0.985,
      life: 0, max: R(o.life?.[0] ?? 40, o.life?.[1] ?? 70),
      size: R(o.size?.[0] ?? 2, o.size?.[1] ?? 5),
      color: pick(o.colors || ['#fff']), shape: o.shape || 'dot',
      rot: R(0, 6.28), vr: R(-0.2, 0.2), wob: R(0, 6.28),
    });
  }
  go();
}
export function ring(x, y, color = '#fff', max = 120, width = 6) {
  rings.push({ x, y, r: 6, max, color, width, life: 0 });
  go();
}
// gold confetti falling from the top
export function confetti(n = 140) {
  if (calm()) n = Math.ceil(n * 0.25);
  const cols = ['#e9c46a', '#f7e09a', '#ff7a6b', '#59b8ff', '#7dff9a', '#c39bff'];
  for (let i = 0; i < n; i++) {
    parts.push({ x: R(0, innerWidth), y: R(-innerHeight * 0.4, -10), vx: R(-1, 1), vy: R(1.5, 4), g: 0.03, drag: 0.995, life: 0, max: R(160, 260), size: R(4, 8), color: pick(cols), shape: 'square', rot: R(0, 6.28), vr: R(-0.25, 0.25), wob: R(0, 6.28) });
  }
  go();
}

function go() { if (!running) { running = true; requestAnimationFrame(tick); } }

function tick() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  for (const p of parts) {
    p.life++; p.vx *= p.drag; p.vy = p.vy * p.drag + p.g; p.x += p.vx + (p.shape === 'bubble' ? Math.sin(p.wob + p.life * 0.15) * 0.4 : 0); p.y += p.vy; p.rot += p.vr;
    const t = p.life / p.max, a = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
    ctx.globalAlpha = Math.max(0, a);
    ctx.fillStyle = p.color; ctx.strokeStyle = p.color;
    const s = p.size;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    if (p.shape === 'plus') { ctx.fillRect(-s, -s / 3, s * 2, s / 1.5); ctx.fillRect(-s / 3, -s, s / 1.5, s * 2); }
    else if (p.shape === 'bubble') { ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, s, 0, 6.28); ctx.stroke(); ctx.globalAlpha *= 0.25; ctx.fill(); }
    else if (p.shape === 'spark') { ctx.fillRect(-s * 1.6, -0.8, s * 3.2, 1.6); }
    else if (p.shape === 'drop') { ctx.rotate(-p.rot + Math.atan2(p.vy, p.vx) - Math.PI / 2); ctx.beginPath(); ctx.ellipse(0, 0, s * 0.6, s * 1.2, 0, 0, 6.28); ctx.fill(); }
    else if (p.shape === 'square') { ctx.fillRect(-s / 2, -s / 3, s, s / 1.5 * Math.abs(Math.sin(p.wob + p.life * 0.1))); }
    else if (p.shape === 'star') { ctx.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? s * 0.35 : s; ctx.lineTo(Math.cos(i * 0.785) * r, Math.sin(i * 0.785) * r); } ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(0, 0, s, 0, 6.28); ctx.fill(); }
    ctx.restore();
  }
  for (const r of rings) {
    r.life++; r.r += (r.max - r.r) * 0.12;
    ctx.globalAlpha = Math.max(0, 1 - r.life / 40);
    ctx.strokeStyle = r.color; ctx.lineWidth = r.width * (1 - r.life / 40) + 0.5;
    ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, 6.28); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  parts = parts.filter(p => p.life < p.max && p.y < innerHeight + 40);
  rings = rings.filter(r => r.life < 40);
  if (parts.length || rings.length) requestAnimationFrame(tick);
  else { running = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
}

// Shake the table. Strength 1..3
export function shake(el, strength = 1) {
  if (calm()) return;
  el.classList.remove('shake1', 'shake2', 'shake3');
  el.getBoundingClientRect();
  el.classList.add('shake' + Math.max(1, Math.min(3, strength)));
  setTimeout(() => el.classList.remove('shake' + strength), 600);
}

// A quick colored glow around the edges of the screen
export function flash(color, ms = 600) {
  if (calm()) { color = color.replace(/[\d.]+\)$/, (a) => Math.min(+a.slice(0, -1), 0.3) + ')'); }
  const f = document.createElement('div');
  f.className = 'flash';
  f.style.setProperty('--c', color);
  f.style.animationDuration = ms + 'ms';
  document.getElementById('app').appendChild(f);
  setTimeout(() => f.remove(), ms + 50);
}

// Effect presets, fired at a point (usually the drinker's health tracker)
export const FX = {
  acid(x, y) {
    burst(x, y, { count: 34, colors: ['#d7ff3a', '#a8e01a', '#f5d63a', '#7fbf1f'], shape: 'drop', speed: [2, 6], gravity: 0.22, size: [2, 4], life: [30, 55] });
    burst(x, y, { count: 18, colors: ['#ffffff', '#f7ff9a'], shape: 'spark', speed: [3, 7], gravity: 0, life: [12, 22], size: [3, 6] });
    burst(x, y - 10, { count: 10, colors: ['rgba(160,200,60,.6)', 'rgba(120,120,80,.5)'], shape: 'dot', speed: [0.2, 0.8], gravity: -0.05, size: [6, 12], life: [50, 80], jitter: 20 });
  },
  heal(x, y) {
    burst(x, y + 10, { count: 22, colors: ['#7dff9a', '#c8ffd2', '#ff6b7a', '#ffffff'], shape: 'plus', speed: [0.5, 2], dir: -Math.PI / 2, spread: 1.2, gravity: -0.04, size: [3, 6], life: [55, 90], jitter: 30 });
    ring(x, y, '#7dff9a', 90, 5);
  },
  poison(x, y) {
    burst(x, y + 16, { count: 26, colors: ['#9d6bff', '#c39bff', '#5bff8f', '#7a3dff'], shape: 'bubble', speed: [0.3, 1.4], dir: -Math.PI / 2, spread: 0.9, gravity: -0.04, size: [3, 8], life: [60, 100], jitter: 34 });
  },
  cure(x, y) {
    ring(x, y, '#ff9ad8', 110, 6); setTimeout(() => ring(x, y, '#ffffff', 80, 3), 120);
    burst(x, y, { count: 26, colors: ['#ffd6f0', '#ffffff', '#ff9ad8'], shape: 'star', speed: [1.5, 4], gravity: 0.02, size: [3, 6], life: [35, 60] });
  },
  purify(x, y) {
    ring(x, y, '#bff6ff', 100, 4);
    burst(x, y, { count: 34, colors: ['#ffffff', '#bff6ff', '#e7d1ff'], shape: 'star', speed: [0.5, 3], gravity: -0.01, size: [2, 5], life: [40, 80], jitter: 26 });
  },
  nothing(x, y) {
    burst(x, y, { count: 10, colors: ['rgba(230,220,200,.5)'], shape: 'dot', speed: [0.3, 1.2], gravity: -0.02, size: [5, 10], life: [30, 50] });
  },
  splash(x, y, color = '#9a5a2a') {
    burst(x, y, { count: 30, colors: [color, '#c58a4e', '#6a3a18'], shape: 'drop', speed: [2, 5], dir: Math.PI * 0.15, spread: 0.9, gravity: 0.25, size: [2, 4], life: [30, 60] });
  },
  gulp(x, y) {
    burst(x, y, { count: 8, colors: ['rgba(255,255,255,.7)'], shape: 'drop', speed: [1, 3], dir: -Math.PI / 2, spread: 0.7, gravity: 0.2, size: [1.5, 3], life: [20, 35] });
  },
};
