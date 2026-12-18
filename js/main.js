import { newGame, act as applyAction, makeView, RULES, VARIANTS, ABILITIES, CUP_NAMES, CARD_TYPES, chooserOf, actorOf } from './engine.js';
import { aiNextAction, PERSONAS, LEVELS, noteRounds, LEVEL_ORDER, levelFor } from './ai.js';
import { Trophies, TROPHIES, BACKS, TABLES } from './trophies.js';
import { Net, cleanCode } from './net.js';
import { Settings, sfx, buzz, unlockAudio, setVolume, setMuted, setMusic, initWakeLock, initTouchGuards, initServiceWorker, isIOS, isStandalone } from './system.js';
import { confetti, shake, flash, FX, burst, ring } from './fx.js';

const VERSION = 'v1.6.0';
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise(r => setTimeout(r, ms));
// Custom icons from the sprite in index.html
const ico = (n, cls = '') => `<svg class="ico ${cls}"><use href="#i-${n}"/></svg>`;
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
const FRIENDS_KEY = 'tapc.friends.v1';
const HABITS_KEY = 'tapc.habits.v1'; // what Expert computers have learned about how you play
const TUTORIAL_HAND = ['poison', 'acid', 'heal', 'placebo', 'purify', 'antidote', 'placebo'];
const SAVE_KEY = 'tapc.save.v1';
const STATS_KEY = 'tapc.stats.v1';
const PHRASES = ['Cheers!', 'Drink up!', 'Hmm… suspicious', 'Nice bluff!', 'Ouch!', 'Good game'];
const LEVEL_NOTES = {
  own: 'Each character plays at their own level, shown by their stars. Barnaby goes easy on you, the Chalice Keeper never does.',
  easy: 'Relaxed. Makes careless mistakes and ignores what\u2019s been played.',
  normal: 'A fair game. Plays sensibly with the odd slip.',
  hard: 'Counts every discard, guards the right cups, never slips. No take-backs: a card you set stays face down.',
  expert: 'Plays like Hard and studies your habits, even between games. No take-backs: a card you set stays face down.',
};
// Computer levels: 'own' = each character's default, or one set level for the whole table
const challenge = () => (Settings.get('challenge') || 'own');
function seatLevels(personas, pick) {
  return personas.map(id => id ? levelFor(pick === 'own' || !LEVELS[pick] ? (PERSONAS[id] && PERSONAS[id].level) || 'normal' : pick, PERSONAS[id]) : null);
}
function topLevel(levels) { // the hardest computer at the table sets the table rules (no take-backs on Hard+)
  let best = null; for (const l of levels || []) if (l && (!best || LEVEL_ORDER.indexOf(l) > LEVEL_ORDER.indexOf(best))) best = l; return best || 'normal';
}
const starsHTML = (n) => `<span class="stars">${[1, 2, 3, 4].map(k => ico(k <= n ? 'star' : 'star-o')).join('')}</span>`;
const tw = (ms) => wait(ms * (Settings.get('fast') ? 0.55 : 1) * (G.view && G.view.n > 3 ? 0.72 : 1)); // reveal pacing (quicker at big tables)

// ------------------------------------------------------------------ screens
let current = 'menu', backTo = 'menu';
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('show', s.id === id));
  current = id;
  if (id === 'menu' && G.updateReady) { location.reload(); return; }
  if (id === 'menu') refreshMenu();
  if (id === 'game') render(true);
}
// A new version arrived: refresh now if we're on the menu, otherwise next time we get there
document.addEventListener('tapc-updated', () => { G.updateReady = true; if (current === 'menu') location.reload(); else toast('Update ready. It loads at the main menu.', 3000); });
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
  persona: null, aiSeats: new Set(), seatOf: new Map(), lobby: [], tasting: false, tut: null, gstat: null, hideHands: false, dealStagger: false, deadlineLocal: 0, watchers: new Map(), timerKey: '',
};
const me = () => (G.view ? G.view.seat : 0);
const oppName = () => (G.view ? G.view.opp.name : 'Opponent');

// opts: { persona, bestOf, variants, tutorial, match, players, teams, personas, first }
function personaOf(seat) { const ids = (G.state && G.state.personas) || []; return PERSONAS[ids[seat]] || PERSONAS.barnaby; }
function pickPersonas(first, count) {
  const pool = Object.keys(PERSONAS).filter(id => id !== first && (!PERSONAS[id].locked || Trophies.keeperOpen()));
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return [first, ...pool].slice(0, count);
}
function startSolo(saved, opts = {}) {
  leaveNet();
  G.mode = 'ai';
  G.tut = opts.tutorial ? { step: -1 } : null;
  if (!saved) {
    const players = opts.tutorial ? 2 : Math.max(2, Math.min(6, opts.teams ? 4 : opts.players || 2));
    const pids = opts.personas ? opts.personas.slice(1) : pickPersonas(opts.persona || Settings.get('persona') || 'barnaby', players - 1);
    const match = opts.match || (opts.bestOf > 1 ? { bestOf: opts.bestOf, wins: Array(players).fill(0), game: 1 } : null);
    saved = newGame([myName() === 'Player' ? 'You' : myName(), ...pids.map(id => PERSONAS[id].name)], opts.tutorial ? 0 : opts.first, {
      variants: opts.tutorial ? [] : opts.variants || [], match: opts.tutorial ? null : match, hands: opts.tutorial ? [TUTORIAL_HAND, null] : null,
      teams: !opts.tutorial && !!opts.teams && players === 4,
    });
    saved.personas = [null, ...pids];
    saved.persona = pids[0];
    saved.tutorial = !!opts.tutorial;
    saved.pick = opts.tutorial ? 'easy' : opts.level || challenge();
    saved.levels = opts.tutorial ? [null, 'easy'] : opts.levels && opts.levels.length === saved.personas.length ? opts.levels : seatLevels(saved.personas, saved.pick);
    saved.level = topLevel(saved.levels);
    saved._mem = { seq: 0, by: {}, cup: { 0: loadHabits() } }; // Expert's notes on you, from earlier games
  }
  if (!saved.personas) saved.personas = [null, saved.persona || 'barnaby']; // older saves
  G.persona = PERSONAS[saved.personas[1]] || PERSONAS.barnaby;
  G.aiSeats = new Set(saved.seats.map((_, i) => i).filter(i => i > 0));
  if (saved.tutorial && !G.tut) G.tut = { step: -1 };
  G.state = saved;
  if (!G.state.gid) G.state.gid = Math.random().toString(36).slice(2);
  resetBoard();
  show('game');
  pushState();
}

function pushState() {
  const s = G.state;
  if (G.mode === 'host') armTimer(s);
  if (G.mode === 'ai' && !s.tutorial) noteRounds(s);
  if (G.mode === 'ai') { try { s.phase === 'over' ? localStorage.removeItem(SAVE_KEY) : localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (_) {} }
  if (G.mode === 'host' && G.net) {
    for (const [id, seat] of G.seatOf) G.net.sendTo(id, { type: 'view', v: { ...makeView(s, seat), gid: s.gid } });
    if (G.net.watcherIds().length) G.net.sendWatchers({ type: 'view', v: { ...makeView(s, 0, true), gid: s.gid, watchers: G.watchers.size } });
  }
  enqueue({ ...makeView(s, 0), gid: s.gid });
}

// ---------- the face-off before a new game ----------
function vsIntro(v) {
  return new Promise(resolve => {
    const pids = (G.state && G.state.personas) || [];
    const lvOf = (seat) => G.state && G.mode !== 'guest' && G.aiSeats.has(seat) ? LEVELS[(G.state.levels && G.state.levels[seat]) || G.state.level] : null;
    const side = (seat) => {
      const P = PERSONAS[pids[seat]], L0 = lvOf(seat), mine = seat === v.seat;
      const cupName = P ? P.cup : ['chalice', 'mojito', 'martini', 'sake', 'wooden', 'chalice'][seat % 6];
      return `<div class="vs-card" style="--c:${colorOf(seat)}"><img src="${cupImg(cupName)}" alt=""><b>${esc(mine ? 'You' : v.names[seat])}</b>${P && P.title ? `<i>${esc(P.title)}</i>` : ''}${L0 ? `<span class="vs-lv">${starsHTML(L0.stars)}${L0.name}</span>` : ''}</div>`;
    };
    const mates = v.players.filter(p => p.seat === v.seat || (v.teams && v.teams[p.seat] === v.teams[v.seat])).map(p => p.seat);
    const foes = v.players.map(p => p.seat).filter(s => !mates.includes(s));
    const el = document.createElement('div');
    el.id = 'vs';
    el.className = foes.length > 2 ? 'many' : '';
    el.innerHTML = `<div class="vs-side l">${mates.map(side).join('')}</div><div class="vs-mid"><span>VS</span></div><div class="vs-side r">${foes.map(side).join('')}</div>
      <div class="vs-foot">${v.n > 2 ? (v.teams ? 'Teams' : 'Tavern Round') + ` · ${v.n} players` : 'They always poison the Chalice'}</div>`;
    document.body.appendChild(el);
    sfx.riffle();
    const t1 = setTimeout(() => { el.classList.add('stamp'); sfx.reveal(); flash('rgba(255,210,120,.35)', 380); }, 380);
    let done = false;
    const end = () => { if (done) return; done = true; clearTimeout(t1); clearTimeout(t2); el.classList.add('out'); setTimeout(() => { el.remove(); resolve(); }, 320); };
    const t2 = setTimeout(end, 1900);
    el.addEventListener('pointerdown', end);
    requestAnimationFrame(() => el.classList.add('in'));
  });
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
        G.want = [false, false]; G.log = []; G.lastHp = v.me.hp; $('btnLog').classList.remove('dot');
        G.gstat = { everPoisoned: false, myPoisonsDrunk: 0, chaliceTrap: false };
        if ($('sheet').dataset.kind === 'over') closeSheet();
        G.hideHands = v.seq <= 1; // a fresh deal: shuffle and deal on the start event
        resetBoard(); G.view = v; render(true);
        if (v.seq <= 1 && !v.spectator && !G.tut) { await vsIntro(v); if (ep !== G.epoch) return; }
      }
      const evs = v.events.filter(e => e.seq > G.lastSeq);
      for (const e of evs) {
        try { await playEvent(e, v); } catch (err) { console.warn('animation', err); }
        if (ep !== G.epoch) return;   // game was left mid-animation
        G.lastSeq = e.seq;
      }
      G.view = v;
      if (v.timeLeft != null) G.deadlineLocal = Date.now() + v.timeLeft; else G.deadlineLocal = 0;
      if (G.sel && !v.me.handCards.some(c => c.id === G.sel)) G.sel = null;
      render();
    }
  } finally { G.busy = false; }
  if (ep === G.epoch) settled();
}

// After animations finish: host/solo moves the game along, AI takes its turn.
function settled() {
  coach();
  prompts();
  if (!G.state || G.mode === 'guest') return;
  const s = G.state;
  if (s.phase === 'reveal') {
    clearTimeout(G.nextTimer);
    G.nextTimer = setTimeout(() => { if (G.state === s && s.phase === 'reveal' && !G.busy) { applyAction(s, s.setter, { type: 'next' }); pushState(); } }, 250);
    return;
  }
  if (G.mode === 'ai' || G.mode === 'host') scheduleAI();
}

