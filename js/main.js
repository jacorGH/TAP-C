import { newGame, act as applyAction, makeView, RULES, CUP_NAMES, CARD_TYPES, chooserOf } from './engine.js';
import { aiNextAction } from './ai.js';
import { Net, cleanCode } from './net.js';
import { Settings, sfx, buzz, unlockAudio, setVolume, setMuted, initWakeLock, initTouchGuards, initServiceWorker, isIOS, isStandalone } from './system.js';
import { confetti, shake, flash, FX } from './fx.js';

const VERSION = 'v1.1.0';
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const cardImg = (t) => `img/cards/${t}.webp`;
const cupImg = (n) => `img/cups/${n}.webp`;
const CARD_INFO = {
  acid: ['Acid', 'Deals 2 damage.'],
  poison: ['Poison', '+1 poison. At the start of each of your turns you take 1 damage per poison.'],
  antidote: ['Antidote', 'Removes all your poison, even a Poison in the same cup.'],
  heal: ['Heal', 'Restores 2 health (up to 5).'],
  purify: ['Purify', 'Cancels every other card in this cup.'],
  placebo: ['Placebo', 'Does nothing. Perfect for bluffing.'],
};
const CLIP_X = [0.128, 0.268, 0.418, 0.579, 0.720, 0.884]; // 0..5 on the health tracker art
const AI_NAME = 'Computer';
const SAVE_KEY = 'tapc.save.v1';
const STATS_KEY = 'tapc.stats.v1';
const PHRASES = ['Cheers!', 'Drink up!', 'Hmm… suspicious', 'Nice bluff!', 'Ouch!', 'Good game'];
const QUIPS = {
  youHurt: ['Drink up!', 'How does that taste?', 'Bottoms up!', 'Should have dumped that one.'],
  chaliceYou: ['They always poison the Chalice…'],
  meHurt: ['Ouch!', 'Well played.', 'Hmm… I deserved that.', 'Bitter.'],
  meGood: ['Ahh, refreshing.', 'Just what I needed.'],
  cheers: ['Cheers!', 'Cheers to you too.'],
  win: ['Good game!', 'Better luck next round.'],
  lose: ['Well played.', 'I demand a rematch.'],
};
const tw = (ms) => wait(ms * (Settings.get('fast') ? 0.55 : 1)); // reveal pacing

// ------------------------------------------------------------------ screens
let current = 'menu', backTo = 'menu';
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('show', s.id === id));
  current = id;
  if (id === 'menu') refreshMenu();
  if (id === 'game') render(true);
}
function toast(msg, ms = 2200) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms);
}
function sheet(html, opts = {}) {
  $('sheetBody').innerHTML = html;
  $('sheet').classList.add('show');
  $('sheet').dataset.kind = opts.kind || '';
  $('sheet').onclick = (e) => { if (e.target.id === 'sheet' && opts.dismiss !== false) closeSheet(); };
  return $('sheetBody');
}
function closeSheet() { $('sheet').classList.remove('show'); $('sheet').dataset.kind = ''; }

// ------------------------------------------------------------------ game controller
const G = {
  mode: null,          // 'ai' | 'host' | 'guest'
  state: null,         // full state (ai / host only)
  view: null,          // what this device shows
  queue: [], busy: false, lastSeq: 0, gid: null,
  sel: null,           // selected hand card id
  net: null, peerName: '', want: [false, false], aiTimer: null, nextTimer: null, epoch: 0,
  log: [], lastHp: 5, counted: null, lastChat: 0,
};
const me = () => (G.view ? G.view.seat : 0);
const oppName = () => (G.view ? G.view.opp.name : 'Opponent');

function startSolo(saved) {
  leaveNet();
  G.mode = 'ai';
  G.state = saved || newGame([Settings.get('name') || 'You', AI_NAME]);
  if (!G.state.gid) G.state.gid = Math.random().toString(36).slice(2);
  resetBoard();
  show('game');
  pushState();
}

