// Drawn portraits for the computer characters, and the living face on every health tracker.
// Plain SVG strings (no ids or defs), so any number of copies can sit on the page at once.
// Moods: idle, happy, hurt, sick, worried, ko.

const mix = (a, b, t) => {
  const p = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const INK = '#2a1a10';

// ---------- shared face parts ----------
function eyes(mood, style, ink = INK) {
  const L = 42, R = 58, Y = 52;
  if (mood === 'ko') return `<path d="M${L - 3} ${Y - 3} l6 6 M${L + 3} ${Y - 3} l-6 6 M${R - 3} ${Y - 3} l6 6 M${R + 3} ${Y - 3} l-6 6" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>`;
  if (mood === 'happy') return `<path d="M${L - 3.5} ${Y + 1.5} q3.5 -4.5 7 0 M${R - 3.5} ${Y + 1.5} q3.5 -4.5 7 0" stroke="${ink}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
  if (mood === 'hurt') return `<path d="M${L - 3} ${Y - 2.5} l5 2.5 l-5 2.5 M${R + 3} ${Y - 2.5} l-5 2.5 l5 2.5" stroke="${ink}" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (mood === 'sick') return `<path d="M${L - 3.5} ${Y} h7 M${R - 3.5} ${Y} h7" stroke="${ink}" stroke-width="2"/><ellipse cx="${L}" cy="${Y + 1.6}" rx="2.2" ry="1.5" fill="${ink}"/><ellipse cx="${R}" cy="${Y + 1.6}" rx="2.2" ry="1.5" fill="${ink}"/>`;
  if (style === 'closed' && mood === 'idle') return `<path d="M${L - 3.5} ${Y + 0.5} q3.5 3 7 0 M${R - 3.5} ${Y + 0.5} q3.5 3 7 0" stroke="${ink}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  const big = mood === 'worried' ? 1.2 : 1;
  const dot = (x) => `<ellipse cx="${x}" cy="${Y}" rx="${2.4 * big}" ry="${3 * big}" fill="${ink}"/><circle cx="${x + 0.8}" cy="${Y - 1.1}" r="0.85" fill="#fff"/>`;
  let s = dot(L) + dot(R);
  if (style === 'sly') s += `<path d="M${L - 4} ${Y - 2.2} q4 -2.4 8 0.4 M${R - 4} ${Y - 1.8} q4 -2.8 8 -0.4" stroke="${ink}" stroke-width="1.8" fill="none" stroke-linecap="round"/><path d="M${L - 4.2} ${Y - 2.4} l-1.6 -1.2 M${R + 4.2} ${Y - 2.4} l1.6 -1.2" stroke="${ink}" stroke-width="1.2" stroke-linecap="round"/>`;
  return s;
}
function brows(mood, color, w = 2.2, base = 0) {
  // base: the character's resting tilt (negative = angry, inner ends down)
  const t = mood === 'worried' ? 3 : mood === 'hurt' ? -3.2 : mood === 'happy' ? 1.5 : mood === 'ko' ? 0 : base;
  const lift = mood === 'happy' ? -1.2 : 0;
  return `<path d="M37 ${45.5 + lift + t * 0.3} L46 ${45.5 + lift - t} M63 ${45.5 + lift + t * 0.3} L54 ${45.5 + lift - t}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
}
function mouth(mood, rest, lip = '#7a2a1e', y = 63) {
  if (mood === 'happy') return `<path d="M42.5 ${y - 2.5} q7.5 10 15 0 z" fill="#5a1c14"/><path d="M45.5 ${y + 1.8} q4.5 3 9 0 q-4.5 -1.4 -9 0z" fill="#e0707a"/>`;
  if (mood === 'hurt') return `<rect x="43" y="${y - 2.6}" width="14" height="5.2" rx="2" fill="#fff" stroke="${INK}" stroke-width="1.4"/><path d="M46.5 ${y - 2.6} v5.2 M50 ${y - 2.6} v5.2 M53.5 ${y - 2.6} v5.2 M43 ${y} h14" stroke="${INK}" stroke-width="0.9"/>`;
  if (mood === 'sick') return `<path d="M43 ${y} q1.75 -2.2 3.5 0 t3.5 0 t3.5 0 t3.5 0" stroke="#3d5a1e" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  if (mood === 'ko') return `<path d="M44 ${y - 1} h12" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><path d="M48.5 ${y - 1} q0 5.5 3 5.5 q3 0 3 -5.5z" fill="#e0707a" stroke="${INK}" stroke-width="1"/>`;
  if (mood === 'worried') return `<ellipse cx="50" cy="${y}" rx="2.4" ry="3" fill="#5a1c14"/>`;
  if (rest === 'grin') return `<path d="M42 ${y - 2} q8 9 16 0 z" fill="#5a1c14"/><path d="M43.4 ${y - 1.6} h13.2 l-1 2.2 h-11.2z" fill="#fff"/>`;
  if (rest === 'flat') return `<path d="M45 ${y} q5 1 10 0" stroke="${INK}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`;
  if (rest === 'smirk') return `<path d="M45 ${y + 0.6} q5 2.4 10.5 -2.2 q-4.5 4.6 -10.5 2.2z" fill="${lip}" stroke="${lip}" stroke-width="1.4" stroke-linejoin="round"/>`;
  if (rest === 'none') return '';
  return `<path d="M44 ${y - 1} q6 5.5 12 0" stroke="${INK}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
}
const cheeks = (c, o = 0.45) => `<ellipse cx="36" cy="59" rx="4" ry="2.6" fill="${c}" opacity="${o}"/><ellipse cx="64" cy="59" rx="4" ry="2.6" fill="${c}" opacity="${o}"/>`;
const sweat = `<path d="M71 42 q2.6 4.2 0 6.4 q-2.6 -2.2 0 -6.4z" fill="#9fd8ff" stroke="#3a6a8a" stroke-width=".6"/>`;
const stars = `<g fill="#ffd25a" stroke="#7a5212" stroke-width=".5"><path d="M26 30 l1.4 3 3.2.4-2.4 2.2.7 3.2-2.9-1.6-2.9 1.6.7-3.2-2.4-2.2 3.2-.4z"/><path d="M74 27 l1 2.2 2.4.3-1.8 1.6.5 2.4-2.1-1.2-2.1 1.2.5-2.4-1.8-1.6 2.4-.3z"/></g>`;

function skinFor(base, mood) {
  if (mood === 'sick') return mix(base, '#9ccf6a', 0.45);
  if (mood === 'ko') return mix(base, '#b7b0a8', 0.45);
  return base;
}
const head = (skin) => `<ellipse cx="29" cy="54" rx="4" ry="6" fill="${mix(skin, '#000000', .08)}"/><ellipse cx="71" cy="54" rx="4" ry="6" fill="${mix(skin, '#000000', .08)}"/><ellipse cx="50" cy="52" rx="21" ry="24" fill="${skin}"/>`;
const neck = (skin) => `<rect x="43" y="66" width="14" height="13" fill="${mix(skin, '#000000', .18)}"/>`;
const body = (c) => `<path d="M8 100 C 12 80, 30 74, 50 74 C 70 74, 88 80, 92 100 Z" fill="${c}"/>`;
const frame = (bg, inner) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="50" fill="${bg}"/><circle cx="50" cy="38" r="36" fill="#fff" opacity=".07"/><g class="who">${inner}</g></svg>`;

// ---------- the characters ----------
const DRAW = {
  barnaby(m) { // the Taster: a jolly innkeeper with a magnificent mustache
    const sk = skinFor('#f2c39b', m);
    return frame('#a0662a',
      body('#efe4cf') + `<path d="M26 100 L38 76 L50 90 L62 76 L74 100 Z" fill="#5b3a1e"/><path d="M50 90 v10" stroke="#3b2412" stroke-width="1.2"/>` + neck(sk) + head(sk) +
      `<ellipse cx="31" cy="45" rx="5" ry="8" fill="#6b4423"/><ellipse cx="69" cy="45" rx="5" ry="8" fill="#6b4423"/><ellipse cx="44" cy="34" rx="7" ry="3" fill="#fff" opacity=".35"/>` +
      (m === 'sick' || m === 'ko' ? '' : cheeks('#e0645a', .5)) + brows(m, '#5a3618', 3) + eyes(m) +
      `<circle cx="50" cy="57" r="3.4" fill="${m === 'sick' ? '#9cb85a' : '#e48a6a'}"/>` + mouth(m, 'smile', '#7a2a1e', 66) +
      `<path d="M50 59.5 c-3 -2.4 -9 -3 -14 1.4 c3.2 -.4 6 .6 8 2.6 c2 -1.2 4 -2 6 -2 c2 0 4 .8 6 2 c2 -2 4.8 -3 8 -2.6 c-5 -4.4 -11 -3.8 -14 -1.4z" fill="#6b4423"/>` +
      (m === 'worried' ? sweat : '') + (m === 'ko' ? stars : ''));
  },
  aldous(m) { // the Monk: hood, grey beard, eyes serenely closed
    const sk = skinFor('#e8b98f', m);
    return frame('#4f5d3a',
      `<ellipse cx="50" cy="56" rx="31" ry="36" fill="#5a3d22"/>` + body('#6b4a2b') + neck(sk) + head(sk) +
      `<path d="M33 58 C 34 80, 66 80, 67 58 C 62 67, 38 67, 33 58 Z" fill="${m === 'ko' ? '#a9a49c' : '#bdb6aa'}"/>` +
      `<path d="M21 70 C 16 30, 84 30, 79 70 L 73 72 C 76 40, 24 40, 27 72 Z" fill="#7a5532"/><path d="M27 72 C 24 40, 76 40, 73 72" stroke="#3e2914" stroke-width="1.5" fill="none"/>` +
      brows(m, '#9c968c', 2) + eyes(m, 'closed') + mouth(m, 'flat', '#7a2a1e', 64) + `<path d="M48.5 56 q1.5 3 3 0" stroke="${mix(sk, '#000000', .35)}" stroke-width="1.4" fill="none"/>` +
      (m === 'worried' ? sweat : '') + (m === 'ko' ? stars : ''));
  },
  magnus(m) { // the Brute: wild red hair and beard, a scar, a temper
    const sk = skinFor('#d9976a', m);
    const hair = '#d2581e';
    return frame('#7a1f1a',
      `<path d="M22 58 L16 40 L27 44 L24 26 L35 35 L38 18 L46 30 L52 14 L56 30 L64 17 L66 34 L77 25 L74 43 L85 40 L78 58 Z" fill="${hair}"/>` +
      body('#5e4630') + `<g fill="#7a5c3e"><circle cx="22" cy="88" r="7"/><circle cx="34" cy="82" r="7"/><circle cx="66" cy="82" r="7"/><circle cx="78" cy="88" r="7"/></g>` + neck(sk) + head(sk) +
      `<path d="M30 56 C 30 86, 44 92, 50 94 C 56 92, 70 86, 70 56 C 64 70, 36 70, 30 56 Z" fill="${hair}"/><path d="M47 80 l3 4 l3 -4 M47 86 l3 4 l3 -4" stroke="#8a3410" stroke-width="1.4" fill="none"/>` +
      `<path d="M30 40 C 36 30, 64 30, 70 40 C 62 36, 38 36, 30 40 Z" fill="${hair}"/>` +
      brows(m, '#8a3410', 3.4, -2.6) + eyes(m) + `<path d="M36.5 44 l9 13" stroke="#a04a3a" stroke-width="1.6" stroke-linecap="round"/><path d="M38 47 l2.6 -1.2 M40.4 50.6 l2.6 -1.2 M42.8 54.2 l2.6 -1.2" stroke="#a04a3a" stroke-width="1"/>` +
      mouth(m, 'grin', '#7a2a1e', 65) + (m === 'worried' ? sweat : '') + (m === 'ko' ? stars : ''));
  },
  nightshade(m) { // the Poisoner: dark hair, a nightshade blossom, a knowing smirk
    const sk = skinFor('#f1dccf', m);
    return frame('#3b1f4f',
      `<path d="M24 50 C 20 20, 80 20, 76 50 L 80 92 L 20 92 Z" fill="#24122f"/>` + body('#2a1838') + `<path d="M34 76 L50 92 L66 76" stroke="#7a3aa0" stroke-width="2" fill="none"/>` + neck(sk) + head(sk) +
      `<path d="M29 56 C 27 32, 46 24, 52 30 C 44 30, 36 40, 33 60 Z" fill="#2e1640"/><path d="M71 56 C 73 32, 54 24, 48 30 C 58 30, 64 40, 67 60 Z" fill="#2e1640"/>` +
      `<g transform="translate(67 34)"><path d="M0 -6 L1.8 -1.8 L6 -1.2 L2.8 1.8 L3.6 6 L0 4 L-3.6 6 L-2.8 1.8 L-6 -1.2 L-1.8 -1.8 Z" fill="#8a3fc0" stroke="#4a1a70" stroke-width=".6"/><circle r="1.6" fill="#ffd23a"/></g>` +
      `<path d="M29 62 q-1.4 3 0 5 q1.4 -2 0 -5z" fill="#3ad07a" stroke="#1a6a3a" stroke-width=".5"/>` +
      brows(m, '#24122f', 1.6, 0.6) + eyes(m, 'sly') + mouth(m, 'smirk', m === 'sick' ? '#4a6a2a' : '#7d1f4e', 64) + `<path d="M49 56.5 q1 2.4 2.4 .4" stroke="${mix(sk, '#000000', .3)}" stroke-width="1.1" fill="none"/>` +
      (m === 'worried' ? sweat : '') + (m === 'ko' ? stars : ''));
  },
  hazel(m) { // the Alchemist: grey bun, round spectacles, a kind smile
    const sk = skinFor('#eec0a0', m);
    const glass = (x) => `<circle cx="${x}" cy="52" r="6.2" fill="#dff4ff" fill-opacity=".25" stroke="#c9a13b" stroke-width="1.6"/>`;
    return frame('#2d6b66',
      `<circle cx="50" cy="25" r="9" fill="#cfccc5"/><path d="M44 22 q6 -4 12 0" stroke="#a9a59c" stroke-width="1.2" fill="none"/>` +
      body('#7a5c8a') + `<g fill="#9a7caa"><circle cx="26" cy="90" r="2"/><circle cx="38" cy="84" r="2"/><circle cx="62" cy="84" r="2"/><circle cx="74" cy="90" r="2"/><circle cx="50" cy="94" r="2"/></g>` + neck(sk) + head(sk) +
      `<path d="M28 54 C 26 30, 74 30, 72 54 C 70 40, 56 34, 50 36 C 44 34, 30 40, 28 54 Z" fill="#d9d6d0"/><path d="M50 36 v-4" stroke="#b3afa6" stroke-width="1.2"/>` +
      (m === 'sick' || m === 'ko' ? '' : cheeks('#e07a6a', .4)) + brows(m, '#a9a59c', 1.8, 1) + eyes(m) + glass(42) + glass(58) + `<path d="M48.2 51 q1.8 -1.6 3.6 0" stroke="#c9a13b" stroke-width="1.4" fill="none"/>` +
      `<path d="M33 49 l-2.4 -1 M33 52 l-2.6 .4 M67 49 l2.4 -1 M67 52 l2.6 .4" stroke="${mix(sk, '#000000', .3)}" stroke-width=".9"/>` +
      `<path d="M48.6 57 q1.4 2.6 2.8 0" stroke="${mix(sk, '#000000', .3)}" stroke-width="1.2" fill="none"/>` + mouth(m, 'smile', '#7a2a1e', 64) + `<ellipse cx="62" cy="62" rx="2.4" ry="1.3" fill="#6a5a50" opacity=".35"/>` +
      (m === 'worried' ? sweat : '') + (m === 'ko' ? stars : ''));
  },
  keeper(m) { // the Chalice Keeper: a hood, a gold mask, eyes like coins in the dark
    const eye = m === 'sick' ? '#8aff6a' : m === 'hurt' ? '#ff8a4a' : '#ffd25a';
    const glow = (x) => `<circle cx="${x}" cy="52" r="6" fill="${eye}" opacity=".22"/><circle cx="${x}" cy="52" r="3.8" fill="${eye}" opacity=".3"/>`;
    let ey;
    if (m === 'ko') ey = `<path d="M39 49 l6 6 M45 49 l-6 6 M55 49 l6 6 M61 49 l-6 6" stroke="#8a7a50" stroke-width="2" stroke-linecap="round"/>`;
    else if (m === 'happy') ey = glow(42) + glow(58) + `<path d="M38.5 53.5 q3.5 -4.5 7 0 M54.5 53.5 q3.5 -4.5 7 0" stroke="${eye}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
    else if (m === 'hurt') ey = glow(42) + glow(58) + `<path d="M39 49.5 l5 2.5 l-5 2.5 M61 49.5 l-5 2.5 l5 2.5" stroke="${eye}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
    else ey = glow(42) + glow(58) + `<ellipse cx="42" cy="52" rx="${m === 'worried' ? 1.6 : 2.6}" ry="${m === 'sick' ? 1.4 : 2}" fill="${eye}"/><ellipse cx="58" cy="52" rx="${m === 'worried' ? 1.6 : 2.6}" ry="${m === 'sick' ? 1.4 : 2}" fill="${eye}"/>`;
    const grin = m === 'happy' ? `<path d="M41 64 q9 7 18 0" stroke="#c9a13b" stroke-width="1.8" fill="none" stroke-linecap="round"/>` : m === 'hurt' || m === 'worried' ? `<path d="M44 66 q6 -3 12 0" stroke="#c9a13b" stroke-width="1.6" fill="none"/>` : m === 'ko' ? '' : `<path d="M43 64 q8 4 15 -1" stroke="#c9a13b" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
    return frame('#1b140c',
      `<path d="M50 6 C 76 14, 86 46, 84 100 L 16 100 C 14 46, 24 14, 50 6 Z" fill="#2b2118"/>` +
      `<ellipse cx="50" cy="56" rx="21" ry="25" fill="#0d0a07"/>` +
      `<path d="M30 50 C 34 44, 46 44, 50 48 C 54 44, 66 44, 70 50 C 68 56, 60 58, 50 54 C 40 58, 32 56, 30 50 Z" fill="${m === 'ko' ? '#7a6a3a' : '#c9a13b'}" stroke="#7a5a12" stroke-width=".8"/>` +
      ey + grin +
      `<path d="M27 92 C 24 50, 32 24, 50 20 C 68 24, 76 50, 73 92" stroke="#c9a13b" stroke-width="1.4" fill="none" opacity=".7"/>` +
      (m === 'ko' ? stars : ''));
  },
};

export function portrait(id, mood = 'idle') { return (DRAW[id] || DRAW.barnaby)(mood); }
export const hasPortrait = (id) => !!DRAW[id];

// ---------- the living tracker face: it reads your health and poison ----------
// hp 5 grin, 4 smile, 3 uneasy, 2 worried, 1 terrified, 0 knocked out. Poison turns it green.
export function trackerFace(hp, poison, mood) {
  const g = Math.min(0.75, poison * 0.17);
  const base = mix('#f7d531', '#7fc24a', g), rim = mix('#c99a12', '#3e7a24', g), hi = mix('#fff6b0', '#d9f5b0', g);
  let m = mood || (hp <= 0 ? 'ko' : hp === 1 ? 'terrified' : hp === 2 ? 'worried' : poison >= 2 ? 'sick' : hp >= 5 ? 'grin' : hp === 4 ? 'smile' : 'uneasy');
  const ink = '#3a2408';
  let e, mo, extra = '';
  const dots = (r = 1) => `<ellipse cx="38" cy="44" rx="${4.4 * r}" ry="${6.4 * r}" fill="${ink}"/><ellipse cx="62" cy="44" rx="${4.4 * r}" ry="${6.4 * r}" fill="${ink}"/><circle cx="39.6" cy="41.4" r="1.6" fill="#fff"/><circle cx="63.6" cy="41.4" r="1.6" fill="#fff"/>`;
  switch (m) {
    case 'ko': e = `<path d="M32 38 l12 12 M44 38 l-12 12 M56 38 l12 12 M68 38 l-12 12" stroke="${ink}" stroke-width="4.4" stroke-linecap="round"/>`; mo = `<path d="M36 70 h28" stroke="${ink}" stroke-width="4" stroke-linecap="round"/><path d="M47 70 q0 11 6 11 q6 0 6 -11z" fill="#e0707a" stroke="${ink}" stroke-width="2"/>`; break;
    case 'wince': e = `<path d="M31 38 l11 6 l-11 6 M69 38 l-11 6 l11 6" stroke="${ink}" stroke-width="4.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`; mo = `<rect x="33" y="63" width="34" height="12" rx="4" fill="#fff" stroke="${ink}" stroke-width="3"/><path d="M41.5 63v12M50 63v12M58.5 63v12M33 69h34" stroke="${ink}" stroke-width="2"/>`; break;
    case 'joy': e = `<path d="M31 47 q7 -10 14 0 M55 47 q7 -10 14 0" stroke="${ink}" stroke-width="4.4" fill="none" stroke-linecap="round"/>`; mo = `<path d="M28 60 q22 26 44 0 z" fill="#6a1a10"/><path d="M38 72 q12 7 24 0 q-12 -4 -24 0z" fill="#e0707a"/>`; extra = `<ellipse cx="27" cy="60" rx="7" ry="4.4" fill="#ff7a6a" opacity=".45"/><ellipse cx="73" cy="60" rx="7" ry="4.4" fill="#ff7a6a" opacity=".45"/>`; break;
    case 'grin': e = dots(); mo = `<path d="M30 61 q20 22 40 0 z" fill="#6a1a10"/><path d="M39 72 q11 6 22 0 q-11 -3 -22 0z" fill="#e0707a"/>`; extra = `<ellipse cx="26" cy="60" rx="7" ry="4.4" fill="#ff7a6a" opacity=".4"/><ellipse cx="74" cy="60" rx="7" ry="4.4" fill="#ff7a6a" opacity=".4"/>`; break;
    case 'smile': e = dots(); mo = `<path d="M32 64 q18 15 36 0" stroke="${ink}" stroke-width="4" fill="none" stroke-linecap="round"/>`; break;
    case 'uneasy': e = dots(); mo = `<path d="M35 69 q15 3 30 -2" stroke="${ink}" stroke-width="4" fill="none" stroke-linecap="round"/>`; break;
    case 'sick': e = `<path d="M31 42 h14 M55 42 h14" stroke="${ink}" stroke-width="3.6" stroke-linecap="round"/><ellipse cx="38" cy="46" rx="4.4" ry="3.4" fill="${ink}"/><ellipse cx="62" cy="46" rx="4.4" ry="3.4" fill="${ink}"/>`; mo = `<path d="M32 69 q4.5 -5 9 0 t9 0 t9 0 t9 0" stroke="#2d4a12" stroke-width="4" fill="none" stroke-linecap="round"/>`; break;
    case 'worried': e = dots(1.05) + `<path d="M30 32 L44 27 M70 32 L56 27" stroke="${ink}" stroke-width="3.6" stroke-linecap="round"/>`; mo = `<ellipse cx="50" cy="70" rx="6" ry="7.4" fill="#6a1a10"/>`; extra = `<path d="M82 30 q5 8 0 12.6 q-5 -4.6 0 -12.6z" fill="#9fd8ff" stroke="#3a6a8a" stroke-width="1.2"/>`; break;
    default: /* terrified */ e = dots(1.22) + `<path d="M29 31 L44 24 M71 31 L56 24" stroke="${ink}" stroke-width="3.6" stroke-linecap="round"/>`; mo = `<path d="M33 70 q4.25 -6 8.5 0 t8.5 0 t8.5 0 t8.5 0" stroke="${ink}" stroke-width="4" fill="none" stroke-linecap="round"/>`; extra = `<path d="M82 26 q5 8 0 12.6 q-5 -4.6 0 -12.6z M18 34 q4 6.4 0 10 q-4 -3.6 0 -10z" fill="#9fd8ff" stroke="#3a6a8a" stroke-width="1.2"/>`;
  }
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="47" fill="${base}" stroke="${rim}" stroke-width="3"/><ellipse cx="38" cy="26" rx="20" ry="11" fill="${hi}" opacity=".55"/>${extra}${e}${mo}</svg>`;
}

// ---------- quick emotes: little drawn reactions that pop over a player's tracker ----------
const face = (fill, rim, inner) => `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><circle cx="32" cy="34" r="26" fill="${fill}" stroke="${rim}" stroke-width="2.4"/><ellipse cx="24" cy="20" rx="11" ry="6" fill="#fff" opacity=".35"/>${inner}</svg>`;
const K = '#3a2408';
export const EMOTES = {
  cheers: { name: 'Cheers', svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <g transform="rotate(-16 22 40)"><rect x="9" y="24" width="22" height="30" rx="3" fill="#e9b44a" stroke="${K}" stroke-width="2.2"/><path d="M31 30 h5 a5 5 0 0 1 0 14 h-5" fill="none" stroke="${K}" stroke-width="2.6"/><path d="M8 26 q3 -8 9 -5 q3 -6 9 -2 q6 -3 6 5 z" fill="#fffbea" stroke="${K}" stroke-width="2"/><path d="M14 30 v18 M20 30 v18" stroke="#fff" stroke-opacity=".45" stroke-width="2"/></g>
    <g transform="rotate(16 42 40)"><rect x="33" y="24" width="22" height="30" rx="3" fill="#e9b44a" stroke="${K}" stroke-width="2.2"/><path d="M33 30 h-5 a5 5 0 0 0 0 14 h5" fill="none" stroke="${K}" stroke-width="2.6"/><path d="M32 26 q3 -8 9 -5 q3 -6 9 -2 q6 -3 6 5 z" fill="#fffbea" stroke="${K}" stroke-width="2"/><path d="M39 30 v18 M45 30 v18" stroke="#fff" stroke-opacity=".45" stroke-width="2"/></g>
    <g fill="#fffbea" stroke="${K}" stroke-width="1.4"><circle cx="32" cy="10" r="3"/><circle cx="24" cy="7" r="2"/><circle cx="40" cy="7" r="2"/></g></svg>` },
  laugh: { name: 'Ha!', svg: face('#f7d531', '#c99a12', `<path d="M15 29 q6 -7 12 0 M37 29 q6 -7 12 0" stroke="${K}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M14 38 q18 24 36 0 z" fill="#6a1a10" stroke="${K}" stroke-width="1.6"/><path d="M22 47 q10 6 20 0 q-10 -4 -20 0z" fill="#e0707a"/><path d="M11 31 q-4 6 -1 10 q4 -2 1 -10z M53 31 q4 6 1 10 q-4 -2 -1 -10z" fill="#9fd8ff" stroke="#3a6a8a" stroke-width="1"/>`) },
  gasp: { name: 'Gasp', svg: face('#f7d531', '#c99a12', `<path d="M15 19 l10 -3 M49 19 l-10 -3" stroke="${K}" stroke-width="2.8" stroke-linecap="round"/><circle cx="22" cy="29" r="5.4" fill="#fff" stroke="${K}" stroke-width="2"/><circle cx="42" cy="29" r="5.4" fill="#fff" stroke="${K}" stroke-width="2"/><circle cx="22" cy="29" r="2.4" fill="${K}"/><circle cx="42" cy="29" r="2.4" fill="${K}"/><ellipse cx="32" cy="46" rx="6" ry="8" fill="#6a1a10" stroke="${K}" stroke-width="1.6"/>`) },
  cry: { name: 'Sob', svg: face('#f7d531', '#c99a12', `<path d="M15 23 l10 4 M49 23 l-10 4" stroke="${K}" stroke-width="2.8" stroke-linecap="round"/><path d="M16 31 q6 4 12 0 M36 31 q6 4 12 0" stroke="${K}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M20 49 q12 -10 24 0" stroke="${K}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M19 33 q-2 12 -1 24 q5 0 5 -6 q0 -8 -4 -18z M45 33 q2 12 1 24 q-5 0 -5 -6 q0 -8 4 -18z" fill="#7fc8ff" stroke="#3a6a8a" stroke-width="1"/>`) },
  angry: { name: 'Grr', svg: face('#ef6a3a', '#9a2a10', `<path d="M14 21 l12 6 M50 21 l-12 6" stroke="${K}" stroke-width="3.4" stroke-linecap="round"/><ellipse cx="22" cy="31" rx="3" ry="3.6" fill="${K}"/><ellipse cx="42" cy="31" rx="3" ry="3.6" fill="${K}"/><rect x="20" y="41" width="24" height="9" rx="3" fill="#fff" stroke="${K}" stroke-width="2"/><path d="M26 41v9M32 41v9M38 41v9M20 45.5h24" stroke="${K}" stroke-width="1.4"/><g fill="#eee" stroke="#888" stroke-width="1"><circle cx="8" cy="10" r="4"/><circle cx="13" cy="5" r="3"/><circle cx="56" cy="10" r="4"/><circle cx="51" cy="5" r="3"/></g>`) },
  love: { name: 'Love', svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><path d="M32 56 C32 56 7 41 7 24 C7 15 13 9 21 9 C26 9 30 12 32 16 C34 12 38 9 43 9 C51 9 57 15 57 24 C57 41 32 56 32 56Z" fill="#ff4d6a" stroke="${K}" stroke-width="2.4"/><path d="M15 20 C17 16 21 14 25 15" stroke="#fff" stroke-opacity=".6" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M50 6 l1.5 3.5 3.5 1.5 -3.5 1.5 -1.5 3.5 -1.5 -3.5 -3.5 -1.5 3.5 -1.5z" fill="#ffe27a" stroke="${K}" stroke-width="1"/></svg>` },
  skull: { name: 'Doomed', svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><path d="M32 6 C18 6 9 15 9 28 C9 36 13 41 17 44 V51 C17 54 19 56 22 56 H42 C45 56 47 54 47 51 V44 C51 41 55 36 55 28 C55 15 46 6 32 6Z" fill="#efe6d2" stroke="${K}" stroke-width="2.4"/><ellipse cx="23" cy="29" rx="6" ry="6.6" fill="${K}"/><ellipse cx="41" cy="29" rx="6" ry="6.6" fill="${K}"/><circle cx="24.5" cy="27.5" r="1.6" fill="#9cff6a"/><circle cx="42.5" cy="27.5" r="1.6" fill="#9cff6a"/><path d="M32 36 l-3 6 h6z" fill="${K}"/><path d="M26 47 v8 M32 47 v8 M38 47 v8" stroke="${K}" stroke-width="2"/><path d="M16 20 C18 14 23 11 28 10" stroke="#fff" stroke-opacity=".6" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>` },
};
