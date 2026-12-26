// Everyone at the table, drawn in code: the computer characters, a smiley "guest" for people, the hats,
// the living face on the health board, and the emotes. Plain SVG strings, so any number can be on screen.
//
//  portrait(id, mood)      a round picture (menus, lists, small avatars)
//  seatArt(id, mood, o)    the big bust that sits across the table: eyes follow --gx/--gy (-1..1)
//  trackerFace(hp, poison) the smiley on the health board
//
// Moods: idle happy glee smug think nervous worried shock hurt sick sad ko peek

const hex = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const INK = '#24120a';

// ---------- paint box: every gradient the art uses, once per page ----------
const SKIN = { barnaby: '#eeb587', aldous: '#dda97c', magnus: '#d38d60', nightshade: '#ecd6cb', hazel: '#ecbd9b', keeper: '#1a130d', guest: '#f7d02c' };
const PAINT = {
  linen: ['#fff6e2', '#d9c7a4', '#8f7a58'], apron: ['#8a5a30', '#5b3719', '#2f1a0a'], robe: ['#8a6038', '#5d3d20', '#2e1c0d'], hood: ['#8f6740', '#61421f', '#2b1a0b'],
  redhair: ['#ff8f3a', '#cf4d12', '#6e1f06'], fur: ['#a58359', '#6b4d2e', '#33210f'], iron: ['#dfe3ea', '#8b8f9c', '#3e404b'], horn: ['#fff3d6', '#d8bd8c', '#7d6137'],
  night: ['#5c3a80', '#2c1746', '#120820'], silk: ['#7a3fa6', '#421f63', '#1c0b2e'], straw: ['#ffe39a', '#d9a545', '#8a5c1b'], shawl: ['#8fb9a6', '#4a7a6c', '#203f38'], grey: ['#ffffff', '#cfccc8', '#8d8a88'],
  brownhair: ['#8a5a32', '#5c3719', '#2f1a0a'], beard: ['#f2eee6', '#bab3a8', '#7c756b'], cloak: ['#4a3a2a', '#231a12', '#0b0705'], gold: ['#fff0a8', '#d9a637', '#7d5310'], goldlit: ['#fffbe0', '#ffd75e', '#c48a1c'],
  tunic0: ['#7cc3f5', '#2f76b5', '#143a63'], tunic1: ['#ff9d8c', '#c4453a', '#651a16'], jester1: ['#ff7a6b', '#c0322a', '#5f100d'], jester2: ['#8fe3a0', '#2f9b55', '#0f4a26'], felt: ['#5a5560', '#2b2830', '#0f0d13'],
};
function defs() {
  let s = '';
  const rad = (id, a, b, c, fx = .4, fy = .62) => `<radialGradient id="${id}" cx=".5" cy=".5" r=".62" fx="${fx}" fy="${fy}"><stop offset="0" stop-color="${a}"/><stop offset=".6" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`;
  for (const k in SKIN) {
    const b = SKIN[k], sick = mix(b, '#8fc65a', .5), ko = mix(b, '#a8a09c', .55), hurt = mix(b, '#ff5a3a', .16);
    for (const [m, c] of [['', b], ['-sick', sick], ['-ko', ko], ['-hurt', hurt]]) s += rad(`s-${k}${m}`, mix(c, '#fff2d0', .32), c, mix(c, '#5a1c10', .42));
  }
  for (const k in PAINT) { const [a, b, c] = PAINT[k]; s += `<linearGradient id="p-${k}" x1=".2" y1="0" x2=".75" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`; }
  s += `<radialGradient id="p-blush"><stop offset="0" stop-color="#e8503c" stop-opacity=".55"/><stop offset="1" stop-color="#e8503c" stop-opacity="0"/></radialGradient>
    <radialGradient id="p-eyeglow"><stop offset="0" stop-color="#ffe27a" stop-opacity=".95"/><stop offset=".45" stop-color="#ffb52e" stop-opacity=".45"/><stop offset="1" stop-color="#ff9a1e" stop-opacity="0"/></radialGradient>
    <radialGradient id="p-under" cx=".5" cy="1" r=".9"><stop offset="0" stop-color="#ffb45a" stop-opacity=".5"/><stop offset="1" stop-color="#ffb45a" stop-opacity="0"/></radialGradient>
    <radialGradient id="p-den" cx=".5" cy=".62" r=".75"><stop offset="0" stop-color="#8a5226"/><stop offset=".55" stop-color="#3f2210"/><stop offset="1" stop-color="#150a05"/></radialGradient>
    <radialGradient id="p-lamp"><stop offset="0" stop-color="#ffe2a0" stop-opacity=".9"/><stop offset=".35" stop-color="#ffb24a" stop-opacity=".45"/><stop offset="1" stop-color="#ff9a30" stop-opacity="0"/></radialGradient>
    <radialGradient id="p-dark"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></radialGradient>`;
  return s;
}
if (typeof document !== 'undefined' && !document.getElementById('paintbox')) {
  const d = document.createElement('div');
  d.innerHTML = `<svg id="paintbox" xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${defs()}</defs></svg>`;
  (document.body || document.documentElement).prepend(d.firstChild);
}