function pushState() {
  const s = G.state;
  if (G.mode === 'ai') { try { s.phase === 'over' ? localStorage.removeItem(SAVE_KEY) : localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (_) {} }
  if (G.mode === 'host' && G.net) G.net.send({ type: 'view', v: { ...makeView(s, 1), gid: s.gid } });
  enqueue({ ...makeView(s, 0), gid: s.gid });
}

function enqueue(v) { G.queue.push(v); pump(); }

async function pump() {
  if (G.busy) return;
  G.busy = true;
  const ep = G.epoch;
  try {
    while (G.queue.length) {
      const v = G.queue.shift();
      if (v.gid !== G.gid) {
        G.gid = v.gid; G.lastSeq = v.seq > 1 ? v.seq : 0; // resumed or rejoined mid-game: don't replay old events
        G.want = [false, false]; G.log = []; G.lastHp = 5; $('btnLog').classList.remove('dot');
        if ($('sheet').dataset.kind === 'over') closeSheet();
        resetBoard(); G.view = v; render(true);
      }
      const evs = v.events.filter(e => e.seq > G.lastSeq);
      for (const e of evs) {
        try { await playEvent(e, v); } catch (err) { console.warn('animation', err); }
        if (ep !== G.epoch) return;   // game was left mid-animation
        G.lastSeq = e.seq;
      }
      G.view = v;
      if (G.sel && !v.me.handCards.some(c => c.id === G.sel)) G.sel = null;
      render();
    }
  } finally { G.busy = false; }
  if (ep === G.epoch) settled();
}

// After animations finish: host/solo moves the game along, AI takes its turn.
function settled() {
  if (!G.state || G.mode === 'guest') return;
  const s = G.state;
  if (s.phase === 'reveal') {
    clearTimeout(G.nextTimer);
    G.nextTimer = setTimeout(() => { if (G.state === s && s.phase === 'reveal' && !G.busy) { applyAction(s, s.setter, { type: 'next' }); pushState(); } }, 250);
    return;
  }
  if (G.mode === 'ai') scheduleAI();
}

function scheduleAI() {
  clearTimeout(G.aiTimer);
  const s = G.state;
  if (!s || s.phase === 'over' || current !== 'game' || $('sheet').classList.contains('show')) return;
  const aiSeat = 1;
  const aiTurn = (s.phase === 'setting' && s.setter === aiSeat) || (s.phase === 'choosing' && chooserOf(s) === aiSeat);
  if (!aiTurn) return;
  const lvl = Settings.get('level');
  const peekA = aiNextAction(s, aiSeat, lvl);
  const delay = !peekA ? 400 : peekA.type === 'place' ? 520 : peekA.type === 'mark' ? 750 : peekA.type === 'pickFate' ? 900 : 450;
  G.aiTimer = setTimeout(() => {
    if (G.state !== s || G.busy) return;
    const a = aiNextAction(s, aiSeat, lvl);
    if (!a) return;
    if (!applyAction(s, aiSeat, a)) {
      if (a.type === 'place') sfx.place();
      if (a.type === 'mark') { sfx.slide(); buzz(10); }
      pushState();
    }
  }, delay);
}

// The local player does something.
function doAction(a) {
  if (G.busy) return false;
  if (G.mode === 'guest') {
    if (!predict(G.view, a)) return false;
    render();
    G.net.send({ type: 'act', a });
    return true;
  }
  const err = applyAction(G.state, me(), a);
  if (err) { toast(err); sfx.error(); return false; }
  pushState();
  return true;
}

// Guest shows its own moves right away; the host's next view confirms them.
function predict(v, a) {
  const seat = v.seat;
  if (a.type === 'place') {
    const i = v.me.handCards.findIndex(c => c.id === a.card);
    if (i < 0 || v.cups[a.cup].slots[seat]) return false;
    const c = v.me.handCards.splice(i, 1)[0];
    v.cups[a.cup].slots[seat] = { id: c.id, t: c.t, mine: true };
    v.placedThisTurn.push(c.id); v.me.hand--;
  } else if (a.type === 'unplace') {
    const c = v.cups[a.cup].slots[seat];
    if (!c) return false;
    v.cups[a.cup].slots[seat] = null; v.me.handCards.push({ id: c.id, t: c.t }); v.me.hand++;
    v.placedThisTurn = v.placedThisTurn.filter(x => x !== c.id);
  } else if (a.type === 'mark') {
    for (const k of ['serve', 'drink', 'dump']) if (v.choices[k] === a.cup) v.choices[k] = null;
    if (a.what) v.choices[a.what] = a.cup;
  }
  if (v.phase === 'setting') v.canFinish = v.cups.every(c => c.slots[seat]) || !v.me.handCards.length;
  return true;
}

// ------------------------------------------------------------------ layout
const probe = document.createElement('div');
probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
document.body.appendChild(probe);

let L = null;
function layout() {
  const cs = getComputedStyle(probe);
  const W = innerWidth, H = innerHeight;
  const sat = parseFloat(cs.paddingTop) || 0, sab = parseFloat(cs.paddingBottom) || 0, sal = parseFloat(cs.paddingLeft) || 0, sar = parseFloat(cs.paddingRight) || 0;
  const left = sal + 8, right = W - sar - 8, top = sat + 6, bottom = H - Math.max(sab, 6) - 4;
  const land = W > H * 1.15;
  const o = { W, H, land, left, right, top, bottom };
  const statusH = 50;
  if (!land) {
    const aw = right - left;
    let gap = Math.max(5, aw * 0.022);
    let cw = (aw - gap * 4) / 5;
    let hcW = Math.min(aw * 0.38, 180);
    let hw = Math.min(aw / 4.6, cw * 1.25);
    const lab = 20;
    const V = () => 2 * (hcW * 220 / 328 + lab) + 1.4 * (cw * 0.84 * 1.49) + cw * 1.49 + hw * 1.49;
    const F = 10 + statusH + 12 + 10 + 14;
    const avail = bottom - top;
    if (V() + F > avail) { const f = (avail - F) / V(); cw *= f; hcW *= f; hw *= f; gap *= f; }
    const spare = Math.max(0, avail - V() - F);
    Object.assign(o, { gap, cw, ch: cw * 1.49, sw: cw * 0.84, hcW, hcH: hcW * 220 / 328, hw, hh: hw * 1.49, lab });
    o.sh = o.sw * 1.49;
    o.oppBarY = top + Math.min(spare * 0.05, 10);
    o.tableY = o.oppBarY + lab + o.hcH + 10 + spare * 0.3;
    o.cupY = o.tableY + o.sh * 0.7;
    o.statusY = o.cupY + o.ch + o.sh * 0.7 + 8 + spare * 0.28;
    o.handCY = bottom - o.hh / 2 - 6;
    o.myBarY = o.handCY - o.hh / 2 - 16 - o.hcH - lab;
    o.tableCX = (left + right) / 2;
    o.handL = left; o.handR = right;
    o.oppBarX = left; o.myBarX = left;
  } else {
    const lab = 18;
    let hcH = Math.min((bottom - top) / 2 / 1.85 - 10, 110);
    let hcW = hcH * 328 / 220;
    const colW = hcW + 12;
    const mx = left + colW, aw = right - mx;
    let gap = Math.max(5, aw * 0.02);
    let cw = Math.min((aw - gap * 4) / 5, 140);
    let hw = cw;
    const V = () => cw * 1.49 + 1.4 * cw * 0.84 * 1.49 + hw * 1.49;
    const F = statusH + 8 + 14;
    const avail = bottom - top;
    if (V() + F > avail) { const f = (avail - F) / V(); cw *= f; hw *= f; gap *= f; }
    Object.assign(o, { gap, cw, ch: cw * 1.49, sw: cw * 0.84, hcW, hcH, hw, hh: hw * 1.49, lab });
    o.sh = o.sw * 1.49;
    o.tableCX = mx + aw / 2;
    o.tableY = top;
    o.cupY = o.tableY + o.sh * 0.7;
    o.statusY = o.cupY + o.ch + o.sh * 0.7 + 4;
    o.handCY = bottom - o.hh / 2 - 4;
    o.handL = mx; o.handR = right - 52;
    o.oppBarX = left; o.oppBarY = top;
    o.myBarX = left; o.myBarY = bottom - (lab + hcH + 8 + hcH * 0.75);
  }
  o.statusH = statusH;
  // piles sit beside (portrait) or under (landscape) each tracker
  o.ph = land ? o.hcH * 0.75 : o.hcH * 0.82;
  o.pw = o.ph * 0.673;
  return o;
}

function cupCX(i) { return L.tableCX + (i - 2) * (L.cw + L.gap); }
function cupRect(i) { return { x: cupCX(i) - L.cw / 2, y: L.cupY, w: L.cw, h: L.ch }; }
function slotCenter(i, rel) { // rel: 'me' | 'opp'
  return rel === 'opp' ? { x: cupCX(i), y: L.tableY + L.sh / 2 } : { x: cupCX(i), y: L.cupY + L.ch - L.sh * 0.3 + L.sh / 2 };
}
function barGeom(rel) {
  const y0 = rel === 'opp' ? L.oppBarY : L.myBarY;
  const x0 = rel === 'opp' ? L.oppBarX : L.myBarX;
  const tr = { x: x0, y: y0 + L.lab, w: L.hcW, h: L.hcH };
  let deck, disc;
  if (!L.land) {
    const px = x0 + L.hcW + 10;
    deck = { x: px, y: tr.y + (L.hcH - L.ph) / 2, w: L.pw, h: L.ph };
    disc = { x: px + L.pw + 10, y: deck.y, w: L.pw, h: L.ph };
  } else {
    const py = tr.y + L.hcH + 8;
    deck = { x: x0 + 4, y: py, w: L.pw, h: L.ph };
    disc = { x: x0 + 4 + L.pw + 12, y: py, w: L.pw, h: L.ph };
  }
  const label = { x: x0, y: y0, w: L.land ? L.hcW : (L.right - x0 - (rel === 'opp' ? 0 : 100)), h: L.lab };
  return { tr, deck, disc, label };
}
function oppHandAnchor() {
  const b = barGeom('opp');
  const x0 = b.disc.x + L.pw + 14, x1 = L.land ? x0 + L.pw * 2.4 : L.right;
  return { x: (x0 + x1) / 2, y: b.deck.y + L.ph / 2, span: x1 - x0 };
}

// ------------------------------------------------------------------ elements
const board = $('board');
const els = new Map();   // id -> element
let BW = 60, BH = 90;     // base card size (scaled by transform)

function resetBoard() { board.innerHTML = ''; els.clear(); G.sel = null; board.classList.remove('lost'); $('vigPoison').style.opacity = 0; $('vigHeart').classList.remove('on'); }

function mk(id, cls, html = '') {
  let e = els.get(id);
  if (!e) { e = document.createElement('div'); e.className = 'el ' + cls; e.innerHTML = html; e.dataset.id = id; board.appendChild(e); els.set(id, e); e._new = true; }
  return e;
}
function put(e, cx, cy, w, rot = 0, z = 1, extra = '') {
  const s = w / BW;
  e.style.zIndex = z;
  e.style.transform = `translate(${cx - BW / 2}px, ${cy - BH / 2}px) rotate(${rot}deg) scale(${s})${extra}`;
  e._pos = { cx, cy, w, rot };
}
function putRect(e, r, z = 1) { e.style.width = r.w + 'px'; e.style.height = r.h + 'px'; e.style.left = r.x + 'px'; e.style.top = r.y + 'px'; e.style.transform = 'none'; e.style.zIndex = z; e._rect = r; } // left/top so shake/pulse animations can use transform
function arrive(e, from) { // start a new element at `from`, then let it glide
  if (!e._new) return;
  e._new = false;
  if (from) { e.classList.add('instant'); put(e, from.x, from.y, from.w || BW * 0.6, from.rot || 0, e.style.zIndex); e.getBoundingClientRect(); e.classList.remove('instant'); }
}

function cardEl(id, t) {
  const e = mk(id, 'card down', '<div class="flip"><div class="face front"></div><div class="face back"></div></div>');
  e.style.width = BW + 'px'; e.style.height = BH + 'px';
  if (t && e._t !== t) { e._t = t; e.querySelector('.front').style.backgroundImage = `url(${cardImg(t)})`; e.style.setProperty('--peek', `url(${cardImg(t)})`); }
  if (!e._wired) { e._wired = true; wireCard(e); }
  return e;
}

// ------------------------------------------------------------------ render
function render(instant) {
  if (current !== 'game' || !G.view) return;
  const v = G.view, my = v.seat, op = 1 - my;
  const nl = layout();
  const resized = !L || nl.W !== L.W || nl.H !== L.H;
  L = nl;
  BW = L.hw; BH = L.hh;
  const seen = new Set();
  const keep = (e) => { seen.add(e.dataset.id); return e; };
  if (resized || instant) els.forEach(e => e.classList.add('instant'));

  // trackers, labels, piles
  for (const rel of ['opp', 'me']) {
    const p = rel === 'me' ? v.me : v.opp;
    const seat = rel === 'me' ? my : op;
    const b = barGeom(rel);
    const tr = keep(mk('tr-' + rel, 'tracker', '<div class="clip po"></div><div class="clip hp"></div>'));
    putRect(tr, b.tr, 5);
    setTracker(rel, p.hp, p.poison);
    const lab = keep(mk('lab-' + rel, 'who'));
    putRect(lab, b.label, 6);
    const isSetter = v.setter === seat;
    const acting = (v.phase === 'setting' && isSetter) || (v.phase === 'choosing' && !isSetter);
    const role = !acting ? '' : isSetter ? 'spiking the cups' : 'picking the fate';
    lab.classList.toggle('turn', acting);
    lab.innerHTML = `<span class="dot" style="background:var(--${rel === 'me' ? 'me' : 'opp'})"></span><span>${esc(p.name)}</span><span class="role">${role}</span>`;
    const deck = keep(mk('deck-' + rel, 'pile', '<div class="stack"></div><div class="count"></div>'));
    putRect(deck, b.deck, 4);
    deck.querySelector('.stack').style.backgroundImage = 'url(img/back.webp)';
    deck.querySelector('.count').textContent = p.deck;
    deck.classList.toggle('empty', !p.deck);
    const disc = keep(mk('disc-' + rel, 'pile', '<div class="stack"></div><div class="count"></div>'));
    putRect(disc, b.disc, 4);
    const lastT = p.discard[p.discard.length - 1];
    disc.querySelector('.stack').style.backgroundImage = lastT ? `url(${cardImg(lastT)})` : 'url(img/drop.webp)';
    disc.querySelector('.count').textContent = p.discard.length;
    disc.classList.toggle('empty', !p.discard.length);
    if (!disc._wired) { disc._wired = true; disc.addEventListener('click', () => showDiscards(rel)); }
  }

  placeButtons();

  // cups + slots
  const iChoose = v.phase === 'choosing' && v.setter !== my;
  const iSet = v.phase === 'setting' && v.setter === my;
  for (let i = 0; i < RULES.CUPS; i++) {
    const r = cupRect(i);
    const cup = keep(mk('cup' + i, 'cup', `<img src="${cupImg(CUP_NAMES[i])}" alt=""><span class="chip"></span>`));
    cup.style.width = r.w + 'px'; cup.style.height = r.h + 'px';
    if (!cup._wired) { cup._wired = true; wireCup(cup, i); }
    const mark = v.choices.serve === i ? 'serve' : v.choices.drink === i ? 'drink' : v.choices.dump === i ? 'dump' : null;
    // serve = the setter drinks it, drink = the chooser drinks it
    const drinker = mark === 'serve' ? v.setter : mark === 'drink' ? 1 - v.setter : null;
    const toMe = drinker === my;
    let dy = 0, rot = 0;
    if (mark === 'dump') rot = 45; else if (mark) dy = (toMe ? 1 : -1) * L.ch * 0.2;
    if (cup.classList.contains('gone')) { cup.classList.add('instant'); cup.style.transform = `translate(${r.x}px, ${r.y + dy}px) rotate(${rot}deg)`; cup.getBoundingClientRect(); cup.classList.remove('instant'); }
    else if (!cup._drag) { cup.style.transform = `translate(${r.x}px, ${r.y + dy}px) rotate(${rot}deg)`; }
    cup.style.zIndex = 3;
    cup.classList.toggle('m-me', !!mark && mark !== 'dump' && toMe);
    cup.classList.toggle('m-opp', !!mark && mark !== 'dump' && !toMe);
    cup.classList.toggle('m-dump', mark === 'dump');
    if (cup.classList.contains('gone')) requestAnimationFrame(() => cup.classList.remove('gone'));
    cup.querySelector('.chip').textContent = mark === 'dump' ? 'DUMP' : mark ? (toMe ? 'YOU' : short(v.opp.name)) : '';
    cup.classList.toggle('can', iChoose && !mark);

    const sc = slotCenter(i, 'me');
    const slot = keep(mk('slot' + i, 'slot'));
    putRect(slot, { x: sc.x - L.sw / 2, y: sc.y - L.sh / 2, w: L.sw, h: L.sh }, 1);
    const open = iSet && !v.cups[i].slots[my];
    slot.classList.toggle('open', open);
    slot.style.pointerEvents = open ? 'auto' : 'none';
    if (!slot._wired) { slot._wired = true; slot.addEventListener('click', () => { if (G.sel) placeSel(i); }); }

    for (const [owner, rel] of [[my, 'me'], [op, 'opp']]) {
      const c = v.cups[i].slots[owner];
      if (!c) continue;
      const e = keep(cardEl(c.id, c.t));
      const pos = slotCenter(i, rel);
      const fresh = rel === 'me' && v.placedThisTurn.includes(c.id);
      e.classList.toggle('down', !fresh);
      e.classList.toggle('fresh', fresh);
      e.classList.toggle('peeked', rel === 'me' && !fresh && Settings.get('peek'));
      e.classList.remove('sel');
      if (rel === 'opp') arrive(e, { ...oppHandAnchor(), w: L.pw * 0.8, rot: 180 });
      put(e, pos.x, pos.y, L.sw, rel === 'opp' ? 180 : 0, 2);
      e._where = { kind: 'slot', cup: i, rel };
    }
  }

  // my hand
  const hand = v.me.handCards;
  const n = hand.length;
  const span = L.handR - L.handL;
  const stride = n > 1 ? Math.min(L.hw + 6, (span - L.hw) / (n - 1)) : 0;
  const x0 = (L.handL + L.handR) / 2 - (stride * (n - 1)) / 2;
  const deckB = barGeom('me').deck;
  hand.forEach((c, i) => {
    const e = keep(cardEl(c.id, c.t));
    if (e._new) { arrive(e, { x: deckB.x + deckB.w / 2, y: deckB.y + deckB.h / 2, w: L.pw }); }
    e.classList.remove('down', 'fresh', 'peeked');
    e.classList.toggle('sel', G.sel === c.id);
    const off = i - (n - 1) / 2;
    const lift = G.sel === c.id ? -L.hh * 0.16 : 0;
    if (!e.classList.contains('dragging')) put(e, x0 + i * stride, L.handCY + Math.abs(off) * off * 0.6 + lift + (iSet ? 0 : L.hh * 0.06), L.hw, off * 2.2, 10 + i);
    e._where = { kind: 'hand' };
  });

  // opponent's hand: small backs fanned in their bar
  const oa = oppHandAnchor();
  const on = v.opp.hand;
  const ow = L.pw * 0.8, ostr = on > 1 ? Math.max(3, Math.min(ow * 0.42, (oa.span - ow * 1.15) / (on - 1))) : 0;
  for (let i = 0; i < on; i++) {
    const e = keep(cardEl('oh' + i));
    const off = i - (on - 1) / 2;
    if (e._new) { const od = barGeom('opp').deck; arrive(e, { x: od.x + od.w / 2, y: od.y + od.h / 2, w: L.pw }); }
    put(e, oa.x + off * ostr, oa.y + Math.abs(off) * 1.2, ow, 180 + off * 5, 4 + i);
  }

  // drop anything no longer on the table
  els.forEach((e, id) => { if (!seen.has(id)) { e.style.opacity = 0; els.delete(id); setTimeout(() => e.remove(), 320); } });
  if (resized || instant) { board.getBoundingClientRect(); els.forEach(e => e.classList.remove('instant')); }
  els.forEach(e => { e._new = false; });

  renderStatus();
}

function placeButtons() {
  const mb = barGeom('me');
  let pos;
  if (!L.land) {
    const y0 = mb.tr.y + (L.hcH - 94) / 2, xB = L.right - 44, xA = xB - 48;
    pos = { btnChat: [xA, y0], btnLog: [xA, y0 + 50], btnPause: [xB, y0], btnMute: [xB, y0 + 50] };
  } else {
    const x = L.right - 44, yb = L.bottom - 44;
    pos = { btnPause: [x, yb - 150], btnMute: [x, yb - 100], btnLog: [x, yb - 50], btnChat: [x, yb] };
  }
  for (const id in pos) { const b = $(id); b.style.left = pos[id][0] + 'px'; b.style.top = pos[id][1] + 'px'; }
  $('btnMute').classList.toggle('off', !!Settings.get('muted') || !Settings.get('sound'));
}

function short(n) { n = (n || '').toUpperCase(); return n.length > 8 ? n.slice(0, 7) + '…' : n; }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function setTracker(rel, hp, poison) {
  const tr = els.get('tr-' + rel);
  if (!tr) return;
  const over = G.view && G.view.phase === 'over';
  tr.classList.toggle('poisoned', poison > 0);
  tr.style.setProperty('--pl', poison);
  tr.classList.toggle('critical', hp > 0 && hp <= 2 && !over);
  if (rel === 'me') {
    $('vigPoison').style.opacity = poison > 0 && !over ? Math.min(0.5, 0.08 + poison * 0.08) : 0;
    $('vigHeart').classList.toggle('on', hp > 0 && hp <= 2 && !over);
    if (hp <= 2 && hp > 0 && G.lastHp > 2 && !over) sfx.heart();
    G.lastHp = hp;
  }
  tr.querySelector('.hp').style.left = CLIP_X[Math.max(0, Math.min(5, RULES.MAX_HP - hp))] * 100 + '%';
  tr.querySelector('.po').style.left = CLIP_X[Math.max(0, Math.min(5, poison))] * 100 + '%';
}

function renderStatus() {
  const v = G.view, my = v.seat;
  const st = $('status'), txt = $('statusText'), btn = $('btnAction');
  st.style.top = L.statusY + 'px'; st.style.height = L.statusH + 'px';
  if (L.land) { st.style.left = (L.left + L.hcW + 12) + 'px'; st.style.right = '52px'; } else { st.style.left = '0px'; st.style.right = '0px'; }
  btn.classList.add('hide'); btn.classList.remove('pulse');
  const opp = esc(v.opp.name);
  if (v.phase === 'setting' && v.setter === my) {
    const left = v.cups.filter(c => !c.slots[my]).length;
    if (left && v.me.handCards.length) {
      txt.innerHTML = G.sel ? 'Now tap a glowing spot by a cup' : `<b>Your turn.</b> Drag a card to each empty cup (${left} left)`;
    } else txt.innerHTML = '<b>Cups are spiked.</b> Tap a card to take it back';
    btn.textContent = 'Done'; btn.classList.remove('hide'); btn.disabled = !v.canFinish; btn.classList.toggle('pulse', v.canFinish);
    btn.onclick = () => { if (doAction({ type: 'doneSetting' })) { sfx.flip(); buzz(15); } };
  } else if (v.phase === 'setting') {
    txt.innerHTML = `${opp} is spiking the cups…`;
  } else if (v.phase === 'choosing' && v.setter !== my) {
    const n = ['serve', 'drink', 'dump'].filter(k => v.choices[k] != null).length;
    txt.innerHTML = n < 3 ? `<b>Pick your fate.</b> Swipe a cup ⬆ to ${opp}, ⬇ to you, tap to dump` : `<b>Ready?</b> Swipe or tap to change`;
    btn.textContent = 'Pick your fate!'; btn.classList.remove('hide'); btn.disabled = n < 3; btn.classList.toggle('pulse', n === 3);
    btn.onclick = () => { if (doAction({ type: 'pickFate' })) buzz(25); };
  } else if (v.phase === 'choosing') {
    txt.innerHTML = `${opp} is choosing who drinks what…`;
  } else if (v.phase === 'reveal') {
    txt.innerHTML = '';
  } else if (v.phase === 'over') {
    txt.innerHTML = v.winner === my ? '<b>You win!</b>' : `${opp} wins.`;
  }
}

// ------------------------------------------------------------------ input
function canSet() { const v = G.view; return v && !G.busy && v.phase === 'setting' && v.setter === v.seat; }
function canChoose() { const v = G.view; return v && !G.busy && v.phase === 'choosing' && v.setter !== v.seat; }

function wireCard(e) {
  let st = null, lp = null, peeking = false;
  e.addEventListener('pointerdown', (ev) => {
    unlockAudio();
    const w = e._where;
    if (!w || !G.view) return;
    if (w.kind === 'slot' && w.rel === 'me') { // take back a card placed this turn
      if (canSet() && G.view.placedThisTurn.includes(e.dataset.id)) { if (doAction({ type: 'unplace', cup: w.cup })) { sfx.card(); buzz(8); } }
      return;
    }
    if (w.kind !== 'hand') return;
    st = { x: ev.clientX, y: ev.clientY, drag: false, id: e.dataset.id };
    try { e.setPointerCapture(ev.pointerId); } catch (_) {}
    clearTimeout(lp);
    lp = setTimeout(() => { if (st && !st.drag) { peeking = true; showPeek(e._t); buzz(8); } }, 430);
  });
  e.addEventListener('pointermove', (ev) => {
    if (!st) return;
    const dx = ev.clientX - st.x, dy = ev.clientY - st.y;
    if (!st.drag && Math.hypot(dx, dy) > 9 && !peeking) {
      clearTimeout(lp);
      if (!canSet()) { st = null; return; }
      st.drag = true; e.classList.add('dragging'); G.sel = null; sfx.pick();
      document.querySelectorAll('.card.sel').forEach(x => x.classList.remove('sel'));
    }
    if (st.drag) {
      put(e, ev.clientX, ev.clientY - L.hh * 0.35, L.hw * 1.08, 0, 60);
      const t = dropTarget(ev.clientX, ev.clientY - L.hh * 0.35);
      document.querySelectorAll('.slot').forEach((s, i) => s.classList.toggle('target', t === i));
    }
  });
  const end = (ev, cancel) => {
    clearTimeout(lp);
    if (peeking) { peeking = false; hidePeek(); st = null; return; }
    if (!st) return;
    const s = st; st = null;
    if (s.drag) {
      e.classList.remove('dragging');
      document.querySelectorAll('.slot.target').forEach(x => x.classList.remove('target'));
      const t = cancel ? null : dropTarget(ev.clientX, ev.clientY - L.hh * 0.35);
      if (t != null && doAction({ type: 'place', cup: t, card: s.id })) { sfx.place(); buzz(12); }
      else render();
      return;
    }
    if (!cancel) { // tap = select
      if (!canSet()) { if (G.view.phase !== 'over') toast(G.view.phase === 'choosing' && G.view.setter !== G.view.seat ? 'Pick your fate with the cups' : 'Hold a card to see it up close'); return; }
      G.sel = G.sel === s.id ? null : s.id; sfx.pick(); render();
    }
  };
  e.addEventListener('pointerup', (ev) => end(ev, false));
  e.addEventListener('pointercancel', (ev) => end(ev, true));
}

function dropTarget(x, y) {
  const v = G.view; let best = null, bd = 1e9;
  for (let i = 0; i < RULES.CUPS; i++) {
    if (v.cups[i].slots[v.seat]) continue;
    const s = slotCenter(i, 'me'), r = cupRect(i);
    const inCol = x > r.x - L.gap / 2 && x < r.x + r.w + L.gap / 2 && y > r.y - L.ch * 0.2 && y < s.y + L.sh * 0.8;
    const d = Math.hypot(x - s.x, y - s.y);
    if ((inCol || d < L.sw * 1.1) && d < bd) { bd = d; best = i; }
  }
  return best;
}

function placeSel(i) {
  if (!canSet() || !G.sel) return;
  if (G.view.cups[i].slots[G.view.seat]) { toast('You already have a card there'); return; }
  const id = G.sel; G.sel = null;
  if (doAction({ type: 'place', cup: i, card: id })) { sfx.place(); buzz(12); }
}

function wireCup(cup, i) {
  let st = null;
  cup.addEventListener('pointerdown', (ev) => {
    unlockAudio();
    if (canSet() && G.sel) { placeSel(i); return; }
    if (!canChoose()) return;
    st = { x: ev.clientX, y: ev.clientY, base: cup.style.transform };
    try { cup.setPointerCapture(ev.pointerId); } catch (_) {}
  });
  cup.addEventListener('pointermove', (ev) => {
    if (!st) return;
    const dy = Math.max(-L.ch * 0.45, Math.min(L.ch * 0.45, ev.clientY - st.y));
    if (Math.abs(dy) > 6) { cup._drag = true; cup.style.transition = 'none'; const r = cupRect(i); cup.style.transform = `translate(${r.x}px, ${r.y + dy}px)`; }
  });
  const end = (ev, cancel) => {
    if (!st) return;
    const dy = ev.clientY - st.y, dx = ev.clientX - st.x; st = null;
    cup._drag = false; cup.style.transition = '';
    if (cancel) { render(); return; }
    const v = G.view;
    const cur = v.choices.serve === i ? 'serve' : v.choices.drink === i ? 'drink' : v.choices.dump === i ? 'dump' : null;
    let what;
    if (dy < -24 && Math.abs(dy) > Math.abs(dx)) what = 'serve';       // toward the setter (they sit at the top)
    else if (dy > 24 && Math.abs(dy) > Math.abs(dx)) what = 'drink';   // toward me
    else what = cur ? null : 'dump';                                    // tap: dump, or clear a mark
    if (what === cur) what = cur; // swiping the same way again keeps it
    if (doAction({ type: 'mark', cup: i, what })) { what ? sfx.slide() : sfx.card(); buzz(10); } else render();
  };
  cup.addEventListener('pointerup', (ev) => end(ev, false));
  cup.addEventListener('pointercancel', (ev) => end(ev, true));
}

function showPeek(t) {
  if (!t) return;
  $('peekImg').src = cardImg(t);
  $('peekText').innerHTML = `<b style="color:var(--gold)">${CARD_INFO[t][0]}</b><br>${CARD_INFO[t][1]}`;
  $('peek').classList.add('show');
}
function hidePeek() { $('peek').classList.remove('show'); }

function showDiscards(rel) {
  const v = G.view; if (!v) return;
  const p = rel === 'me' ? v.me : v.opp;
  const counts = {}; CARD_TYPES.forEach(t => { counts[t] = 0; }); p.discard.forEach(t => counts[t]++);
  sheet(`<h2>${rel === 'me' ? 'Your' : esc(p.name) + "'s"} discards</h2>
    <div class="discards">${CARD_TYPES.map(t => `<div class="${counts[t] ? '' : 'zero'}"><img src="${cardImg(t)}" alt="">${CARD_INFO[t][0]} ×${counts[t]}</div>`).join('')}</div>
    <p class="unseen">Not discarded yet: ${CARD_TYPES.map(t => `${CARD_INFO[t][0]} ${Math.max(0, RULES.DECK[t] - counts[t])}`).join(' · ')}</p>
    <p class="muted">${p.deck} in deck · ${p.hand} in hand${p.removed ? ` · ${p.removed} removed from the game` : ''}</p>
    <div class="btns"><button class="btn" data-close>Close</button></div>`).querySelector('[data-close]').onclick = closeSheet;
}

// ------------------------------------------------------------------ event playback
function trackerCenter(rel) { const r = barGeom(rel).tr; return { x: r.x + r.w / 2, y: r.y + r.h / 2, r }; }
function floatText(rel, text, cls, delay = 0) {
  setTimeout(() => {
    const c = trackerCenter(rel);
    const f = document.createElement('div');
    f.className = 'float ' + cls; f.textContent = text;
    f.style.left = c.x + 'px'; f.style.top = (c.y - 14) + 'px';
    board.appendChild(f); setTimeout(() => f.remove(), 1900);
  }, delay);
}
function banner(big, small = '') {
  const b = $('banner'); b.innerHTML = esc(big) + (small ? `<small>${esc(small)}</small>` : '');
  b.classList.remove('go'); b.getBoundingClientRect(); b.classList.add('go');
}
function hurt(rel) { const t = els.get('tr-' + rel); if (t) { t.classList.remove('hurt'); t.getBoundingClientRect(); t.classList.add('hurt'); } }

async function playEvent(e, v) {
  if (current !== 'game') return;
  const my = v.seat, rel = (seat) => (seat === my ? 'me' : 'opp');
  if (e.kind === 'start') {
    if (!G.view) { G.view = v; render(true); }
    banner(e.setter === my ? 'You go first' : `${v.names[e.setter]} goes first`, 'They always poison the Chalice');
    sfx.turn();
    await wait(1300);
  } else if (e.kind === 'set') {
    if (e.setter !== my) sfx.card();
  } else if (e.kind === 'turn') {
    if (G.view) {
      banner(e.setter === my ? 'Your turn' : `${v.names[e.setter]}'s turn`, e.setter === my ? 'Spike the cups' : 'Get ready to pick your fate');
      sfx.turn();
      if (G.view.me.hp <= 2) setTimeout(() => sfx.heart(), 400);
      await wait(500);
    }
  } else if (e.kind === 'tick') {
    const r = rel(e.seat);
    sfx.tick(); buzz(30);
    floatText(r, `−${e.dmg} ♥ poison`, 'pois');
    hurt(r);
    const c = trackerCenter(r);
    FX.poison(c.x, c.y); shake(board, 1);
    if (r === 'me') flash('rgba(150,80,255,.8)', 700);
    G.log.unshift({ tick: true, who: r === 'me' ? 'You' : v.names[e.seat], dmg: e.dmg });
    $('btnLog').classList.add('dot');
    const p = r === 'me' ? G.view.me : G.view.opp;
    setTracker(r, e.hp, p.poison);
    await wait(1200);
  } else if (e.kind === 'round') {
    await playRound(e, v);
  } else if (e.kind === 'over') {
    G.view = v; render();
    await wait(400);
    gameOver(v);
  }
}

// What each card did in its cup: cancelled cards get crossed out
function cardFates(types) {
  const out = types.map(() => false);
  if (types.includes('purify')) return types.map(t => t !== 'purify');
  if (types.includes('heal') && types.includes('acid')) types.forEach((t, i) => { if (t === 'heal' || t === 'acid') out[i] = true; });
  if (types.includes('antidote')) types.forEach((t, i) => { if (t === 'poison') out[i] = true; });
  return out;
}
function resultText(r) {
  if (r.role === 'dump') return ['Dumped', 'meh'];
  const fx = r.fx, bits = [];
  if (fx.purified) return ['Purified', 'meh'];
  if (fx.hp < 0) bits.push(`−${-fx.hp} ♥`);
  if (fx.hp > 0) bits.push(`+${fx.hp} ♥`);
  if (fx.cured) bits.push('Cured');
  else if (fx.poison > 0) bits.push(`+${fx.poison} ☠`);
  if (!bits.length) return ['No effect', 'meh'];
  return [bits.join(' '), fx.hp < 0 ? 'bad' : fx.poison > 0 ? 'pois' : 'good'];
}

async function playRound(e, v) {
  const my = v.seat, rel = (seat) => (seat === my ? 'me' : 'opp');
  const shown = [];
  const entry = { turn: v.turn, setter: e.setter === my ? 'You' : v.names[e.setter], rows: [] };
  $('statusText').innerHTML = ''; $('btnAction').classList.add('hide');
  const hpNow = { me: G.view.me.hp, opp: G.view.opp.hp }, poNow = { me: G.view.me.poison, opp: G.view.opp.poison };

  // one cup at a time: the setter's cup, the chooser's cup, then the dumped one
  for (const r of e.results) {
    const cup = els.get('cup' + r.cup);
    const rc = cupRect(r.cup);
    const cards = r.cards.map((c, owner) => c && { c, owner }).filter(Boolean);
    cup && cup.classList.add('spot');
    sfx.reveal();
    await tw(280);
    // flip this cup's cards, tagged with who put them there
    sfx.flip();
    cards.forEach(({ c, owner }, k) => {
      const el = els.get(c.id) || cardEl(c.id, c.t);
      cardEl(c.id, c.t);
      el.classList.remove('peeked', 'fresh');
      el.classList.add('rv', owner === my ? 'own-me' : 'own-opp');
      if (!el.querySelector('.tag')) { const tg = document.createElement('span'); tg.className = 'tag'; el.appendChild(tg); }
      el.querySelector('.tag').textContent = owner === my ? 'YOURS' : short(v.names[owner]);
      setTimeout(() => { el.classList.remove('down'); if (el._pos) put(el, el._pos.cx, el._pos.cy, el._pos.w * 1.08, 0, 6); }, k * 120);
      shown.push({ el, c, owner });
    });
    await tw(520);
    const fates = cardFates(cards.map(x => x.c.t));
    if (fates.some(Boolean)) {
      sfx.cancel();
      cards.forEach(({ c }, k) => { if (fates[k]) els.get(c.id)?.classList.add('x'); });
      await tw(380);
    }
    const [txt, cls] = resultText(r);
    const row = { role: r.role, cup: CUP_NAMES[r.cup], who: r.seat == null ? null : rel(r.seat) === 'me' ? 'You' : v.names[r.seat], cards: cards.map(({ c, owner }, k) => ({ t: c.t, mine: owner === my, x: fates[k] })), txt, cls };
    entry.rows.push(row);

    if (r.role === 'dump') {
      sfx.pour(); setTimeout(() => sfx.splash(), 250);
      if (cup) { cup.style.transform = `translate(${rc.x}px, ${rc.y}px) rotate(95deg)`; }
      FX.splash(rc.x + rc.w * 0.9, rc.y + rc.h * 0.35, r.cup === 2 ? '#8a1e1e' : '#9a5a2a');
      await tw(650);
      cup && cup.classList.add('gone');
      continue;
    }
    const who = rel(r.seat);
    const tc = trackerCenter(who);
    if (cup) { const tx = rc.x + (tc.x - (rc.x + rc.w / 2)) * 0.35, ty = rc.y + (tc.y - (rc.y + rc.h / 2)) * 0.35; cup.style.transform = `translate(${tx}px, ${ty}px) scale(.92)`; }
    await tw(300);
    sfx.gulp();
    FX.gulp(rc.x + rc.w / 2 + (tc.x - (rc.x + rc.w / 2)) * 0.35, rc.y + (tc.y - (rc.y + rc.h / 2)) * 0.35);
    await tw(200);
    const fx = r.fx, isMe = who === 'me';
    const bits = [];
    if (fx.purified) {
      bits.push(['Purified', 'meh']); sfx.purify(); FX.purify(tc.x, tc.y);
      if (isMe) flash('rgba(200,245,255,.7)', 500);
    } else {
      if (fx.hp < 0) {
        bits.push([`−${-fx.hp} ♥`, 'bad']); sfx.acid(); FX.acid(tc.x, tc.y); hurt(who); buzz(isMe ? 60 : 30);
        shake(board, isMe ? (fx.hp <= -3 ? 3 : 2) : 1);
        if (isMe) flash('rgba(255,40,30,.85)', 650);
      }
      if (fx.hp > 0) { bits.push([`+${fx.hp} ♥`, 'good']); setTimeout(() => sfx.heal(), 60); FX.heal(tc.x, tc.y); if (isMe && !fx.cured) flash('rgba(90,255,140,.6)', 600); }
      if (fx.cured) { bits.push(['Cured!', 'good']); setTimeout(() => sfx.cure(), 200); FX.cure(tc.x, tc.y); if (isMe) flash('rgba(255,150,220,.6)', 600); }
      else if (fx.poison > 0) { bits.push([`+${fx.poison} ☠`, 'pois']); setTimeout(() => sfx.poison(), 150); FX.poison(tc.x, tc.y); buzz(25); if (isMe && fx.hp >= 0) flash('rgba(150,80,255,.8)', 700); }
      if (!bits.length) {
        const types = r.cards.filter(Boolean).map(c => c.t);
        bits.push([types.includes('heal') && types.includes('acid') ? 'Cancelled out' : 'No effect', 'meh']); sfx.nothing(); FX.nothing(tc.x, tc.y);
      }
    }
    bits.forEach(([t, c], k) => floatText(who, (isMe ? 'You ' : '') + t, c, k * 380));
    hpNow[who] += fx.hp; poNow[who] += fx.poison;
    setTimeout(() => setTracker(who, hpNow[who], poNow[who]), 150);
    await tw(950);
    cup && cup.classList.remove('spot');
  }
  els.forEach((el, id) => { if (id.startsWith('cup')) el.classList.remove('spot'); });
  G.log.unshift(entry);
  $('btnLog').classList.add('dot');
  // used cards go to their owners' discard piles
  await tw(250);
  shown.forEach(({ el, owner }, k) => {
    const d = barGeom(rel(owner)).disc;
    setTimeout(() => { el.classList.remove('rv', 'x'); put(el, d.x + d.w / 2, d.y + d.h / 2, d.w, 0, 30); el.style.opacity = '0.0'; }, k * 60);
  });
  for (const r of e.results) { const cup = els.get('cup' + r.cup); if (cup) { cup.classList.add('gone'); } }
  await wait(550);
  shown.forEach(({ el, c }) => { el.remove(); els.delete(c.id); });
  aiQuip(e, v);
}

function gameOver(v) {
  const win = v.winner === v.seat;
  const loserName = win ? v.opp.name : 'You';
  const why = v.reason === 'poison' ? (win ? `${esc(loserName)} succumbed to the poison.` : 'The poison got you.') : (win ? `${esc(loserName)} is out of health.` : "You're out of health.");
  win ? sfx.win() : sfx.lose(); buzz(win ? 30 : 60);
  if (win) { confetti(); } else { board.classList.add('lost'); flash('rgba(120,0,0,.9)', 1200); }
  if (G.mode === 'ai' && G.counted !== G.gid) { G.counted = G.gid; recordStat(win); }
  if (G.mode === 'ai') setTimeout(() => say('opp', pickOne(win ? QUIPS.lose : QUIPS.win)), 700);
  const online = G.mode === 'host' || G.mode === 'guest';
  const body = sheet(`<div class="result-big ${win ? '' : 'lose'}">${win ? 'You Win!' : 'You Lose'}</div>
    <p>${why}</p><p class="muted" id="rematchNote"></p>
    <div class="btns"><button class="btn gold" id="btnRematch">${online ? 'Rematch' : 'Play again'}</button><button class="btn ghost" id="btnOverMenu">Main menu</button></div>`, { dismiss: false, kind: 'over' });
  body.querySelector('#btnRematch').onclick = () => rematch();
  body.querySelector('#btnOverMenu').onclick = () => confirmLeave(true);
  if (G.want[1 - v.seat] && online) $('rematchNote').textContent = `${v.opp.name} wants a rematch!`;
}

function rematch() {
  if (G.mode === 'ai') { closeSheet(); startSolo(); return; }
  const seat = G.mode === 'host' ? 0 : 1;
  G.want[seat] = true;
  G.net.send({ type: 'rematch' });
  const n = $('rematchNote'); if (n) n.textContent = `Waiting for ${G.view ? G.view.opp.name : 'your friend'}…`;
  if (G.mode === 'host') maybeStartRematch();
}
function maybeStartRematch() {
  if (G.mode !== 'host' || !G.want[0] || !G.want[1]) return;
  G.want = [false, false];
  closeSheet();
  G.state = newGame([myName(), G.peerName || 'Friend']);
  G.state.gid = Math.random().toString(36).slice(2);
  pushState();
}

// ------------------------------------------------------------------ reactions, ledger, stats
const pickOne = (a) => a[Math.floor(Math.random() * a.length)];

function say(rel, text) {
  if (current !== 'game' || !L) return;
  const b = barGeom(rel).label;
  const el = document.createElement('div');
  el.className = 'bubble' + (rel === 'opp' ? ' down' : '');
  el.textContent = text;
  el.style.left = (b.x + 4) + 'px';
  el.style.top = (rel === 'opp' ? b.y + L.lab + L.hcH * 0.55 : b.y - 30) + 'px';
  $('game').appendChild(el);
  sfx.pop();
  setTimeout(() => el.remove(), 2900);
}

function aiQuip(e, v) {
  if (G.mode !== 'ai' || Math.random() > 0.45) return;
  const my = v.seat;
  const mine = e.results.find(r => r.seat === my), theirs = e.results.find(r => r.seat === 1 - my);
  const bad = (r) => r && r.fx && (r.fx.hp < 0 || r.fx.poison > 0);
  let line = null;
  if (bad(mine)) line = CUP_NAMES[mine.cup] === 'chalice' && mine.fx.poison > 0 ? QUIPS.chaliceYou[0] : pickOne(QUIPS.youHurt);
  else if (bad(theirs)) line = pickOne(QUIPS.meHurt);
  else if (theirs && theirs.fx && (theirs.fx.hp > 0 || theirs.fx.cured)) line = pickOne(QUIPS.meGood);
  if (line) setTimeout(() => say('opp', line), 300);
}

function openReactions() {
  const body = sheet(`<h2>Say something</h2><div class="reactions">${PHRASES.map((p, i) => `<button class="btn" data-i="${i}">${p}</button>`).join('')}</div>`, { kind: 'chat' });
  body.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
    closeSheet();
    const i = +b.dataset.i;
    if (Date.now() - G.lastChat < 1200) return;
    G.lastChat = Date.now();
    say('me', PHRASES[i]);
    if (G.net) G.net.send({ type: 'chat', i });
    else if (G.mode === 'ai' && Math.random() < 0.6) {
      const reply = i === 0 ? pickOne(QUIPS.cheers) : i === 3 ? 'I have no idea what you mean.' : i === 1 ? "After you." : i === 2 ? 'Who, me?' : i === 5 ? 'Good game!' : null;
      if (reply) setTimeout(() => say('opp', reply), 1100);
    }
  });
}
function gotChat(m) { if (PHRASES[m.i]) say('opp', PHRASES[m.i]); }

