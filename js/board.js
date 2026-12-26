// The health board (the original wooden tracker, redrawn so every number is readable on a phone),
// the small boards used at big tables, and the framed seat where an opponent sits.
import { trackerFace, seatArt, HATS } from './portraits.js';

const X = (k) => 40 + k * 49.6;                 // column 0..5 on a 328 x 220 board
const pct = (v, of) => (v / of * 100).toFixed(2) + '%';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const HEART = '<path d="M30 54 C30 54 4 38 4 20 C4 10 11 4 19 4 C24 4 28 7 30 11 C32 7 36 4 41 4 C49 4 56 10 56 20 C56 38 30 54 30 54Z"/>';
const DROP = '<path d="M30 1 C30 1 8 24 8 37 C8 49 18 57 30 57 C42 57 52 49 52 37 C52 24 30 1 30 1Z"/>';
const token = (k) => `<div class="tk ${k}"><svg viewBox="0 0 60 60"><g class="tb">${k === 'hp' ? HEART : DROP}</g>${k === 'hp' ? '<path class="gl" d="M11 17 C12 11 17 9 21 10"/>' : '<path class="gl" d="M17 38 C17 30 21 24 25 19"/>'}<text x="30" y="${k === 'hp' ? 38 : 46}">0</text></svg></div>`;
const SKULL = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})" class="sk"><path d="M0 -11C-7 -11 -11 -6 -11 0C-11 4 -9 6 -7 7V10C-7 11 -6 12 -5 12H5C6 12 7 11 7 10V7C9 6 11 4 11 0C11 -6 7 -11 0 -11Z"/><circle cx="-4.4" cy="0" r="2.8"/><circle cx="4.4" cy="0" r="2.8"/></g>`;

// lethal: how much poison kills (5, or 3 with Toxic)
export function boardHTML(lethal = 5) {
  let pegs = '', po = '', hp = '';
  for (let k = 0; k < 6; k++) {
    pegs += `<path d="M${X(k)} 78 V144" class="peg"/>`;
    po += k === lethal ? SKULL(X(k), 60) : `<text x="${X(k)}" y="69" class="n po ${k > lethal ? 'off' : ''}">${k}</text>`;
    hp += k === 5 ? SKULL(X(k), 162) : `<text x="${X(k)}" y="171" class="n hp">${5 - k}</text>`;
  }
  return `<svg class="bd" viewBox="0 0 328 220" aria-hidden="true"><path d="M${X(0)} 111 H${X(5)}" class="wire"/>${pegs}<text x="164" y="33" class="cap po">POISON</text>${po}${hp}<text x="164" y="207" class="cap hp">HEALTH</text></svg>
    <div class="end">${trackerFace(0, 4, 'ko')}</div><div class="face"></div>${token('po')}${token('hp')}`;
}
// Slide everything to where it belongs
export function setBoard(el, hp, po, { lethal = 5, max = 5 } = {}) {
  const move = (k, v, col) => {
    const t = el.querySelector('.tk.' + k); if (!t) return;
    t.style.left = pct(X(clamp(col, 0, 5)), 328);
    const x = t.querySelector('text'); if (x.textContent !== String(v)) { x.textContent = v; if (t._set) { t.classList.remove('bump'); t.getBoundingClientRect(); t.classList.add('bump'); } }
    t._set = true;
  };
  move('po', po, po); move('hp', hp, max - hp);
  el.classList.toggle('sick', po > 0);
  const f = el.querySelector('.face'); if (f) f.style.left = pct(X(0) + clamp(Math.max((max - hp) / max, po / lethal), 0, 1) * (X(5) - X(0)), 328);
}

// Small version for tables of 3 to 6: a row of hearts and a row of drops
export function pipsHTML(hp, po, lethal = 5, max = 5) {
  const row = (k, n, tot, d) => Array.from({ length: tot }, (_, i) => `<svg viewBox="0 0 60 60" class="pip ${k} ${i < n ? 'on' : ''}">${d}</svg>`).join('');
  return `<span class="pr">${row('hp', hp, max, HEART)}</span><span class="pr">${row('po', po, lethal, DROP)}</span>`;
}

// The living face, wearing its hat
export const faceHTML = (hp, po, mood, hat) => {
  const h = HATS[hat]; if (!h || hat === 'none') return trackerFace(hp, po, mood);
  const g = (a) => (a ? `<g transform="translate(50 50) scale(.87) translate(-100 -98)">${a}</g>` : '');
  return trackerFace(hp, po, mood).replace(/(<svg[^>]*>)/, `$1${g(h.back)}`).replace(/<\/svg>$/, g(h.art) + '</svg>');
};