// ---------- little drawing helpers ----------
const P = (d, fill, x = '') => `<path d="${d}" fill="${fill}" ${x}/>`;
const Q = (d, stroke, w = 2, x = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const O = (cx, cy, rx, ry, fill, x = '') => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" ${x}/>`;
const shade = (d, o = .22) => P(d, '#1a0803', `opacity="${o}"`);
const light = (d, o = .3) => P(d, '#fff0cc', `opacity="${o}"`);
const rim = (d, w = 2, o = .7, c = '#ffd08a') => Q(d, c, w, `opacity="${o}"`);
const p = (k) => `url(#p-${k})`;
const n1 = (v) => Math.round(v * 10) / 10;

// ---------- faces ----------
// open: how far the lids are open, tilt: lids (- angry, + sad), pup: pupil size, brow: [inner lift, outer lift] (+ is up)
const MOOD = {
  idle: { open: .84, brow: [0, 0], mouth: 'rest' },
  happy: { eyes: 'arc', brow: [4, 3], mouth: 'laugh', blush: 1.3 },
  glee: { open: 1.05, pup: 1.18, brow: [5, 7], mouth: 'grin', blush: 1.3 },
  smug: { open: .5, tilt: -1, brow: [-1, 5], cock: 5, mouth: 'smirk', blush: 1 },
  think: { open: .74, brow: [1, -1], cock: 5, mouth: 'purse', look: [.35, -.75] },
  nervous: { open: 1.02, pup: .72, tilt: 2, brow: [8, -1], mouth: 'wobble', sweat: 2, blush: .6 },
  worried: { open: 1, pup: .85, tilt: 2, brow: [6, -1], mouth: 'small', sweat: 1, blush: .6 },
  shock: { open: 1.18, pup: .5, brow: [9, 10], mouth: 'o', blush: .3 },
  hurt: { eyes: 'wince', brow: [-5, 3], mouth: 'teeth', tint: 'hurt', blush: 1.2 },
  sick: { open: .46, tilt: 2, pup: .8, brow: [5, -3], mouth: 'queasy', tint: 'sick', blush: 0 },
  sad: { open: .62, tilt: 3, brow: [8, -3], mouth: 'frown', blush: .4 },
  ko: { eyes: 'x', brow: [0, 0], mouth: 'tongue', tint: 'ko', blush: 0, stars: 1 },
  peek: { open: .84, brow: [2, 2], cock: 7, mouth: 'purse', peek: 1 },
};

// one eye. side: -1 left, 1 right (as you look at them)
function eye(cx, cy, rx, ry, side, m, o) {
  const lid = o.lid, lash = o.lash || INK;
  if (m.eyes === 'arc') return Q(`M${cx - rx} ${cy + 2} Q${cx} ${cy - ry * 1.15} ${cx + rx} ${cy + 2}`, lash, 3.6);
  if (m.eyes === 'wince') return side < 0 ? Q(`M${cx - rx} ${cy - 6} L${cx + rx * .8} ${cy} L${cx - rx} ${cy + 6}`, lash, 3.4) : Q(`M${cx + rx} ${cy - 6} L${cx - rx * .8} ${cy} L${cx + rx} ${cy + 6}`, lash, 3.4);
  if (m.eyes === 'x') return Q(`M${cx - 6} ${cy - 6} l12 12 M${cx + 6} ${cy - 6} l-12 12`, lash, 3.6);
  if (o.calm && !m.tint && (m === MOOD.idle || (m.peek && side < 0))) return Q(`M${cx - rx} ${cy} Q${cx} ${cy + ry * .85} ${cx + rx} ${cy}`, lash, 3) + (o.lashes ? '' : Q(`M${cx - rx * .7} ${cy + 5} l-2.4 3 M${cx} ${cy + 6.6} v3.4 M${cx + rx * .7} ${cy + 5} l2.4 3`, lash, 1.4, 'opacity=".5"'));
  const op = Math.min(1, m.open), R = m.open > 1 ? ry * m.open : ry, RX = m.open > 1 ? rx * (1 + (m.open - 1) * .6) : rx;
  const ir = rx * .62 * (m.open > 1.1 ? .92 : 1), pr = ir * .56 * (m.pup || 1);
  const lk = m.look || [0, 0];
  let s = O(cx, cy, n1(RX), n1(R), '#fffaf0') + P(`M${cx - RX} ${cy} A${n1(RX)} ${n1(R)} 0 0 1 ${cx + RX} ${cy} Q${cx} ${cy - R * .45} ${cx - RX} ${cy}Z`, '#6a4a3a', 'opacity=".28"');
  s += `<g class="pu" style="--lx:${n1(lk[0] * RX * .4)};--ly:${n1(lk[1] * R * .35)}">${O(cx, cy + 1, n1(ir), n1(ir), mix(o.iris, '#000000', .35))}${O(cx, cy + 1.6, n1(ir * .8), n1(ir * .8), o.iris)}${O(cx, cy + 1, n1(pr), n1(pr), '#120804')}${O(cx + ir * .36, cy - ir * .36, n1(ir * .3), n1(ir * .3), '#fff')}${O(cx - ir * .34, cy + ir * .5, n1(ir * .15), n1(ir * .15), '#fff', 'opacity=".7"')}</g>`;
  // the upper lid is an exact slice of the eye, tilted for anger or sorrow
  if (op < 1) {
    const cut = 1 - op, t = (m.tilt || 0) * 1.3 * side, y0 = cy - R + 2 * R * cut;
    const yl = Math.max(cy - R, Math.min(cy + R, y0 - t)), yr = Math.max(cy - R, Math.min(cy + R, y0 + t));
    const X = (y) => RX * Math.sqrt(Math.max(0, 1 - ((y - cy) / R) ** 2));
    const a = n1(cx - X(yl)), b = n1(cx + X(yr));
    s += P(`M${a} ${n1(yl)} A${n1(RX)} ${n1(R)} 0 ${cut > .5 ? 1 : 0} 1 ${b} ${n1(yr)} Q${cx} ${n1((yl + yr) / 2 - 2.4)} ${a} ${n1(yl)}Z`, lid, `stroke="${lid}" stroke-width="1.4"`);
    s += Q(`M${n1(a - 1)} ${n1(yl)} Q${cx} ${n1((yl + yr) / 2 - 2.6)} ${n1(b + 1)} ${n1(yr)}`, lash, o.lashes ? 3 : 2.4);
    if (o.lashes) s += side < 0 ? Q(`M${a} ${n1(yl)} l-5 -3.4 M${n1(a + 3)} ${n1(yl - 2)} l-3.4 -4.4`, lash, 2) : Q(`M${b} ${n1(yr)} l5 -3.4 M${n1(b - 3)} ${n1(yr - 2)} l3.4 -4.4`, lash, 2);
  } else {
    s += Q(`M${n1(cx - RX)} ${cy - 1} A${n1(RX)} ${n1(R)} 0 0 1 ${n1(cx + RX)} ${cy - 1}`, lash, o.lashes ? 2.8 : 2);
    if (o.lashes) s += side < 0 ? Q(`M${n1(cx - RX)} ${cy - 2} l-5 -3.4 M${n1(cx - RX * .75)} ${n1(cy - R * .66)} l-4 -4.4`, lash, 2) : Q(`M${n1(cx + RX)} ${cy - 2} l5 -3.4 M${n1(cx + RX * .75)} ${n1(cy - R * .66)} l4 -4.4`, lash, 2);
  }
  s += Q(`M${n1(cx - RX * .8)} ${n1(cy + R * .8)} Q${cx} ${n1(cy + R * 1.25)} ${n1(cx + RX * .8)} ${n1(cy + R * .8)}`, '#6a2f1c', 1.2, 'opacity=".4"');
  return `<g class="ey">${s}</g>`;
}
function eyesOf(x, y, rx, ry, m, o) { return eye(100 - x, y, rx, ry, -1, m, o) + eye(100 + x, y, rx, ry, 1, m, o); }
// tapered brows: thick inside, thin outside
function browsOf(x, y, w, th, m, color, base = 0) {
  const [i0, o0] = m.brow; let s = '';
  for (const side of [-1, 1]) {
    const up = m.cock && side > 0 ? m.cock : 0;
    const xi = 100 + side * (x - w * .55), xo = 100 + side * (x + w * .62), yi = y - i0 - up * .6 + base, yo = y - o0 - up - base * .4, ym = Math.min(yi, yo) - 3.4;
    s += P(`M${n1(xi)} ${n1(yi - th / 2)} Q${n1((xi + xo) / 2)} ${n1(ym - th / 2)} ${n1(xo)} ${n1(yo)} Q${n1((xi + xo) / 2)} ${n1(ym + th * .7)} ${n1(xi)} ${n1(yi + th / 2)} Q${n1(xi - side * 2.4)} ${n1(yi)} ${n1(xi)} ${n1(yi - th / 2)}Z`, color);
  }
  return `<g class="br">${s}</g>`;
}
function mouthOf(y, w, m, rest, lip = '#8a3323') {
  let k = m.mouth; if (k === 'rest') k = rest;
  const x0 = 100 - w, x1 = 100 + w, dark = '#4a120c', tongue = '#d9606a';
  switch (k) {
    case 'none': return '';
    case 'smile': return Q(`M${x0} ${y - 2} Q100 ${y + w * .72} ${x1} ${y - 2}`, INK, 3) + Q(`M${x0 - 1} ${y - 4} q-2.4 1 -3 3 M${x1 + 1} ${y - 4} q2.4 1 3 3`, INK, 1.8, 'opacity=".6"');
    case 'flat': return Q(`M${x0 + 3} ${y} Q100 ${y + 2.4} ${x1 - 3} ${y}`, INK, 2.8);
    case 'smirk': return Q(`M${x0 + 2} ${y + 1.6} Q104 ${y + 6} ${x1 + 1} ${y - 5}`, lip, 3.2) + Q(`M${x1} ${y - 7} q3 .4 3.4 3.4`, INK, 1.6, 'opacity=".55"');
    case 'lips': return P(`M${x0} ${y} Q${100 - w * .4} ${y - 5} 100 ${y - 2.6} Q${100 + w * .4} ${y - 5} ${x1} ${y - 1.6} Q100 ${y + 9} ${x0} ${y}Z`, lip) + Q(`M${x0} ${y} Q100 ${y + 2.6} ${x1} ${y - 1.6}`, '#4a0f24', 1.4) + light(`M${100 - 5} ${y + 3.6} q5 2.4 9 0 q-4 .4 -9 0z`, .5);
    case 'toothy': return P(`M${x0 - 1} ${y - 4} Q100 ${y + 2} ${x1 + 1} ${y - 4} Q100 ${y + w * 1.2} ${x0 - 1} ${y - 4}Z`, dark) + P(`M${x0 + 1} ${y - 3} Q100 ${y + 2.6} ${x1 - 1} ${y - 3} L${x1 - 5} ${y + 3} Q100 ${y + 7} ${x0 + 5} ${y + 3}Z`, '#fff8e6') + Q(`M${100 - w * .45} ${y - .6} v5.4 M100 ${y + .4} v5.6 M${100 + w * .45} ${y - .6} v5.4`, '#8a7a68', 1, 'opacity=".6"');
    case 'laugh': return P(`M${x0 - 1} ${y - 5} Q100 ${y - 1} ${x1 + 1} ${y - 5} Q${x1 - 1} ${y + w * .95} 100 ${y + w * .98} Q${x0 + 1} ${y + w * .95} ${x0 - 1} ${y - 5}Z`, dark) + P(`M${x0 + 2} ${y - 3.6} Q100 ${y + .4} ${x1 - 2} ${y - 3.6} L${x1 - 4} ${y} Q100 ${y + 3.6} ${x0 + 4} ${y}Z`, '#fff8e6') + P(`M${100 - w * .6} ${y + w * .7} Q100 ${y + w * .38} ${100 + w * .6} ${y + w * .7} Q100 ${y + w * 1.02} ${100 - w * .6} ${y + w * .7}Z`, tongue);
    case 'grin': return P(`M${x0 - 4} ${y - 7} Q100 ${y + 2} ${x1 + 4} ${y - 7} Q100 ${y + w * 1.3} ${x0 - 4} ${y - 7}Z`, '#fff8e6', `stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"`) + Q(`M${x0 + 2} ${y} Q100 ${y + 7} ${x1 - 2} ${y}`, '#8a7a68', 1.3) + Q(`M${100 - w * .6} ${y - 3} v8 M${100 - w * .2} ${y - 1.4} v11 M${100 + w * .2} ${y - 1.4} v11 M${100 + w * .6} ${y - 3} v8`, '#8a7a68', 1.1);
    case 'purse': return Q(`M${100 - w * .3} ${y} q${w * .35} -2.6 ${w * .7} .6`, INK, 3);
    case 'small': return O(100, y + 1, 4.2, 5, dark);
    case 'o': return O(100, y + 3, w * .5, w * .68, dark, `stroke="${INK}" stroke-width="1.4"`) + O(100, y + 3 + w * .36, w * .3, w * .2, tongue);
    case 'wobble': return Q(`M${x0} ${y + 1} q${w * .25} -5 ${w * .5} 0 t${w * .5} 0 t${w * .5} 0 t${w * .5} 0`, INK, 2.8);
    case 'queasy': return Q(`M${x0} ${y + 1} q${w * .25} -6 ${w * .5} 0 t${w * .5} 0 t${w * .5} 0 t${w * .5} 0`, '#38541a', 3.2);
    case 'frown': return Q(`M${x0 + 1} ${y + 5} Q100 ${y - 6} ${x1 - 1} ${y + 5}`, INK, 3);
    case 'teeth': return `<rect x="${x0}" y="${y - 6}" width="${w * 2}" height="13" rx="5" fill="#fff8e6" stroke="${INK}" stroke-width="2.4"/>` + Q(`M${x0 + 2} ${y + .4} h${w * 2 - 4} M${100 - w * .5} ${y - 5} v11 M100 ${y - 5} v11 M${100 + w * .5} ${y - 5} v11`, '#5a4a3e', 1.3);
    case 'tongue': return Q(`M${x0} ${y} Q100 ${y + 3} ${x1} ${y}`, INK, 3) + P(`M99 ${y + 1.4} q0 13 7 13 q7 0 7 -14Z`, tongue, `stroke="${INK}" stroke-width="1.6"`) + Q(`M106 ${y + 3} v6`, '#a63c48', 1.4);
  }
  return '';
}
const blush = (x, y, r, m) => { const a = m.blush ?? 1; return a > 0 ? `<g opacity="${Math.min(1, a * .75)}">${O(100 - x, y, r, r * .72, p('blush'))}${O(100 + x, y, r, r * .72, p('blush'))}</g>` : ''; };
const drop = (x, y, s = 1, cls = 'sw') => `<path class="${cls}" d="M${x} ${y} q${6 * s} ${9.6 * s} 0 ${14 * s} q${-6 * s} ${-4.4 * s} 0 ${-14 * s}z" fill="#a9dcff" stroke="#3a7aa8" stroke-width="1.2"/>`;
const sweat = (m, x = 46, y = 66) => (m.sweat ? drop(100 + x, y, 1.05) + (m.sweat > 1 ? drop(100 - x - 3, y + 12, .85, 'sw b') + drop(100 + x - 14, y - 22, .7, 'sw c') : '') : '');
const dizzy = (m, y = 36) => (m.stars ? `<g class="dz">${[[-46, 6, 1], [0, -12, 1.15], [46, 4, .95]].map(([dx, dy, k]) => `<path transform="translate(${100 + dx} ${y + dy}) scale(${k})" d="M0 -9 L2.6 -2.8 L9 -2.6 L4 1.8 L5.8 8.4 L0 4.8 L-5.8 8.4 L-4 1.8 L-9 -2.6 L-2.6 -2.8Z" fill="#ffd95e" stroke="#7a5212" stroke-width="1.2"/>`).join('')}</g>` : '');
const skin = (id, m) => `url(#s-${id}${m.tint ? '-' + m.tint : ''})`;
const lidOf = (id, m) => { const b = SKIN[id]; return mix(m.tint === 'sick' ? mix(b, '#8fc65a', .5) : m.tint === 'ko' ? mix(b, '#a8a09c', .55) : b, '#7a3018', .22); };
const shoulders = (fill, top = 150) => P(`M10 224 C12 186 40 168 72 ${top + 8} Q100 ${top + 20} 128 ${top + 8} C160 168 188 186 190 224Z`, fill);
const neck = (id, m, w = 17, y = 124) => P(`M${100 - w} ${y} L${100 - w - 1} 162 Q100 180 ${100 + w + 1} 162 L${100 + w} ${y}Z`, skin(id, m)) + shade(`M${100 - w} ${y + 6} Q100 ${y + 34} ${100 + w} ${y + 6} L${100 + w} ${y + 16} Q100 ${y + 40} ${100 - w} ${y + 16}Z`, .3);
const ear = (id, m, x, y, r = 9) => O(100 - x, y, r * .8, r * 1.2, skin(id, m)) + O(100 + x, y, r * .8, r * 1.2, skin(id, m)) + Q(`M${100 - x - 1} ${y - 5} q-4 5 0 10 M${100 + x + 1} ${y - 5} q4 5 0 10`, '#7a3018', 1.6, 'opacity=".45"');

// ---------- the regulars ----------
const DRAW = {
  // Barnaby the Barkeep: round, rosy, magnificent mustache, a towel over the shoulder
  barnaby(m) {
    const id = 'barnaby', sk = skin(id, m), lid = lidOf(id, m);
    return shoulders(p('linen')) + shade('M190 224 C188 186 160 168 128 158 C142 178 142 204 130 224Z', .2) +
      P('M62 224 L74 170 Q100 190 126 170 L138 224Z', p('apron')) + P('M70 160 Q66 168 74 172 L64 224 L56 224 L62 164Z', p('apron')) + P('M130 160 Q134 168 126 172 L136 224 L144 224 L138 164Z', p('apron')) + rim('M75 174 Q100 193 125 174', 1.6, .4) +
      P('M136 160 C152 164 166 172 172 184 L166 224 L138 224 C146 200 146 180 136 160Z', '#f3ead6') + Q('M160 182 L154 222 M151 172 L146 212', '#c0604a', 2.4, 'opacity=".75"') +
      neck(id, m, 22, 122) + ear(id, m, 48, 96, 10) +
      P('M52 92 C48 60 60 38 100 37 C140 38 152 60 148 92 C150 118 136 146 100 147 C64 146 50 118 52 92Z', sk) +
      shade('M148 88 C152 120 134 146 104 147 C130 138 142 116 140 84Z', .2) + Q('M80 146 Q100 154 120 146', '#7a3018', 2, 'opacity=".35"') +
      light('M70 50 Q92 38 116 46 Q96 46 78 60Z', .55) +
      P('M53 96 C43 84 45 62 56 60 C62 70 58 84 58 98Z', p('brownhair')) + P('M147 96 C157 84 155 62 144 60 C138 70 142 84 142 98Z', p('brownhair')) +
      blush(31, 108, 15, m) + browsOf(20, 76, 22, 7, m, '#55331a', 0) + eyesOf(20, 92, 8.6, 9.6, m, { lid, iris: '#6b4a22' }) +
      mouthOf(127, 13, m, 'smile') +
      O(100, 106, 11, 9.4, m.tint === 'sick' ? '#a6bf62' : '#e58a62') + O(96, 103, 4, 2.8, '#ffe6cc', 'opacity=".7"') + Q('M91 111 q3 3 6 1 M109 111 q-3 3 -6 1', '#7a3018', 1.6, 'opacity=".5"') +
      `<g class="mu">` + P('M100 112 C92 106 78 107 70 115 C63 122 54 120 51 113 C52 128 68 133 80 127 C90 122 96 122 100 120 C104 122 110 122 120 127 C132 133 148 128 149 113 C146 120 137 122 130 115 C122 107 108 106 100 112Z', p('brownhair'), 'stroke="#2f1a0a" stroke-width="1.4"') + Q('M72 118 Q84 111 97 115 M128 118 Q116 111 103 115 M64 122 Q74 124 82 120 M136 122 Q126 124 118 120', '#b9824c', 1.5, 'opacity=".7"') + `</g>` +
      rim('M53 110 C56 132 72 145 92 147', 2.4, .55) + sweat(m, 44, 58) + dizzy(m, 30);
  },
  // Brother Aldous: a deep hood, a silver beard, eyes at rest
  aldous(m) {
    const id = 'aldous', sk = skin(id, m), lid = lidOf(id, m);
    return P('M100 12 C146 12 164 54 162 104 C162 140 150 164 100 166 C50 164 38 140 38 104 C36 54 54 12 100 12Z', p('hood')) + shade('M100 26 C138 28 152 62 150 108 C150 140 132 158 100 160 C68 158 50 140 50 108 C48 62 62 28 100 26Z', .62) +
      shoulders(p('robe'), 152) + shade('M190 224 C188 186 160 168 128 160 C142 180 142 206 128 224Z', .24) + neck(id, m, 16, 122) +
      P('M60 92 C60 58 76 46 100 46 C124 46 140 58 140 92 C140 122 122 142 100 142 C78 142 60 122 60 92Z', sk) + shade('M60 84 C62 56 78 46 100 46 C122 46 138 56 140 84 C128 62 72 62 60 84Z', .32) + shade('M140 88 C140 120 122 142 102 142 C126 132 132 112 130 84Z', .2) +
      blush(26, 106, 12, m) +
      P('M62 98 C62 108 68 112 76 111 C86 104 94 105 100 109 C106 105 114 104 124 111 C132 112 138 108 138 98 C144 128 132 172 100 184 C68 172 56 128 62 98Z', m.tint === 'ko' ? '#a29b92' : p('beard')) +
      Q('M76 122 Q78 146 92 166 M88 124 Q90 146 98 172 M124 122 Q122 146 108 166 M112 124 Q110 146 102 172 M68 112 Q68 132 78 150 M132 112 Q132 132 122 150', '#8b8478', 1.7, 'opacity=".65"') + light('M70 116 Q72 142 88 160 Q78 138 78 118Z', .4) +
      browsOf(17, 78, 19, 6.4, m, '#cfc8bc', -1) + eyesOf(17.5, 92, 7.6, 8.4, m, { lid, iris: '#5a6b3a', calm: true }) +
      P('M94 86 Q92 102 90 106 Q100 114 110 106 Q108 102 106 86Z', sk) + shade('M104 88 Q108 102 110 106 Q104 111 99 110 Q104 102 104 88Z', .25) + Q('M90 106 Q94 111 98 109', '#7a3018', 1.6, 'opacity=".5"') +
      mouthOf(120, 9.5, m, 'flat') + (m.mouth === 'rest' || m.mouth === 'purse' ? P('M100 111 C92 110 84 113 80 119 C88 118 94 118 100 116 C106 118 112 118 120 119 C116 113 108 110 100 111Z', '#e6e1d6') : '') +
      P('M100 12 C146 12 164 54 162 104 C160 128 156 142 148 152 C152 120 150 44 100 34 C50 44 48 120 52 152 C44 142 40 128 38 104 C36 54 54 12 100 12Z', p('hood')) + Q('M52 150 C48 116 52 46 100 35 C148 46 152 116 148 150', '#2b1a0b', 2.6, 'opacity=".7"') + rim('M41 118 C36 62 58 20 98 15', 2.6, .5) + Q('M70 26 Q56 44 52 70 M130 26 Q144 44 148 70', '#2b1a0b', 2, 'opacity=".35"') +
      Q('M64 190 Q100 214 136 190', '#d9b87a', 5) + Q('M64 190 Q100 214 136 190', '#8a6a34', 1.4, 'stroke-dasharray="3 5"') + O(100, 203, 6.4, 6.4, '#7a4a20', 'stroke="#2f1a0a" stroke-width="1.4"') + O(98, 201, 2, 1.6, '#ffdca0', 'opacity=".6"') +
      sweat(m, 34, 62) + dizzy(m, 26);
  },
  // Mad Magnus: an iron helm, a bonfire of a beard, one good scar
  magnus(m) {
    const id = 'magnus', sk = skin(id, m), lid = lidOf(id, m);
    return P('M40 96 L22 86 L34 78 L16 64 L38 62 L30 44 L56 54 L144 54 L170 44 L162 62 L184 64 L166 78 L178 86 L160 96 L168 116 L152 118 L150 134 L50 134 L48 118 L32 116Z', p('redhair')) +
      shoulders(p('fur'), 150) + Q('M20 206 l8 -9 M34 190 l8 -9 M52 178 l7 -8 M180 206 l-8 -9 M166 190 l-8 -9 M148 178 l-7 -8 M30 220 l9 -8 M170 220 l-9 -8 M46 204 l8 -8 M154 204 l-8 -8', '#d9b888', 3, 'opacity=".55"') + shade('M190 224 C188 186 160 168 128 158 C144 178 146 204 138 224Z', .22) + neck(id, m, 23, 120) + ear(id, m, 47, 98, 9) +
      P('M54 90 C52 58 66 46 100 46 C134 46 148 58 146 90 C147 120 130 142 100 143 C70 142 53 120 54 90Z', sk) + shade('M146 84 C150 118 130 142 104 143 C132 132 138 110 136 82Z', .22) + shade('M54 80 Q100 62 146 80 L146 68 Q100 50 54 68Z', .3) +
      blush(28, 107, 13, m) +
      P('M54 96 C58 108 68 114 78 113 C88 104 95 106 100 110 C105 106 112 104 122 113 C132 114 142 108 146 96 C156 120 150 138 154 148 L142 146 L144 164 L130 158 L126 182 L112 170 L100 196 L88 170 L74 182 L70 158 L56 164 L58 146 L46 148 C50 138 44 120 54 96Z', p('redhair'), 'stroke="#6e1f06" stroke-width="1.4" stroke-linejoin="round"') +
      Q('M66 124 L64 146 M78 126 L78 160 M90 132 L94 170 M110 132 L106 170 M122 126 L122 160 M134 124 L136 146', '#ffb066', 2.2, 'opacity=".65"') +
      browsOf(20, 82, 23, 9, m, '#a3380c', 2.5) + eyesOf(20, 95, 8.2, 8.8, m, { lid, iris: '#3f8f7a' }) +
      Q('M66 74 L88 108', '#a8402a', 3.4, 'opacity=".9"') + Q('M66 74 L88 108', '#ffb39a', 1.2) + Q('M68 84 l6 -4 M73 92 l6 -4 M78 100 l6 -4', '#a8402a', 1.8) +
      P('M92 90 Q90 104 87 109 Q100 119 113 109 Q110 104 108 90Z', sk) + shade('M106 92 Q110 104 113 109 Q106 114 101 113 Q106 104 106 92Z', .25) + Q('M87 109 q5 5 9 2 M113 109 q-5 5 -9 2', '#7a3018', 1.8, 'opacity=".55"') + O(97, 104, 3.4, 2.4, '#ffe6cc', 'opacity=".6"') +
      mouthOf(125, 14, m, 'toothy') +
      // the helm
      P('M50 40 C30 36 14 18 18 0 C28 14 42 20 58 24Z', p('horn'), 'stroke="#5f4522" stroke-width="1.4"') + P('M150 40 C170 36 186 18 182 0 C172 14 158 20 142 24Z', p('horn'), 'stroke="#5f4522" stroke-width="1.4"') + Q('M30 16 l6 -3 M40 24 l6 -5 M170 16 l-6 -3 M160 24 l-6 -5', '#8a6a3a', 1.6) +
      P('M48 66 C46 28 70 14 100 14 C130 14 154 28 152 66 Q100 50 48 66Z', p('iron')) + shade('M152 66 C154 28 130 14 104 14 C134 24 140 44 138 62Z', .3) + P('M46 72 Q100 54 154 72 L153 58 Q100 41 47 58Z', p('iron'), 'stroke="#3e404b" stroke-width="1.6"') + P('M94 15 L106 15 L107 88 Q100 94 93 88Z', p('iron'), 'stroke="#3e404b" stroke-width="1.4"') +
      [[58, 62], [76, 56], [124, 56], [142, 62], [100, 28], [100, 52]].map(([x, y]) => O(x, y, 2.8, 2.8, '#eef1f6', 'stroke="#3e404b" stroke-width="1"')).join('') + light('M62 40 Q72 22 92 20 Q76 28 70 46Z', .6) + Q('M116 30 l10 9 l-4 6', '#4a4c58', 1.8) +
      sweat(m, 45, 78) + dizzy(m, 8);
  },
  // Lady Nightshade: porcelain, violet silk, a blossom you shouldn't smell
  nightshade(m) {
    const id = 'nightshade', sk = skin(id, m), lid = m.tint ? lidOf(id, m) : '#a98ac0';
    return P('M100 20 C150 18 160 66 156 104 C154 140 168 176 170 224 L30 224 C32 176 46 140 44 104 C40 66 50 18 100 20Z', p('night')) + Q('M52 120 Q46 170 48 220 M148 120 Q154 170 152 220 M62 150 Q56 186 60 222 M138 150 Q144 186 140 222', '#7f5aa8', 2, 'opacity=".45"') +
      P('M22 224 C26 190 48 172 78 164 L100 196 L122 164 C152 172 174 190 178 224Z', p('silk')) + P('M78 164 L60 142 L70 188 L100 214Z', p('night'), 'stroke="#8f5ac0" stroke-width="1.6" stroke-linejoin="round"') + P('M122 164 L140 142 L130 188 L100 214Z', p('night'), 'stroke="#8f5ac0" stroke-width="1.6" stroke-linejoin="round"') +
      P('M86 126 L84 160 L100 188 L116 160 L114 126Z', sk) + shade('M86 132 Q100 156 114 132 L114 144 Q100 166 86 144Z', .3) + Q('M82 158 Q100 176 118 158', '#c9a13b', 2) + P('M100 170 l5 7 l-5 8 l-5 -8Z', '#3fd58a', 'stroke="#0f5a34" stroke-width="1.2"') + light('M98.4 174 l2 2 l-1 3 l-2 -2z', .7) +
      P('M62 88 C62 56 78 44 100 44 C122 44 138 56 138 88 C138 112 122 136 100 144 C78 136 62 112 62 88Z', sk) + shade('M138 84 C139 112 122 136 102 144 C122 126 130 108 128 82Z', .18) +
      blush(24, 106, 12, m) + browsOf(18, 77, 19, 4.4, m, '#2a1440', 0) + eyesOf(18, 91, 8.6, 8.8, { ...m, open: m.open ? m.open * (m === MOOD.idle ? .86 : 1) : m.open }, { lid, iris: '#7a3fd0', lash: '#1a0b28', lashes: true }) +
      Q('M99 92 Q97 102 95 106 Q99 110 104 107', '#a86a5a', 1.8, 'opacity=".75"') + light('M99 94 q2 6 1 10 q-2.4 -3 -1 -10z', .5) + O(122, 117, 1.7, 1.7, '#3a1a14') +
      (m.mouth === 'rest' ? mouthOf(121, 11, m, 'lips', m.tint === 'sick' ? '#5a7030' : '#a81f4e') : mouthOf(120, 10.5, m, 'lips', '#a81f4e')) +
      P('M100 40 C74 40 58 62 58 106 C48 88 46 60 62 42 C74 28 94 26 104 32 C126 26 148 42 150 68 C152 84 148 96 142 106 C142 70 128 46 100 40Z', p('night')) + Q('M96 38 Q68 44 60 84 M108 38 Q134 46 141 84 M88 34 Q64 40 55 72', '#8f6ac0', 2, 'opacity=".6"') + rim('M52 78 C52 56 64 40 80 33', 2.2, .4, '#e6c0ff') +
      `<g transform="translate(140 46)">${[0, 72, 144, 216, 288].map(a => `<path transform="rotate(${a})" d="M0 -2 C-9 -9 -6 -20 0 -22 C6 -20 9 -9 0 -2Z" fill="#a052e0" stroke="#4a1a70" stroke-width="1.2"/><path transform="rotate(${a})" d="M0 -5 L0 -16" stroke="#e0b0ff" stroke-width="1.4" opacity=".7"/>`).join('')}<circle r="5" fill="#ffd23a" stroke="#9a6a10" stroke-width="1"/><circle cx="-1.4" cy="-1.4" r="1.6" fill="#fff6c0"/></g>` +
      Q('M60 112 v7', '#c9a13b', 1.6) + P('M60 118 q-5 8 0 13 q5 -5 0 -13z', '#3fd58a', 'stroke="#0f5a34" stroke-width="1"') + sweat(m, 36, 64) + dizzy(m, 24);
  },
  // Mother Hazel: a straw garden hat, round spectacles, something steeping
  hazel(m) {
    const id = 'hazel', sk = skin(id, m), lid = lidOf(id, m);
    const lens = (x) => `<circle cx="${x}" cy="97" r="15" fill="#dff6ff" fill-opacity=".16" stroke="#c9952b" stroke-width="3"/><path d="M${x - 9} 91 A12 12 0 0 1 ${x + 1} 85.4" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".75"/>`;
    return O(56, 88, 17, 24, p('grey')) + O(144, 88, 17, 24, p('grey')) + Q('M46 78 q8 -6 14 2 M44 92 q8 -5 14 2 M154 78 q-8 -6 -14 2 M156 92 q-8 -5 -14 2', '#a8a4a0', 2, 'opacity=".8"') +
      shoulders(p('shawl'), 152) + Q('M24 214 L64 174 M40 222 L78 180 M60 224 L88 188 M176 214 L136 174 M160 222 L122 180 M140 224 L112 188', '#cfe6d6', 1.8, 'opacity=".45"') + shade('M190 224 C188 186 160 168 128 160 C142 180 142 206 130 224Z', .22) + neck(id, m, 15, 124) + P('M74 166 Q100 192 126 166 L132 178 Q100 206 68 178Z', p('shawl'), 'stroke="#203f38" stroke-width="1.4"') + O(100, 190, 7, 7, p('gold'), 'stroke="#7d5310" stroke-width="1.2"') + O(100, 190, 3.4, 3.4, '#d9546a') +
      P('M58 94 C58 62 74 50 100 50 C126 50 142 62 142 94 C143 122 124 143 100 143 C76 143 57 122 58 94Z', sk) + shade('M58 84 C64 62 136 62 142 84 L142 70 C130 52 70 52 58 70Z', .34) + shade('M142 90 C144 120 124 143 103 143 C128 132 134 112 132 86Z', .18) +
      blush(27, 115, 15, m) + browsOf(20, 78, 18, 4.6, m, '#bdb9b4', 0) + eyesOf(20, 97, 7.6, 8.4, m, { lid, iris: '#4a7a8a' }) + lens(80) + lens(120) + Q('M95 95 Q100 91 105 95', '#c9952b', 3) + Q('M65 95 L58 92 M135 95 L142 92', '#c9952b', 2.6) + (m === MOOD.smug || m === MOOD.glee ? `<path class="gl" d="M70 106 L88 86 M112 106 L130 86" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".85"/>` : '') +
      Q('M97 104 Q94 113 97 115 Q100 117 104 114', '#a8583c', 2, 'opacity=".7"') + O(98, 112, 3, 2, '#fff0dc', 'opacity=".6"') + mouthOf(126, 11, m, 'smile') + Q('M62 108 l-3 3 M64 114 l-3 3 M138 108 l3 3 M136 114 l3 3', '#a8583c', 1.5, 'opacity=".5"') +
      // the hat
      P('M20 66 C44 40 72 48 100 46 C128 48 156 40 180 66 C162 78 132 64 100 64 C68 64 38 78 20 66Z', p('straw'), 'stroke="#8a5c1b" stroke-width="1.6"') + P('M58 52 C56 20 76 8 100 8 C124 8 144 20 142 52 Q100 38 58 52Z', p('straw'), 'stroke="#8a5c1b" stroke-width="1.4"') + Q('M66 34 Q100 22 134 34 M72 22 Q100 12 128 22 M36 62 Q68 50 100 54 Q132 50 164 62', '#a87424', 1.4, 'opacity=".6"') + P('M57 53 Q100 38 143 53 L143 43 Q100 28 57 43Z', '#5a7f3a') + shade('M142 52 C144 20 124 8 106 8 C132 18 134 36 130 48Z', .18) +
      `<g transform="translate(132 40) rotate(18)">${[[-8, 0], [0, -4], [8, 0]].map(([x, y], i) => `<path d="M${x} ${y} L${x * .5} 12" stroke="#3f6a2a" stroke-width="2"/>` + [0, 1, 2, 3].map(k => O(x + (k % 2 ? 1.6 : -1.6), y - 4 - k * 4, 2.8, 2.4, i === 1 ? '#b79aff' : '#9a7ae6')).join('')).join('')}</g>` + rim('M24 66 C40 54 60 52 74 51', 2, .7) +
      sweat(m, 42, 74) + dizzy(m, 2);
  },
  // The Chalice Keeper: nobody has seen what's behind the mask
  keeper(m) {
    const eyes = m.eyes === 'x' ? '#8a7a50' : m.tint === 'sick' ? '#9cff6a' : m.tint === 'hurt' ? '#ff7a3a' : '#ffe27a';
    const one = (x, side) => {
      if (m.eyes === 'x') return Q(`M${x - 6} 88 l12 12 M${x + 6} 88 l-12 12`, eyes, 3.4);
      let s = O(x, 94, 19, 15, p('eyeglow'), m.tint ? 'opacity=".55"' : 'class="eg"');
      if (m.eyes === 'arc') return s + Q(`M${x - 8} 97 Q${x} 84 ${x + 8} 97`, eyes, 4.4);
      if (m.eyes === 'wince') return s + (side < 0 ? Q(`M${x - 7} 88 L${x + 6} 94 L${x - 7} 100`, eyes, 4) : Q(`M${x + 7} 88 L${x - 6} 94 L${x + 7} 100`, eyes, 4));
      const o = Math.min(1.25, m.open), t = (m.tilt || -1.2) * 1.5 * side, h = 7 * o;
      s += P(`M${x - 11} ${n1(94 - t)} Q${x} ${n1(94 - h * 1.5)} ${x + 11} ${n1(94 + t)} Q${x} ${n1(94 + h * 1.1)} ${x - 11} ${n1(94 - t)}Z`, eyes) + `<g class="pu">${O(x, 94, n1(3 * (m.pup || 1)), n1(4.4 * (m.pup || 1)), '#3a1a04')}</g>`;
      return `<g class="ey">${s}</g>`;
    };
    const lip = m.mouth === 'laugh' || m.mouth === 'grin' ? Q('M80 124 Q100 140 120 124', '#e6bd55', 3) : m.mouth === 'smirk' ? Q('M86 128 Q104 134 118 122', '#e6bd55', 3) : ['teeth', 'wobble', 'queasy', 'frown'].includes(m.mouth) ? Q('M86 130 Q100 121 114 130', '#e6bd55', 3) : m.mouth === 'o' || m.mouth === 'small' ? O(100, 127, 5, 6, 'none', 'stroke="#e6bd55" stroke-width="2.6"') : Q('M87 126 Q100 131 113 126', '#e6bd55', 2.6);
    return P('M100 6 C150 10 170 70 168 130 C168 170 180 196 186 224 L14 224 C20 196 32 170 32 130 C30 70 50 10 100 6Z', p('cloak')) + rim('M34 140 C28 78 50 18 96 9', 2.4, .35) + Q('M52 224 Q44 180 50 130 M148 224 Q156 180 150 130 M74 224 Q70 196 74 170 M126 224 Q130 196 126 170', '#6a5238', 2, 'opacity=".4"') +
      P('M100 30 C136 32 146 74 144 112 C142 144 124 160 100 162 C76 160 58 144 56 112 C54 74 64 32 100 30Z', '#050302') +
      P('M100 40 C126 42 134 66 134 92 C134 122 118 146 100 150 C82 146 66 122 66 92 C66 66 74 42 100 40Z', p('gold'), 'stroke="#5f3f0a" stroke-width="1.6"') + shade('M134 88 C134 122 118 146 101 150 C120 130 126 108 124 78Z', .32) + light('M76 60 Q84 48 98 46 Q84 56 80 78Z', .65) +
      P('M70 84 Q84 74 97 86 Q98 100 86 105 Q72 104 70 84Z', '#120a04') + P('M130 84 Q116 74 103 86 Q102 100 114 105 Q128 104 130 84Z', '#120a04') + Q('M100 88 L97 112 Q100 116 104 112', '#7d5310', 2) + Q('M72 78 Q84 68 96 79 M128 78 Q116 68 104 79', '#7d5310', 2.4) + Q('M100 44 V62 M90 48 Q100 58 110 48', '#7d5310', 1.8) + Q('M76 116 q4 10 10 16 M124 116 q-4 10 -10 16', '#7d5310', 1.6, 'opacity=".7"') +
      one(84.5, -1) + one(115.5, 1) + lip +
      P('M100 6 C150 10 170 70 168 130 C167 150 164 162 158 170 C160 110 152 40 100 28 C48 40 40 110 42 170 C36 162 33 150 32 130 C30 70 50 10 100 6Z', p('cloak')) + Q('M43 166 C40 108 50 41 100 29 C150 41 160 108 157 166', '#d9a637', 2.6, 'opacity=".85"') +
      `<g>${P('M62 34 L58 6 L76 20 L86 -4 L100 16 L114 -4 L124 20 L142 6 L138 34 Q100 18 62 34Z', p('goldlit'), 'stroke="#7d5310" stroke-width="1.8" stroke-linejoin="round"')}${O(100, 20, 4.4, 5, '#d8344a', 'stroke="#5f0d18" stroke-width="1"')}${O(77, 25, 3, 3.4, '#4ab0ff', 'stroke="#134a78" stroke-width="1"')}${O(123, 25, 3, 3.4, '#4ab0ff', 'stroke="#134a78" stroke-width="1"')}${light('M66 28 L63 13 L74 22 Q70 24 66 28Z', .6)}</g>` +
      P('M78 186 L100 214 L122 186', 'none', 'stroke="#d9a637" stroke-width="3" stroke-linejoin="round"') + P('M93 198 h14 q0 11 -7 12 q-7 -1 -7 -12z M99 210 h2 v6 h-2z M94 217 h12 v2.4 h-12z', p('goldlit')) + dizzy(m, -2);
  },
};

// ---------- hats: won from the regulars and from trophies ----------
// Drawn around a head whose crown sits near (100, 46), like the smiley guest.
export const HATS = {
  none: { name: 'No hat', art: '' },
  cap: { name: 'Barkeep’s Cap', art: P('M50 52 C48 24 74 12 104 14 C140 16 156 36 154 54 Q100 34 50 52Z', p('apron'), 'stroke="#2f1a0a" stroke-width="1.8"') + P('M46 56 Q92 32 128 48 Q92 48 58 64 Q46 64 46 56Z', p('brownhair'), 'stroke="#2f1a0a" stroke-width="1.8"') + Q('M104 15 Q96 28 92 42 M126 22 Q124 34 126 46', '#2f1a0a', 1.8, 'opacity=".5"') + O(104, 14, 4, 3, '#a8743c') },
  hood: { name: 'Monk’s Hood', back: P('M100 6 C158 6 172 56 168 108 C166 142 150 166 100 168 C50 166 34 142 32 108 C28 56 42 6 100 6Z', p('hood')), art: P('M100 6 C158 6 172 56 168 108 C166 130 160 146 150 156 C158 112 156 46 100 34 C44 46 42 112 50 156 C40 146 34 130 32 108 C28 56 42 6 100 6Z', p('hood'), 'stroke="#2b1a0b" stroke-width="1.6"') + rim('M36 108 C32 56 56 14 96 10', 2.4, .5) },
  sunhat: { name: 'Garden Hat', art: P('M10 60 C40 34 72 42 100 40 C128 42 160 34 190 60 C166 74 134 58 100 58 C66 58 34 74 10 60Z', p('straw'), 'stroke="#8a5c1b" stroke-width="1.8"') + P('M56 46 C54 14 76 2 100 2 C124 2 146 14 144 46 Q100 32 56 46Z', p('straw'), 'stroke="#8a5c1b" stroke-width="1.6"') + P('M55 47 Q100 32 145 47 L145 37 Q100 22 55 37Z', '#5a7f3a') + [[128, 34], [136, 28], [142, 37]].map(([x, y]) => O(x, y, 4, 5, '#9a7ae6', 'stroke="#5a3aa0" stroke-width="1"')).join('') },
  helm: { name: 'Horned Helm', art: P('M48 36 C26 32 8 12 12 -8 C24 8 40 14 56 18Z', p('horn'), 'stroke="#5f4522" stroke-width="1.6"') + P('M152 36 C174 32 192 12 188 -8 C176 8 160 14 144 18Z', p('horn'), 'stroke="#5f4522" stroke-width="1.6"') + P('M46 60 C44 20 70 6 100 6 C130 6 156 20 154 60 Q100 42 46 60Z', p('iron')) + shade('M154 60 C156 20 130 6 106 6 C136 18 142 38 140 55Z', .3) + P('M44 66 Q100 46 156 66 L155 51 Q100 32 45 51Z', p('iron'), 'stroke="#3e404b" stroke-width="1.8"') + [[58, 56], [78, 49], [100, 47], [122, 49], [142, 56]].map(([x, y]) => O(x, y, 3, 3, '#eef1f6', 'stroke="#3e404b" stroke-width="1"')).join('') },
  blossom: { name: 'Nightshade Crown', art: Q('M46 58 Q100 24 154 58', '#3f6a2a', 6) + [[54, 52, -24], [76, 39, -10], [100, 34, 0], [124, 39, 10], [146, 52, 24]].map(([x, y, r], i) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${i % 2 ? .72 : .86})">${[0, 72, 144, 216, 288].map(a => `<path transform="rotate(${a})" d="M0 -2 C-9 -9 -6 -20 0 -22 C6 -20 9 -9 0 -2Z" fill="${i % 2 ? '#7f3fc0' : '#b06af0'}" stroke="#4a1a70" stroke-width="1.4"/>`).join('')}<circle r="5.4" fill="#ffd23a" stroke="#9a6a10" stroke-width="1.2"/></g>`).join('') },
  crown: { name: 'Keeper’s Crown', art: P('M52 54 L44 8 L70 28 L84 -8 L100 22 L116 -8 L130 28 L156 8 L148 54 Q100 34 52 54Z', p('goldlit'), 'stroke="#7d5310" stroke-width="2.4" stroke-linejoin="round"') + P('M52 54 Q100 34 148 54 L149 44 Q100 24 51 44Z', p('gold')) + O(100, 32, 5.6, 6.4, '#d8344a', 'stroke="#5f0d18" stroke-width="1.4"') + O(74, 38, 4, 4.6, '#4ab0ff', 'stroke="#134a78" stroke-width="1.2"') + O(126, 38, 4, 4.6, '#4ab0ff', 'stroke="#134a78" stroke-width="1.2"') + [[44, 8], [84, -8], [116, -8], [156, 8]].map(([x, y]) => O(x, y, 4.4, 4.4, '#fff3b8', 'stroke="#7d5310" stroke-width="1.4"')).join('') },
  jester: { name: 'Fool’s Cap', art: P('M50 54 C40 24 24 14 4 30 C2 8 40 -8 74 12 L100 44Z', p('jester1'), 'stroke="#5f100d" stroke-width="1.8" stroke-linejoin="round"') + P('M150 54 C160 24 176 14 196 30 C198 8 160 -8 126 12 L100 44Z', p('jester2'), 'stroke="#0f4a26" stroke-width="1.8" stroke-linejoin="round"') + P('M70 44 C74 14 88 -4 104 -14 C104 2 122 20 130 44Z', p('gold'), 'stroke="#7d5310" stroke-width="1.8" stroke-linejoin="round"') + P('M48 60 Q100 34 152 60 L152 48 Q100 24 48 48Z', p('silk'), 'stroke="#1c0b2e" stroke-width="1.6"') + [[4, 32], [196, 32], [104, -14]].map(([x, y]) => O(x, y, 6.4, 6.4, p('goldlit'), 'stroke="#7d5310" stroke-width="1.6"')).join('') },
  tophat: { name: 'Gentleman’s Hat', art: P('M62 44 C60 24 56 4 56 -8 Q100 -20 144 -8 C144 4 140 24 138 44Z', p('felt'), 'stroke="#0f0d13" stroke-width="1.8"') + P('M61 40 Q100 26 139 40 L140 26 Q100 12 60 26Z', '#a8323a') + P('M34 50 Q100 22 166 50 Q160 64 142 60 Q100 42 58 60 Q40 64 34 50Z', p('felt'), 'stroke="#0f0d13" stroke-width="1.8"') + rim('M64 0 Q66 16 68 26', 3, .4, '#fff') },
  chef: { name: 'Chef’s Hat', art: P('M58 50 C54 36 56 30 56 26 C36 24 34 -4 58 -4 C64 -22 92 -24 100 -10 C108 -24 136 -22 142 -4 C166 -4 164 24 144 26 C144 30 146 36 142 50 Q100 34 58 50Z', '#fffdf6', 'stroke="#a89c84" stroke-width="1.8"') + Q('M78 30 V8 M100 26 V2 M122 30 V8', '#cfc4ac', 2.4) + P('M58 50 Q100 34 142 50 L142 40 Q100 24 58 40Z', '#ebe3d0') },
  halo: { name: 'Halo', art: `<ellipse cx="100" cy="10" rx="40" ry="11" fill="none" stroke="#ffcf4a" stroke-width="8"/><ellipse cx="100" cy="9" rx="40" ry="11" fill="none" stroke="#fff6c8" stroke-width="3"/>` },
};

// A person at the table: the smiley from the health board, dressed for the evening
function guest(m, o = {}) {
  const hat = HATS[o.hat] || HATS.none, g = Math.min(.75, (o.poison || 0) * .17), T = o.tunic || 'tunic1';
  const yel = m.tint === 'sick' ? '#8fc65a' : m.tint === 'ko' ? '#cfc08a' : g ? mix('#f7d02c', '#7fc24a', g) : null;
  return (hat.back || '') + shoulders(p(T), 152) + shade('M190 224 C188 186 160 168 128 160 C142 180 142 206 130 224Z', .22) + P('M78 160 L100 190 L122 160 Q100 176 78 160Z', '#fff2d8') + Q('M100 188 V224', '#1a0f08', 1.6, 'opacity=".4"') + O(107, 202, 2.4, 2.4, '#ffe6a8') + O(107, 216, 2.4, 2.4, '#ffe6a8') + O(100, 158, 24, 9, '#1a0803', 'opacity=".35"') +
    O(100, 98, 54, 54, yel || 'url(#s-guest)', 'stroke="#9a6f0c" stroke-width="2.4"') + light('M60 74 Q76 50 108 50 Q80 60 68 88Z', .6) + shade('M154 98 A54 54 0 0 1 100 152 A66 66 0 0 0 144 70 A54 54 0 0 1 154 98Z', .2) +
    blush(34, 114, 14, m) + browsOf(21, 74, 20, 6, m, '#5a3a08', 0) + eyesOf(21, 91, 9, 11, m, { lid: '#e0b41e', iris: '#4a2a0c' }) + mouthOf(117, 18, m, 'smile') + hat.art + sweat(m, 50, 70) + dizzy(m, o.hat && o.hat !== 'none' ? 0 : 30);
}

const inner = (id, mood, o) => { const m = MOOD[mood] || MOOD.idle; return `<g class="who m-${mood}">${DRAW[id] ? DRAW[id](m) : guest(m, o)}</g>`; };
const BACKDROP = { barnaby: '#a0662a', aldous: '#4f5d3a', magnus: '#7a1f1a', nightshade: '#4a2866', hazel: '#2d6b66', keeper: '#2b2013', guest: '#5a3a20' };
// Round picture for menus and small labels
export function portrait(id, mood = 'idle', o = {}) {
  const c = BACKDROP[id] || BACKDROP.guest;
  return `<svg viewBox="16 -4 168 168" xmlns="http://www.w3.org/2000/svg"><circle cx="100" cy="80" r="84" fill="${c}"/><circle cx="100" cy="66" r="62" fill="#fff" opacity=".08"/>${inner(id, mood, o)}<circle cx="100" cy="80" r="84" fill="url(#p-dark)"/></svg>`;
}
// The bust at the table: a dim corner of the tavern behind them, head and hat free to break the frame
export function seatArt(id, mood = 'idle', o = {}) {
  return `<svg class="bust" viewBox="0 -28 200 248" xmlns="http://www.w3.org/2000/svg">${inner(id, mood, o)}</svg>`;
}
export const hasPortrait = (id) => !!DRAW[id];

// ---------- the living face on the health board: it reads your health and poison ----------
// hp 5 grin, 4 smile, 3 uneasy, 2 worried, 1 terrified, 0 knocked out. Poison turns it green.
export function trackerFace(hp, poison, mood, max = 5) {
  const g = Math.min(0.75, poison * 0.17);
  const base = mix('#f7d531', '#7fc24a', g), rimC = mix('#a87a0a', '#3e7a24', g), hi = mix('#fff6b0', '#d9f5b0', g), low = mix('#e0a818', '#5a9a34', g);
  const m = mood || (hp <= 0 ? 'ko' : hp === 1 ? 'terrified' : hp === 2 ? 'worried' : poison >= 2 ? 'sick' : hp >= 5 ? 'grin' : hp === 4 ? 'smile' : 'uneasy');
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
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="47" fill="${base}" stroke="${rimC}" stroke-width="3"/><path d="M95 50 A45 45 0 0 1 50 95 A56 56 0 0 0 86 26 A45 45 0 0 1 95 50Z" fill="${low}" opacity=".75"/><ellipse cx="38" cy="22" rx="19" ry="9" fill="${hi}" opacity=".7" transform="rotate(-14 38 22)"/>${extra}${e}${mo}</svg>`;
}

// ---------- quick emotes: little drawn reactions that pop over a player ----------
const face = (fill, rimC, body) => `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><circle cx="32" cy="34" r="26" fill="${fill}" stroke="${rimC}" stroke-width="2.4"/><ellipse cx="24" cy="20" rx="11" ry="6" fill="#fff" opacity=".35"/>${body}</svg>`;
const K = '#3a2408';
export const EMOTES = {
  cheers: { name: 'Cheers', mood: 'happy', svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <g transform="rotate(-16 22 40)"><rect x="9" y="24" width="22" height="30" rx="3" fill="#e9b44a" stroke="${K}" stroke-width="2.2"/><path d="M31 30 h5 a5 5 0 0 1 0 14 h-5" fill="none" stroke="${K}" stroke-width="2.6"/><path d="M8 26 q3 -8 9 -5 q3 -6 9 -2 q6 -3 6 5 z" fill="#fffbea" stroke="${K}" stroke-width="2"/><path d="M14 30 v18 M20 30 v18" stroke="#fff" stroke-opacity=".45" stroke-width="2"/></g>
    <g transform="rotate(16 42 40)"><rect x="33" y="24" width="22" height="30" rx="3" fill="#e9b44a" stroke="${K}" stroke-width="2.2"/><path d="M33 30 h-5 a5 5 0 0 0 0 14 h5" fill="none" stroke="${K}" stroke-width="2.6"/><path d="M32 26 q3 -8 9 -5 q3 -6 9 -2 q6 -3 6 5 z" fill="#fffbea" stroke="${K}" stroke-width="2"/><path d="M39 30 v18 M45 30 v18" stroke="#fff" stroke-opacity=".45" stroke-width="2"/></g>
    <g fill="#fffbea" stroke="${K}" stroke-width="1.4"><circle cx="32" cy="10" r="3"/><circle cx="24" cy="7" r="2"/><circle cx="40" cy="7" r="2"/></g></svg>` },
  laugh: { name: 'Ha!', mood: 'happy', svg: face('#f7d531', '#c99a12', `<path d="M15 29 q6 -7 12 0 M37 29 q6 -7 12 0" stroke="${K}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M14 38 q18 24 36 0 z" fill="#6a1a10" stroke="${K}" stroke-width="1.6"/><path d="M22 47 q10 6 20 0 q-10 -4 -20 0z" fill="#e0707a"/><path d="M11 31 q-4 6 -1 10 q4 -2 1 -10z M53 31 q4 6 1 10 q-4 -2 -1 -10z" fill="#9fd8ff" stroke="#3a6a8a" stroke-width="1"/>`) },
  gasp: { name: 'Gasp', mood: 'shock', svg: face('#f7d531', '#c99a12', `<path d="M15 19 l10 -3 M49 19 l-10 -3" stroke="${K}" stroke-width="2.8" stroke-linecap="round"/><circle cx="22" cy="29" r="5.4" fill="#fff" stroke="${K}" stroke-width="2"/><circle cx="42" cy="29" r="5.4" fill="#fff" stroke="${K}" stroke-width="2"/><circle cx="22" cy="29" r="2.4" fill="${K}"/><circle cx="42" cy="29" r="2.4" fill="${K}"/><ellipse cx="32" cy="46" rx="6" ry="8" fill="#6a1a10" stroke="${K}" stroke-width="1.6"/>`) },
  cry: { name: 'Sob', mood: 'sad', svg: face('#f7d531', '#c99a12', `<path d="M15 23 l10 4 M49 23 l-10 4" stroke="${K}" stroke-width="2.8" stroke-linecap="round"/><path d="M16 31 q6 4 12 0 M36 31 q6 4 12 0" stroke="${K}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M20 49 q12 -10 24 0" stroke="${K}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M19 33 q-2 12 -1 24 q5 0 5 -6 q0 -8 -4 -18z M45 33 q2 12 1 24 q-5 0 -5 -6 q0 -8 4 -18z" fill="#7fc8ff" stroke="#3a6a8a" stroke-width="1"/>`) },
  angry: { name: 'Grr', mood: 'hurt', svg: face('#ef6a3a', '#9a2a10', `<path d="M14 21 l12 6 M50 21 l-12 6" stroke="${K}" stroke-width="3.4" stroke-linecap="round"/><ellipse cx="22" cy="31" rx="3" ry="3.6" fill="${K}"/><ellipse cx="42" cy="31" rx="3" ry="3.6" fill="${K}"/><rect x="20" y="41" width="24" height="9" rx="3" fill="#fff" stroke="${K}" stroke-width="2"/><path d="M26 41v9M32 41v9M38 41v9M20 45.5h24" stroke="${K}" stroke-width="1.4"/><g fill="#eee" stroke="#888" stroke-width="1"><circle cx="8" cy="10" r="4"/><circle cx="13" cy="5" r="3"/><circle cx="56" cy="10" r="4"/><circle cx="51" cy="5" r="3"/></g>`) },
  love: { name: 'Love', mood: 'happy', svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><path d="M32 56 C32 56 7 41 7 24 C7 15 13 9 21 9 C26 9 30 12 32 16 C34 12 38 9 43 9 C51 9 57 15 57 24 C57 41 32 56 32 56Z" fill="#ff4d6a" stroke="${K}" stroke-width="2.4"/><path d="M15 20 C17 16 21 14 25 15" stroke="#fff" stroke-opacity=".6" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M50 6 l1.5 3.5 3.5 1.5 -3.5 1.5 -1.5 3.5 -1.5 -3.5 -3.5 -1.5 3.5 -1.5z" fill="#ffe27a" stroke="${K}" stroke-width="1"/></svg>` },
  skull: { name: 'Doomed', mood: 'smug', svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><path d="M32 6 C18 6 9 15 9 28 C9 36 13 41 17 44 V51 C17 54 19 56 22 56 H42 C45 56 47 54 47 51 V44 C51 41 55 36 55 28 C55 15 46 6 32 6Z" fill="#efe6d2" stroke="${K}" stroke-width="2.4"/><ellipse cx="23" cy="29" rx="6" ry="6.6" fill="${K}"/><ellipse cx="41" cy="29" rx="6" ry="6.6" fill="${K}"/><circle cx="24.5" cy="27.5" r="1.6" fill="#9cff6a"/><circle cx="42.5" cy="27.5" r="1.6" fill="#9cff6a"/><path d="M32 36 l-3 6 h6z" fill="${K}"/><path d="M26 47 v8 M32 47 v8 M38 47 v8" stroke="${K}" stroke-width="2"/><path d="M16 20 C18 14 23 11 28 10" stroke="#fff" stroke-opacity=".6" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>` },
};