function openLedger() {
  $('btnLog').classList.remove('dot');
  const cup = (n) => `<img class="cupi" src="${cupImg(n)}" alt="">`;
  const card = (c) => `<img class="${c.mine ? 'me' : 'opp'}" src="${cardImg(c.t)}" alt="${c.t}" style="${c.x ? 'filter:grayscale(.9) brightness(.55)' : ''}">`;
  const html = G.log.length ? G.log.map(en => en.tick
    ? `<div class="lg-round lg-tick">☠ ${esc(en.who)} took ${en.dmg} poison damage</div>`
    : `<div class="lg-round"><div class="lg-head">Turn ${en.turn} · ${esc(en.setter)} spiked the cups</div>${en.rows.map(r => `<div class="lg-row">${cup(r.cup)}<div><div class="who">${r.role === 'dump' ? 'Dumped' : esc(r.who) + ' drank'}</div><div class="lg-cards">${r.cards.map(card).join('')}</div></div><div class="lg-res ${r.cls}">${r.role === 'dump' ? '' : r.txt}</div></div>`).join('')}</div>`).join('')
    : '<p class="muted">Nothing yet. Every reveal shows up here, newest first, with who put each card in each cup.</p>';
  sheet(`<h2>Ledger</h2><div class="ledger scroll">${html}</div><p class="muted" style="font-size:13px">Blue ring: your card · Red ring: theirs</p><div class="btns"><button class="btn" data-close>Close</button></div>`, { kind: 'log' })
    .querySelector('[data-close]').onclick = closeSheet;
}