// ---------- the seat across the table ----------
// A corner of each regular's own place, seen past their shoulder
const lamp = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#p-lamp)"/>`;
const bottle = (x, y, c, h = 26) => `<path d="M${x} ${y} v-${h * .62} q0 -4 3 -6 v-${h * .3} h5 v${h * .3} q3 2 3 6 v${h * .62}z" fill="${c}"/><path d="M${x + 2} ${y - 3} v-${h * .5}" stroke="#fff" stroke-opacity=".28" stroke-width="1.4"/>`;
const SCENES = {
  barnaby: ['#7a4a22', `<path d="M0 74h200v6H0z M0 128h200v6H0z" fill="#2c170a"/>${[8, 26, 42, 148, 164, 182].map((x, i) => bottle(x, 74, ['#4a6a3a', '#7a3a22', '#3a5a6a', '#6a5a22', '#5a2a4a', '#4a6a3a'][i], 24 + i % 3 * 5)).join('')}${[6, 24, 166, 184].map((x, i) => bottle(x, 128, ['#7a3a22', '#6a5a22', '#4a6a3a', '#3a5a6a'][i], 26)).join('')}${lamp(100, 40, 70)}`],
  aldous: ['#4c4a34', `<path d="M20 220 V90 Q20 40 60 40 Q100 40 100 90 V220z M100 220 V90 Q100 40 140 40 Q180 40 180 90 V220z" fill="#231f12"/><path d="M42 220 V96 Q42 62 60 62 Q78 62 78 96 V220z M122 220 V96 Q122 62 140 62 Q158 62 158 96 V220z" fill="#6a7a8a" opacity=".5"/>${lamp(24, 120, 46)}${lamp(178, 120, 46)}`],
  hazel: ['#2f5a4a', `<path d="M0 36h200" stroke="#1a2a1c" stroke-width="5"/>${[14, 40, 152, 180].map((x, i) => `<path d="M${x} 36 v14 m0 0 q-10 14 -6 30 M${x} 50 q0 18 0 34 M${x} 50 q10 14 6 30" stroke="${['#7a8a3a', '#8a6ab0', '#6a8a4a', '#a07a3a'][i]}" stroke-width="4" fill="none" stroke-linecap="round"/>`).join('')}<path d="M0 150h200v6H0z" fill="#12241c"/>${bottle(10, 150, '#8a6ab0', 24)}${bottle(174, 150, '#c08a3a', 22)}${lamp(100, 60, 80)}`],
  magnus: ['#5f1f16', `<g fill="#2a0d08"><path d="M30 60 L62 130 M62 60 L30 130" stroke="#2a0d08" stroke-width="7"/><path d="M22 52 q10 -10 18 4 l-10 12z M70 52 q-10 -10 -18 4 l10 12z"/><path d="M130 60 L162 130 M162 60 L130 130" stroke="#2a0d08" stroke-width="7"/><path d="M122 52 q10 -10 18 4 l-10 12z M170 52 q-10 -10 -18 4 l10 12z"/></g>${lamp(6, 170, 60)}${lamp(194, 170, 60)}`],
  nightshade: ['#2f1c4a', `<circle cx="42" cy="56" r="24" fill="#e6dcf6" opacity=".8"/><circle cx="50" cy="50" r="22" fill="#2f1c4a" opacity=".55"/><path d="M200 220 C160 180 190 130 168 90 C156 66 176 40 170 10 M0 220 C30 190 10 150 26 110 M200 120 C180 110 176 90 184 70" stroke="#14281e" stroke-width="6" fill="none"/>${[[168, 90], [184, 70], [176, 40], [180, 150], [24, 120], [14, 160]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="#9a5ae0" opacity=".85"/>`).join('')}`],
  keeper: ['#33260f', `<path d="M10 220 V80 Q10 20 100 14 Q190 20 190 80 V220z" fill="#140d05"/><path d="M10 220 V80 Q10 20 100 14 Q190 20 190 80 V220" fill="none" stroke="#a37a24" stroke-width="4"/>${[[22, 200], [34, 208], [168, 206], [180, 198], [158, 212], [44, 214]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="9" ry="4" fill="#d9a637"/>`).join('')}${lamp(100, 100, 90)}`],
  guest: ['#6a4222', `<path d="M0 60h200v5H0z" fill="#2c170a"/>${bottle(14, 60, '#4a6a3a', 26)}${bottle(172, 60, '#7a3a22', 24)}${bottle(36, 60, '#6a5a22', 20)}${lamp(100, 30, 80)}`],
};
export function sceneHTML(id) {
  const [c, art] = SCENES[id] || SCENES.guest;
  return `<svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><rect width="200" height="200" fill="${c}"/>${art}<rect width="200" height="200" fill="url(#p-dark)"/><rect y="90" width="200" height="110" fill="url(#p-under)"/></svg>`;
}
export const SEAT_HTML = '<div class="frame"></div><div class="bustwrap"></div><i class="eyeb"><svg class="ico"><use href="#i-eye"/></svg></i><span class="thinking"><i></i><i></i><i></i></span>';
// Paint a character (or a person's smiley) into a seat; only touches the page when something changed
export function paintSeat(box, id, mood, o = {}) {
  const key = [id, mood, o.hat, o.tunic, o.poison].join('|');
  const fr = box.querySelector('.frame'); if (fr && fr._id !== id) { fr._id = id; fr.innerHTML = sceneHTML(id); }
  const b = box.querySelector('.bustwrap'); if (b._key === key) return;
  b._key = key; b.innerHTML = seatArt(id, mood, o);
}