function scheduleAI() {
  clearTimeout(G.aiTimer);
  const s = G.state;
  if (!s || s.phase === 'over' || current !== 'game' || $('sheet').classList.contains('show') || G.busy) return;
  if (G.tut && TUT[G.tut.step] && TUT[G.tut.step].btn) { G.aiTimer = setTimeout(scheduleAI, 500); return; }
  const seat = actorOf(s);
  if (seat == null || !G.aiSeats.has(seat)) return;
  const P = personaOf(seat);
  const LV = (s.levels && s.levels[seat]) || s.level;
  const peekA = aiNextAction(s, seat, P, LV);
  const delay = !peekA ? 400 : peekA.type === 'place' ? 520 : (peekA.type === 'mark' || peekA.type === 'assign') ? 650 : peekA.type === 'pickFate' ? 900 : peekA.type === 'ability' ? 700 : 500;
  G.aiTimer = setTimeout(() => {
    if (G.state !== s || G.busy || actorOf(s) !== seat) return;
    const a = aiNextAction(s, seat, P, LV);
    if (!a) return;
    if (!applyAction(s, seat, a)) {
      if (a.type === 'place' || a.type === 'dose') sfx.place();
      if (a.type === 'mark' || a.type === 'assign') { sfx.slide(); buzz(10); }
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
  } else if (a.type === 'dose') {
    const i = v.me.handCards.findIndex(c => c.id === a.card);
    if (i < 0 || v.cups[a.cup].slots[seat]) return false;
    const c = v.me.handCards.splice(i, 1)[0];
    v.cups[a.cup].slots[seat] = { id: c.id, t: c.t, mine: true }; v.me.hand--; v.phase = 'choosing';
  } else if (a.type === 'assign') {
    if (a.to != null) v.assign = v.assign.map(x => (x === a.to ? null : x));
    v.assign[a.cup] = a.to;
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
  const v = G.view;
  const K = v && v.cups.length ? v.cups.length : 5;          // cups on the table
  const n = v ? v.n : 2;
  const o = { W, H, land, left, right, top, bottom, K, n };
  const statusH = 50;
  // the other players (3+ player games), in seat order after me
  const others = v && n > 2 ? Array.from({ length: n - 1 }, (_, k) => (v.seat + 1 + k) % n) : [];
  o.others = others;
  if (!land) {
    const aw = right - left;
    let gap = Math.max(4, aw * (K > 5 ? 0.016 : 0.022));
    let cw = (aw - gap * (K - 1)) / K;
    let hcW = Math.min(aw * 0.38, 180);
    let hw = Math.min(aw / 4.6, (aw - gap * 4) / 5 * 1.25);
    const lab = 20, plab = 16, CHIP = 26;
    let podW = others.length ? Math.min(hcW, (aw - 6 * (others.length - 1)) / others.length) : 0;
    const topBlock = () => (others.length ? podW * 220 / 328 + plab + 4 : hcW * 220 / 328 + lab);
    const V = () => topBlock() + (hcW * 220 / 328 + lab) + CHIP + 1.0 * (cw * 0.84 * 1.49) + cw * 1.49 + hw * 1.49;
    const F = 10 + statusH + 12 + 10 + 14;
    const avail = bottom - top;
    if (V() + F > avail) { const f = (avail - F) / V(); cw *= f; hcW *= f; hw *= f; gap *= f; podW *= f; }
    const spare = Math.max(0, avail - V() - F);
    Object.assign(o, { gap, cw, ch: cw * 1.49, sw: cw * 0.84, hcW, hcH: hcW * 220 / 328, hw, hh: hw * 1.49, lab, podW, podH: podW * 220 / 328, plab });
    o.sh = o.sw * 1.49;
    o.oppBarY = top + Math.min(spare * 0.05, 10);
    o.tableY = o.oppBarY + topBlock() + 6 + spare * 0.3;
    o.cupY = o.tableY + CHIP;
    o.statusY = o.cupY + o.ch + o.sh * 1.0 + 8 + spare * 0.28;
    o.handCY = bottom - o.hh / 2 - 6;
    o.myBarY = o.handCY - o.hh / 2 - 16 - o.hcH - lab;
    o.tableCX = (left + right) / 2;
    o.handL = left; o.handR = right;
    o.oppBarX = left; o.myBarX = left;
    // pods across the top, centered
    const podsW = others.length * podW + (others.length - 1) * 6;
    o.pods = others.map((seat, j) => ({ seat, x: left + (aw - podsW) / 2 + j * (podW + 6), y: o.oppBarY }));
  } else {
    const lab = 18, plab = 14;
    let hcH = Math.min((bottom - top) / 2 / 1.85 - 10, 110);
    let hcW = hcH * 328 / 220;
    const colW = hcW + 12;
    const mx = left + colW, aw = right - mx;
    let gap = Math.max(4, aw * 0.02);
    let cw = Math.min((aw - gap * (K - 1)) / K, 140);
    let hw = Math.min((aw - gap * 4) / 5, 140);
    const V = () => 24 + cw * 1.49 + 1.0 * cw * 0.84 * 1.49 + hw * 1.49;
    const F = statusH + 8 + 14;
    const avail = bottom - top;
    if (V() + F > avail) { const f = (avail - F) / V(); cw *= f; hw *= f; gap *= f; }
    const podW = (hcW - 6) / 2;
    Object.assign(o, { gap, cw, ch: cw * 1.49, sw: cw * 0.84, hcW, hcH, hw, hh: hw * 1.49, lab, podW, podH: podW * 220 / 328, plab });
    o.sh = o.sw * 1.49;
    o.tableCX = mx + aw / 2;
    o.tableY = top;
    o.cupY = o.tableY + 24;
    o.statusY = o.cupY + o.ch + o.sh * 1.0 + 4;
    o.handCY = bottom - o.hh / 2 - 4;
    o.handL = mx; o.handR = right - 52;
    o.oppBarX = left; o.oppBarY = top;
    o.myBarX = left; o.myBarY = bottom - (lab + hcH + 8 + hcH * 0.75);
    o.pods = others.map((seat, j) => ({ seat, x: left + (j % 2) * (podW + 6), y: top + Math.floor(j / 2) * (o.podH + plab + 6) }));
  }
  o.statusH = statusH;
  // piles sit beside (portrait) or under (landscape) each tracker
  o.ph = land ? o.hcH * 0.75 : o.hcH * 0.82;
  o.pw = o.ph * 0.673;
  return o;
}

function cupCX(i) { return L.tableCX + (i - (L.K - 1) / 2) * (L.cw + L.gap); }
function cupRect(i) { return { x: cupCX(i) - L.cw / 2, y: L.cupY, w: L.cw, h: L.ch }; }
// Spiked cards tuck under their cup's bottom edge. Mine sits on top of the pile, everyone
// else's peek out a little lower, each nudged and turned a touch so the pile looks handled.
function slotCenter(i, rel, stack = 0) {
  const x = cupCX(i), y = L.cupY + L.ch - L.sh * 0.3 + L.sh / 2;
  if (rel === 'me') return { x, y, rot: 0 };
  const k = stack + 1, step = Math.min(L.sh * 0.1, L.sh * 0.3 / Math.max(1, (G.view ? G.view.n : 2) - 1));
  const j = ((i * 7 + k * 13) % 5) - 2; // steady per-cup jitter, no flicker between renders
  return { x: x + j * L.sw * 0.035, y: y + k * step, rot: (k % 2 ? -1 : 1) * (3 + Math.abs(j)) };
}
// Where a seat sits on screen: 'me', 'opp' (2 players) or 'p<seat>' (a pod, 3+ players)
function relOf(seat) { const v = G.view; return !v || seat === v.seat ? 'me' : v.n === 2 ? 'opp' : 'p' + seat; }
function seatOfRel(rel) { const v = G.view; return rel === 'me' ? v.seat : rel === 'opp' ? v.opp.seat : +rel.slice(1); }
function podGeom(seat) {
  const pd = (L.pods || []).find(x => x.seat === seat) || { x: L.left, y: L.oppBarY };
  return { tr: { x: pd.x, y: pd.y + L.plab, w: L.podW, h: L.podH }, label: { x: pd.x, y: pd.y, w: L.podW, h: L.plab } };
}
const SEAT_COLORS = ['#59b8ff', '#ff7a6b', '#7dff9a', '#ffd166', '#c39bff', '#ff9ad8'];
function colorOf(seat) {
  const v = G.view; if (!v) return SEAT_COLORS[0];
  if (v.teams) return v.teams[seat] === v.teams[v.seat] ? '#59b8ff' : '#ff7a6b';
  return SEAT_COLORS[(seat - v.seat + v.n) % v.n];
}
function barGeom(rel) {
  if (rel !== 'me' && rel !== 'opp') return podGeom(+String(rel).slice(1));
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

function resetBoard() { board.innerHTML = ''; els.clear(); G.sel = null; G.tilt = {}; board.classList.remove('lost'); $('vigPoison').style.opacity = 0; $('vigHeart').classList.remove('on'); }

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
  const v = G.view, my = v.seat;
  const nl = layout();
  const resized = !L || nl.W !== L.W || nl.H !== L.H || nl.K !== L.K || nl.n !== L.n;
  L = nl;
  BW = L.hw; BH = L.hh;
  const seen = new Set();
  const keep = (e) => { seen.add(e.dataset.id); return e; };
  if (resized || instant) els.forEach(e => e.classList.add('instant'));
  const multi = v.n > 2;

  // what each player is doing right now
  const roleOf = (seat) => {
    if (v.phase === 'pick') return v.pickQueue[0] === seat ? 'choosing a character' : '';
    if (v.phase === 'setting' && v.setter === seat) return 'spiking the cups';
    if (v.phase === 'dosing' && v.chooser === seat) return 'adding a dose';
    if (v.phase === 'choosing' && v.chooser === seat) return multi ? 'handing out cups' : 'picking the fate';
    if (v.phase === 'trick' && v.trickster === seat) return 'thinking…';
    return '';
  };
  // a computer's level as little stars, and "thinking" dots while it's their move
  const isAI = (seat) => G.state && G.mode !== 'guest' && G.aiSeats.has(seat) && !G.tut;
  const lvTag = (seat) => { if (!isAI(seat)) return ''; const L0 = LEVELS[(G.state.levels && G.state.levels[seat]) || G.state.level] || LEVELS.normal; return `<span class="lvmini" title="${L0.name}">${[1, 2, 3, 4].slice(0, L0.stars).map(() => ico('star')).join('')}</span>`; };
  const dots = (seat) => (isAI(seat) && v.actor === seat && v.phase !== 'over' ? '<span class="dots"><i></i><i></i><i></i></span>' : '');
  const abilTag = (p) => (p.ability ? `<span class="abil">${ico(p.ability)}${ABILITIES[p.ability].name}${p.used[p.ability] ? ico('check', 'done') : ''}</span>` : '');
  const lethal = (tr) => {
    if (v.rules && v.rules.LETHAL_POISON < 5) {
      let lm = tr.querySelector('.lethal'); if (!lm) { lm = document.createElement('div'); lm.className = 'lethal'; tr.appendChild(lm); }
      lm.style.left = CLIP_X[v.rules.LETHAL_POISON] * 100 + '%';
    }
  };

  // big bars: me (always), and the opponent in 2-player games
  for (const rel of multi ? ['me'] : ['opp', 'me']) {
    const p = rel === 'me' ? v.me : v.opp;
    const seat = p.seat;
    const b = barGeom(rel);
    const tr = keep(mk('tr-' + rel, 'tracker', '<div class="clip po"></div><div class="clip hp"></div>'));
    putRect(tr, b.tr, 5);
    setTracker(rel, p.hp, p.poison);
    lethal(tr);
    const lab = keep(mk('lab-' + rel, 'who'));
    putRect(lab, b.label, 6);
    const role = roleOf(seat);
    lab.classList.toggle('turn', !!role);
    lab.innerHTML = `<span class="dot" style="background:${rel === 'me' ? 'var(--me)' : 'var(--opp)'}"></span><span>${esc(p.name)}</span>${lvTag(seat)}${abilTag(p)}<span class="role">${role}${role ? dots(seat) : ''}</span>`;
    if (!lab._wired) { lab._wired = true; lab.addEventListener('click', () => abilityInfo(seatOfRel(rel))); }
    const deck = keep(mk('deck-' + rel, 'pile', '<div class="stack"></div><div class="count"></div>'));
    putRect(deck, b.deck, 4);
    const dstack = deck.querySelector('.stack'); dstack.style.backgroundImage = 'url(img/back.webp)'; dstack.classList.add('deckart');
    deck.querySelector('.count').textContent = p.deck;
    deck.classList.toggle('empty', !p.deck);
    const disc = keep(mk('disc-' + rel, 'pile', '<div class="stack"></div><div class="count"></div>'));
    putRect(disc, b.disc, 4);
    const lastT = p.discard[p.discard.length - 1];
    disc.querySelector('.stack').style.backgroundImage = lastT ? `url(${cardImg(lastT)})` : 'url(img/drop.webp)';
    disc.querySelector('.count').textContent = p.discard.length;
    disc.classList.toggle('empty', !p.discard.length);
    if (!disc._wired) { disc._wired = true; disc.addEventListener('click', () => showDiscards(seatOfRel(rel))); }
  }

  // pods: everyone else at a 3-6 player table
  for (const pd of L.pods || []) {
    const p = v.players[pd.seat], rel = 'p' + pd.seat, g = podGeom(pd.seat);
    const tr = keep(mk('tr-' + rel, 'tracker pod', '<div class="clip po"></div><div class="clip hp"></div><span class="hc"></span>'));
    putRect(tr, g.tr, 5);
    setTracker(rel, p.hp, p.poison);
    lethal(tr);
    tr.classList.toggle('out', !!p.out);
    tr.querySelector('.hc').textContent = p.out ? 'OUT' : G.hideHands ? '' : p.hand;
    tr.style.setProperty('--ring', colorOf(pd.seat));
    if (!tr._wired) { tr._wired = true; tr.addEventListener('click', () => showDiscards(pd.seat)); }
    const lab = keep(mk('lab-' + rel, 'who podlab'));
    putRect(lab, g.label, 6);
    const role = roleOf(pd.seat);
    lab.classList.toggle('turn', !!role);
    lab.classList.toggle('out', !!p.out);
    lab.innerHTML = `<span class="dot" style="background:${colorOf(pd.seat)}"></span><span class="nm">${esc(p.name)}</span>${lvTag(pd.seat)}${abilTag(p)}${dots(pd.seat)}`;
    if (!lab._wired) { lab._wired = true; lab.addEventListener('click', () => abilityInfo(pd.seat)); }
  }

  placeButtons();

  // cups + slots
  const iChoose = canChoose(), iSet = v.phase === 'setting' && v.setter === my && !v.spectator, iDose = canDose();
  for (let i = 0; i < v.cups.length; i++) {
    const r = cupRect(i);
    const name = v.cupNames[i] || CUP_NAMES[i % 5];
    const cup = keep(mk('cup' + i, 'cup', `<img alt=""><span class="chip"></span>`));
    const img = cup.querySelector('img'); if (img.dataset.n !== name) { img.dataset.n = name; img.src = cupImg(name); }
    cup.style.width = r.w + 'px'; cup.style.height = r.h + 'px';
    if (!cup._wired) { cup._wired = true; wireCup(cup, i); }
    let drinker = null, dump = false;
    if (v.mode === 'classic') {
      const mark = v.choices.serve === i ? 'serve' : v.choices.drink === i ? 'drink' : v.choices.dump === i ? 'dump' : null;
      // serve = the setter drinks it, drink = the chooser drinks it
      drinker = mark === 'serve' ? v.setter : mark === 'drink' ? v.chooser : null; dump = mark === 'dump';
    } else {
      const a = v.assign[i]; if (a === -1) dump = true; else if (a != null) drinker = a;
    }
    const marked = dump || drinker != null, toMe = drinker === my;
    let dy = 0, rot = 0;
    if (dump) rot = tiltOf(i); else if (marked) dy = (toMe ? 1 : -1) * L.ch * 0.2;
    if (cup.classList.contains('gone')) { cup.classList.add('instant'); cup.style.transform = `translate(${r.x}px, ${r.y + dy}px) rotate(${rot}deg)`; cup.getBoundingClientRect(); cup.classList.remove('instant'); }
    else if (!cup._drag) { cup.style.transform = `translate(${r.x}px, ${r.y + dy}px) rotate(${rot}deg)${dump ? ' scale(.86)' : ''}`; }
    cup.style.zIndex = dump ? 7 : 8; // spiked cards tuck under the cup (they sit at 2-6); a tipped cup lies under its neighbours
    cup.classList.toggle('m-me', marked && !dump && toMe);
    cup.classList.toggle('m-opp', marked && !dump && !toMe);
    cup.classList.toggle('m-dump', dump);
    if (cup.classList.contains('gone')) requestAnimationFrame(() => cup.classList.remove('gone'));
    const chip = cup.querySelector('.chip');
    chip.textContent = dump ? 'DUMP' : drinker != null ? (toMe && !v.spectator ? 'YOU' : short(v.names[drinker])) : '';
    chip.style.background = drinker != null && !toMe ? colorOf(drinker) : '';
    cup.classList.toggle('can', (iChoose && !marked) || (G.tasting && iChoose));

    const sc = slotCenter(i, 'me');
    const slot = keep(mk('slot' + i, 'slot'));
    putRect(slot, { x: sc.x - L.sw / 2, y: sc.y - L.sh / 2, w: L.sw, h: L.sh }, 6);
    const open = (iSet || iDose) && !v.cups[i].slots[my];
    slot.classList.toggle('open', open);
    slot.style.pointerEvents = open ? 'auto' : 'none';
    if (!slot._wired) { slot._wired = true; slot.addEventListener('click', () => { if (G.sel) placeSel(i); }); }

    let stack = 0;
    v.cups[i].slots.forEach((c, owner) => {
      if (!c) return;
      const rel = owner === my && !v.spectator ? 'me' : relOf(owner) === 'me' ? 'opp' : relOf(owner);
      const e = keep(cardEl(c.id, c.t));
      const pos = slotCenter(i, rel === 'me' ? 'me' : 'up', rel === 'me' ? 0 : stack++);
      e.style.setProperty('--own', colorOf(owner)); e.classList.add('owned');
      const fresh = rel === 'me' && v.placedThisTurn.includes(c.id) && !v.strict;
      const tasted = !!c.tasted;
      e.classList.toggle('down', !fresh && !tasted);
      e.classList.toggle('fresh', fresh);
      e.classList.toggle('tasted', tasted);
      e.classList.toggle('peeked', rel === 'me' && !fresh && Settings.get('peek') && !(v.rules && v.rules.NO_PEEK) && !v.strict && !v.spectator);
      e.classList.remove('sel');
      if (rel !== 'me') { const a = multi ? trackerCenter(rel) : { ...oppHandAnchor(), w: L.pw * 0.8 }; arrive(e, { x: a.x, y: a.y, w: (a.w || L.podW) * 0.5, rot: 180 }); }
      put(e, pos.x, pos.y, L.sw, (rel === 'me' || tasted ? 0 : 180) + pos.rot, rel === 'me' ? 7 : 6 - Math.min(stack, 4)); // all under the cup (8)
      e._where = { kind: 'slot', cup: i, rel };
    });
  }

  // my hand
  const hand = G.hideHands ? [] : v.me.handCards;
  const nh = hand.length;
  const span = L.handR - L.handL;
  const stride = nh > 1 ? Math.min(L.hw + 6, (span - L.hw) / (nh - 1)) : 0;
  const x0 = (L.handL + L.handR) / 2 - (stride * (nh - 1)) / 2;
  const deckB = barGeom('me').deck;
  const active = iSet || iDose;
  hand.forEach((c, i) => {
    const e = keep(cardEl(c.id, c.t));
    if (e._new) { arrive(e, { x: deckB.x + deckB.w / 2, y: deckB.y + deckB.h / 2, w: L.pw }); }
    e.style.transitionDelay = G.dealStagger ? (i * 0.17) + 's' : '';
    e.classList.remove('down', 'fresh', 'peeked', 'tasted');
    e.classList.toggle('sel', G.sel === c.id);
    const off = i - (nh - 1) / 2;
    const lift = G.sel === c.id ? -L.hh * 0.16 : 0;
    if (!e.classList.contains('dragging')) put(e, x0 + i * stride, L.handCY + Math.abs(off) * off * 0.6 + lift + (active ? 0 : L.hh * 0.06), L.hw, off * 2.2, 10 + i);
    e._where = { kind: 'hand' };
  });

  // opponent's hand (2 players): small backs fanned in their bar
  if (!multi) {
    const oa = oppHandAnchor();
    const on = G.hideHands ? 0 : v.opp.hand;
    const ow = L.pw * 0.8, ostr = on > 1 ? Math.max(3, Math.min(ow * 0.42, (oa.span - ow * 1.15) / (on - 1))) : 0;
    for (let i = 0; i < on; i++) {
      const e = keep(cardEl('oh' + i));
      const off = i - (on - 1) / 2;
      if (e._new) { const od = barGeom('opp').deck; arrive(e, { x: od.x + od.w / 2, y: od.y + od.h / 2, w: L.pw }); }
      e.style.transitionDelay = G.dealStagger ? (i * 0.17 + 0.085) + 's' : '';
      put(e, oa.x + off * ostr, oa.y + Math.abs(off) * 1.2, ow, 180 + off * 5, 4 + i);
    }
  }

  // drop anything no longer on the table
  els.forEach((e, id) => { if (!seen.has(id)) { e.style.opacity = 0; els.delete(id); setTimeout(() => e.remove(), 320); } });
  if (resized || instant) { board.getBoundingClientRect(); els.forEach(e => e.classList.remove('instant')); }
  els.forEach(e => { e._new = false; });

  renderStatus();
  renderChip();
}

// Match score and house rules, in a small chip at the top
function renderChip() {
  const v = G.view, c = $('chip');
  const bits = [];
  let lvHTML = '';
  if (G.state && G.aiSeats.size && !G.tut) {
    const ls = [...G.aiSeats].map(i => (G.state.levels && G.state.levels[i]) || G.state.level);
    const same = ls.every(l => l === ls[0]), L0 = LEVELS[same ? ls[0] : G.state.level] || LEVELS.normal;
    lvHTML = same ? `${starsHTML(L0.stars)} ${L0.name}` : 'Mixed levels';
  }
  if (v.teams) bits.push('Teams');
  if (v.match) bits.push(v.n === 2 ? `Best of ${v.match.bestOf} · ${v.match.wins[v.seat]}–${v.match.wins[1 - v.seat]}` : `Best of ${v.match.bestOf} · Game ${v.match.game}`);
  for (const id of (v.rules && v.rules.variants) || []) bits.push(VARIANTS[id].name);
  if (v.spectator) bits.unshift(`Watching${v.watchers > 1 ? ` · ${v.watchers} watching` : ''}`);
  else if (G.mode === 'host' && G.watchers.size) bits.push(`${G.watchers.size} watching`);
  c.classList.toggle('hide', !bits.length);
  c.classList.toggle('hide', !bits.length && !lvHTML);
  c.innerHTML = (v.spectator ? ico('eye') : '') + lvHTML + (lvHTML && bits.length ? ' · ' : '') + esc(bits.join(' · '));
  // centered in the gap between the opponent's bar and the cups
  const top = topBlockBottom(), gapMid = (top + L.cupY) / 2;
  c.style.top = Math.max(top + 2, gapMid - 11) + 'px';
  c.style.left = (L.land ? L.tableCX : innerWidth / 2) + 'px';
  c.style.transform = 'translateX(-50%)';
}

function topBlockBottom() { return L.pods && L.pods.length ? (L.land ? L.top : L.oppBarY + L.plab + L.podH) : barGeom('opp').tr.y + L.hcH; }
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
  if (rel === 'me' && !(G.view && G.view.spectator)) {
    $('vigPoison').style.opacity = poison > 0 && !over ? Math.min(0.5, 0.08 + poison * 0.08) : 0;
    $('vigHeart').classList.toggle('on', hp > 0 && hp <= 2 && !over);
    if (hp <= 2 && hp > 0 && G.lastHp > 2 && !over) sfx.heart();
    G.lastHp = hp;
    if (poison > 0 && G.gstat) G.gstat.everPoisoned = true;
  }
  tr.querySelector('.hp').style.left = CLIP_X[Math.max(0, Math.min(5, RULES.MAX_HP - hp))] * 100 + '%';
  tr.querySelector('.po').style.left = CLIP_X[Math.max(0, Math.min(5, poison))] * 100 + '%';
}

function tavernComplete(v) {
  const seats = v.players.filter(p => !p.out).map(p => p.seat), a = v.assign;
  return a.length === seats.length + 1 && a.every(x => x != null) && a.filter(x => x === -1).length === 1 && seats.every(i => a.filter(x => x === i).length === 1);
}
function renderStatus() {
  const v = G.view, my = v.seat;
  const st = $('status'), txt = $('statusText'), btn = $('btnAction'), alt = $('btnAlt');
  st.style.top = L.statusY + 'px'; st.style.height = L.statusH + 'px';
  if (L.land) { st.style.left = (L.left + L.hcW + 12) + 'px'; st.style.right = '52px'; } else { st.style.left = '0px'; st.style.right = '0px'; }
  btn.classList.add('hide'); btn.classList.remove('pulse'); alt.classList.add('hide');
  const isMe = (seat) => seat === my && !v.spectator;
  const nm = (seat) => esc(v.names[seat]);
  const ph = v.phase;
  const showBtn = (label, enabled, fn, pulse = true) => { btn.textContent = label; btn.classList.remove('hide'); btn.disabled = !enabled; btn.classList.toggle('pulse', enabled && pulse); btn.onclick = fn; };
  const showAlt = (label, fn) => { alt.textContent = label; alt.classList.remove('hide'); alt.onclick = fn; };
  if (ph === 'pick') {
    txt.innerHTML = isMe(v.pickQueue[0]) ? '<b>Choose your character</b>' : `${nm(v.pickQueue[0])} is choosing a character…`;
    if (isMe(v.pickQueue[0])) showBtn('Choose', true, openPick);
  } else if (ph === 'setting' && isMe(v.setter)) {
    const left = v.cups.filter(c => !c.slots[my]).length;
    if (left && v.me.handCards.length) {
      txt.innerHTML = G.sel ? 'Now tap a glowing spot by a cup' : `<b>Your turn.</b> Drag a card to each empty cup (${left} left)${v.strict ? '. No take-backs' : ''}`;
    } else txt.innerHTML = v.strict ? '<b>Cups are spiked.</b> No take-backs now' : '<b>Cups are spiked.</b> Tap a card to take it back';
    showBtn('Done', v.canFinish, () => { if (doAction({ type: 'doneSetting' })) { sfx.flip(); buzz(15); } });
    if (canGift()) showAlt('Gift a Heal', giftHeal);
  } else if (ph === 'setting') {
    txt.innerHTML = `${nm(v.setter)} is spiking the cups…`;
  } else if (ph === 'dosing' && isMe(v.chooser)) {
    txt.innerHTML = G.sel ? 'Now tap a glowing spot by a cup' : '<b>Add a dose.</b> Put one of your cards by any cup, or skip';
    showBtn('Skip', true, () => { if (doAction({ type: 'skipDose' })) sfx.card(); }, false);
  } else if (ph === 'dosing') {
    txt.innerHTML = `${nm(v.chooser)} is adding a dose…`;
  } else if (ph === 'choosing' && isMe(v.chooser)) {
    if (G.tasting) txt.innerHTML = '<b>Taster:</b> tap a cup to taste it';
    else if (v.mode === 'classic') {
      const n = ['serve', 'drink', 'dump'].filter(k => v.choices[k] != null).length;
      txt.innerHTML = n < 3 ? `<b>Pick your fate.</b> Swipe a cup ${ico('up')} to ${esc(v.opp.name)}, ${ico('down')} to you, tip one sideways to dump` : `<b>Ready?</b> Swipe or tip to change`;
    } else {
      const done = tavernComplete(v);
      txt.innerHTML = done ? '<b>Ready?</b> Tap a cup to change who gets it' : '<b>Hand out the cups.</b> Tap a cup to pick who drinks it. Tip one sideways to dump it.';
    }
    const ready = v.mode === 'classic' ? ['serve', 'drink', 'dump'].every(k => v.choices[k] != null) : tavernComplete(v);
    showBtn(v.mode === 'classic' ? 'Pick your fate!' : 'Serve them!', ready && !G.tasting, () => { if (doAction({ type: 'pickFate' })) buzz(25); });
    if (canTaste()) showAlt(G.tasting ? 'Cancel' : 'Taste a cup', () => { G.tasting = !G.tasting; sfx.pick(); render(); });
  } else if (ph === 'choosing') {
    txt.innerHTML = `${nm(v.chooser)} is choosing who drinks what…`;
  } else if (ph === 'trick') {
    txt.innerHTML = isMe(v.trickster) ? '<b>Trickster:</b> trade your cup?' : `${nm(v.trickster)} the Trickster may trade cups…`;
    if (isMe(v.trickster)) showBtn('Decide', true, openTrick);
  } else if (ph === 'reveal') {
    txt.innerHTML = '';
  } else if (ph === 'over') {
    const won = v.winners.includes(my) && !v.spectator;
    txt.innerHTML = won ? '<b>You win!</b>' : `${v.winners.map(nm).join(' & ')} win${v.winners.length > 1 ? '' : 's'}.`;
  }
}

// ------------------------------------------------------------------ input
function canSet() { const v = G.view; return v && !v.spectator && !G.busy && v.phase === 'setting' && v.setter === v.seat; }
function canDose() { const v = G.view; return v && !v.spectator && !G.busy && v.phase === 'dosing' && v.chooser === v.seat; }
function canChoose() { const v = G.view; return v && !v.spectator && !G.busy && v.phase === 'choosing' && v.chooser === v.seat; }
const canPlace = () => canSet() || canDose();
function canTaste() { const v = G.view; return canChoose() && v.rules.ABILITIES && v.me.ability === 'taster' && !v.me.used.taster; }
function canGift() {
  const v = G.view; if (!canSet() || !v.teams || v.me.used.gift) return false;
  const partner = v.players.find(p => p.seat !== v.seat && v.teams[p.seat] === v.teams[v.seat]);
  return partner && !partner.out && v.me.handCards.some(c => c.t === 'heal');
}
function giftHeal() {
  const v = G.view, heal = v.me.handCards.find(c => c.t === 'heal');
  const partner = v.players.find(p => p.seat !== v.seat && v.teams[p.seat] === v.teams[v.seat]);
  const body = sheet(`<h2>Gift a Heal?</h2><p>Give ${esc(partner.name)} a Heal card right now (+2 health). You can do this once per game.</p>
    <div class="btns"><button class="btn gold" id="gYes">Gift it</button><button class="btn ghost" id="gNo">Not now</button></div>`);
  body.querySelector('#gYes').onclick = () => { closeSheet(); doAction({ type: 'gift', card: heal.id }); };
  body.querySelector('#gNo').onclick = closeSheet;
}
function abilityInfo(seat) {
  const v = G.view; if (!v) return;
  const p = v.players[seat], a = p.ability && ABILITIES[p.ability];
  toast(a ? `${seat === v.seat ? 'You' : p.name}: ${a.name}. ${a.desc}${p.used[p.ability] ? ' (used)' : ''}` : `${p.name}${p.out ? ' is out' : ''}`, 3200);
}
// Choose a character (abilities on)
function openPick() {
  const v = G.view; if (!v || v.phase !== 'pick' || v.pickQueue[0] !== v.seat || v.spectator) return;
  const taken = new Set(v.players.map(p => p.ability).filter(Boolean));
  const body = sheet(`<h2>Choose your character</h2><div class="abil-list">${Object.entries(ABILITIES).map(([id, a]) => `<button class="abil-pick ${taken.has(id) ? 'taken' : ''}" data-a="${id}"><img src="${cardImg(a.card)}" alt="">${ico(id, 'big')}<span><b>${a.name}</b><small>${a.desc}</small>${taken.has(id) ? '<i>Taken</i>' : ''}</span></button>`).join('')}</div>`, { dismiss: false, kind: 'pick' });
  body.querySelectorAll('.abil-pick').forEach(b => b.onclick = () => {
    if (b.classList.contains('taken')) { sfx.error(); return; }
    closeSheet(); if (doAction({ type: 'ability', id: b.dataset.a })) { sfx.trophy(); toast(`You are the ${ABILITIES[b.dataset.a].name}`); }
  });
}
// The Trickster's choice
function openTrick() {
  const v = G.view; if (!v || v.phase !== 'trick' || v.trickster !== v.seat || v.spectator) return;
  const targets = v.mode === 'classic' ? [v.chooser] : v.players.filter(p => !p.out && p.seat !== v.seat).map(p => p.seat);
  const cupOf = (seat) => { const i = v.mode === 'classic' ? (seat === v.setter ? v.choices.serve : v.choices.drink) : v.assign.indexOf(seat); return i >= 0 ? v.cupNames[i] : null; };
  const mine = cupOf(v.seat);
  const body = sheet(`<h2>Trickster</h2><p>You were handed the <b>${esc(cap(mine))}</b>. Trade it for someone else's cup before the reveal? You can only do this once.</p>
    <div class="btns">${targets.map(t => `<button class="btn" data-t="${t}">Take ${esc(v.names[t])}'s ${esc(cap(cupOf(t)))}</button>`).join('')}<button class="btn gold" data-t="keep">Keep my cup</button></div>`, { dismiss: false, kind: 'trick' });
  body.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { closeSheet(); doAction({ type: 'trick', with: b.dataset.t === 'keep' ? null : +b.dataset.t }); sfx.pick(); });
}
const cap = (x) => (x ? x[0].toUpperCase() + x.slice(1) : 'cup');
// Tavern: tap a cup to hand it to someone
function openAssign(i) {
  const v = G.view;
  const seats = v.players.filter(p => !p.out).map(p => p.seat);
  const holder = (seat) => { const k = v.assign.indexOf(seat); return k >= 0 && k !== i ? ` <small>(has the ${cap(v.cupNames[k])})</small>` : ''; };
  const dumpAt = v.assign.indexOf(-1);
  const body = sheet(`<h2>Who drinks the ${esc(cap(v.cupNames[i]))}?</h2><div class="btns">
    ${seats.map(seat => `<button class="btn assign-btn" data-to="${seat}"><span class="dot" style="background:${colorOf(seat)}"></span>${seat === v.seat ? 'You' : esc(v.names[seat])}${holder(seat)}</button>`).join('')}
    <button class="btn ghost" data-to="-1">Dump it${dumpAt >= 0 && dumpAt !== i ? ` <small>(instead of the ${cap(v.cupNames[dumpAt])})</small>` : ''}</button>
    ${v.assign[i] != null ? '<button class="btn ghost" data-to="clear">Clear</button>' : ''}</div>`, { kind: 'assign' });
  body.querySelectorAll('[data-to]').forEach(b => b.onclick = () => {
    closeSheet();
    const to = b.dataset.to === 'clear' ? null : +b.dataset.to;
    if (doAction({ type: 'assign', cup: i, to })) { to == null ? sfx.card() : sfx.slide(); buzz(10); }
  });
}
// After animations: open any choice that's waiting on me
function prompts() {
  const v = G.view; if (!v || v.spectator || current !== 'game' || G.busy || $('sheet').classList.contains('show')) return;
  if (v.phase === 'pick' && v.pickQueue[0] === v.seat) openPick();
  else if (v.phase === 'trick' && v.trickster === v.seat) openTrick();
  if (v.phase !== 'choosing') G.tasting = false;
}

function wireCard(e) {
  let st = null, lp = null, peeking = false;
  e.addEventListener('pointerdown', (ev) => {
    unlockAudio();
    const w = e._where;
    if (!w || !G.view) return;
    if (w.kind === 'slot' && w.rel === 'me') { // take back a card placed this turn
      if (canSet() && G.view.placedThisTurn.includes(e.dataset.id)) {
        if (G.view.strict) { toast('No take-backs on ' + (LEVELS[G.view.level] || LEVELS.hard).name); buzz(20); return; }
        if (doAction({ type: 'unplace', cup: w.cup })) { sfx.card(); buzz(8); }
      }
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
      if (!canPlace()) { st = null; return; }
      st.drag = true; e.classList.add('dragging'); G.sel = null; sfx.pick();
      document.querySelectorAll('.card.sel').forEach(x => x.classList.remove('sel'));
    }
    if (st.drag) {
      const vx = ev.clientX - (st.lx ?? ev.clientX); st.lx = ev.clientX;
      st.tilt = (st.tilt || 0) * 0.75 + Math.max(-16, Math.min(16, vx * 1.6)) * 0.25; // sways with the finger, settles when still
      put(e, ev.clientX, ev.clientY - L.hh * 0.35, L.hw * 1.12, st.tilt, 60);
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
      if (t != null && doAction({ type: canDose() ? 'dose' : 'place', cup: t, card: s.id })) { sfx.place(); buzz(12); landPuff(t); }
      else render();
      return;
    }
    if (!cancel) { // tap = select
      if (!canPlace()) { if (G.view.phase !== 'over') toast(canChoose() ? 'Choose with the cups' : 'Hold a card to see it up close'); return; }
      G.sel = G.sel === s.id ? null : s.id; sfx.pick(); render();
    }
  };
  e.addEventListener('pointerup', (ev) => end(ev, false));
  e.addEventListener('pointercancel', (ev) => end(ev, true));
}

function dropTarget(x, y) {
  const v = G.view; let best = null, bd = 1e9;
  for (let i = 0; i < v.cups.length; i++) {
    if (v.cups[i].slots[v.seat]) continue;
    const s = slotCenter(i, 'me'), r = cupRect(i);
    const inCol = x > r.x - L.gap / 2 && x < r.x + r.w + L.gap / 2 && y > r.y - L.ch * 0.2 && y < s.y + L.sh * 0.8;
    const d = Math.hypot(x - s.x, y - s.y);
    if ((inCol || d < L.sw * 1.1) && d < bd) { bd = d; best = i; }
  }
  return best;
}

// a little puff of table dust where a card lands under a cup
function landPuff(i) {
  if (!L) return; const sc = slotCenter(i, 'me');
  burst(sc.x, sc.y + L.sh * 0.42, { count: 14, colors: ['#e9c46a', '#b08a52', '#f3e2b3'], speed: [0.6, 2.2], gravity: -0.01, size: [1.5, 3], life: [22, 40], jitter: L.sw * 0.4, dir: -Math.PI / 2, spread: 1.4 });
}
function placeSel(i) {
  if (!canPlace() || !G.sel) return;
  if (G.view.cups[i].slots[G.view.seat]) { toast('You already have a card there'); return; }
  const id = G.sel; G.sel = null;
  if (doAction({ type: canDose() ? 'dose' : 'place', cup: i, card: id })) { sfx.place(); buzz(12); landPuff(i); }
}

function spill(i, rot) {
  const r = cupRect(i), sd = Math.sign(rot) || 1;
  burst(r.x + r.w / 2 + sd * r.w * 0.5, r.y + r.h * 0.35, { count: 16, colors: [i === 2 ? '#a02424' : '#b07a3a', '#d9a35a', '#7a4a20'], shape: 'drop', speed: [1, 3.2], gravity: 0.3, size: [2, 4], life: [24, 44], dir: Math.PI / 2 + sd * 0.7, spread: 0.6 });
}
// Which way a dumped cup leans: the way you tipped it (right if tapped)
function tiltOf(i) { return (G.tilt && G.tilt[i]) || 45; }
const TIP = 45, TIP_AT = 22; // full tip, and how far you must tip it to dump

function wireCup(cup, i) {
  let st = null;
  const rect = () => cupRect(i);
  const show = (dy, rot) => { const r = rect(); cup.style.zIndex = 9; cup.style.transform = `translate(${r.x}px, ${r.y + dy}px) rotate(${rot}deg)${Math.abs(rot) >= TIP_AT ? ' scale(.86)' : ''}`; };
  cup.addEventListener('pointerdown', (ev) => {
    unlockAudio();
    if (canPlace() && G.sel) { placeSel(i); return; }
    if (!canChoose()) return;
    if (G.tasting) { G.tasting = false; if (doAction({ type: 'taste', cup: i })) { sfx.cure(); buzz(15); } return; }
    st = { x: ev.clientX, y: ev.clientY, axis: null, rot: 0, buzzed: false };
    try { cup.setPointerCapture(ev.pointerId); } catch (_) {}
  });
  cup.addEventListener('pointermove', (ev) => {
    if (!st) return;
    const dx = ev.clientX - st.x, dy = ev.clientY - st.y;
    if (!st.axis && Math.hypot(dx, dy) > 8) {
      st.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : (G.view.mode === 'classic' ? 'y' : 'none');
      if (st.axis !== 'none') { cup._drag = true; cup.classList.add('tipping'); }
    }
    if (st.axis === 'x') {          // tip the cup over, following the finger
      st.rot = Math.max(-TIP, Math.min(TIP, dx * 0.6));
      show(0, st.rot);
      const past = Math.abs(st.rot) >= TIP_AT;
      cup.classList.toggle('will-dump', past);
      if (past && !st.buzzed) { st.buzzed = true; buzz(6); } else if (!past) st.buzzed = false;
      if (past && Math.random() < 0.35) { const r = rect(), sd = Math.sign(st.rot); burst(r.x + r.w / 2 + sd * r.w * 0.42, r.y + r.h * 0.3, { count: 2, colors: [i === 2 ? '#a02424' : '#b07a3a', '#d9a35a'], shape: 'drop', speed: [0.5, 1.5], gravity: 0.25, size: [2, 3.5], life: [20, 34], dir: Math.PI / 2 + sd * 0.4, spread: 0.3 }); }
    } else if (st.axis === 'y') {   // slide toward a player
      show(Math.max(-L.ch * 0.45, Math.min(L.ch * 0.45, dy)), 0);
    }
  });
  const end = (ev, cancel) => {
    if (!st) return;
    const s = st; st = null;
    const dy = ev.clientY - s.y;
    cup._drag = false; cup.classList.remove('tipping', 'will-dump');
    if (cancel) { render(); return; }
    const v = G.view;
    if (v.mode === 'tavern') {
      if (s.axis === 'x' && Math.abs(s.rot) >= TIP_AT) {
        (G.tilt ||= {})[i] = Math.sign(s.rot) * TIP;
        if (doAction({ type: 'assign', cup: i, to: -1 })) { sfx.pour(); buzz(12); spill(i, s.rot); } else render();
      } else if (!s.axis) openAssign(i);
      else render();
      return;
    }
    const cur = v.choices.serve === i ? 'serve' : v.choices.drink === i ? 'drink' : v.choices.dump === i ? 'dump' : null;
    let what;
    if (s.axis === 'x') {
      if (Math.abs(s.rot) < TIP_AT) { render(); return; }   // not tipped far enough: it rights itself
      (G.tilt ||= {})[i] = Math.sign(s.rot) * TIP;
      what = 'dump'; spill(i, s.rot);
    } else if (s.axis === 'y' && dy < -24) what = 'serve';  // toward the setter (they sit at the top)
    else if (s.axis === 'y' && dy > 24) what = 'drink';      // toward me
    else if (s.axis === 'y') { render(); return; }
    else { what = cur ? null : 'dump'; if (what === 'dump' && G.tilt) delete G.tilt[i]; } // tap: dump, or clear a mark
    if (doAction({ type: 'mark', cup: i, what })) { what === 'dump' ? sfx.pour() : what ? sfx.slide() : sfx.card(); buzz(10); } else render();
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

function showDiscards(seat) {
  const v = G.view; if (!v) return;
  const p = v.players[seat], mine = seat === v.seat && !v.spectator;
  const counts = {}; CARD_TYPES.forEach(t => { counts[t] = 0; }); p.discard.forEach(t => counts[t]++);
  const deck = v.rules.DECK || RULES.DECK;
  const ab = p.ability ? `<p class="muted"><b>${ABILITIES[p.ability].name}:</b> ${ABILITIES[p.ability].desc}${p.used[p.ability] ? ' (used)' : ''}</p>` : '';
  sheet(`<h2>${mine ? 'Your' : esc(p.name) + "'s"} discards</h2>${ab}
    <div class="discards">${CARD_TYPES.map(t => `<div class="${counts[t] ? '' : 'zero'}"><img src="${cardImg(t)}" alt="">${CARD_INFO[t][0]} ×${counts[t]}</div>`).join('')}</div>
    <p class="unseen">Not discarded yet: ${CARD_TYPES.map(t => `${CARD_INFO[t][0]} ${Math.max(0, deck[t] - counts[t])}`).join(' · ')}</p>
    <p class="muted">${p.out ? 'Out of the game · ' : ''}${p.deck} in deck · ${p.hand} in hand${p.removed ? ` · ${p.removed} removed from the game` : ''}</p>
    <div class="btns"><button class="btn" data-close>Close</button></div>`).querySelector('[data-close]').onclick = closeSheet;
}

// ------------------------------------------------------------------ event playback
function trackerCenter(rel) { const r = barGeom(rel).tr; return { x: r.x + r.w / 2, y: r.y + r.h / 2, r }; }
function floatText(rel, text, cls, delay = 0) {
  setTimeout(() => {
    const c = trackerCenter(rel);
    const f = document.createElement('div');
    f.className = 'float ' + cls; f.innerHTML = text;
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
  const my = v.seat, rel = relOf;
  const you = (seat) => (seat === my && !v.spectator ? 'You' : v.names[seat]);
  if (e.kind === 'start') {
    if (!G.view) { G.view = v; render(true); }
    if (G.hideHands) await shuffleAndDeal();
    const sub = [];
    if (v.match) sub.push(v.n === 2 ? `Game ${v.match.game} · ${v.match.wins[my]}–${v.match.wins[1 - my]}` : `Game ${v.match.game}`);
    if (v.teams) sub.push('Teams');
    for (const id of (v.rules && v.rules.variants) || []) sub.push(VARIANTS[id].name);
    const first = v.spectator ? `${v.names[e.setter]} goes first` : e.setter === my ? 'You go first' : `${v.names[e.setter]} goes first`;
    banner(first, sub.join(' · ') || 'They always poison the Chalice');
    sfx.turn();
    if (G.mode === 'ai' && !G.tut) { const seat = [...G.aiSeats][0]; const P = personaOf(seat); if (P.quips.hi) setTimeout(() => say(relOf(seat), pickOne(P.quips.hi)), 900); }
    await wait(1300);
  } else if (e.kind === 'set') {
    if (e.setter !== my) sfx.card();
  } else if (e.kind === 'turn') {
    if (G.view) {
      if (v.spectator) banner(`${v.names[e.setter]}'s turn`, 'Spiking the cups');
      else banner(e.setter === my ? 'Your turn' : `${v.names[e.setter]}'s turn`, e.setter === my ? 'Spike the cups' : 'Get ready to pick your fate');
      sfx.turn();
      if (G.view.me.hp <= 2) setTimeout(() => sfx.heart(), 400);
      await wait(500);
    }
  } else if (e.kind === 'tick') {
    const r = rel(e.seat);
    sfx.tick(); buzz(30);
    floatText(r, `−${e.dmg} ${ico('heart')} poison`, 'pois');
    hurt(r);
    const c = trackerCenter(r);
    FX.poison(c.x, c.y); shake(board, 1);
    if (r === 'me') flash('rgba(150,80,255,.8)', 700);
    G.log.unshift({ tick: true, who: you(e.seat), dmg: e.dmg });
    $('btnLog').classList.add('dot');
    setTracker(r, e.hp, G.view.players[e.seat].poison);
    await wait(1200);
  } else if (e.kind === 'round') {
    await playRound(e, v);
  } else if (e.kind === 'picked') {
    const mine = e.abilities[my];
    if (!v.spectator && mine) banner(`You are the ${ABILITIES[mine].name}`, ABILITIES[mine].desc);
    else banner('Characters chosen', 'Tap a name to see their power');
    sfx.trophy(); G.view = v; render();
    await wait(1700);
  } else if (e.kind === 'dosed') {
    if (e.seat !== my || v.spectator) { sfx.place(); if (e.cup != null) toast(`${you(e.seat)} added a dose to the ${cap(v.cupNames[e.cup])}`); }
  } else if (e.kind === 'taste') {
    const r = cupRect(e.cup); FX.purify(r.x + r.w / 2, r.y + r.h / 2);
    if (e.seat !== my || v.spectator) { sfx.cure(); toast(`${you(e.seat)} tasted the ${cap(v.cupNames[e.cup])}`); }
  } else if (e.kind === 'trick') {
    if (e.with != null) {
      banner('Trickster!', `${you(e.seat)} traded cups with ${e.with === my && !v.spectator ? 'you' : v.names[e.with]}`);
      sfx.riffle(); shake(board, 1);
      G.view = v; render();
      await wait(1300);
    }
  } else if (e.kind === 'gift') {
    const r = relOf(e.to), c = trackerCenter(r);
    FX.heal(c.x, c.y); sfx.heal();
    floatText(r, `+${e.gained} ${ico('heart')} gift`, 'good');
    toast(`${you(e.seat)} gave ${e.to === my && !v.spectator ? 'you' : v.names[e.to]} a Heal`);
    setTracker(r, e.hp, G.view.players[e.to].poison);
    await wait(900);
  } else if (e.kind === 'out') {
    const r = relOf(e.seat);
    banner(`${you(e.seat)} ${e.seat === my && !v.spectator ? 'are' : 'is'} out!`, e.reason === 'poison' ? 'Poisoned' : 'Out of health');
    sfx.lose(); shake(board, 2);
    const c = trackerCenter(r); FX.acid(c.x, c.y);
    await wait(1400);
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
  if (fx.hp < 0) bits.push(`−${-fx.hp} ${ico('heart')}`);
  if (fx.hp > 0) bits.push(`+${fx.hp} ${ico('heart')}`);
  if (fx.cured) bits.push('Cured');
  else if (fx.poison > 0) bits.push(`+${fx.poison} ${ico('skull')}`);
  if (!bits.length) return ['No effect', 'meh'];
  return [bits.join(' '), fx.hp < 0 ? 'bad' : fx.poison > 0 ? 'pois' : 'good'];
}

async function playRound(e, v) {
  const my = v.seat, rel = relOf;
  const cupNames = e.cupNames || v.cupNames;
  const shown = [];
  const you = (seat) => (seat === my && !v.spectator ? 'You' : v.names[seat]);
  const entry = { turn: v.turn, setter: you(e.setter), rows: [] };
  $('statusText').innerHTML = ''; $('btnAction').classList.add('hide');
  $('coach').classList.add('hide');
  const hpNow = G.view.players.map(p => p.hp), poNow = G.view.players.map(p => p.poison);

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
      el.classList.add('rv', owner === my && !v.spectator ? 'own-me' : 'own-opp');
      if (!el.querySelector('.tag')) { const tg = document.createElement('span'); tg.className = 'tag'; el.appendChild(tg); }
      el.querySelector('.tag').textContent = owner === my && !v.spectator ? 'YOURS' : short(v.names[owner]);
      setTimeout(() => { el.classList.remove('down'); if (el._pos) put(el, el._pos.cx, el._pos.cy, el._pos.w * 1.08, 0, 9); }, k * 120);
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
    const row = { role: r.role, cup: cupNames[r.cup], who: r.seat == null ? null : you(r.seat), cards: cards.map(({ c, owner }, k) => ({ t: c.t, mine: owner === my, x: fates[k] })), txt, cls };
    entry.rows.push(row);

    if (r.role === 'dump') {
      sfx.pour(); setTimeout(() => sfx.splash(), 250);
      const side = tiltOf(r.cup) < 0 ? -1 : 1;
      if (cup) { cup.style.transform = `translate(${rc.x}px, ${rc.y}px) rotate(${side * 95}deg)`; }
      FX.splash(rc.x + rc.w * (side < 0 ? 0.1 : 0.9), rc.y + rc.h * 0.35, r.cup === 2 ? '#8a1e1e' : '#9a5a2a');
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
    const fx = r.fx, isMe = who === 'me' && !v.spectator;
    if (G.gstat && r.seat !== my) { // for trophies: what my cards did to them
      G.gstat.myPoisonsDrunk += cards.filter(({ c, owner }, k) => owner === my && c.t === 'poison' && !fates[k]).length;
      if (cupNames[r.cup] === 'chalice' && fx.poison > 0) G.gstat.chaliceTrap = true;
    }
    const bits = [];
    if (fx.purified) {
      bits.push(['Purified', 'meh']); sfx.purify(); FX.purify(tc.x, tc.y);
      if (isMe) flash('rgba(200,245,255,.7)', 500);
    } else {
      if (fx.hp < 0) {
        bits.push([`−${-fx.hp} ${ico('heart')}`, 'bad']); sfx.acid(); FX.acid(tc.x, tc.y); hurt(who); buzz(isMe ? 60 : 30);
        shake(board, isMe ? (fx.hp <= -3 ? 3 : 2) : 1);
        if (isMe) flash('rgba(255,40,30,.85)', 650);
      }
      if (fx.hp > 0) { bits.push([`+${fx.hp} ${ico('heart')}`, 'good']); setTimeout(() => sfx.heal(), 60); FX.heal(tc.x, tc.y); if (isMe && !fx.cured) flash('rgba(90,255,140,.6)', 600); }
      if (fx.cured) { bits.push(['Cured!', 'good']); setTimeout(() => sfx.cure(), 200); FX.cure(tc.x, tc.y); if (isMe) flash('rgba(255,150,220,.6)', 600); }
      else if (fx.poison > 0) { bits.push([`+${fx.poison} ${ico('skull')}`, 'pois']); setTimeout(() => sfx.poison(), 150); FX.poison(tc.x, tc.y); buzz(25); if (isMe && fx.hp >= 0) flash('rgba(150,80,255,.8)', 700); }
      if (!bits.length) {
        const types = r.cards.filter(Boolean).map(c => c.t);
        bits.push([types.includes('heal') && types.includes('acid') ? 'Cancelled out' : 'No effect', 'meh']); sfx.nothing(); FX.nothing(tc.x, tc.y);
      }
    }
    bits.forEach(([t, c], k) => floatText(who, (isMe ? 'You ' : '') + t, c, k * 380));
    hpNow[r.seat] += fx.hp; poNow[r.seat] += fx.poison;
    const hpAfter = hpNow[r.seat], poAfter = poNow[r.seat];
    setTimeout(() => setTracker(who, hpAfter, poAfter), 150);
    const NOTE = { brute: `${ico('brute')} Brute! +1 damage`, poisoner: `${ico('poisoner')} Poisoner! +1 ${ico('skull')}`, monk: `${ico('monk')} Monk: +1 ${ico('heart')}`, alchemist: `${ico('alchemist')} Alchemist: +1 ${ico('heart')}` };
    (fx.notes || []).forEach((n, k) => floatText(who, NOTE[n], n === 'monk' || n === 'alchemist' ? 'good' : 'pois', 700 + k * 380));
    await tw(950);
    cup && cup.classList.remove('spot');
  }
  els.forEach((el, id) => { if (id.startsWith('cup')) el.classList.remove('spot'); });
  G.log.unshift(entry);
  $('btnLog').classList.add('dot');
  // used cards go to their owners' discard piles
  await tw(250);
  shown.forEach(({ el, owner }, k) => {
    const ro = rel(owner), d = ro === 'me' || ro === 'opp' ? barGeom(ro).disc : barGeom(ro).tr;
    setTimeout(() => { el.classList.remove('rv', 'x'); put(el, d.x + d.w / 2, d.y + d.h / 2, d.w, 0, 30); el.style.opacity = '0.0'; }, k * 60);
  });
  for (const r of e.results) { const cup = els.get('cup' + r.cup); if (cup) { cup.classList.add('gone'); } }
  await wait(550);
  shown.forEach(({ el, c }) => { el.remove(); els.delete(c.id); });
  coachRound();
  aiQuip(e, v);
}

function gameOver(v) {
  if (v.spectator) {
    sfx.win(); confetti(60);
    sheet(`<div class="result-big">${esc(v.names[v.winner])} wins!</div><p>${v.reason === 'poison' ? 'Poisoned out.' : 'Out of health.'}</p><p class="muted">You're watching. Stay for the next game, or leave.</p>
      <div class="btns"><button class="btn ghost" id="btnOverMenu">Leave</button></div>`, { kind: 'over' }).querySelector('#btnOverMenu').onclick = () => { closeSheet(); leaveNet(); show('menu'); };
    return;
  }
  const win = v.winners.includes(v.seat);
  const multi = v.n > 2;
  const loserName = win ? v.opp.name : 'You';
  let why = v.reason === 'poison' ? (win ? `${esc(loserName)} succumbed to the poison.` : 'The poison got you.') : (win ? `${esc(loserName)} is out of health.` : "You're out of health.");
  if (multi) why = v.teams ? (win ? 'Your team is the last one standing.' : `${v.winners.map(i => esc(v.names[i])).join(' & ')} outlasted your team.`) : (win ? 'Last one standing!' : `${esc(v.names[v.winner])} is the last one standing.`);
  win ? sfx.win() : sfx.lose(); buzz(win ? 30 : 60);
  if (win) { confetti(); } else { board.classList.add('lost'); flash('rgba(120,0,0,.9)', 1200); }
  const online = G.mode === 'host' || G.mode === 'guest';
  const m = v.match, need = m ? Math.ceil(m.bestOf / 2) : 0;
  const matchOver = !!m && Math.max(...m.wins) >= need;
  const matchWon = matchOver && m.wins[v.seat] >= need;
  let newTrophies = [];
  if (G.counted !== G.gid) {
    G.counted = G.gid;
    if (G.mode === 'ai' && !G.tut) { recordStat(win); saveHabits(G.state); }
    if (online && !multi) recordFriend(v.opp.name, win);
    if (!G.tut) newTrophies = Trophies.checkGame({
      solo: G.mode === 'ai', online, win, hp: v.me.hp, ...(G.gstat || {}), matchWon, variants: (v.rules && v.rules.variants) || [],
      persona: G.mode === 'ai' && G.state && !multi ? G.state.persona : null,
      level: G.mode === 'ai' && G.state ? ([...G.aiSeats].every(i => ((G.state.levels && G.state.levels[i]) || G.state.level) === 'expert') ? 'expert' : G.state.level) : null,
    });
    if (G.tut) finishTutorial();
  }
  if (G.mode === 'ai' && !G.tut) { const seat = v.winners.find(w => G.aiSeats.has(w)) ?? [...G.aiSeats][0]; setTimeout(() => say(relOf(seat), pickOne(win ? personaOf(seat).quips.lose : personaOf(seat).quips.win)), 700); }
  let head = win ? (v.teams ? 'Your team wins!' : 'You Win!') : 'You Lose', line2 = '';
  if (m) {
    line2 = multi ? 'Match: ' + v.players.map(p => `${p.seat === v.seat ? 'You' : esc(p.name)} ${m.wins[p.seat]}`).join(' · ') : `Match: ${m.wins[v.seat]}–${m.wins[1 - v.seat]}`;
    if (matchOver) head = matchWon ? 'Match won!' : 'Match lost';
  }
  const fr = online ? friendLine(v.opp.name) : '';
  const guestWaits = G.mode === 'guest' && multi;
  const btnText = guestWaits ? 'Ready' : m && !matchOver ? `Game ${m.game + 1}` : online ? 'Rematch' : 'Play again';
  const body = sheet(`<div class="result-big ${win ? '' : 'lose'}">${head}</div>
    <p>${why}${line2 ? `<br><b>${line2}</b>` : ''}</p>${fr ? `<p class="muted">${esc(fr)}</p>` : ''}<p class="muted" id="rematchNote"></p>
    <div class="btns"><button class="btn gold" id="btnRematch">${btnText}</button><button class="btn ghost" id="btnOverMenu">Main menu</button></div>`, { dismiss: false, kind: 'over' });
  body.querySelector('#btnRematch').onclick = () => rematch();
  body.querySelector('#btnOverMenu').onclick = () => confirmLeave(true);
  if (guestWaits) $('rematchNote').textContent = 'The host starts the next game.';
  else if (G.want[1 - v.seat] && online && !multi) $('rematchNote').textContent = `${v.opp.name} wants ${m && !matchOver ? 'the next game' : 'a rematch'}!`;
  newTrophies.forEach((t, i) => setTimeout(() => trophyPop(t), 1200 + i * 2600));
}

// Next game of a match (keeps the score), or a fresh match/game
function nextGameOpts(s) {
  const m = s.match, need = m ? Math.ceil(m.bestOf / 2) : 0;
  const cont = m && Math.max(...m.wins) < need;
  return {
    variants: (s.rules && s.rules.variants) || [],
    match: cont ? { bestOf: m.bestOf, wins: m.wins, game: m.game + 1 } : m ? { bestOf: m.bestOf, wins: Array(s.n).fill(0), game: 1 } : null,
    first: s.winner == null ? undefined : s.mode === 'classic' ? 1 - s.winner : (s.winner + 1) % s.n, // the loser (or the next seat) goes first
    teams: !!s.teams, players: s.n, level: s.pick || s.level, levels: s.levels,
  };
}

function rematch() {
  if (G.mode === 'ai') {
    const s = G.state, o = nextGameOpts(s);
    closeSheet();
    if (s.tutorial) { startSolo(null, { persona: 'barnaby' }); return; }
    startSolo(null, { ...o, personas: s.personas });
    return;
  }
  if (G.mode === 'host' && G.state && G.state.n > 2) { closeSheet(); hostNextGame(); return; }
  if (G.mode === 'guest' && G.view && G.view.n > 2) { G.net.send({ type: 'rematch' }); const n = $('rematchNote'); if (n) n.textContent = 'Ready! Waiting for the host…'; return; }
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
  const o = nextGameOpts(G.state);
  G.state = newGame([myName(), G.peerName || 'Friend'], o.first, { variants: o.variants, match: o.match });
  G.state.gid = Math.random().toString(36).slice(2);
  G.state.turnLimit = Settings.get('timer') || 0;
  pushState();
}

// ------------------------------------------------------------------ reactions, ledger, stats
const pickOne = (a) => a[Math.floor(Math.random() * a.length)];

function say(rel, text) {
  if (current !== 'game' || !L || !rel) return;
  const b = barGeom(rel).label;
  const el = document.createElement('div');
  el.className = 'bubble' + (rel === 'opp' ? ' down' : '');
  el.textContent = text;
  el.style.left = (b.x + 4) + 'px';
  el.style.top = (rel === 'me' ? b.y - 30 : rel === 'opp' ? b.y + L.lab + L.hcH * 0.55 : b.y + L.plab + L.podH + 4) + 'px';
  el.style.left = Math.min(b.x + 4, innerWidth - 180) + 'px';
  $('game').appendChild(el);
  sfx.pop();
  setTimeout(() => el.remove(), 2900);
}

function aiQuip(e, v) {
  if (G.mode !== 'ai' || G.tut || Math.random() > 0.45) return;
  const my = v.seat, bad = (r) => r && r.fx && (r.fx.hp < 0 || r.fx.poison > 0);
  const mine = e.results.find(r => r.seat === my);
  const ai = e.results.filter(r => r.seat != null && G.aiSeats.has(r.seat));
  let seat = null, line = null;
  if (bad(mine)) { seat = G.aiSeats.has(e.chooser) ? e.chooser : ai.length ? pickOne(ai).seat : null; if (seat != null) line = pickOne(personaOf(seat).quips.youHurt); }
  else {
    const hurt = ai.filter(bad), good = ai.filter(r => r.fx && (r.fx.hp > 0 || r.fx.cured));
    if (hurt.length) { seat = pickOne(hurt).seat; line = pickOne(personaOf(seat).quips.meHurt); }
    else if (good.length) { seat = pickOne(good).seat; line = pickOne(personaOf(seat).quips.meGood); }
  }
  if (line && G.view && !G.view.players[seat].out) setTimeout(() => say(relOf(seat), line), 300);
}

function openReactions() {
  const body = sheet(`<h2>Say something</h2><div class="reactions">${PHRASES.map((p, i) => `<button class="btn" data-i="${i}">${p}</button>`).join('')}</div>`, { kind: 'chat' });
  body.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
    closeSheet();
    const i = +b.dataset.i;
    if (Date.now() - G.lastChat < 1200) return;
    G.lastChat = Date.now();
    say('me', PHRASES[i]);
    if (G.net && G.mode === 'host') G.net.sendPlayers({ type: 'chat', i, seat: 0 });
    else if (G.net) G.net.send({ type: 'chat', i });
    else if (G.mode === 'ai' && Math.random() < 0.6) {
      const seat = pickOne([...G.aiSeats].filter(x => G.view && !G.view.players[x].out));
      const reply = i === 0 ? 'Cheers!' : i === 3 ? 'I have no idea what you mean.' : i === 1 ? "After you." : i === 2 ? 'Who, me?' : i === 5 ? 'Good game!' : null;
      if (reply && seat != null) setTimeout(() => say(relOf(seat), reply), 1100);
    }
  });
}
function gotChat(m) { if (PHRASES[m.i] && G.view) say(relOf(m.seat ?? G.view.opp.seat), PHRASES[m.i]); }

function openLedger() {
  $('btnLog').classList.remove('dot');
  const cup = (n) => `<img class="cupi" src="${cupImg(n)}" alt="">`;
  const card = (c) => `<img class="${c.mine ? 'me' : 'opp'}" src="${cardImg(c.t)}" alt="${c.t}" style="${c.x ? 'filter:grayscale(.9) brightness(.55)' : ''}">`;
  const html = G.log.length ? G.log.map(en => en.tick
    ? `<div class="lg-round lg-tick">${ico('skull')} ${esc(en.who)} took ${en.dmg} poison damage</div>`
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

function trophyPop(t) {
  $('trophyName').textContent = 'Trophy: ' + t.name;
  $('trophyReward').textContent = Trophies.rewardText(t);
  $('trophyPop').classList.add('show'); sfx.trophy(); buzz(20);
  setTimeout(() => $('trophyPop').classList.remove('show'), 2300);
}
function loadHabits() { try { return JSON.parse(localStorage.getItem(HABITS_KEY)) || {}; } catch (_) { return {}; } }
function saveHabits(s) {
  if (!s || !s._mem) return;
  noteRounds(s);
  const mine = s._mem.cup[0] || {};
  // keep it recent: halve old counts once a cup has a lot of history
  for (const k in mine) if (mine[k].n > 80) for (const t in mine[k]) mine[k][t] = Math.round(mine[k][t] / 2);
  try { localStorage.setItem(HABITS_KEY, JSON.stringify(mine)); } catch (_) {}
}
function friends() { try { return JSON.parse(localStorage.getItem(FRIENDS_KEY)) || {}; } catch (_) { return {}; } }
function recordFriend(name, win) {
  const f = friends(), k = (name || 'friend').toLowerCase();
  const r = f[k] || { name, w: 0, l: 0 };
  r.name = name; win ? r.w++ : r.l++; f[k] = r;
  try { localStorage.setItem(FRIENDS_KEY, JSON.stringify(f)); } catch (_) {}
}
function friendLine(name) {
  const r = friends()[(name || '').toLowerCase()];
  return r && r.w + r.l ? `You vs ${r.name}: ${r.w} won, ${r.l} lost` : '';
}

// ------------------------------------------------------------------ online
const myName = () => (Settings.get('name') || '').trim() || 'Player';

function leaveNet() {
  G.epoch++;
  if (G.net) { G.net.close(); G.net = null; }
  clearTimeout(G.aiTimer); clearTimeout(G.nextTimer);
  G.queue = []; G.state = null; G.view = null; G.gid = null; G.want = [false, false];
  G.watchers.clear(); G.tut = null; G.aiSeats = new Set(); G.seatOf = new Map(); G.lobby = []; G.tasting = false; G.deadlineLocal = 0; G.timerKey = '';
  $('coach').classList.add('hide'); $('timer').classList.add('hide'); $('chip').classList.add('hide');
}

async function hostGame() {
  saveName();
  leaveNet();
  G.mode = 'host';
  G.seatOf = new Map(); G.lobby = [];
  const net = G.net = new Net();
  $('lobbyChoose').classList.add('hide'); $('lobbyHost').classList.remove('hide');
  $('hostCode').textContent = '····'; $('hostStatus').textContent = 'Opening a table…';
  $('btnHostStart').classList.add('hide');
  $('hostRules').innerHTML = rulesPickHTML(true, true); wireRulesPick($('hostRules'), lobbyStatus);
  try {
    const code = await net.host();
    if (G.net !== net) return;
    $('hostCode').textContent = code;
    lobbyStatus();
  } catch (err) {
    $('hostStatus').textContent = "Couldn't reach the matchmaking server. Check your connection and try again.";
    return;
  }
  net.onstatus = (st, id) => {
    if (st === 'watcher-left') { const n = G.watchers.get(id); G.watchers.delete(id); if (n && G.state) { toast(`${n} stopped watching`); render(); } }
    if (st !== 'lost') return;
    const seat = G.seatOf.get(id);
    if (!G.state) { // left the lobby
      G.lobby = G.lobby.filter(x => x.id !== id); G.seatOf.delete(id); net.players.delete(id);
      G.lobby.forEach((x, k) => G.seatOf.set(x.id, k + 1));
      lobbyStatus(); return;
    }
    if (G.state.n === 2) { showReconnect(); return; }
    const name = G.state.seats[seat] ? G.state.seats[seat].name : 'A player';
    toast(`${name} lost connection`, 3000);
    // a computer covers for them if they're not back soon
    setTimeout(() => { if (G.state && !net.isConnected(id) && !G.aiSeats.has(seat) && !G.state.seats[seat].out) { G.aiSeats.add(seat); toast(`The computer is playing for ${name}`); scheduleAI(); } }, 15000);
  };
  net.onmsg = (m, from) => {
    if (m.type === 'hello') {
      const name = (m.name || 'Friend').slice(0, 12);
      const pick = readRules($('hostRules'));
      // back after a dropped connection?
      let seat = G.seatOf.get(from);
      if (seat == null && G.state) {
        const free = [...G.seatOf.entries()].find(([id, st]) => !net.isConnected(id) && G.state.seats[st].name === name);
        if (free) { G.seatOf.delete(free[0]); seat = free[1]; G.seatOf.set(from, seat); }
      }
      const tableSize = G.state ? G.state.n : pick.players;
      if (seat == null && !G.state && G.lobby.length < tableSize - 1) { // a new player in the lobby
        G.lobby.push({ id: from, name }); seat = G.lobby.length; G.seatOf.set(from, seat);
      }
      if (seat == null) { // the table is full: they watch
        G.watchers.set(from, name);
        net.sendTo(from, { type: 'watch' });
        if (G.state) net.sendTo(from, { type: 'view', v: { ...makeView(G.state, 0, true), gid: G.state.gid, watchers: G.watchers.size } });
        toast(`${name} is watching`); if (G.state) render();
        return;
      }
      net.setGuest(from);
      if (seat === 1) G.peerName = name;
      if (G.state) {
        G.aiSeats.delete(seat);
        hideReconnect(); toast(`${name} is back`); pushState(); return;
      }
      sfx.pop();
      if (pick.players === 2 && !pick.teams) { hostStart(); return; } // two players: start right away
      lobbyStatus();
      net.sendPlayers({ type: 'lobby', names: [myName(), ...G.lobby.map(x => x.name)], size: tableSize });
      return;
    }
    const seat = G.seatOf.get(from);
    if (seat == null) return; // watchers can't play
    if (m.type === 'act') {
      if (!G.state) return;
      const err = applyAction(G.state, seat, m.a);
      if (err) { net.sendTo(from, { type: 'err', msg: err }); net.sendTo(from, { type: 'view', v: { ...makeView(G.state, seat), gid: G.state.gid } }); return; }
      if (m.a.type === 'place' || m.a.type === 'dose') sfx.place();
      if (m.a.type === 'mark' || m.a.type === 'assign') sfx.slide();
      pushState();
    } else if (m.type === 'rematch') {
      if (G.state && G.state.n > 2) { const n = $('rematchNote'); if (n) n.textContent = `${G.state.seats[seat].name} is ready`; return; }
      G.want[1] = true;
      const n = $('rematchNote'); if (n) n.textContent = `${G.peerName} wants a rematch!`;
      maybeStartRematch();
    } else if (m.type === 'chat') {
      gotChat({ i: m.i, seat });
      for (const [id] of G.seatOf) if (id !== from) net.sendTo(id, { type: 'chat', i: m.i, seat });
    } else if (m.type === 'bye') {
      if (G.state && G.state.n > 2) { // the rest play on; a computer takes their seat
        const name = G.state.seats[seat].name;
        G.seatOf.delete(from); net.players.delete(from);
        if (!G.state.seats[seat].out) { G.aiSeats.add(seat); scheduleAI(); }
        toast(`${name} left. The computer takes their seat.`, 3000);
      } else if (!G.state) { G.lobby = G.lobby.filter(x => x.id !== from); G.seatOf.delete(from); net.players.delete(from); G.lobby.forEach((x, k) => G.seatOf.set(x.id, k + 1)); lobbyStatus(); }
      else opponentLeft();
    }
  };
}

// The host's waiting room
function lobbyStatus() {
  if (G.mode !== 'host' || G.state || !G.net) return;
  const pick = readRules($('hostRules'));
  const size = pick.players, joined = G.lobby.length;
  const names = [myName(), ...G.lobby.map(x => x.name)];
  const bots = Math.max(0, size - 1 - joined);
  if (!G.net.code) return;
  if (size === 2 && !pick.teams) { $('hostStatus').textContent = 'Waiting for your friend…'; $('btnHostStart').classList.add('hide'); return; }
  $('hostStatus').innerHTML = `At the table: <b>${names.map(esc).join(', ')}</b>${bots ? `<br>${bots} computer player${bots > 1 ? 's' : ''} will fill the empty seat${bots > 1 ? 's' : ''}` : ''}`;
  $('btnHostStart').classList.remove('hide');
  $('btnHostStart').textContent = joined ? 'Start the game' : 'Start with computers';
}

function hostStart() {
  const pick = readRules($('hostRules'));
  Settings.set('bestOf', pick.bestOf); Settings.set('variants', pick.variants); Settings.set('timer', pick.timer); Settings.set('players', pick.players); Settings.set('teams', pick.teams); Settings.set('challenge', pick.level);
  const size = pick.teams ? 4 : pick.players;
  G.lobby = G.lobby.slice(0, size - 1);
  const humans = [myName(), ...G.lobby.map(x => x.name)];
  const pids = pickPersonas(Settings.get('persona') || 'barnaby', size - humans.length);
  const names = [...humans, ...pids.map(id => PERSONAS[id].name)];
  G.aiSeats = new Set(names.map((_, i) => i).filter(i => i >= humans.length));
  G.state = newGame(names, undefined, { variants: pick.variants, teams: pick.teams && size === 4, match: pick.bestOf > 1 ? { bestOf: pick.bestOf, wins: Array(size).fill(0), game: 1 } : null });
  G.state.personas = [...Array(humans.length).fill(null), ...pids];
  G.state.pick = pick.level;
  G.state.levels = seatLevels(G.state.personas, pick.level);
  G.state.level = topLevel(G.state.levels);
  G.state.gid = Math.random().toString(36).slice(2);
  G.state.turnLimit = pick.timer;
  if (size === 2 && G.peerName) { const fr = friendLine(G.peerName); if (fr) setTimeout(() => toast(fr, 3000), 1500); }
  resetBoard();
  show('game');
  pushState();
}

// Host: start the next game with the same table
function hostNextGame() {
  const s = G.state, o = nextGameOpts(s);
  const names = s.seats.map(p => p.name), personas = s.personas;
  G.state = newGame(names, o.first, { variants: o.variants, match: o.match, teams: o.teams });
  G.state.personas = personas;
  G.state.pick = s.pick; G.state.levels = s.levels; G.state.level = s.level;
  G.state.gid = Math.random().toString(36).slice(2);
  G.state.turnLimit = Settings.get('timer') || 0;
  pushState();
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
    if (m.type === 'watch') { G.mode = 'watch'; toast('The game is full. You are watching.', 3000); }
    else if (m.type === 'lobby') { $('joinStatus').innerHTML = `At the table: <b>${m.names.map(esc).join(', ')}</b><br>Waiting for the host to start…`; }
    else if (m.type === 'view') { hideReconnect(); G.peerName = m.v.opp.name; if (current !== 'game') { resetBoard(); show('game'); } enqueue(m.v); }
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

// Turn timer (online, host decides). When time runs out the host plays for that player.
function armTimer(s) {
  const actor = actorOf(s);
  if (!s.turnLimit || actor == null || G.aiSeats.has(actor)) { s.deadlineAt = null; G.timerKey = ''; return; }
  const key = `${s.gid}-${s.turn}-${s.phase}-${actorOf(s)}`;
  if (key !== G.timerKey) { G.timerKey = key; s.deadlineAt = Date.now() + s.turnLimit * 1000; }
}
function timerTick() {
  const el = $('timer');
  const v = G.view;
  if (current !== 'game' || !v || !G.deadlineLocal || v.actor == null) { el.classList.add('hide'); return; }
  const left = Math.max(0, Math.ceil((G.deadlineLocal - Date.now()) / 1000));
  el.classList.remove('hide');
  el.innerHTML = `${ico('hourglass')}0:${String(left).padStart(2, '0')}`;
  el.classList.toggle('low', left <= 10);
  const acting = v.actor === v.seat;
  if (acting && !v.spectator && left <= 5 && left > 0 && left !== G.lastTickSec) { G.lastTickSec = left; sfx.tick5(); }
  if (L) { const top = topBlockBottom(); el.style.left = ((L.land ? L.left + L.hcW + 14 : L.left)) + 'px'; el.style.top = Math.max(top + 1, (top + L.cupY) / 2 - 14) + "px"; }
  // host enforces
  const s = G.state;
  if (G.mode === 'host' && s && s.deadlineAt && Date.now() > s.deadlineAt + 300 && !G.busy) {
    const seat = actorOf(s);
    for (let i = 0; i < 30 && seat != null && actorOf(s) === seat; i++) {
      const a = aiNextAction(s, seat, 'easy');
      if (!a || applyAction(s, seat, a)) break;
    }
    s.deadlineAt = null;
    toast(seat === 0 ? "Time's up! Played for you." : `Time's up for ${s.seats[seat].name}.`);
    if ($('sheet').dataset.kind === 'pick' || $('sheet').dataset.kind === 'trick' || $('sheet').dataset.kind === 'assign') closeSheet();
    pushState();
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
  if (G.mode === 'watch') force = true;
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
  $('btnTutorial').classList.toggle('hide', !!Settings.get('tutorialDone'));
  const st = getStats();
  $('stats').textContent = st.w + st.l ? `vs Computer: ${st.w} won · ${st.l} lost${st.best > 1 ? ` · best streak ${st.best}` : ''}` : '';
  if (isIOS() && !isStandalone() && !localStorage.getItem('tapc.a2hs')) $('a2hs').classList.remove('hide');
}

function openSettings() {
  const d = Settings.data;
  const body = sheet(`<h2>Settings</h2>
    <div class="setting"><span>Sound</span><input type="range" id="setVol" min="0" max="1" step="0.05" value="${d.sound}"></div>
    <div class="setting"><span>Tavern music</span><input type="range" id="setMus" min="0" max="1" step="0.05" value="${d.music}"></div>
    <div class="setting"><span>Vibration<small>Android only</small></span><button class="toggle ${d.haptics ? 'on' : ''}" id="setHap" aria-label="Vibration"></button></div>
    <div class="setting"><span>Peek at my cups<small>Mark your face-down cards so you don't have to remember them</small></span><button class="toggle ${d.peek ? 'on' : ''}" id="setPeek" aria-label="Peek"></button></div>
    <div class="setting"><span>Reveal speed</span><span class="seg" id="setSpeed"><button data-v="0" class="${d.fast ? '' : 'on'}">Normal</button><button data-v="1" class="${d.fast ? 'on' : ''}">Fast</button></span></div>
    <div class="setting"><span>Name</span><input type="text" id="setName" maxlength="12" value="${esc(d.name || '')}" placeholder="Player"></div>
    <p class="muted" style="font-size:13px">TAP-C ${VERSION}</p>
    <div class="btns"><button class="btn gold" id="setDone">Done</button></div>`);
  body.querySelector('#setVol').oninput = (e) => { unlockAudio(); setVolume(+e.target.value); if (L) placeButtons(); };
  body.querySelector('#setVol').onchange = () => sfx.place();
  body.querySelector('#setMus').oninput = (e) => { unlockAudio(); setMusic(+e.target.value); };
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

// ---------- rules picker (solo setup and host lobby) ----------
function rulesPickHTML(withTimer, withPlayers = true) {
  const d = Settings.data, on = new Set(d.variants || []);
  const players = d.players || 2, level = LEVELS[d.challenge] ? d.challenge : 'own';
  return `<h3>Computer challenge</h3>
    <div class="setting" style="border:0;padding-bottom:4px"><span class="seg level" data-k="level"><button data-v="own" class="${level === 'own' ? 'on' : ''}">${ico('crown')}Their own</button>${Object.entries(LEVELS).map(([id, L]) => `<button data-v="${id}" class="${level === id ? 'on' : ''}">${starsHTML(L.stars)}${L.name}</button>`).join('')}</span></div>
    <p class="lvl-note">${LEVEL_NOTES[level]}</p>
    ${withPlayers ? `<h3>Table</h3>
    <div class="setting"><span>Players<small>3 or more plays Tavern Round</small></span><span class="seg" data-k="players">${[2, 3, 4, 5, 6].map(n => `<button data-v="${n}" class="${players === n ? 'on' : ''}">${n}</button>`).join('')}</span></div>
    <div class="setting"><span>2v2 Teams<small>4 players, partners sit across. Once per game you can gift your partner a Heal.</small></span><button class="toggle ${d.teams ? 'on' : ''}" data-flag="teams" aria-label="Teams"></button></div>` : ''}
    <h3>Match</h3>
    <div class="setting"><span>Length</span><span class="seg" data-k="bestOf"><button data-v="1" class="${d.bestOf > 1 ? '' : 'on'}">One game</button><button data-v="3" class="${d.bestOf > 1 ? 'on' : ''}">Best of 3</button></span></div>
    ${withTimer ? `<div class="setting"><span>Turn timer</span><span class="seg" data-k="timer">${[0, 30, 60].map(t => `<button data-v="${t}" class="${(d.timer || 0) === t ? 'on' : ''}">${t ? t + 's' : 'Off'}</button>`).join('')}</span></div>` : ''}
    <h3>House rules</h3>
    ${Object.entries(VARIANTS).map(([id, x]) => `<div class="setting"><span>${x.name}<small>${x.desc}</small></span><button class="toggle ${on.has(id) ? 'on' : ''}" data-variant="${id}" aria-label="${x.name}"></button></div>`).join('')}`;
}
function wireRulesPick(box, onChange) {
  const changed = () => {
    // teams means exactly 4 players
    const teams = box.querySelector('[data-flag="teams"]');
    if (teams && teams.classList.contains('on')) box.querySelectorAll('.seg[data-k="players"] button').forEach(x => x.classList.toggle('on', x.dataset.v === '4'));
    onChange && onChange();
  };
  box.querySelectorAll('.seg button').forEach(b => b.onclick = () => {
    b.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); sfx.pick();
    if (b.parentNode.dataset.k === 'level') { const n = box.querySelector('.lvl-note'); if (n) n.textContent = LEVEL_NOTES[b.dataset.v]; }
    if (b.parentNode.dataset.k === 'players' && b.dataset.v !== '4') { const t = box.querySelector('[data-flag="teams"]'); if (t) t.classList.remove('on'); }
    changed();
  });
  box.querySelectorAll('[data-variant], [data-flag]').forEach(b => b.onclick = () => { b.classList.toggle('on'); sfx.pick(); changed(); });
}
function readRules(box) {
  const seg = (k) => { const b = box.querySelector(`.seg[data-k="${k}"] button.on`); return b ? +b.dataset.v : 0; };
  const teams = !!box.querySelector('[data-flag="teams"].on');
  const lv = box.querySelector('.seg[data-k="level"] button.on');
  return { level: lv ? lv.dataset.v : 'own', bestOf: seg('bestOf') || 1, timer: seg('timer'), players: teams ? 4 : seg('players') || 2, teams, variants: [...box.querySelectorAll('[data-variant].on')].map(b => b.dataset.variant) };
}

// ---------- choose your opponent ----------
function openSetup() {
  const sel = Settings.get('persona');
  const list = Object.entries(PERSONAS).map(([id, p]) => {
    const locked = p.locked && !Trophies.keeperOpen();
    return `<button class="persona ${id === sel && !locked ? 'on' : ''} ${locked ? 'locked' : ''}" data-p="${id}">
      <img src="${cupImg(p.cup)}" alt=""><span><b>${locked ? ico('lock') + ' Locked' : esc(p.name)}</b> <i>${esc(locked ? '' : p.title)}</i>${Trophies.beaten(id) ? `<span class="beat">${ico('crown')} BEATEN</span>` : ''}
      ${locked ? '' : `<span class="ab">${ico(p.ability)}${ABILITIES[p.ability].name}</span><span class="plv" data-plv="${id}"></span>`}<small>${esc(p.blurb)}</small></span></button>`;
  }).join('');
  $('personaList').innerHTML = list;
  $('personaList').querySelectorAll('.persona').forEach(b => b.onclick = () => {
    if (b.classList.contains('locked')) { toast('Beat the other four to unlock'); sfx.error(); return; }
    Settings.set('persona', b.dataset.p);
    $('personaList').querySelectorAll('.persona').forEach(x => x.classList.toggle('on', x === b)); sfx.pick();
  });
  if (PERSONAS[sel]?.locked && !Trophies.keeperOpen()) Settings.set('persona', 'barnaby');
  $('soloRules').innerHTML = rulesPickHTML(false, true);
  const stars = () => { // each character's level for the current challenge pick
    const pick = readRules($('soloRules')).level;
    $('personaList').querySelectorAll('[data-plv]').forEach(x => { const lv = seatLevels([x.dataset.plv], pick)[0]; x.innerHTML = starsHTML(LEVELS[lv].stars) + LEVELS[lv].name; x.classList.toggle('set', pick !== 'own'); });
  };
  wireRulesPick($('soloRules'), stars); stars();
  show('setup');
}

// ---------- trophies screen ----------
function openTrophies() {
  const icon = ico('trophy');
  $('trophyCount').textContent = `${Trophies.count()} of ${TROPHIES.length} trophies`;
  $('trophyList').innerHTML = TROPHIES.map(t => `<div class="trophy ${Trophies.has(t.id) ? 'got' : ''}">${icon}<div><b>${t.name}</b><small>${t.desc} ${Trophies.rewardText(t)}.</small></div></div>`).join('');
  const backs = Trophies.unlockedBacks(), tables = Trophies.unlockedTables(), look = Trophies.look;
  $('backPick').innerHTML = Object.entries(BACKS).map(([id, n]) => `<button class="cos ${look.back === id ? 'on' : ''} ${backs.includes(id) ? '' : 'locked'}" data-cb="${id}"><div class="sw b-${id}"></div>${backs.includes(id) ? n : ico('lock') + ' Locked'}</button>`).join('');
  $('tablePick').innerHTML = Object.entries(TABLES).map(([id, n]) => `<button class="cos ${look.table === id ? 'on' : ''} ${tables.includes(id) ? '' : 'locked'}" data-tl="${id}"><div class="tb t-${id}"></div>${tables.includes(id) ? n : ico('lock') + ' Locked'}</button>`).join('');
  $('backPick').querySelectorAll('[data-cb]').forEach(b => b.onclick = () => { if (b.classList.contains('locked')) { toast('Win trophies to unlock'); return; } Trophies.setLook('back', b.dataset.cb); sfx.pick(); openTrophies(); });
  $('tablePick').querySelectorAll('[data-tl]').forEach(b => b.onclick = () => { if (b.classList.contains('locked')) { toast('Win trophies to unlock'); return; } Trophies.setLook('table', b.dataset.tl); sfx.pick(); openTrophies(); });
  show('trophies');
}

// ---------- tutorial ----------
const TUT = [
  { text: '<b>Welcome to TAP-C!</b> Five cups sit between you and Barnaby. Each turn one player spikes the cups, and the other decides who drinks what.', btn: 'Next' },
  { text: 'These are your cards. <b>Press and hold</b> any card to read it. Some hurt whoever drinks them, some help.', btn: 'Next' },
  { text: '<b>Your turn to spike.</b> Drag a card onto each glowing spot under the cups. Careful: Barnaby decides who drinks which cup!', until: (v) => v.canFinish || v.phase !== 'setting' },
  { text: 'All set. Tap <b>Done</b> to serve the cups.', until: (v) => v.phase !== 'setting' },
  { text: 'Barnaby now picks <b>one cup for you</b>, <b>one for himself</b>, and <b>dumps</b> one.', until: () => false, untilRound: 1 },
  { text: 'Each revealed card shows <b>who planted it</b>. Crossed-out cards were cancelled. The <b>ledger</b> button keeps every reveal.', btn: 'Next' },
  { text: 'The two cups nobody picked <b>keep their cards</b> for next turn. Now Barnaby spikes the cups…', until: (v) => v.phase === 'choosing' && v.setter !== v.seat },
  { text: '<b>Your turn to choose.</b> Swipe a cup <b>up</b> to make Barnaby drink it, <b>down</b> to drink it yourself, and tip one <b>sideways</b> to dump it. Then tap <b>Pick your fate!</b>', until: () => false, untilRound: 2 },
  { text: "<b>That's the game!</b> Poison hurts you at the start of each of your turns until an Antidote clears it. Hit 0 health or 5 poison and you lose. Good luck!", btn: 'Play on', last: true },
];
function startTutorial() {
  try { localStorage.removeItem(SAVE_KEY); } catch (_) {}
  startSolo(null, { tutorial: true, persona: 'barnaby' });
}
function coach() {
  const t = G.tut;
  if (!t || current !== 'game' || !G.view || G.busy) return;
  if (t.step === -1) { t.step = 0; t.rounds = 0; }
  const st = TUT[t.step];
  if (!st) return;
  if (st.until && st.until(G.view)) { t.step++; return coach(); }
  if (st.untilRound && t.rounds >= st.untilRound) { t.step++; return coach(); }
  const box = $('coach');
  $('coachText').innerHTML = st.text;
  $('coachBtn').textContent = st.btn || '';
  $('coachBtn').classList.toggle('hide', !st.btn);
  box.classList.remove('hide');
  const b = barGeom('opp');
  box.style.top = b.label.y + 'px';
}
function coachNext() {
  const t = G.tut; if (!t) return;
  sfx.pick();
  if (TUT[t.step] && TUT[t.step].last) { finishTutorial(); return; }
  t.step++; coach();
}
function coachRound() { if (G.tut) { G.tut.rounds = (G.tut.rounds || 0) + 1; } }
function finishTutorial() {
  $('coach').classList.add('hide');
  if (G.tut) { G.tut = null; if (G.state) G.state.tutorial = false; }
  Settings.set('tutorialDone', true);
  const t = Trophies.award('graduate'); if (t) setTimeout(() => trophyPop(t), 400);
  if (G.mode === 'ai') scheduleAI();
}

// ---------- shuffle and deal ----------
async function shuffleAndDeal() {
  const piles = (G.view.n > 2 ? ['me'] : ['me', 'opp']).map(r => barGeom(r).deck);
  const temps = [];
  sfx.riffle();
  piles.forEach((d, pi) => {
    for (let k = 0; k < 6; k++) {
      const e = cardEl(`shuf-${pi}-${k}`);
      e.classList.add('instant'); put(e, d.x + d.w / 2, d.y + d.h / 2, d.w, 0, 40 + k);
      temps.push({ e, d, k });
    }
  });
  board.getBoundingClientRect();
  temps.forEach(({ e }) => e.classList.remove('instant'));
  for (let pass = 0; pass < 2; pass++) {
    temps.forEach(({ e, d, k }) => { const side = k % 2 ? 1 : -1; put(e, d.x + d.w / 2 + side * d.w * 0.55, d.y + d.h / 2 - 4, d.w, side * 8, 40 + k); });
    await wait(260);
    if (pass === 1) sfx.riffle();
    temps.forEach(({ e, d, k }) => put(e, d.x + d.w / 2, d.y + d.h / 2, d.w, 0, 40 + k));
    await wait(300);
  }
  temps.forEach(({ e }) => { e.remove(); els.delete(e.dataset.id); });
  G.hideHands = false; G.dealStagger = true;
  render();
  const n = Math.max(G.view.me.handCards.length, ...G.view.players.map(p => p.hand));
  for (let i = 0; i < n * 2; i++) setTimeout(() => sfx.deal(), i * 85);
  await wait(n * 170 + 450);
  G.dealStagger = false;
  els.forEach(e => { if (e.classList.contains('card')) e.style.transitionDelay = ''; });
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

  $('btnSolo').onclick = () => openSetup();
  $('btnStartSolo').onclick = () => {
    const pick = readRules($('soloRules'));
    Settings.set('bestOf', pick.bestOf); Settings.set('variants', pick.variants); Settings.set('players', pick.players); Settings.set('teams', pick.teams); Settings.set('challenge', pick.level);
    try { localStorage.removeItem(SAVE_KEY); } catch (_) {}
    startSolo(null, { persona: Settings.get('persona'), bestOf: pick.bestOf, variants: pick.variants, players: pick.players, teams: pick.teams, level: pick.level });
  };
  $('btnTutorial').onclick = () => startTutorial();
  $('btnRulesTutorial').onclick = () => startTutorial();
  $('btnTrophies').onclick = () => openTrophies();
  $('coachBtn').onclick = () => coachNext();
  setInterval(timerTick, 250);
  $('btnContinue').onclick = () => { let s = null; try { s = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (_) {} if (s) startSolo(s); };
  $('btnFriend').onclick = () => { lobbyReset(); show('lobby'); };
  $('btnRules').onclick = () => { backTo = 'menu'; show('rules'); };
  $('btnSettings').onclick = openSettings;
  $('btnHost').onclick = hostGame;
  $('btnJoin').onclick = () => joinGame($('codeInput').value);
  $('codeInput').addEventListener('input', (e) => { e.target.value = cleanCode(e.target.value); if (e.target.value.length === 4) e.target.blur(); });
  $('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinGame(e.target.value); });
  $('btnInvite').onclick = sendInvite;
  $('btnHostStart').onclick = () => { if (G.mode === 'host' && !G.state) hostStart(); };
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
    if (current === 'setup' || current === 'trophies') { show('menu'); return; }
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
  window.__tapc = { G, Settings, act: (a) => doAction(a) }; // handy for debugging and tests
}
boot();