function getStats() { try { return JSON.parse(localStorage.getItem(STATS_KEY)) || { w: 0, l: 0, streak: 0, best: 0 }; } catch (_) { return { w: 0, l: 0, streak: 0, best: 0 }; } }
function recordStat(win) {
  const st = getStats();
  if (win) { st.w++; st.streak++; st.best = Math.max(st.best, st.streak); } else { st.l++; st.streak = 0; }
  try { localStorage.setItem(STATS_KEY, JSON.stringify(st)); } catch (_) {}
}

// ------------------------------------------------------------------ online
const myName = () => (Settings.get('name') || '').trim() || 'Player';

function leaveNet() {
  G.epoch++;
  if (G.net) { G.net.close(); G.net = null; }
  clearTimeout(G.aiTimer); clearTimeout(G.nextTimer);
  G.queue = []; G.state = null; G.view = null; G.gid = null; G.want = [false, false];
}

async function hostGame() {
  saveName();
  leaveNet();
  G.mode = 'host';
  const net = G.net = new Net();
  $('lobbyChoose').classList.add('hide'); $('lobbyHost').classList.remove('hide');
  $('hostCode').textContent = '····'; $('hostStatus').textContent = 'Opening a table…';
  try {
    const code = await net.host();
    if (G.net !== net) return;
    $('hostCode').textContent = code;
    $('hostStatus').textContent = 'Waiting for your friend…';
  } catch (err) {
    $('hostStatus').textContent = "Couldn't reach the matchmaking server. Check your connection and try again.";
    return;
  }
  net.onstatus = (s) => {
    if (s === 'lost' && G.state) showReconnect();
  };
  net.onmsg = (m) => {
    if (m.type === 'hello') {
      G.peerName = (m.name || 'Friend').slice(0, 12);
      hideReconnect();
      if (!G.state) {
        G.state = newGame([myName(), G.peerName]);
        G.state.gid = Math.random().toString(36).slice(2);
        resetBoard();
        show('game');
      } else toast(`${G.peerName} is back`);
      pushState();
    } else if (m.type === 'act') {
      if (!G.state) return;
      const err = applyAction(G.state, 1, m.a);
      if (err) { net.send({ type: 'err', msg: err }); net.send({ type: 'view', v: { ...makeView(G.state, 1), gid: G.state.gid } }); return; }
      if (m.a.type === 'place') sfx.place();
      if (m.a.type === 'mark') sfx.slide();
      pushState();
    } else if (m.type === 'rematch') {
      G.want[1] = true;
      const n = $('rematchNote'); if (n) n.textContent = `${G.peerName} wants a rematch!`;
      maybeStartRematch();
    } else if (m.type === 'chat') gotChat(m);
    else if (m.type === 'bye') opponentLeft();
  };
}

async function joinGame(code) {
  code = cleanCode(code);
  if (code.length !== 4) { toast('Codes are 4 letters'); return; }
  saveName();
  leaveNet();
  G.mode = 'guest';
  const net = G.net = new Net();
  $('lobbyChoose').classList.add('hide'); $('lobbyJoin').classList.remove('hide');
  $('joinStatus').textContent = `Joining ${code}…`;
  net.onmsg = (m) => {
    if (m.type === 'view') { hideReconnect(); G.peerName = m.v.opp.name; if (current !== 'game') { resetBoard(); show('game'); } enqueue(m.v); }
    else if (m.type === 'err') { toast(m.msg); sfx.error(); }
    else if (m.type === 'rematch') { G.want[0] = true; const n = $('rematchNote'); if (n) n.textContent = `${G.view ? G.view.opp.name : 'Your friend'} wants a rematch!`; }
    else if (m.type === 'chat') gotChat(m);
    else if (m.type === 'bye') opponentLeft();
  };
  net.onstatus = (s) => {
    if (s === 'connected') { net.send({ type: 'hello', name: myName() }); }
    if (s === 'lost' && G.view) showReconnect();
  };
  try {
    await net.join(code);
    if (G.net !== net) return;
    $('joinStatus').textContent = 'Connected! Dealing the cards…';
  } catch (err) {
    if (G.net !== net) return;
    $('joinStatus').textContent = (err && err.message) || "Couldn't join that game.";
    G.net = null; net.close();
    setTimeout(() => { if (current === 'lobby' && !G.net) lobbyReset(); }, 2500);
  }
}

function showReconnect() {
  if ($('sheet').dataset.kind === 'over') return;
  sheet(`<h2>Connection lost</h2><p>Trying to reconnect… Keep this screen open.</p><div class="btns"><button class="btn ghost" id="btnRcLeave">Leave game</button></div>`, { dismiss: false, kind: 'reconnect' })
    .querySelector('#btnRcLeave').onclick = () => confirmLeave(true);
}
function hideReconnect() { if ($('sheet').dataset.kind === 'reconnect') closeSheet(); }
function opponentLeft() {
  const name = (G.view && G.view.opp.name) || G.peerName || 'Your friend';
  leaveNet();
  sheet(`<h2>Game over</h2><p>${esc(name)} left the game.</p><div class="btns"><button class="btn gold" id="btnOk">Main menu</button></div>`, { dismiss: false })
    .querySelector('#btnOk').onclick = () => { closeSheet(); show('menu'); };
}

function confirmLeave(force) {
  const online = G.mode === 'host' || G.mode === 'guest';
  const go = () => { closeSheet(); leaveNet(); resetBoard(); G.mode = null; show('menu'); };
  if (force && (!online || !G.view || G.view.phase === 'over')) { go(); return; }
  const body = sheet(`<h2>Leave game?</h2><p>${online ? 'This ends the game for both players.' : 'Your game is saved. You can continue it from the menu.'}</p>
    <div class="btns"><button class="btn gold" id="btnStay">Keep playing</button><button class="btn ghost" id="btnGo">Leave</button></div>`);
  body.querySelector('#btnStay').onclick = () => { closeSheet(); if (G.mode === 'ai') scheduleAI(); };
  body.querySelector('#btnGo').onclick = go;
}

function inviteLink(code) { return `${location.origin}${location.pathname}?join=${code}`; }
async function sendInvite() {
  const code = $('hostCode').textContent;
  if (!/^[A-Z0-9]{4}$/.test(code)) return;
  const url = inviteLink(code);
  const text = `Let's play TAP-C! Tap the link or enter code ${code}`;
  if (navigator.share) { try { await navigator.share({ title: 'TAP-C', text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  location.href = `sms:${isIOS() ? '&' : '?'}body=${encodeURIComponent(text + ' ' + url)}`;
}
async function copyInvite() {
  const code = $('hostCode').textContent;
  try { await navigator.clipboard.writeText(inviteLink(code)); toast('Link copied'); } catch (_) { toast(`Code: ${code}`); }
}

function saveName() { const n = $('nameInput').value.trim().slice(0, 12); Settings.set('name', n); }
function lobbyReset() {
  $('lobbyChoose').classList.remove('hide'); $('lobbyHost').classList.add('hide'); $('lobbyJoin').classList.add('hide');
}

// ------------------------------------------------------------------ menus
function refreshMenu() {
  let saved = null; try { saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (_) {}
  $('btnContinue').classList.toggle('hide', !saved);
  const st = getStats();
  $('stats').textContent = st.w + st.l ? `vs Computer: ${st.w} won · ${st.l} lost${st.best > 1 ? ` · best streak ${st.best}` : ''}` : '';
  if (isIOS() && !isStandalone() && !localStorage.getItem('tapc.a2hs')) $('a2hs').classList.remove('hide');
}

function openSettings() {
  const d = Settings.data;
  const body = sheet(`<h2>Settings</h2>
    <div class="setting"><span>Sound</span><input type="range" id="setVol" min="0" max="1" step="0.05" value="${d.sound}"></div>
    <div class="setting"><span>Vibration<small>Android only</small></span><button class="toggle ${d.haptics ? 'on' : ''}" id="setHap" aria-label="Vibration"></button></div>
    <div class="setting"><span>Peek at my cups<small>Mark your face-down cards so you don't have to remember them</small></span><button class="toggle ${d.peek ? 'on' : ''}" id="setPeek" aria-label="Peek"></button></div>
    <div class="setting"><span>Computer</span><span class="seg" id="setLevel">${['easy', 'normal', 'hard'].map(l => `<button data-v="${l}" class="${d.level === l ? 'on' : ''}">${l[0].toUpperCase() + l.slice(1)}</button>`).join('')}</span></div>
    <div class="setting"><span>Reveal speed</span><span class="seg" id="setSpeed"><button data-v="0" class="${d.fast ? '' : 'on'}">Normal</button><button data-v="1" class="${d.fast ? 'on' : ''}">Fast</button></span></div>
    <div class="setting"><span>Name</span><input type="text" id="setName" maxlength="12" value="${esc(d.name || '')}" placeholder="Player"></div>
    <p class="muted" style="font-size:13px">TAP-C ${VERSION}</p>
    <div class="btns"><button class="btn gold" id="setDone">Done</button></div>`);
  body.querySelector('#setVol').oninput = (e) => { unlockAudio(); setVolume(+e.target.value); if (L) placeButtons(); };
  body.querySelector('#setVol').onchange = () => sfx.place();
  body.querySelectorAll('#setLevel button').forEach(b => b.onclick = () => { Settings.set('level', b.dataset.v); body.querySelectorAll('#setLevel button').forEach(x => x.classList.toggle('on', x === b)); sfx.pick(); });
  body.querySelectorAll('#setSpeed button').forEach(b => b.onclick = () => { Settings.set('fast', b.dataset.v === '1'); body.querySelectorAll('#setSpeed button').forEach(x => x.classList.toggle('on', x === b)); sfx.pick(); });
  body.querySelector('#setHap').onclick = (e) => { Settings.set('haptics', !Settings.get('haptics')); e.target.classList.toggle('on'); buzz(20); };
  body.querySelector('#setPeek').onclick = (e) => { Settings.set('peek', !Settings.get('peek')); e.target.classList.toggle('on'); render(); };
  body.querySelector('#setName').onchange = (e) => { Settings.set('name', e.target.value.trim().slice(0, 12)); $('nameInput').value = Settings.get('name'); };
  body.querySelector('#setDone').onclick = () => { const n = body.querySelector('#setName'); Settings.set('name', n.value.trim().slice(0, 12)); closeSheet(); };
}

function openPause() {
  const body = sheet(`<h2>Paused</h2><div class="btns">
    <button class="btn gold" id="pResume">Resume</button>
    <button class="btn" id="pRules">How to Play</button>
    <button class="btn" id="pSettings">Settings</button>
    <button class="btn ghost" id="pLeave">Leave game</button></div>`);
  body.querySelector('#pResume').onclick = closeSheet;
  body.querySelector('#pRules').onclick = () => { closeSheet(); backTo = 'game'; show('rules'); };
  body.querySelector('#pSettings').onclick = openSettings;
  body.querySelector('#pLeave').onclick = () => confirmLeave(false);
}

function buildRulesCards() {
  $('cardList').innerHTML = CARD_TYPES.map(t => `<div class="card-row"><img src="${cardImg(t)}" alt=""><div><b>${CARD_INFO[t][0]}</b> <small>×${RULES.DECK[t]} per deck</small><br>${CARD_INFO[t][1]}</div></div>`).join('');
}

// ------------------------------------------------------------------ boot
function boot() {
  Settings.load();
  initTouchGuards();
  initWakeLock();
  initServiceWorker();
  buildRulesCards();
  $('ver').textContent = VERSION;
  $('nameInput').value = Settings.get('name') || '';
  document.addEventListener('pointerdown', unlockAudio, { passive: true });

  $('btnSolo').onclick = () => { try { localStorage.removeItem(SAVE_KEY); } catch (_) {} startSolo(); };
  $('btnContinue').onclick = () => { let s = null; try { s = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (_) {} if (s) startSolo(s); };
  $('btnFriend').onclick = () => { lobbyReset(); show('lobby'); };
  $('btnRules').onclick = () => { backTo = 'menu'; show('rules'); };
  $('btnSettings').onclick = openSettings;
  $('btnHost').onclick = hostGame;
  $('btnJoin').onclick = () => joinGame($('codeInput').value);
  $('codeInput').addEventListener('input', (e) => { e.target.value = cleanCode(e.target.value); if (e.target.value.length === 4) e.target.blur(); });
  $('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinGame(e.target.value); });
  $('btnInvite').onclick = sendInvite;
  $('btnCopy').onclick = copyInvite;
  $('btnCancelHost').onclick = () => { leaveNet(); G.mode = null; lobbyReset(); };
  $('btnCancelJoin').onclick = () => { leaveNet(); G.mode = null; lobbyReset(); };
  $('btnPause').onclick = () => { clearTimeout(G.aiTimer); openPause(); };
  $('btnLog').onclick = () => { unlockAudio(); openLedger(); };
  $('btnChat').onclick = () => { unlockAudio(); openReactions(); };
  $('btnMute').onclick = () => { unlockAudio(); const off = !(Settings.get('muted') || !Settings.get('sound')); if (!off && !Settings.get('sound')) setVolume(0.7); else setMuted(off); placeButtons(); if (!off) sfx.pop(); };
  $('a2hsClose').onclick = () => { $('a2hs').classList.add('hide'); localStorage.setItem('tapc.a2hs', '1'); };
  document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => {
    if (current === 'lobby') { leaveNet(); G.mode = null; show('menu'); return; }
    show(backTo === 'game' && G.view ? 'game' : 'menu'); backTo = 'menu';
  });
  const obs = new MutationObserver(() => { if (!$('sheet').classList.contains('show') && G.mode === 'ai') scheduleAI(); });
  obs.observe($('sheet'), { attributes: true, attributeFilter: ['class'] });

  addEventListener('resize', () => { if (current === 'game') render(true); });
  addEventListener('orientationchange', () => setTimeout(() => { if (current === 'game') render(true); }, 250));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && current === 'game') render(true); });

  // Invite links: ?join=CODE goes straight into the game
  const q = new URLSearchParams(location.search);
  const j = cleanCode(q.get('join'));
  show('menu');
  if (j.length === 4) {
    history.replaceState(null, '', location.pathname + (q.get('net') ? '?net=' + q.get('net') : ''));
    lobbyReset(); show('lobby'); $('codeInput').value = j;
    setTimeout(() => joinGame(j), 300);
  }
  window.__tapc = { G, Settings }; // handy for debugging
}
boot();
