import { newGame, act as applyAction, makeView, RULES, VARIANTS, ABILITIES, CUP_NAMES, CARD_TYPES, chooserOf, actorOf, isBad } from './engine.js';
import { aiNextAction, PERSONAS, LEVELS, noteRounds, LEVEL_ORDER, levelFor, trustOf } from './ai.js';
import { Trophies, TROPHIES, BACKS, TABLES, CUPS } from './trophies.js';
import { Net, cleanCode } from './net.js';
import { Settings, buzz, initWakeLock, initTouchGuards, initServiceWorker, isIOS, isStandalone, initTicks } from './system.js';
import { sfx, unlockAudio, setVolume, setMuted, setMusic, Tension } from './sound.js';
import { confetti, shake, flash, FX, burst, ring } from './fx.js';
import { portrait, hasPortrait, trackerFace, EMOTES, HATS } from './portraits.js';
import { boardHTML, setBoard, pipsHTML, faceHTML, SEAT_HTML, paintSeat } from './board.js';
import { TELLS, TALKERS, HEARD, CAUGHT, CUES, Notes, readFace, cupWord } from './tells.js';
import { LADDER, Ladder } from './ladder.js';
import { startTitle, stopTitle, Chalice } from './title.js';

const VERSION = 'v2.0.0';
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise(r => setTimeout(r, ms));
// Custom icons from the sprite in index.html
const ico = (n, cls = '') => `<svg class="ico ${cls}"><use href="#i-${n}"/></svg>`;
const cardImg = (t) => `img/cards/${t}.webp`;
const cupImg = (n) => `img/cups/${n}.webp`;
const bigImg = (n) => `img/big/${n}.webp`;       // the full-size paintings, for close-ups
const drinkImg = (n) => `img/drinks/${n}.webp`;  // each cup on its own, out of its card
const CARD_INFO = {
  acid: ['Acid', 'Deals 2 damage.'],
  poison: ['Poison', '+1 poison. At the start of each of your turns you take 1 damage per poison.'],
  antidote: ['Antidote', 'Removes all your poison, even a Poison in the same cup.'],
  heal: ['Heal', 'Restores 2 health (up to 5).'],
  purify: ['Purify', 'Cancels every other card in this cup.'],
  placebo: ['Placebo', 'Does nothing. Perfect for bluffing.'],
};
const CARD_FLAVOR = {
  acid: 'Strips the varnish off tables, and the smile off faces.',
  poison: 'Slow, patient, and always working on someone else’s turn.',
  antidote: 'Tastes of mint and regret. Every drop of poison, gone.',
  heal: 'A good stiff drink, in the medicinal sense.',
  purify: 'Whatever else went in this cup, it never happened.',
  placebo: 'Does absolutely nothing. That’s the whole trick.',
};
const CUP_LORE = {
  martini: ['The Martini', 'Elegant, shallow, and easy to spike.'],
  mojito: ['The Mojito', 'The mint hides a multitude of sins.'],
  chalice: ['The Chalice', 'They always poison the Chalice. Almost always.'],
  sake: ['The Sake Bowl', 'Wide and flat, nowhere to hide. In theory.'],
  wooden: ['The Tankard', 'Nobody suspects the humble tankard.'],
};
// What every card has done for you (and to you), for the gallery
const CARDS_KEY = 'tapc.cards.v1';
const CardStats = {
  d: (() => { try { return Object.assign({ set: {}, drunk: {}, saved: {}, sunk: {}, landed: {} }, JSON.parse(localStorage.getItem(CARDS_KEY) || '{}')); } catch (_) { return { set: {}, drunk: {}, saved: {}, sunk: {}, landed: {} }; } })(),
  add(kind, t) { this.d[kind][t] = (this.d[kind][t] || 0) + 1; try { localStorage.setItem(CARDS_KEY, JSON.stringify(this.d)); } catch (_) {} },
  get(kind, t) { return this.d[kind][t] || 0; },
  drankAll() { return CARD_TYPES.every(t => this.d.drunk[t]); },
};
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

// ------------------------------------------------------------------ screens
let current = 'menu', backTo = 'menu';
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('show', s.id === id));
  document.documentElement.dataset.screen = id;
  current = id;
  id === 'menu' ? startTitle() : stopTitle();
  if (id !== 'game') Tension.set(0);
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
  reads: {}, readKey: '', tab: null, hurry: false, held: null,
};
// The tavern's running bill for this game, read out at the end
const newTab = () => ({ t0: Date.now(), rounds: 0, dealt: 0, hurt: 0, poured: 0, poison: 0, healed: 0, dodged: 0, lies: 0, liedTo: 0, heard: 0, worst: { hp: 0 }, best: { hp: 0 } });
G.tab = newTab();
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
    saved.ladder = opts.ladder ?? null;
    saved.pick = opts.tutorial ? 'easy' : opts.level || challenge();
    saved.levels = opts.tutorial ? [null, 'easy'] : opts.levels && opts.levels.length === saved.personas.length ? opts.levels : seatLevels(saved.personas, saved.pick);
    saved.level = topLevel(saved.levels);
    saved._mem = { seq: 0, by: {}, cup: { 0: loadHabits() }, talk: { 0: Notes.mine() } }; // what they remember of you from earlier games: your habits, and how often you bluff
  }
  if (!saved.personas) saved.personas = [null, saved.persona || 'barnaby']; // older saves
  G.persona = PERSONAS[saved.personas[1]] || PERSONAS.barnaby;
  G.aiSeats = new Set(saved.seats.map((_, i) => i).filter(i => i > 0));
  if (saved.tutorial && !G.tut) G.tut = { step: -1 };
  saved.seats[0].hat = myHat();
  G.state = saved;
  if (!G.state.gid) G.state.gid = Math.random().toString(36).slice(2);
  resetBoard();
  show('game');
  pushState();
}

// What one device gets to see: the engine's view plus who's sitting where
const viewFor = (s, seat, watch = false) => ({ ...makeView(s, seat, watch), gid: s.gid, personas: s.personas || null });
// Host: tell every other device at the table something small (a mood, a cup in someone's hand)
function tellTable(m, except) {
  if (!G.net || G.mode !== 'host') return;
  for (const [id] of G.seatOf) if (id !== except) G.net.sendTo(id, m);
  if (G.net.watcherIds().length) G.net.sendWatchers(m);
}
const myHat = () => (Trophies.unlockedHats().includes(Trophies.look.hat) ? Trophies.look.hat : 'none');
function pushState() {
  const s = G.state;
  if (G.mode === 'host') armTimer(s);
  if (G.mode === 'ai' && !s.tutorial) noteRounds(s);
  if (G.mode === 'ai') { try { s.phase === 'over' ? localStorage.removeItem(SAVE_KEY) : localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (_) {} }
  if (G.mode === 'host' && G.net) {
    for (const [id, seat] of G.seatOf) G.net.sendTo(id, { type: 'view', v: viewFor(s, seat) });
    if (G.net.watcherIds().length) G.net.sendWatchers({ type: 'view', v: { ...viewFor(s, 0, true), watchers: G.watchers.size } });
  }
  enqueue(viewFor(s, 0));
}

// ---------- the face-off before a new game ----------
function vsIntro(v) {
  return new Promise(resolve => {
    const pids = (G.state && G.state.personas) || [];
    const lvOf = (seat) => G.state && G.mode !== 'guest' && G.aiSeats.has(seat) ? LEVELS[(G.state.levels && G.state.levels[seat]) || G.state.level] : null;
    const side = (seat) => {
      const P = PERSONAS[pids[seat]], L0 = lvOf(seat), mine = seat === v.seat;
      const pid = personaIdOf(seat);
      return `<div class="vs-card" style="--c:${colorOf(seat)}"><div class="vs-pic">${portrait(pid || 'guest', pid ? 'smug' : 'happy', { hat: v.players[seat].hat, tunic: 'tunic' + colorIx(seat) })}</div><b>${esc(mine ? 'You' : v.names[seat])}</b>${P && P.title ? `<i>${esc(P.title)}</i>` : ''}${L0 ? `<span class="vs-lv">${starsHTML(L0.stars)}${L0.name}</span>` : ''}</div>`;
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
        G.gstat = { everPoisoned: false, myPoisonsDrunk: 0, chaliceTrap: false, lostHp: false };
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
      if (!G.queue.length) G.busy = false; // the last picture: draw it as ready for your move
      render();
    }
  } finally { G.busy = false; }
  if (ep === G.epoch) settled();
}

// After animations finish: host/solo moves the game along, AI takes its turn.
function settled() {
  const tv = G.view; Tension.set(!tv || tv.phase === 'over' || current !== 'game' ? 0 : tv.me.hp === 1 && !tv.me.out ? 0.8 : tv.phase === 'choosing' || tv.phase === 'trick' ? 0.45 : 0.12);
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

function stopAI() { clearTimeout(G.aiTimer); G.aiTok = (G.aiTok || 0) + 1; hoverCup(-1); }
function scheduleAI() {
  stopAI();
  const s = G.state;
  if (!s || s.phase === 'over' || current !== 'game' || $('sheet').classList.contains('show') || G.busy) return;
  if (G.tut && TUT[G.tut.step] && TUT[G.tut.step].btn) { G.aiTimer = setTimeout(scheduleAI, 500); return; }
  const seat = actorOf(s);
  if (seat == null || !G.aiSeats.has(seat)) return;
  const P = personaOf(seat), LV = (s.levels && s.levels[seat]) || s.level, tok = G.aiTok;
  const next = aiNextAction(s, seat, P, LV), fast = Settings.get('fast') || s.n > 3 || s.seats[0].out;
  const ok = () => tok === G.aiTok && G.state === s && !G.busy && current === 'game' && actorOf(s) === seat;
  const go = () => {
    if (!ok()) return;
    hoverCup(-1);
    const a = aiNextAction(s, seat, P, LV);
    if (!a || applyAction(s, seat, a)) return;
    if (a.type === 'place' || a.type === 'dose') { sfx.place(); const r = L && cupRect(a.cup); if (r) lookAt(seat, r.x + r.w / 2, r.y, 700); }
    if (a.type === 'mark' || a.type === 'assign') { sfx.slide(s.cupNames[a.cup]); buzz(10); }
    pushState();
  };
  if (next && (next.type === 'mark' || next.type === 'assign')) {
    // choosing is where the nerves show: a hand hovers over a cup, sometimes the wrong one first
    const first = s.mode === 'classic' ? ['serve', 'drink', 'dump'].every(k => s.choices[k] == null) : s.assign.every(x => x == null);
    const hov = [[next.cup, fast ? 240 : first ? 520 : 360]];
    if (!fast && Math.random() < (first ? 0.6 : 0.25)) { const others = s.cups.map((_, i) => i).filter(i => i !== next.cup && (s.mode === 'classic' ? !Object.values(s.choices).includes(i) : s.assign[i] == null)); if (others.length) hov.unshift([pickOne(others), first ? 620 : 420]); }
    let t = first ? (fast ? 250 : 520) : 140;
    G.aiTimer = setTimeout(async () => {
      for (const [c, ms] of hov) { if (!ok()) return; hoverCup(c, seat); if (G.mode === 'host') tellTable({ type: 'hover', c, seat }); await wait(ms); }
      go();
    }, t);
    return;
  }
  G.aiTimer = setTimeout(go, !next ? 400 : { place: fast ? 340 : 440, talk: 650, pickFate: fast ? 600 : 900, ability: 700 }[next.type] || 500);
}
// A computer's hand resting on a cup (-1: none)
function hoverCup(c, seat) {
  document.querySelectorAll('#board .cup.hov').forEach(x => x.classList.remove('hov'));
  const e = c >= 0 && els.get('cup' + c); if (!e || !L) return;
  e.classList.add('hov'); const r = cupRect(c);
  if (seat != null) lookAt(seat, r.x + r.w / 2, r.y, 900);
  sfx.clink(drinkOf(c), 0.14);
}

// The local player does something.
function doAction(a) {
  if (G.busy) return false;
  if (G.mode === 'guest') {
    const gT = (a.type === 'place' || a.type === 'dose') && G.view ? (G.view.me.handCards.find(c => c.id === a.card) || {}).t : null;
    if (!predict(G.view, a)) return false;
    if (gT) CardStats.add('set', gT);
    render();
    G.net.send({ type: 'act', a });
    return true;
  }
  const setT = (a.type === 'place' || a.type === 'dose') && G.view && !G.tut ? (G.view.me.handCards.find(c => c.id === a.card) || {}).t : null;
  const err = applyAction(G.state, me(), a);
  if (err) { toast(err); sfx.error(); return false; }
  if (setT) CardStats.add('set', setT);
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
    v.cups[a.cup].slots[seat] = null; v.me.handCards.push({ id: c.id, t: c.t }); v.me.hand++; if (v.talk && v.talk.cup === a.cup) v.talk = null;
    v.placedThisTurn = v.placedThisTurn.filter(x => x !== c.id);
  } else if (a.type === 'talk') {
    v.talk = a.say ? { seat, cup: a.cup, say: a.say } : null;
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

const BR = 220 / 328, SR = 1.24, clamp = (v, a, b) => Math.max(a, Math.min(b, v)); // shapes of a health board and a seat
let L = null;
function layout() {
  const cs = getComputedStyle(probe), inset = (k) => parseFloat(cs['padding' + k]) || 0;
  const W = innerWidth, H = innerHeight, land = W > H * 1.15;
  const sat = inset('Top'), sal = inset('Left'), sar = inset('Right');
  let sab = inset('Bottom');
  // Some iPhones leave a bare strip under a Home Screen app. The home bar sits in that strip, so don't make room for it twice.
  if (!land && isIOS() && isStandalone() && screen.height - H > 20) sab = Math.max(0, sab - (screen.height - H));
  const left = sal + 8, right = W - sar - 8, top = sat + (sat ? 4 : 8), bottom = H - Math.max(sab, 6) - 4;
  const v = G.view;
  const K = v && v.cups.length ? v.cups.length : 5;          // cups on the table
  const n = v ? v.n : 2;
  // the other players (3+ player games), in seat order after me
  const others = v && n > 2 ? Array.from({ length: n - 1 }, (_, k) => (v.seat + 1 + k) % n) : [];
  const statusH = 48, avail = bottom - top;
  const o = { W, H, land, left, right, top, bottom, K, n, others, statusH };
  if (!land) {
    const aw = right - left, k = others.length, lab = 19;
    let gap = Math.max(4, aw * (K > 5 ? 0.016 : 0.022)), cw = (aw - gap * (K - 1)) / K;
    let hcW = Math.min(aw * 0.36, 190), hw = Math.min(aw / 4.3, 150), podW = k ? Math.min(140, (aw - 6 * (k - 1)) / k) : 0, sm = 150;
    const pw = () => hcW * BR * 0.8 * 0.673;
    const sw = () => clamp(aw - hcW - 2 * pw() - 36, 60, sm);
    const podH = () => Math.min(podW, 100) * 1.06 + 35;
    const topBlock = () => (k ? podH() : Math.max(hcW * BR, sw() * SR));
    const V = () => topBlock() + hcW * BR + 1.4 * (cw * 0.84 * 1.49) + cw * 1.49 + hw * 1.49;
    const F = lab + statusH + 40;
    for (let i = 0; i < 6 && V() + F > avail; i++) { const f = Math.max(0.6, (avail - F) / V()); cw *= f; hcW *= f; hw *= f; gap *= f; podW *= f; sm = Math.min(sm, sw()) * f; }
    const spare = Math.max(0, avail - V() - F);
    Object.assign(o, { gap, cw, ch: cw * 1.49, sw: cw * 0.84, hcW, hcH: hcW * BR, hw, hh: hw * 1.49, lab, podW, podH: podH() });
    o.sh = o.sw * 1.49; o.ph = o.hcH * 0.8; o.pw = pw();
    const y0 = top + spare * 0.04, tb = topBlock();
    if (!k) {
      const w = sw(), h = w * SR, a = left + hcW, b = right - 2 * o.pw - 16;
      o.seat = { x: (a + b) / 2 - w / 2, y: y0 + tb - h, w, h };
      o.oppBar = { x: left, y: y0 + tb - o.hcH - 2, w: hcW, h: o.hcH };
      o.oppDeck = { x: right - 2 * o.pw - 15, y: o.oppBar.y + (o.hcH - o.ph) / 2, w: o.pw, h: o.ph };
    }
    o.topEnd = y0 + tb;
    o.tableY = o.topEnd + 8 + spare * 0.28;
    o.cupY = o.tableY + o.sh * 0.7;
    o.statusY = o.cupY + o.ch + o.sh * 0.7 + 6 + spare * 0.2;
    o.handCY = bottom - o.hh / 2 - 6;
    o.myBarY = o.handCY - o.hh / 2 - 14 - spare * 0.1 - o.hcH - lab;
    o.tableCX = (left + right) / 2;
    o.handL = left + 5; o.handR = right - 5;
    o.myBarX = Settings.get('lefty') ? right - (hcW + 20 + 2 * o.pw) : left; // left-handed: buttons left, my bar right
    const podsW = k * podW + (k - 1) * 6;
    o.pods = others.map((seat, j) => ({ seat, x: left + (aw - podsW) / 2 + j * (podW + 6), y: y0, w: podW, h: o.podH }));
  } else {
    // sideways: boards on the left, the cups and your hand in the middle, the face across from you on the right
    const lab = 17, k = others.length;
    const hcH = Math.min(avail / 2 / 1.85 - 9, 110), hcW = hcH / BR;
    const rw = Math.max(96, Math.min(132, avail * 0.33)), mx = left + hcW + 14, aw = right - rw - 12 - mx;
    let gap = Math.max(4, aw * 0.02), cw = Math.min((aw - gap * (K - 1)) / K, 140), hw = Math.min((aw - gap * 4) / 5, 140);
    const V = () => cw * 1.49 + 1.4 * cw * 0.84 * 1.49 + hw * 1.49, F = statusH + 22;
    if (V() + F > avail) { const f = (avail - F) / V(); cw *= f; hw *= f; gap *= f; }
    Object.assign(o, { gap, cw, ch: cw * 1.49, sw: cw * 0.84, hcW, hcH, hw, hh: hw * 1.49, lab });
    o.sh = o.sw * 1.49; o.ph = hcH * 0.75; o.pw = o.ph * 0.673;
    o.tableCX = mx + aw / 2; o.midL = mx; o.midR = mx + aw;
    o.tableY = top;
    o.cupY = o.tableY + o.sh * 0.7;
    o.statusY = o.cupY + o.ch + o.sh * 0.7 + 4;
    o.handCY = bottom - o.hh / 2 - 4;
    o.handL = mx; o.handR = mx + aw;
    o.oppBar = { x: left, y: top, w: hcW, h: hcH };
    o.oppDeck = { x: left + 4, y: top + hcH + 8, w: o.pw, h: o.ph };
    o.myBarX = left; o.myBarY = bottom - (lab + hcH + 8 + o.ph);
    o.topEnd = top;
    const sw = Math.min(rw, (avail - 110) / SR);
    o.seat = { x: right - rw / 2 - sw / 2, y: top, w: sw, h: sw * SR };
    o.rightX = right - rw; o.rightW = rw;
    const rowH = k ? Math.min(52, (o.myBarY - top - 6) / k - 5) : 0;
    o.podH = rowH; o.podW = hcW;
    o.pods = others.map((seat, j) => ({ seat, x: left, y: top + j * (rowH + 5), w: hcW, h: rowH, row: true }));
  }
  return o;
}

function cupCX(i) { return L.tableCX + (i - (L.K - 1) / 2) * (L.cw + L.gap); }
function cupRect(i) { return { x: cupCX(i) - L.cw / 2, y: L.cupY, w: L.cw, h: L.ch }; }
// Spiked cards tuck under the cup: mine peek out below it on my side, everyone else's peek
// out above it on theirs. Extra cards in one cup (Tavern) fan a little to the side, each
// turned a touch so the pile looks handled.
function slotCenter(i, rel, stack = 0) {
  if (rel === 'me') return { x: cupCX(i), y: L.cupY + L.ch - L.sh * 0.3 + L.sh / 2, rot: 0 };
  const j = ((i * 7 + stack * 13) % 5) - 2; // steady per-cup jitter, no flicker between renders
  return { x: cupCX(i) + stack * L.sw * 0.22 + j * L.sw * 0.02, y: L.cupY + L.sh * 0.3 - L.sh / 2 - stack * 5, rot: stack ? (stack % 2 ? 4 : -3) + j : j * 0.8 };
}
// Where a seat sits on screen: 'me', 'opp' (2 players) or 'p<seat>' (a pod, 3+ players)
function relOf(seat) { const v = G.view; return !v || seat === v.seat ? 'me' : v.n === 2 ? 'opp' : 'p' + seat; }
function seatOfRel(rel) { const v = G.view; return rel === 'me' ? v.seat : rel === 'opp' ? v.opp.seat : +rel.slice(1); }
function podGeom(seat) {
  const pd = (L.pods || []).find(x => x.seat === seat) || { x: L.left, y: L.top, w: L.podW || 80, h: L.podH || 80 };
  const r = { x: pd.x, y: pd.y, w: pd.w, h: pd.h };
  return { tr: r, label: r, row: !!pd.row };
}
const SEAT_COLORS = ['#59b8ff', '#ff7a6b', '#7dff9a', '#ffd166', '#c39bff', '#ff9ad8'];
const colorIx = (seat) => { const v = G.view; return !v ? 0 : v.teams ? (v.teams[seat] === v.teams[v.seat] ? 0 : 1) : (seat - v.seat + v.n) % v.n; };
function colorOf(seat) { return SEAT_COLORS[colorIx(seat)]; }
function barGeom(rel) {
  if (rel !== 'me' && rel !== 'opp') return podGeom(+String(rel).slice(1));
  if (rel === 'opp') {
    const d = L.oppDeck;
    return { tr: L.oppBar, deck: d, disc: { ...d, x: d.x + L.pw + (L.land ? 12 : 10) }, label: { x: L.seat.x, y: L.seat.y, w: L.seat.w, h: L.seat.h } };
  }
  const x0 = L.myBarX, y0 = L.myBarY, tr = { x: x0, y: y0 + L.lab, w: L.hcW, h: L.hcH };
  const deck = L.land ? { x: x0 + 4, y: tr.y + L.hcH + 8, w: L.pw, h: L.ph } : { x: x0 + L.hcW + 10, y: tr.y + (L.hcH - L.ph) / 2, w: L.pw, h: L.ph };
  return { tr, deck, disc: { ...deck, x: deck.x + L.pw + (L.land ? 12 : 10) }, label: { x: x0, y: y0, w: L.land ? L.hcW : Settings.get('lefty') ? L.right - x0 : L.right - x0 - 100, h: L.lab } };
}
// the opponent's own hand: a little fan of card backs held in front of them
function oppHandAnchor() { const s = L.seat; return { x: s.x + s.w / 2, y: s.y + s.h * 0.83, span: s.w * 0.9, w: s.w * 0.27 }; }

// ------------------------------------------------------------------ elements
const board = $('board');
const els = new Map();   // id -> element
let BW = 60, BH = 90;     // base card size (scaled by transform)

function resetBoard() {
  board.innerHTML = ''; els.clear(); G.sel = null; G.tilt = {}; G.moods = {}; G.killBlow = null; G.lastSip = {}; G.reads = {}; G.readKey = ''; G.tab = newTab();
  heartbeat(false); $('game').classList.remove('slowmo', 'staging'); board.classList.remove('lost'); $('vigPoison').style.opacity = 0; $('vigHeart').classList.remove('on');
  const st = $('stage'); if (st) st.remove();
}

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
const HAND_ORDER = ['acid', 'poison', 'placebo', 'heal', 'antidote', 'purify'];
function render(instant) {
  if (current !== 'game' || !G.view) return;
  const v = G.view, my = v.seat;
  const nl = layout();
  const resized = !L || nl.W !== L.W || nl.H !== L.H || nl.K !== L.K || nl.n !== L.n || nl.bottom !== L.bottom;
  L = nl;
  BW = L.hw; BH = L.hh;
  const seen = new Set();
  const keep = (e) => { seen.add(e.dataset.id); return e; };
  if (resized || instant) els.forEach(e => e.classList.add('instant'));
  const multi = v.n > 2;
  $('game').classList.toggle('land', L.land); $('game').classList.toggle('multi', multi);

  const active = (seat) => v.phase !== 'over' && v.phase !== 'reveal' && v.actor === seat;
  const isAI = (seat) => G.state && G.mode !== 'guest' && G.aiSeats.has(seat) && !G.tut;
  const lvTag = (seat) => { if (!isAI(seat)) return ''; const L0 = LEVELS[(G.state.levels && G.state.levels[seat]) || G.state.level] || LEVELS.normal; return `<span class="lvmini" title="${L0.name}">${[1, 2, 3, 4].slice(0, L0.stars).map(() => ico('star')).join('')}</span>`; };
  const abilTag = (p) => (p.ability ? `<span class="abil">${ico(p.ability)}<em>${ABILITIES[p.ability].name}</em>${p.used[p.ability] ? ico('check', 'done') : ''}</span>` : '');
  const lethal = (v.rules && v.rules.LETHAL_POISON) || 5;
  const seatBox = (e, seat) => { // a face in its frame: whose it is, whether they're thinking, and whether you still have a read left
    const b = e.querySelector('.bustwrap'); b.dataset.bust = seat;
    e.style.setProperty('--ring', colorOf(seat));
    e.classList.toggle('turn', active(seat)); e.classList.toggle('out', !!v.players[seat].out);
    e.classList.toggle('busy', active(seat) && isAI(seat));
    e.classList.toggle('readable', canRead() === seat);
    paintSeat(e, personaIdOf(seat) || 'guest', moodOf(seat), guestLook(seat));
  };

  // big boards: me (always), and the opponent in 2-player games
  for (const rel of multi ? ['me'] : ['opp', 'me']) {
    const p = rel === 'me' ? v.me : v.opp, seat = p.seat, b = barGeom(rel);
    const tr = keep(mk('tr-' + rel, 'tracker', boardHTML(lethal)));
    putRect(tr, b.tr, 5);
    setTracker(rel, p.hp, p.poison);
    if (!tr._wired) { tr._wired = true; tr.addEventListener('click', () => abilityInfo(seatOfRel(rel))); }
    const deck = keep(mk('deck-' + rel, 'pile', '<div class="stack deckart"></div><div class="count"></div>'));
    putRect(deck, b.deck, 4);
    deck.querySelector('.count').textContent = p.deck;
    deck.classList.toggle('empty', !p.deck);
    deck.style.setProperty('--n', Math.min(5, Math.ceil(p.deck / 5)));
    const disc = keep(mk('disc-' + rel, 'pile disc', '<div class="stack"></div><div class="count"></div>'));
    putRect(disc, b.disc, 4);
    const lastT = p.discard[p.discard.length - 1];
    disc.querySelector('.stack').style.backgroundImage = lastT ? `url(${cardImg(lastT)})` : 'none';
    disc.querySelector('.count').textContent = p.discard.length || '';
    disc.classList.toggle('empty', !p.discard.length);
    disc.style.setProperty('--n', Math.min(5, Math.ceil(p.discard.length / 5)));
    if (!disc._wired) { disc._wired = true; disc.addEventListener('click', () => showDiscards(seatOfRel(rel))); }
  }
  { // my name over my board
    const lab = keep(mk('lab-me', 'who')); putRect(lab, barGeom('me').label, 6);
    lab.classList.toggle('turn', active(my));
    const lh = `<span class="mini" style="--c:${colorOf(my)}">${portrait(personaIdOf(my) || 'guest', 'idle', { ...guestLook(my), poison: 0 })}</span>${markOf(my)}<span>${esc(v.me.name)}</span>${abilTag(v.me)}`; if (lab._h !== lh) { lab._h = lh; lab.innerHTML = lh; }
    if (!lab._wired) { lab._wired = true; lab.addEventListener('click', () => abilityInfo(G.view.seat)); }
  }
  if (!multi) { // the face across the table, and their name on a plate
    const s = keep(mk('seat-opp', 'seat', SEAT_HTML)); putRect(s, L.seat, 6); seatBox(s, v.opp.seat);
    if (!s._wired) { s._wired = true; s.addEventListener('click', () => seatInfo(G.view.opp.seat)); }
    const pl = keep(mk('plate-opp', 'plate')); putRect(pl, { x: L.seat.x - 8, y: L.seat.y + L.seat.h - 13, w: L.seat.w + 16, h: 26 }, 34);
    const roomy = L.seat.w >= 105, lt = roomy ? lvTag(v.opp.seat) : ''; // narrow phones: just the name (the face-off and a tap show the level)
    pl.innerHTML = `<b style="font-size:${nameSize(shortName(v.opp.seat), L.seat.w - (lt ? (lt.split('<svg').length - 1) * 9 + 5 : 0))}px">${markOf(v.opp.seat)}${esc(shortName(v.opp.seat))}</b>${lt}`;
    if (v.opp.ability) { const ab = keep(mk('ab-opp', 'abtag')); putRect(ab, { x: L.oppBar.x, y: L.oppBar.y + L.oppBar.h + 2, w: L.oppBar.w, h: 16 }, 6); ab.innerHTML = abilTag(v.opp); }
  }

  // everyone else at a 3-6 player table
  for (const pd of L.pods || []) {
    const p = v.players[pd.seat], rel = 'p' + pd.seat, g = podGeom(pd.seat);
    const tr = keep(mk('tr-' + rel, 'pod', `<div class="pic seat">${SEAT_HTML}</div><div class="pi"><span class="nm"></span><div class="pips"></div></div><span class="hc"></span><span class="ab"></span>`));
    putRect(tr, g.tr, 5);
    tr.classList.toggle('row', g.row); tr.classList.toggle('slim', g.tr.w < 112); tr.classList.toggle('lean', canChoose() && v.setter === pd.seat && !p.out && !g.row);
    tr.style.setProperty('--pic', (g.row ? g.tr.h * 1.05 : Math.min(g.tr.w, 100)) + 'px');
    tr.style.zIndex = tr.classList.contains('lean') ? 12 : 5;
    seatBox(tr.querySelector('.pic'), pd.seat);
    setTracker(rel, p.hp, p.poison);
    tr.classList.toggle('out', !!p.out); tr.classList.toggle('turn', active(pd.seat));
    tr.querySelector('.hc').innerHTML = p.out ? 'OUT' : G.hideHands ? '' : `<i></i>${p.hand}`;
    tr.querySelector('.nm').innerHTML = `${markOf(pd.seat)}${esc(shortName(pd.seat))}${lvTag(pd.seat)}`;
    tr.querySelector('.ab').innerHTML = abilTag(p);
    tr.style.setProperty('--ring', colorOf(pd.seat));
    if (!tr._wired) { tr._wired = true; tr.addEventListener('click', () => showDiscards(pd.seat)); }
  }
  if (multi && L.land) { // sideways there's room for a close-up of whoever spiked the cups
    const who = v.setter !== my ? v.setter : v.chooser;
    if (who != null && who !== my && !v.players[who].out) {
      const s = keep(mk('seat-focus', 'seat', SEAT_HTML)); putRect(s, L.seat, 6); seatBox(s, who);
      const pl = keep(mk('plate-focus', 'plate')); putRect(pl, { x: L.seat.x - 8, y: L.seat.y + L.seat.h - 13, w: L.seat.w + 16, h: 26 }, 34);
      pl.innerHTML = `<b style="font-size:${nameSize(shortName(who), L.seat.w)}px">${esc(shortName(who))}</b>`;
    }
  }

  placeButtons();

  // cups + slots
  const iChoose = canChoose(), iSet = v.phase === 'setting' && v.setter === my && !v.spectator, iDose = canDose();
  for (let i = 0; i < v.cups.length; i++) {
    const r = cupRect(i);
    const name = v.cupNames[i] || CUP_NAMES[i % 5];
    const cup = keep(mk('cup' + i, 'cup', `<img alt=""><span class="chip"></span><span class="said"></span>`));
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
    else if (!cup._drag) { cup.style.transform = `translate(${r.x + (dump ? tipShift(i, rot) : 0)}px, ${r.y + dy}px) rotate(${rot}deg)${dump ? ' scale(.86)' : ''}`; }
    cup.style.zIndex = dump ? 7 : marked ? 9 : 8; // spiked cards tuck under the cup (they sit at 2-6); a tipped cup lies under its neighbours
    cup.classList.toggle('m-me', marked && !dump && toMe);
    cup.classList.toggle('m-opp', marked && !dump && !toMe);
    cup.classList.toggle('m-dump', dump);
    if (cup.classList.contains('gone')) requestAnimationFrame(() => cup.classList.remove('gone'));
    setChip(cup, dump ? 'dump' : drinker);
    cup.classList.toggle('can', (iChoose && !marked) || (G.tasting && iChoose) || (canTalk() && !v.talk));
    // what someone said about this cup
    const tk = v.talk && v.talk.cup === i ? v.talk : null, sd = cup.querySelector('.said');
    sd.className = 'said' + (tk ? ' on ' + tk.say + (tk.seat === my && !v.spectator ? ' mine' : '') : '');
    if (tk) { sd.style.setProperty('--c', colorOf(tk.seat)); sd.textContent = tk.say === 'safe' ? '“Safe”' : '“Skip it”'; }

    const sc = slotCenter(i, 'me');
    const slot = keep(mk('slot' + i, 'slot'));
    putRect(slot, { x: sc.x - L.sw / 2, y: sc.y - L.sh / 2, w: L.sw, h: L.sh }, 6);
    const open = (iSet || iDose) && !v.cups[i].slots[my];
    slot.classList.toggle('open', open); slot.classList.toggle('hot', open && !!G.sel);
    slot.style.pointerEvents = open ? 'auto' : 'none';
    if (!slot._wired) { slot._wired = true; slot.addEventListener('click', () => { if (G.sel) placeSel(i); }); }

    let stack = 0;
    v.cups[i].slots.forEach((c, owner) => {
      if (!c) return;
      const own = owner === my, rel = own ? (v.spectator ? 'seat0' : 'me') : relOf(owner); // watchers sit behind the first player
      const e = keep(cardEl(c.id, c.t));
      const pos = slotCenter(i, own ? 'me' : 'up', own ? 0 : stack++);
      e.style.setProperty('--own', colorOf(owner)); e.classList.add('owned');
      const fresh = rel === 'me' && v.placedThisTurn.includes(c.id) && !v.strict;
      const tasted = !!c.tasted;
      e.classList.toggle('down', !fresh && !tasted);
      e.classList.toggle('fresh', fresh);
      e.classList.toggle('tasted', tasted);
      e.classList.toggle('peeked', rel === 'me' && !fresh && Settings.get('peek') && !(v.rules && v.rules.NO_PEEK) && !v.strict && !v.spectator);
      e.classList.remove('sel');
      if (own && v.spectator) arrive(e, { x: L.W / 2, y: L.handCY, w: L.hw }); else if (!own) { const a = multi ? trackerCenter(rel) : oppHandAnchor(); arrive(e, { x: a.x, y: a.y, w: multi ? L.podW * 0.4 : a.w, rot: 180 }); }
      put(e, pos.x, pos.y, L.sw, (own || tasted ? 0 : 180) + pos.rot, own ? 7 : 6 - Math.min(stack, 4)); // all under the cup (8)
      e._where = { kind: 'slot', cup: i, rel };
    });
  }

  // my hand, sorted so the same cards sit together
  const hand = G.hideHands ? [] : [...v.me.handCards].sort((a, b) => HAND_ORDER.indexOf(a.t) - HAND_ORDER.indexOf(b.t) || (a.id < b.id ? -1 : 1));
  const nh = hand.length, span = L.handR - L.handL;
  const stride = nh > 1 ? Math.min(L.hw + 6, (span - L.hw) / (nh - 1)) : 0;
  const x0 = (L.handL + L.handR) / 2 - (stride * (nh - 1)) / 2;
  const deckB = barGeom('me').deck;
  const on = iSet || iDose;
  hand.forEach((c, i) => {
    const e = keep(cardEl(c.id, c.t));
    if (e._new) { arrive(e, { x: deckB.x + deckB.w / 2, y: deckB.y + deckB.h / 2, w: L.pw }); }
    e.style.transitionDelay = G.dealStagger ? (i * 0.17) + 's' : '';
    e.classList.remove('down', 'fresh', 'peeked', 'tasted', 'owned');
    e.classList.toggle('sel', G.sel === c.id); e.classList.toggle('rest', !on && v.phase !== 'over');
    const off = i - (nh - 1) / 2;
    const lift = G.sel === c.id ? -L.hh * 0.16 : 0;
    if (!e.classList.contains('dragging')) put(e, x0 + i * stride, L.handCY + off * off * L.hh * 0.011 + lift + (on ? 0 : L.hh * 0.06), L.hw, off * 2.4, 10 + i);
    e._where = { kind: 'hand' };
  });

  // the opponent's hand (2 players): small backs held in front of them
  if (!multi) {
    const oa = oppHandAnchor(), num = G.hideHands ? 0 : v.opp.hand;
    const ostr = num > 1 ? Math.min(oa.w * 0.5, (oa.span - oa.w * 1.2) / (num - 1)) : 0;
    for (let i = 0; i < num; i++) {
      const e = keep(cardEl('oh' + i)), off = i - (num - 1) / 2;
      if (e._new) { const od = barGeom('opp').deck; arrive(e, { x: od.x + od.w / 2, y: od.y + od.h / 2, w: L.pw }); }
      e.style.transitionDelay = G.dealStagger ? (i * 0.17 + 0.085) + 's' : '';
      put(e, oa.x + off * ostr, oa.y + off * off * 1.1, oa.w, 180 + off * 6, 20 + i);
    }
  }

  // drop anything no longer on the table
  els.forEach((e, id) => { if (!seen.has(id)) { e.style.opacity = 0; els.delete(id); setTimeout(() => e.remove(), 320); } });
  if (resized || instant) { board.getBoundingClientRect(); els.forEach(e => e.classList.remove('instant')); }
  els.forEach(e => { e._new = false; });

  renderStatus();
  renderChip();
}
// "YOU", a name or "DUMP" on the bottom edge of a cup
function setChip(cup, to) {
  const v = G.view, c = cup.querySelector('.chip');
  if (to == null) { c.textContent = ''; c.classList.remove('on'); return; }
  const dump = to === 'dump', me = to === v.seat && !v.spectator;
  c.textContent = dump ? 'DUMP' : me ? 'YOU' : short(shortName(to));
  c.style.fontSize = clamp((L.cw - 3) / (c.textContent.length * 0.77), 8, 12).toFixed(1) + 'px'; // long names shrink to fit their cup
  c.style.background = dump ? '' : colorOf(to); c.classList.toggle('dump', dump); c.classList.add('on');
}

// Match score and house rules, in a small chip at the top
function renderChip() {
  const v = G.view, c = $('chip');
  const bits = [];
  let lvHTML = '';
  if (G.state && G.aiSeats.size && !G.tut) {
    const ls = [...G.aiSeats].map(i => (G.state.levels && G.state.levels[i]) || G.state.level);
    const same = ls.every(l => l === ls[0]), L0 = LEVELS[same ? ls[0] : G.state.level] || LEVELS.normal;
    lvHTML = v.n === 2 ? '' : same ? L0.name : 'Mixed levels'; // one opponent: the stars on their plate say it
  }
  if (v.teams) bits.push('Teams');
  if (v.match) bits.push(v.n === 2 ? `Best of ${v.match.bestOf} · ${v.match.wins[v.seat]}–${v.match.wins[1 - v.seat]}` : `Best of ${v.match.bestOf} · Game ${v.match.game}`);
  for (const id of (v.rules && v.rules.variants) || []) bits.push(VARIANTS[id].name);
  if (v.spectator) bits.unshift(`Watching${v.watchers > 1 ? ` · ${v.watchers} watching` : ''}`);
  else if (G.mode === 'host' && G.watchers.size) bits.push(`${G.watchers.size} watching`);
  c.classList.toggle('hide', !bits.length && !lvHTML);
  c.innerHTML = (v.spectator ? ico('eye') : '') + lvHTML + (lvHTML && bits.length ? ' · ' : '') + esc(bits.join(' · '));
  c.classList.toggle('side', L.land);
  if (L.land) { // under the seat on the right
    Object.assign(c.style, { left: L.rightX - 4 + 'px', width: L.rightW + 8 + 'px', top: L.seat.y + L.seat.h + 18 + 'px', transform: 'none' });
  } else { // in the gap between the top row and the cups
    Object.assign(c.style, { left: '50%', width: '', top: Math.max(L.topEnd + (v.n > 2 ? 2 : 14), (L.topEnd + L.tableY) / 2 + (v.n > 2 ? -10 : -2)) + 'px', transform: 'translateX(-50%)' });
  }
}

function placeButtons() {
  const mb = barGeom('me');
  let pos;
  if (!L.land) {
    const lefty = Settings.get('lefty');
    const y0 = mb.tr.y + (L.hcH - 94) / 2, xB = lefty ? L.left + 48 : L.right - 44, xA = lefty ? L.left : xB - 48;
    pos = { btnChat: [xA, y0], btnLog: [xA, y0 + 50], btnPause: [xB, y0], btnMute: [xB, y0 + 50] };
  } else {
    const x = L.rightX + (L.rightW - 92) / 2, y = L.bottom - 94;
    pos = { btnChat: [x, y], btnLog: [x, y + 50], btnPause: [x + 48, y], btnMute: [x + 48, y + 50] };
  }
  for (const id in pos) { const b = $(id); b.style.left = pos[id][0] + 'px'; b.style.top = pos[id][1] + 'px'; }
  $('btnMute').classList.toggle('off', !!Settings.get('muted') || !Settings.get('sound'));
}

function short(n) { n = (n || '').toUpperCase(); return n.length > 10 ? n.slice(0, 9) + '…' : n; }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
// "Magnus" rather than "Mad Magnus" wherever space is tight
function shortName(seat) { const id = personaIdOf(seat); return id ? PERSONAS[id].short : (G.view ? G.view.names[seat] : ''); }
const nameSize = (n, w) => clamp((w - (Settings.get('cbMarks') ? 14 : 0)) / (Math.max(5, n.length) * 0.64), 9.5, 16).toFixed(1); // as big as the plate allows

// ---------- comfort settings ----------
function applyComfort() {
  const h = document.documentElement;
  h.dataset.motion = Settings.get('motion') === 'reduced' ? 'reduced' : 'full';
  h.classList.toggle('bigtext', !!Settings.get('bigText'));
  h.classList.toggle('lefty', !!Settings.get('lefty'));
  h.classList.toggle('cb', !!Settings.get('cbMarks'));
}

// ---------- living faces ----------
// The smiley on each health board reads that player's health and poison; a quick wince or
// grin plays over it when something happens. Everyone across the table has a painted bust that
// blinks, looks around, flinches, sickens and gloats along with the game.
function seatOfRelSafe(rel) { try { return seatOfRel(rel); } catch (_) { return null; } }
const HAT_OF = { barnaby: 'cap', aldous: 'hood', hazel: 'sunhat', magnus: 'helm', nightshade: 'blossom', keeper: 'crown' };
const hatOf = (seat) => { const id = personaIdOf(seat); if (id) return HAT_OF[id]; const v = G.view; return v && v.players[seat] && HATS[v.players[seat].hat] ? v.players[seat].hat : 'none'; };
const guestLook = (seat) => (personaIdOf(seat) ? {} : { hat: hatOf(seat), tunic: 'tunic' + colorIx(seat), poison: G.view ? G.view.players[seat].poison : 0 });
function drawFace(rel) {
  const tr = els.get('tr-' + rel); if (!tr) return;
  const f = tr.querySelector('.face:not(.front):not(.back)'); if (!f) return;
  const seat = seatOfRelSafe(rel), v = G.view;
  const p = v && seat != null ? v.players[seat] : null;
  let mood = tr._faceUntil > Date.now() ? tr._faceMood : null;
  if (!mood && p && p.out) mood = 'ko';
  if (!mood && v && v.phase === 'over' && seat != null) mood = (v.winners || []).includes(seat) ? 'joy' : 'ko';
  const key = [tr._hp ?? 5, tr._po ?? 0, mood].join('|');
  if (f._key === key) return;
  f._key = key; f.innerHTML = trackerFace(tr._hp ?? 5, tr._po ?? 0, mood);
  f.classList.toggle('shiver', !mood && (tr._hp ?? 5) === 1);
}
function faceFor(rel, mood, ms) {
  const tr = els.get('tr-' + rel); if (!tr) return;
  tr._faceMood = mood; tr._faceUntil = Date.now() + ms; drawFace(rel);
  clearTimeout(tr._faceT); tr._faceT = setTimeout(() => drawFace(rel), ms + 20);
}
G.moods = {};
function moodOf(seat) {
  const v = G.view, m = G.moods[seat];
  if (m && m.until > Date.now()) return m.mood;
  const p = v && v.players[seat]; if (!p) return 'idle';
  if (v.phase === 'over') return (v.winners || []).includes(seat) ? 'happy' : 'ko';
  if (p.out) return 'ko';
  if (v.actor === seat && v.phase === 'choosing') return 'think';
  if (p.hp <= 1) return 'worried';
  if (p.poison >= 2) return 'sick';
  return 'idle';
}
function personaIdOf(seat) { const pids = G.state && G.mode !== 'guest' ? G.state.personas : G.view && G.view.personas; const id = pids && pids[seat]; return id && hasPortrait(id) ? id : null; }
const SEAT_MARKS = ['●', '▲', '■', '◆', '★', '✚'];
const markOf = (seat) => `<i class="cbm" aria-hidden="true">${SEAT_MARKS[seat % 6]}</i>`;
const busts = (seat) => document.querySelectorAll(`#board [data-bust="${seat}"]`);
function setMood(seat, mood, ms = 1400) {
  if (seat == null || !G.view || !G.view.players[seat]) return;
  if (G.moods[seat]) clearTimeout(G.moods[seat].t);
  const m = G.moods[seat] = { mood, until: Date.now() + ms };
  const paint = () => busts(seat).forEach(b => paintSeat(b.parentNode, personaIdOf(seat) || 'guest', moodOf(seat), guestLook(seat)));
  paint(); m.t = setTimeout(paint, ms + 30);
}
function moodFor(rel, mood, ms) { const seat = seatOfRelSafe(rel); if (seat != null) setMood(seat, mood, ms); }
// Eyes: follow whatever matters, and wander when nothing does
function lookAt(seat, x, y, hold = 0) {
  if (hold) (G.gazeHold ||= {})[seat] = Date.now() + hold;
  busts(seat).forEach(b => { const r = b.getBoundingClientRect(); if (!r.width) return; b.style.setProperty('--gx', clamp((x - r.left - r.width / 2) / 150, -1, 1).toFixed(2)); b.style.setProperty('--gy', clamp((y - r.top - r.height * 0.42) / 210, -1, 1).toFixed(2)); });
}
function everyoneLooks(x, y, hold) { if (G.view) G.view.players.forEach(p => { if (p.seat !== G.view.seat) lookAt(p.seat, x, y, hold); }); }
function idleEyes() {
  if (current !== 'game' || !G.view || !L || document.hidden) return;
  document.querySelectorAll('#board .bustwrap').forEach(b => { if (Math.random() < 0.2) { b.classList.add('blink'); setTimeout(() => b.classList.remove('blink'), 130); } });
  for (const p of G.view.players) {
    if (p.seat === G.view.seat || p.out || Math.random() > 0.3 || (G.gazeHold && G.gazeHold[p.seat] > Date.now())) continue;
    const i = Math.floor(Math.random() * L.K), r = cupRect(i), u = Math.random();
    u < 0.55 ? lookAt(p.seat, r.x + r.w / 2, r.y + r.h / 2) : u < 0.85 ? lookAt(p.seat, L.W / 2, L.handCY) : lookAt(p.seat, Math.random() * L.W, L.top + 40);
  }
}
setInterval(idleEyes, 700);

function setTracker(rel, hp, poison) {
  const tr = els.get('tr-' + rel);
  if (!tr) return;
  const v = G.view, over = v && v.phase === 'over', lethal = (v && v.rules && v.rules.LETHAL_POISON) || 5;
  tr.classList.toggle('poisoned', poison > 0);
  tr.style.setProperty('--pl', poison);
  tr.classList.toggle('critical', hp > 0 && hp <= 2 && !over);
  if (rel === 'me' && !(v && v.spectator)) {
    $('vigPoison').style.opacity = poison > 0 && !over ? Math.min(0.5, 0.08 + poison * 0.08) : 0;
    $('vigHeart').classList.toggle('on', hp > 0 && hp <= 2 && !over);
    if (hp <= 2 && hp > 0 && G.lastHp > 2 && !over) sfx.heart();
    heartbeat(hp === 1 && !over);
    G.lastHp = hp;
    if (poison > 0 && G.gstat) G.gstat.everPoisoned = true;
  }
  tr._hp = hp; tr._po = poison;
  const pips = tr.querySelector('.pips');
  if (pips) { const key = hp + '|' + poison; if (pips._key !== key) { pips._key = key; pips.innerHTML = pipsHTML(hp, poison, lethal); } } else { setBoard(tr, hp, poison, { lethal, max: RULES.MAX_HP }); drawFace(rel); }
}

function tavernComplete(v) {
  const seats = v.players.filter(p => !p.out).map(p => p.seat), a = v.assign;
  return a.length === seats.length + 1 && a.every(x => x != null) && a.filter(x => x === -1).length === 1 && seats.every(i => a.filter(x => x === i).length === 1);
}
function renderStatus() {
  const v = G.view, my = v.seat;
  const st = $('status'), txt = $('statusText'), btn = $('btnAction'), alt = $('btnAlt');
  Object.assign(st.style, { top: L.statusY + 'px', height: L.statusH + 'px', left: (L.land ? L.midL - 6 : 0) + 'px', right: (L.land ? L.W - L.midR - 6 : 0) + 'px' });
  btn.classList.add('hide'); btn.classList.remove('pulse'); alt.classList.add('hide');
  const isMe = (seat) => seat === my && !v.spectator;
  const nm = (seat) => esc(shortName(seat));
  const ph = v.phase;
  const showBtn = (label, enabled, fn, pulse = true) => { btn.textContent = label; btn.classList.remove('hide'); btn.disabled = !enabled; btn.classList.toggle('pulse', enabled && pulse); btn.onclick = fn; };
  const showAlt = (label, fn) => { alt.textContent = label; alt.classList.remove('hide'); alt.onclick = fn; };
  const say = (html) => { if (txt._h !== html) { txt._h = html; txt.innerHTML = html; } };
  st.classList.remove('legend');
  if (ph === 'pick') {
    say(isMe(v.pickQueue[0]) ? '<b>Choose your character</b>' : `${nm(v.pickQueue[0])} is choosing a character…`);
    if (isMe(v.pickQueue[0])) showBtn('Choose', true, openPick);
  } else if (ph === 'setting' && isMe(v.setter)) {
    const left = v.cups.filter(c => !c.slots[my]).length;
    if (left && v.me.handCards.length) say(G.sel ? 'Now tap a glowing spot' : `<b>Spike the cups</b> ${left} to go${v.strict ? ' · no take-backs' : ''}`);
    else if (v.talk) say('<b>That’s your story.</b> Stick to it');
    else if (canTalk()) say('<b>All spiked.</b> Tap a cup to talk about it, true or not');
    else say(`<b>All spiked.</b>${v.strict ? '' : ' Tap a card to take it back'}`);
    showBtn('Done', v.canFinish, () => { if (doAction({ type: 'doneSetting' })) { sfx.flip(); buzz(15); } });
    if (canGift()) showAlt('Gift a Heal', giftHeal);
  } else if (ph === 'setting') {
    say(`${nm(v.setter)} is spiking the cups…`);
  } else if (ph === 'dosing' && isMe(v.chooser)) {
    say(G.sel ? 'Now tap a glowing spot' : '<b>Add a dose.</b> One of your cards, by any cup');
    showBtn('Skip', true, () => { if (doAction({ type: 'skipDose' })) sfx.card(); }, false);
  } else if (ph === 'dosing') {
    say(`${nm(v.chooser)} is adding a dose…`);
  } else if (ph === 'choosing' && isMe(v.chooser)) {
    const classic = v.mode === 'classic', ready = classic ? ['serve', 'drink', 'dump'].every(k => v.choices[k] != null) : tavernComplete(v);
    if (G.tasting) say('<b>Taster:</b> tap a cup to taste it');
    else if (classic) { // three small signs that tick off as you go
      const sign = (k, icon, label, c) => `<span class="sign ${v.choices[k] != null ? 'ok' : ''}" style="--c:${c}">${ico(icon)}<em>${label}</em></span>`;
      st.classList.add('legend');
      say(sign('serve', 'up', nm(v.opp.seat), colorOf(v.opp.seat)) + sign('drink', 'down', 'You', 'var(--me)') + sign('dump', 'tip', 'Dump', '#c9b48e'));
    } else say(ready ? '<b>Ready?</b> Drag any cup to change it' : `<b>Hand out the cups.</b> Drag each to a player, tip one to dump it`);
    showBtn(classic ? 'Pick your fate' : 'Serve them', ready && !G.tasting, () => { if (doAction({ type: 'pickFate' })) buzz(25); });
    if (canTaste()) showAlt(G.tasting ? 'Cancel' : 'Taste', () => { G.tasting = !G.tasting; sfx.pick(); render(); });
  } else if (ph === 'choosing') {
    say(v.mode === 'classic' ? `${nm(v.chooser)} is choosing who drinks what…` : `${nm(v.chooser)} is handing out the cups…`);
  } else if (ph === 'trick') {
    say(isMe(v.trickster) ? '<b>Trickster:</b> trade your cup?' : `${nm(v.trickster)} may trade cups…`);
    if (isMe(v.trickster)) showBtn('Decide', true, openTrick);
  } else if (ph === 'reveal') {
    say('');
  } else if (ph === 'over') {
    const won = v.winners.includes(my) && !v.spectator;
    say(won ? '<b>You win!</b>' : `${v.winners.map(nm).join(' & ')} win${v.winners.length > 1 ? '' : 's'}.`);
  }
}

// ------------------------------------------------------------------ input
function canSet() { const v = G.view; return v && !v.spectator && !G.busy && v.phase === 'setting' && v.setter === v.seat; }
function canDose() { const v = G.view; return v && !v.spectator && !G.busy && v.phase === 'dosing' && v.chooser === v.seat; }
function canChoose() { const v = G.view; return v && !v.spectator && !G.busy && v.phase === 'choosing' && v.chooser === v.seat; }
const canPlace = () => canSet() || canDose();
const talks = () => { const v = G.view; return !!v && !(v.rules && v.rules.NO_TALK); };
const canTalk = () => canSet() && talks() && G.view.canFinish && (!G.tut || G.tut.talk);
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
  const p = v.players[seat], a = p.ability && ABILITIES[p.ability], lethal = v.rules.LETHAL_POISON;
  toast(a ? `${seat === v.seat ? 'You' : p.name}: ${a.name}. ${a.desc}${p.used[p.ability] ? ' (used)' : ''}` : `${seat === v.seat ? 'You' : p.name}: ${p.hp} health, ${p.poison} of ${lethal} poison`, 3200);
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
  const body = sheet(`<h2>Trickster</h2><p>You were handed the <b>${cupWord(mine)}</b>. Trade it for someone else's cup before the reveal? You can only do this once.</p>
    <div class="btns">${targets.map(t => `<button class="btn" data-t="${t}">Take ${esc(v.names[t])}'s ${cupWord(cupOf(t))}</button>`).join('')}<button class="btn gold" data-t="keep">Keep my cup</button></div>`, { dismiss: false, kind: 'trick' });
  body.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { closeSheet(); doAction({ type: 'trick', with: b.dataset.t === 'keep' ? null : +b.dataset.t }); sfx.pick(); });
}
// Tavern: tap a cup for a list of who could drink it (or just drag it to them)
function openAssign(i) {
  const v = G.view;
  const seats = v.players.filter(p => !p.out).map(p => p.seat);
  const holder = (seat) => { const k = v.assign.indexOf(seat); return k >= 0 && k !== i ? ` <small>(has the ${cupWord(v.cupNames[k])})</small>` : ''; };
  const dumpAt = v.assign.indexOf(-1);
  const body = sheet(`<h2>Who drinks the ${cupWord(v.cupNames[i])}?</h2><div class="btns">
    ${seats.map(seat => `<button class="btn assign-btn" data-to="${seat}"><span class="mini" style="--c:${colorOf(seat)}">${seat === v.seat ? faceHTML(5, 0, 'smile', hatOf(seat)) : portrait(personaIdOf(seat) || 'guest', 'idle', guestLook(seat))}</span>${seat === v.seat ? 'You' : esc(v.names[seat])}${holder(seat)}</button>`).join('')}
    <button class="btn ghost" data-to="-1">Dump it${dumpAt >= 0 && dumpAt !== i ? ` <small>(instead of the ${cupWord(v.cupNames[dumpAt])})</small>` : ''}</button>
    ${v.assign[i] != null ? '<button class="btn ghost" data-to="clear">Clear</button>' : ''}</div>`, { kind: 'assign' });
  body.querySelectorAll('[data-to]').forEach(b => b.onclick = () => {
    closeSheet();
    const to = b.dataset.to === 'clear' ? null : +b.dataset.to;
    if (doAction({ type: 'assign', cup: i, to })) { to == null ? sfx.card() : sfx.slide(G.view.cupNames[i]); buzz(10); }
  });
}
// After animations: open any choice that's waiting on me
function prompts() {
  const v = G.view; if (!v || v.spectator || current !== 'game' || G.busy || $('sheet').classList.contains('show')) return;
  if (v.phase === 'pick' && v.pickQueue[0] === v.seat) openPick();
  else if (v.phase === 'trick' && v.trickster === v.seat) openTrick();
  if (v.phase !== 'choosing') G.tasting = false;
  if (canTalk() && !v.talk && !Settings.get('talkTip') && !G.tut) { Settings.set('talkTip', true); hint('New: tap a cup to tell them it’s safe, or that it’s trouble. It doesn’t have to be true.', 5200); }
  if (canRead() != null && !Settings.get('readTip') && !G.tut) { Settings.set('readTip', true); hint(`Watch ${shortName(v.setter)}’s face as you move a cup. One slip a turn is all you’ll get.`, 5600); }
}
// A longer tip that sits over the status line
function hint(text, ms = 4000) {
  const old = $('hint'); if (old) old.remove();
  const h = document.createElement('div'); h.id = 'hint'; h.innerHTML = `<p>${esc(text)}</p>`;
  if (L && L.land) { h.classList.add('side'); h.style.left = L.left + 'px'; h.style.top = L.top + 2 + 'px'; } else h.style.top = (L ? L.myBarY - 6 : 200) + 'px'; // never over the cups
  $('game').appendChild(h); sfx.pop();
  const end = () => { h.classList.add('out'); setTimeout(() => h.remove(), 300); };
  h.addEventListener('pointerdown', end); setTimeout(end, ms);
}

// ---------- table talk: say something about a cup ----------
function closeTalk() { const p = $('talkpop'); if (p) p.remove(); }
function openTalk(i) {
  closeTalk();
  const v = G.view, r = cupRect(i), cur = v.talk && v.talk.cup === i ? v.talk.say : null, el = document.createElement('div');
  el.id = 'talkpop';
  el.innerHTML = `<b>“The ${cupWord(v.cupNames[i])}…</b><div class="row"><button class="btn small ${cur === 'safe' ? 'gold' : ''}" data-s="safe">is safe”</button><button class="btn small ${cur === 'bad' ? 'gold' : ''}" data-s="bad">is trouble”</button></div>${v.talk ? '<button class="plain" data-s="">Say nothing</button>' : '<i>True or not is up to you.</i>'}`;
  $('game').appendChild(el);
  const w = el.offsetWidth, x = clamp(r.x + r.w / 2 - w / 2, L.left, L.right - w);
  el.style.left = x + 'px'; el.style.top = r.y - el.offsetHeight - 12 + 'px'; el.style.setProperty('--tail', r.x + r.w / 2 - x + 'px');
  sfx.pop();
  el.querySelectorAll('[data-s]').forEach(b => b.onclick = () => {
    const s = b.dataset.s || null; closeTalk();
    if (doAction({ type: 'talk', cup: i, say: s }) && s) { sfx.pick(); buzz(10); say('me', s === 'safe' ? `The ${cupWord(v.cupNames[i])} is safe.` : `I’d skip the ${cupWord(v.cupNames[i])}.`); if (G.tut) coach(); }
  });
}
document.addEventListener('pointerdown', (e) => { const p = $('talkpop'); if (p && !p.contains(e.target)) closeTalk(); }, true);
// What someone says out loud when they make a claim
function claimLine(seat, t, cupName) {
  const id = personaIdOf(seat), T = id && TALKERS[id], c = cupWord(cupName);
  return T ? pickOne(T[t.say]).replace('{c}', c) : t.say === 'safe' ? `The ${c} is safe.` : `I’d skip the ${c}.`;
}

// ---------- reading faces: move a cup and watch whoever spiked it ----------
const turnKey = () => { const v = G.view; return v ? `${v.gid || G.gid}-${v.turn}` : ''; };
function canRead() { // the seat I can still read this turn, or null
  const v = G.view; if (!canChoose() || !talks() || (G.tut && !G.tut.read)) return null;
  const s = v.setter; if (s === v.seat || !personaIdOf(s) || (G.state && !G.aiSeats.has(s))) return null;
  return G.readKey === turnKey() && G.reads.cup != null ? null : s;
}
function tryRead(i, toThem) {
  const v = G.view, s = v.setter, again = G.readKey === turnKey() && G.reads.cup === i;
  if (!again && canRead() == null) return;
  if (!v.cups[i].slots[s]) return;
  if (again && G.reads.them === toThem) return;
  if (!again) G.reads = { cup: i };
  G.readKey = turnKey(); G.reads.them = toThem;
  if (G.mode === 'guest') { G.net.send({ type: 'read', cup: i, them: toThem }); return; }
  showRead(readAt(s, i, toThem), s, !again);
  if (G.mode === 'host') tellTable({ type: 'mood', seat: s, mood: G.reads.mood });
}
function readAt(seat, i, toThem) {
  const s = G.state, c = s.cups[i] && s.cups[i].slots[seat], id = s.personas && s.personas[seat]; if (!c || !id) return { shown: null, mood: 'think' };
  if (G.tut) { const bad = isBad(c.t), shown = bad ? 'bad' : 'good'; return { shown, mood: TELLS[id].face[shown + (toThem ? 'Me' : 'You')] }; } // no poker face in the lesson
  return readFace(id, PERSONAS[id].level, (s.levels && s.levels[seat]) || s.level, `${s.gid}-${s.turn}-${i}`, isBad(c.t), toThem);
}
function showRead(rd, seat, first) {
  G.reads.shown = rd.shown; G.reads.mood = rd.mood;
  setMood(seat, rd.mood, 2600);
  busts(seat).forEach(b => { const p = b.parentNode; p.classList.remove('readable', 'slip'); if (first && rd.shown) { p.getBoundingClientRect(); p.classList.add('slip'); } });
  if (first) rd.shown ? sfx.tell() : sfx.nothing();
  cue(seat, CUES[rd.mood]);
}
// A stage direction under someone's picture
function cue(seat, text) {
  const old = $('cue'); if (old) old.remove(); if (!text || !L) return;
  const rel = relOf(seat), r = L.land || rel === 'opp' ? { x: L.seat.x, w: L.seat.w, y: L.seat.y + L.seat.h + 17 } : (({ x, y, w, h }) => ({ x, w, y: y + h + 12 }))(podGeom(seat).tr);
  const e = document.createElement('div'); e.id = 'cue'; e.textContent = text; $('game').appendChild(e);
  const w = e.offsetWidth; e.style.left = clamp(r.x + r.w / 2 - w / 2, 6, L.W - w - 6) + 'px'; e.style.top = r.y + 'px';
  setTimeout(() => e.remove(), 2300);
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
    lp = setTimeout(() => { if (st && !st.drag) { peeking = true; showPeek(e._t); buzz(8); } }, 380);
  });
  e.addEventListener('pointermove', (ev) => {
    if (!st) return;
    const dx = ev.clientX - st.x, dy = ev.clientY - st.y;
    if (!st.drag && Math.hypot(dx, dy) > 9 && !peeking) {
      clearTimeout(lp);
      if (!canPlace()) { st = null; return; }
      st.drag = true; e.classList.add('dragging'); G.sel = null; sfx.pick();
      document.querySelectorAll('.card.sel').forEach(x => x.classList.remove('sel'));
      document.querySelectorAll('.slot.open').forEach(x => x.classList.add('hot'));
    }
    if (st.drag) {
      const vx = ev.clientX - (st.lx ?? ev.clientX); st.lx = ev.clientX;
      st.tilt = (st.tilt || 0) * 0.75 + Math.max(-16, Math.min(16, vx * 1.6)) * 0.25; // sways with the finger, settles when still
      put(e, ev.clientX, ev.clientY - L.hh * 0.35, L.hw * 1.04, st.tilt, 60);
      const t = dropTarget(ev.clientX, ev.clientY - L.hh * 0.35);
      if (t !== st.t) { st.t = t; if (t != null) buzz(5); }
      document.querySelectorAll('.slot').forEach((s, i) => s.classList.toggle('target', t === i));
      everyoneLooks(ev.clientX, ev.clientY, 900);
    }
  });
  const end = (ev, cancel) => {
    clearTimeout(lp);
    if (peeking) { peeking = false; hidePeek(); st = null; return; }
    if (!st) return;
    const s = st; st = null;
    if (s.drag) {
      e.classList.remove('dragging');
      document.querySelectorAll('.slot.target, .slot.hot').forEach(x => x.classList.remove('target', 'hot'));
      const t = cancel ? null : dropTarget(ev.clientX, ev.clientY - L.hh * 0.35), kind = e._t;
      if (t != null && doAction({ type: canDose() ? 'dose' : 'place', cup: t, card: s.id })) { sfx.place(kind); buzz(12); landPuff(t, kind); }
      else render();
      return;
    }
    if (!cancel) { // tap = select
      if (!canPlace()) { if (G.view.phase !== 'over' && !G.busy) toast(canChoose() ? 'Choose with the cups' : 'Hold a card to see it up close'); return; }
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

// Each card has its own colour, wherever it lands or turns over
const TINT = { acid: ['#c8f03a', '#eaff8a', '#7fae12'], poison: ['#a565ff', '#d3b0ff', '#6a2fd0'], heal: ['#ff5d6e', '#ffc2c8', '#c22a3e'], antidote: ['#3fe0a4', '#bafbe2', '#169063'], purify: ['#d6f4ff', '#ffffff', '#8fd0ee'], placebo: ['#e9c46a', '#f3e2b3', '#b08a52'] };
function landPuff(i, t) {
  if (!L) return; const sc = slotCenter(i, 'me');
  burst(sc.x, sc.y + L.sh * 0.42, { count: 16, colors: TINT[t] || TINT.placebo, speed: [0.6, 2.4], gravity: -0.01, size: [1.5, 3.2], life: [22, 42], jitter: L.sw * 0.4, dir: -Math.PI / 2, spread: 1.4 });
}
function placeSel(i) {
  if (!canPlace() || !G.sel) return;
  if (G.view.cups[i].slots[G.view.seat]) { toast('You already have a card there'); return; }
  const id = G.sel, t = (G.view.me.handCards.find(c => c.id === id) || {}).t; G.sel = null;
  if (doAction({ type: canDose() ? 'dose' : 'place', cup: i, card: id })) { sfx.place(t); buzz(12); landPuff(i, t); }
}

const DRINK_TINT = { martini: ['#d8f0a0', '#f4ffd8', '#9cc060'], mojito: ['#bfe89a', '#e9ffd8', '#6aa84a'], chalice: ['#c22a3a', '#f08a7a', '#7a0f1c'], sake: ['#fff6e0', '#ffffff', '#d8c8a0'], wooden: ['#d98a2a', '#ffe0a0', '#8a4a12'] };
const drinkOf = (i) => { const v = G.view; return (v && v.cupNames[i]) || CUP_NAMES[i % 5]; };
function spill(i, rot) {
  const r = cupRect(i), sd = Math.sign(rot) || 1;
  burst(r.x + r.w / 2 + sd * r.w * 0.5, r.y + r.h * 0.35, { count: 18, colors: DRINK_TINT[drinkOf(i)], shape: 'drop', speed: [1, 3.2], gravity: 0.3, size: [2, 4], life: [24, 44], dir: Math.PI / 2 + sd * 0.7, spread: 0.6 });
}
// Which way a dumped cup leans: the way you tipped it (right if tapped)
function tiltOf(i) { return (G.tilt && G.tilt[i]) || 45; }
// a cup tipped at the edge of the table shuffles inward so none of it leaves the screen
function tipShift(i, rot) { const r = cupRect(i), a = Math.abs(rot) * Math.PI / 180, half = (Math.cos(a) * r.w + Math.sin(a) * r.h) / 2 * 0.9, x = r.x + r.w / 2, lo = (L.land ? L.midL : 0) + 5 + half, hi = (L.land ? L.midR : L.W) - 5 - half; return lo > hi ? 0 : clamp(x, lo, hi) - x; }
const TIP = 45, TIP_AT = 22; // full tip, and how far you must tip it to dump

// Tell everyone else where the cup in my hand is, so they see me hesitate
function sendHold(i, x, y, rot) {
  if (!G.net || !G.view || G.view.spectator) return;
  const now = Date.now(); if (i >= 0 && now - (G.lastHold || 0) < 70) return; G.lastHold = now;
  const m = { type: 'hold', c: i, x: +(x / L.cw).toFixed(2), y: +(y / L.ch).toFixed(2), r: Math.round(rot), seat: G.view.seat };
  G.mode === 'guest' ? G.net.send(m) : tellTable(m);
}
function gotHold(m) { // someone else is moving a cup
  const v = G.view; if (!v || !L || G.busy || current !== 'game' || v.phase !== 'choosing' || (v.chooser === v.seat && !v.spectator)) return;
  if (G.held != null && G.held !== m.c) { G.held = null; render(); }
  if (!(m.c >= 0) || !els.get('cup' + m.c)) { G.held = null; render(); return; }
  G.held = m.c;
  const r = cupRect(m.c), cup = els.get('cup' + m.c), up = -m.y; // they sit across from us: toward them is up on our side
  cup.style.zIndex = 9; cup.style.transform = `translate(${r.x - m.x * L.cw * 0.9}px, ${r.y + up * L.ch}px) rotate(${-m.r}deg) scale(1.04)`;
  lookAt(v.chooser, r.x + r.w / 2, r.y, 700);
}

function wireCup(cup, i) {
  let st = null;
  const rect = () => cupRect(i);
  const show = (dx, dy, rot, sc = 1) => { const r = rect(); cup.style.zIndex = 40; cup.style.transform = `translate(${r.x + dx}px, ${r.y + dy}px) rotate(${rot}deg) scale(${Math.abs(rot) >= TIP_AT ? 0.86 : sc})`; };
  const seatUnder = (x, y) => { // tavern: whose place is the cup over?
    const v = G.view; let best = null, bd = 1e9;
    for (const p of L.pods) { if (v.players[p.seat].out) continue; const d = Math.hypot(x - clamp(x, p.x, p.x + p.w), y - clamp(y, p.y, p.y + p.h)); if (d < 26 && d < bd) { bd = d; best = p.seat; } }
    if (best == null && (y > L.statusY - 6 || (L.land && x < L.midL - 10 && y > L.myBarY - 10))) best = v.seat;
    return best;
  };
  const mark = (seat) => { document.querySelectorAll('#board .pod.target, #board .tracker.target').forEach(x => x.classList.remove('target')); if (seat != null) { const t = els.get('tr-' + relOf(seat)); if (t) t.classList.add('target'); } };
  cup.addEventListener('pointerdown', (ev) => {
    unlockAudio();
    if (canPlace() && G.sel) { placeSel(i); return; }
    if (canTalk()) { st = { talk: true, x: ev.clientX, y: ev.clientY }; return; }
    if (!canChoose()) { if (G.view && !G.busy && G.view.phase !== 'over') { cup.classList.remove('wob'); cup.getBoundingClientRect(); cup.classList.add('wob'); sfx.clink(drinkOf(i), 0.35); } return; }
    if (G.tasting) { G.tasting = false; if (doAction({ type: 'taste', cup: i })) { sfx.cure(); buzz(15); } return; }
    st = { x: ev.clientX, y: ev.clientY, axis: null, rot: 0, buzzed: false };
    try { cup.setPointerCapture(ev.pointerId); } catch (_) {}
    cup.classList.add('held'); lookAt(G.view.setter, ev.clientX, ev.clientY, 900);
  });
  cup.addEventListener('pointermove', (ev) => {
    if (!st || st.talk) return;
    const dx = ev.clientX - st.x, dy = ev.clientY - st.y, v = G.view, classic = v.mode === 'classic';
    if (!st.axis && Math.hypot(dx, dy) > 8) {
      st.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : classic ? 'y' : 'free';
      cup._drag = true; cup.classList.add('tipping'); sfx.lift(drinkOf(i));
    }
    if (st.axis === 'x' && !classic && (Math.abs(dy) > 44 || Math.abs(dx) > 118)) { st.axis = 'free'; st.wasTip = true; cup.classList.remove('will-dump'); }
    if (st.axis === 'x') {          // tip the cup over, following the finger
      st.rot = clamp(dx * 0.6, -TIP, TIP);
      show(tipShift(i, st.rot), 0, st.rot);
      const past = Math.abs(st.rot) >= TIP_AT;
      cup.classList.toggle('will-dump', past); setChip(cup, past ? 'dump' : null);
      if (past && !st.buzzed) { st.buzzed = true; buzz(6); } else if (!past) st.buzzed = false;
      if (past && Math.random() < 0.35) { const r = rect(), sd = Math.sign(st.rot); burst(r.x + r.w / 2 + sd * r.w * 0.42, r.y + r.h * 0.3, { count: 2, colors: DRINK_TINT[drinkOf(i)], shape: 'drop', speed: [0.5, 1.5], gravity: 0.25, size: [2, 3.5], life: [20, 34], dir: Math.PI / 2 + sd * 0.4, spread: 0.3 }); }
      sendHold(i, 0, 0, st.rot);
    } else if (st.axis === 'y') {   // slide toward a player
      const lim = L.ch * 0.5, y = dy / (1 + Math.max(0, Math.abs(dy) - lim) / lim); // resists past half a cup
      show(0, y, 0, 1.03);
      const to = dy < -24 ? v.setter : dy > 24 ? v.seat : null; setChip(cup, to);
      if (to !== st.to) { st.to = to; if (to != null) buzz(5); }
      if (Math.abs(dy) > L.ch * 0.16) tryRead(i, dy < 0);
      sendHold(i, 0, y, 0);
    } else if (st.axis === 'free') { // tavern: carry it to someone
      const away = Math.min(1, Math.hypot(dx, dy) / 160);
      show(dx, dy, clamp(dx * 0.03, -8, 8), 1.05 - away * 0.35);
      const to = seatUnder(ev.clientX, ev.clientY); setChip(cup, to);
      if (to !== st.to) { st.to = to; mark(to); if (to != null) { buzz(6); tryRead(i, to === v.setter); } }
      sendHold(i, dx, dy, 0);
    }
    if (st.axis) lookAt(v.setter, ev.clientX, ev.clientY, 900);
  });
  const end = (ev, cancel) => {
    if (!st) return;
    const s = st; st = null;
    if (s.talk) { if (!cancel && canTalk() && Math.hypot(ev.clientX - s.x, ev.clientY - s.y) < 14) openTalk(i); return; }
    const dy = ev.clientY - s.y;
    cup._drag = false; cup.classList.remove('tipping', 'will-dump', 'held'); mark(null); sendHold(-1, 0, 0, 0);
    if (cancel) { render(); return; }
    const v = G.view;
    if (v.mode === 'tavern') {
      if (s.axis === 'free' && s.wasTip && s.to == null && Math.abs(dy) < 44) { s.axis = 'x'; s.rot = Math.sign(ev.clientX - s.x) * TIP; } // a big sideways swipe is still a dump
      if (s.axis === 'x' && Math.abs(s.rot) >= TIP_AT) {
        (G.tilt ||= {})[i] = Math.sign(s.rot) * TIP;
        if (doAction({ type: 'assign', cup: i, to: -1 })) { sfx.pour(); buzz(12); spill(i, s.rot); } else render();
      } else if (s.axis === 'free' && s.to != null) { if (doAction({ type: 'assign', cup: i, to: s.to })) { sfx.slide(drinkOf(i)); buzz(12); } else render(); }
      else if (!s.axis) openAssign(i);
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
    if (doAction({ type: 'mark', cup: i, what })) { what === 'dump' ? sfx.pour() : what ? sfx.slide(drinkOf(i)) : sfx.card(); buzz(10); } else render();
  };
  cup.addEventListener('pointerup', (ev) => end(ev, false));
  cup.addEventListener('pointercancel', (ev) => end(ev, true));
}

function showPeek(t) {
  if (!t) return;
  $('peekImg').src = bigImg(t);
  $('peekText').innerHTML = `<b>${CARD_INFO[t][0]}</b>${CARD_INFO[t][1]}`;
  $('peek').classList.add('show');
}
function hidePeek() { $('peek').classList.remove('show'); }

function showDiscards(seat) {
  const v = G.view; if (!v) return;
  const p = v.players[seat], mine = seat === v.seat && !v.spectator, id = mine ? null : personaIdOf(seat);
  const counts = {}; CARD_TYPES.forEach(t => { counts[t] = 0; }); p.discard.forEach(t => counts[t]++);
  const deck = v.rules.DECK || RULES.DECK;
  const ab = p.ability ? `<p class="muted"><b>${ABILITIES[p.ability].name}:</b> ${ABILITIES[p.ability].desc}${p.used[p.ability] ? ' (used)' : ''}</p>` : '';
  sheet(`<h2>${mine ? 'Your' : esc(p.name) + "'s"} discards</h2>${ab}
    <div class="discards">${CARD_TYPES.map(t => `<div class="${counts[t] ? '' : 'zero'}"><img src="${cardImg(t)}" alt=""><b>${counts[t]}</b><small>${Math.max(0, deck[t] - counts[t])} left</small></div>`).join('')}</div>
    <p class="muted">${p.out ? 'Out of the game · ' : ''}${p.deck} in deck · ${p.hand} in hand${p.removed ? ` · ${p.removed} removed from the game` : ''}</p>${id && talks() ? noteHTML(id) : ''}
    <div class="btns"><button class="btn" data-close>Close</button></div>`).querySelector('[data-close]').onclick = closeSheet;
}
// Your notebook page on a character: what their face gives away, and what their word is worth
function noteHTML(id) {
  const n = Notes.get(id), T = TELLS[id], W = TALKERS[id], P = PERSONAS[id]; if (!T) return '';
  return `<div class="notebook"><h3>Your notes on ${esc(P.short)}</h3>
    <p>${ico('eye')}<span>${n.seen >= 3 ? `<b>${esc(T.hint)}</b> Right ${n.right} of ${n.seen} times.` : n.seen ? `Something shows on that face… <i>(seen ${n.seen} of 3)</i>` : 'No idea yet. Move a cup and watch their face.'}</span></p>
    <p>${ico('chat')}<span>${n.said >= 3 ? `<b>${esc(W.note)}</b> True ${n.true} of ${n.said} times.` : n.said ? `Too early to say. <i>True ${n.true} of ${n.said} so far</i>` : 'Haven’t caught them out yet, either way.'}</span></p></div>`;
}
function seatInfo(seat) {
  const v = G.view; if (!v || G.busy) return;
  const id = personaIdOf(seat), p = v.players[seat];
  if (id) { charSheet(id, seat); return; }
  const fr = friendLine(p.name), look = guestLook(seat);
  const body = sheet(`<div class="rung-sheet"><div class="rs-pic">${portrait('guest', moodOf(seat), look)}</div><h2>${esc(p.name)}</h2>${fr ? `<p class="rs-who">${esc(fr)}</p>` : ''}<div class="btns"><button class="btn" id="siDis">Their discards</button><button class="btn ghost" id="siX">Close</button></div></div>`);
  body.querySelector('#siDis').onclick = () => showDiscards(seat); body.querySelector('#siX').onclick = closeSheet;
}

// ------------------------------------------------------------------ event playback
function trackerCenter(rel) { const r = barGeom(rel).tr; return { x: r.x + r.w / 2, y: r.y + r.h / 2, r }; }
function floatText(rel, text, cls, delay = 0) {
  setTimeout(() => {
    const c = trackerCenter(rel);
    const f = document.createElement('div');
    f.className = 'float ' + cls; f.innerHTML = text;
    f.style.left = clamp(c.x, 74, L.W - 74) + 'px'; f.style.top = (c.y - 14) + 'px';
    board.appendChild(f); setTimeout(() => f.remove(), 1900);
  }, delay);
}
function banner(big, small = '') {
  const b = $('banner'); b.innerHTML = `<b>${esc(big)}</b>` + (small ? `<small>${esc(small)}</small>` : '');
  b.classList.remove('go'); b.getBoundingClientRect(); b.classList.add('go');
}
function hurt(rel) { const t = els.get('tr-' + rel); if (t) { t.classList.remove('hurt'); t.getBoundingClientRect(); t.classList.add('hurt'); } faceFor(rel, 'wince', 900); moodFor(rel, 'hurt', 1100); }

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
    const rung = G.mode === 'ai' && G.state && G.state.ladder != null ? LADDER[G.state.ladder] : null;
    if (rung) sub.push(rung.place, rung.twist);
    else for (const id of (v.rules && v.rules.variants) || []) sub.push(VARIANTS[id].name);
    const first = v.spectator ? `${v.names[e.setter]} goes first` : e.setter === my ? 'You go first' : `${v.names[e.setter]} goes first`;
    banner(first, sub.join(' · ') || 'They always poison the Chalice');
    sfx.turn();
    if (G.mode === 'ai' && !G.tut) { const seat = [...G.aiSeats][0]; const P = personaOf(seat); if (P.quips.hi) setTimeout(() => { say(relOf(seat), pickOne(P.quips.hi)); setMood(seat, 'happy', 1800); }, 900); }
    await wait(1300);
  } else if (e.kind === 'set') {
    if (e.setter !== my || v.spectator) sfx.card();
    if (e.talk) await hearTalk(e, v);
  } else if (e.kind === 'turn') {
    if (G.view) {
      if (v.spectator) banner(`${v.names[e.setter]}'s turn`, 'Spiking the cups');
      else banner(e.setter === my ? 'Your turn' : `${v.names[e.setter]}'s turn`, e.setter === my ? 'Spike the cups' : v.chooser === my ? 'You choose who drinks what' : '');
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
    if (r === 'me') flash('rgba(150,80,255,.5)', 700);
    G.log.unshift({ tick: true, who: you(e.seat), dmg: e.dmg });
    $('btnLog').classList.add('dot');
    setTracker(r, e.hp, G.view.players[e.seat].poison);
    if (e.seat === my && !v.spectator && G.gstat) { G.gstat.lostHp = true; G.tab.hurt += e.dmg; } else if (G.view.n === 2) G.tab.dealt += e.dmg;
    if (e.hp <= 0) G.killBlow = { tick: true, seat: e.seat, dmg: e.dmg };
    else if (e.hp === 1 && e.hp + e.dmg > 1 && !G.tut) lastSip(e.seat, v);
    await wait(1200);
  } else if (e.kind === 'round') {
    await playRound(e, v);
  } else if (e.kind === 'picked') {
    const mine = e.abilities[my];
    if (!v.spectator && mine) banner(`You are the ${ABILITIES[mine].name}`, ABILITIES[mine].desc);
    else banner('Characters chosen', 'Tap a face to see their power');
    sfx.trophy(); G.view = v; render();
    await wait(1700);
  } else if (e.kind === 'dosed') {
    if (e.seat !== my || v.spectator) { sfx.place(); if (e.cup != null) toast(`${you(e.seat)} added a dose to the ${cupWord(v.cupNames[e.cup])}`); }
  } else if (e.kind === 'taste') {
    const r = cupRect(e.cup); FX.purify(r.x + r.w / 2, r.y + r.h / 2);
    if (e.seat !== my || v.spectator) { sfx.cure(); toast(`${you(e.seat)} tasted the ${cupWord(v.cupNames[e.cup])}`); }
  } else if (e.kind === 'trick') {
    if (e.with != null) {
      banner('Trickster!', `${you(e.seat)} traded cups with ${e.with === my && !v.spectator ? 'you' : v.names[e.with]}`);
      sfx.riffle(); shake(board, 1); setMood(e.seat, 'smug', 2000); setMood(e.with, 'shock', 1800);
      G.view = v; render();
      await wait(1300);
    }
  } else if (e.kind === 'gift') {
    const r = relOf(e.to), c = trackerCenter(r);
    FX.heal(c.x, c.y); sfx.heal(); setMood(e.to, 'happy', 1800);
    floatText(r, `+${e.gained} ${ico('heart')} gift`, 'good');
    toast(`${you(e.seat)} gave ${e.to === my && !v.spectator ? 'you' : v.names[e.to]} a Heal`);
    setTracker(r, e.hp, G.view.players[e.to].poison);
    await wait(900);
  } else if (e.kind === 'out') {
    const r = relOf(e.seat);
    banner(`${you(e.seat)} ${e.seat === my && !v.spectator ? 'are' : 'is'} out!`, e.reason === 'poison' ? 'Poisoned' : 'Out of health');
    sfx.lose(); shake(board, 2); setMood(e.seat, 'ko', 4000);
    const c = trackerCenter(r); FX.acid(c.x, c.y);
    await wait(1400);
  } else if (e.kind === 'over') {
    G.view = v; render(); heartbeat(false); Tension.set(0);
    await wait(400);
    G.lastBlow = G.killBlow; G.killBlow = null;
    if (G.lastBlow && G.lastBlow.tick && !G.tut && current === 'game') await killReplay(v, G.lastBlow); // a cup had its big moment already; poison gets one here
    gameOver(v);
  }
}

// The player who spiked the cups said something about one of them
async function hearTalk(e, v) {
  const mine = e.setter === v.seat && !v.spectator, t = e.talk;
  if (!mine) {
    G.view = v; render();
    say(relOf(e.setter), claimLine(e.setter, t, v.cupNames[t.cup]), 3600);
    setMood(e.setter, t.say === 'safe' ? 'happy' : 'think', 1500);
    const r = cupRect(t.cup); lookAt(e.setter, r.x + r.w / 2, r.y + r.h / 2, 1600);
    G.tab.heard++;
    await wait(900);
  } else if (G.state && G.aiSeats.has(v.chooser) && !G.tut) { // a computer weighs your word
    G.view = v; render();
    const id = personaIdOf(v.chooser), h = trustOf(G.state, v.seat, LEVELS[(G.state.levels && G.state.levels[v.chooser]) || G.state.level]);
    await wait(500);
    setMood(v.chooser, h >= 0.62 ? 'happy' : h >= 0.42 ? 'think' : 'smug', 1900);
    if (id && Math.random() < 0.75) say(relOf(v.chooser), HEARD[id][h >= 0.62 ? 0 : h >= 0.42 ? 1 : 2]);
    await wait(900);
  }
}

// ---------- big moments ----------
function heartbeat(on) {
  if (on && !G.beat) { G.beat = setInterval(() => { if (current !== 'game' || document.hidden) return; sfx.heart(); const h = $('vigHeart'); h.classList.remove('beat'); h.getBoundingClientRect(); h.classList.add('beat'); buzz(15); }, 1150); }
  else if (!on && G.beat) { clearInterval(G.beat); G.beat = null; $('vigHeart').classList.remove('beat'); }
}
// A rubber-stamp slam across the table
function stampText(text, sub, cls = '') {
  const el = document.createElement('div');
  el.className = 'slam ' + cls;
  el.innerHTML = `<b>${text}</b>${sub ? `<span>${sub}</span>` : ''}`;
  $('game').appendChild(el);
  sfx.stamp(); buzz(35); shake(board, 1);
  setTimeout(() => el.classList.add('out'), 1500);
  setTimeout(() => el.remove(), 2000);
}
function lastSip(seat, v) {
  if (G.lastSip[seat]) return false; G.lastSip[seat] = true;
  const me = seat === v.seat && !v.spectator;
  setTimeout(() => stampText('Last sip!', me ? 'One heart left. Yours' : `${esc(shortName(seat))} has one heart left`, me ? 'me' : ''), 420);
  return true;
}
// An instant replay of the blow that ended it
function killReplay(v, k) {
  return new Promise(resolve => {
    const me = k.seat === v.seat && !v.spectator, who = me ? 'You' : esc(v.names[k.seat]);
    const el = document.createElement('div');
    el.id = 'replay';
    const cards = k.tick ? [{ t: 'poison' }] : k.cards;
    el.innerHTML = `<div class="rp-top"><i class="rec"></i>Replay · The killing blow</div>
      <div class="rp-scene">${k.tick ? '' : `<img class="rp-cup" src="${drinkImg(k.cup)}" alt="">`}
        <div class="rp-cards">${cards.map(c => `<div class="rp-card"><div class="rp-in"><img class="b" src="img/back.webp" alt=""><img class="f ${c.x ? 'x' : ''}" src="${bigImg(c.t)}" alt=""></div>${c.owner != null ? `<small>${c.owner === v.seat && !v.spectator ? 'yours' : esc(short(shortName(c.owner)))}</small>` : ''}</div>`).join('')}</div></div>
      <div class="rp-line">${k.tick ? `The poison finished ${me ? 'you' : who} off` : `${who} drank the ${cupWord(k.cup)}`}</div>
      <div class="rp-res ${k.tick ? 'pois' : k.cls}">${k.tick ? `−${k.dmg} ${ico('heart')} poison` : k.txt}</div>
      <div class="rp-hint">Tap to continue</div>`;
    document.body.appendChild(el);
    sfx.whoosh();
    requestAnimationFrame(() => el.classList.add('in'));
    const flips = [...el.querySelectorAll('.rp-card')];
    const T = [];
    flips.forEach((f, i) => T.push(setTimeout(() => { f.classList.add('up'); sfx.flip(); }, 700 + i * 450)));
    const resAt = 700 + flips.length * 450 + 250;
    T.push(setTimeout(() => { el.classList.add('hit'); sfx.stamp(); (k.cls === 'pois' || k.tick) ? sfx.poison() : sfx.acid(); buzz(40); }, resAt));
    let done = false;
    const end = () => { if (done) return; done = true; T.forEach(clearTimeout); el.classList.add('out'); setTimeout(() => { el.remove(); resolve(); }, 300); };
    T.push(setTimeout(end, resAt + 2100));
    setTimeout(() => el.addEventListener('pointerdown', end), 250);
  });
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

// ---------- the reveal, centre stage ----------
// Where each painted drink sits inside its card (x, y, width, height), so it can lift right out of the picture
const DRINK = { martini: [0.2181, 0.1072, 0.5341, 0.7108], mojito: [0.1806, 0.1827, 0.7632, 0.6206], chalice: [0.1828, 0.0984, 0.6377, 0.7493], sake: [0.0936, 0.4401, 0.8194, 0.3351], wooden: [0.1134, 0.1886, 0.7885, 0.5954] };
function stageGeo() {
  const land = L.land, top = land ? L.top : L.topEnd + 16, bot = land ? L.bottom : L.myBarY - 4, h = bot - top;
  if (!land) {
    const cup = Math.min(h * 0.36, 176), ch = Math.min(h * 0.45, 214, (L.W - 48) / 2 * 1.49), cx = L.W / 2;
    const used = 40 + cup + 16 + ch, y = top + Math.max(0, (h - used) * 0.4);
    return { cx, title: y + 6, cupX: cx, base: y + 40 + cup, cup, cardX: cx, cardY: y + 40 + cup + 16 + ch / 2, ch, cw: ch / 1.49 };
  }
  const cup = Math.min(h * 0.5, 210), ch = Math.min(h * 0.58, 230), cw = ch / 1.49, mid = L.tableCX;
  return { cx: mid, title: top + 8, cupX: mid - cw * 1.05 - 14, base: top + h * 0.56 + cup / 2, cup, cardX: mid + cw * 0.62, cardY: top + h * 0.56, ch, cw };
}
const benched = () => !!(G.view && G.view.me.out && !G.view.spectator); // knocked out and watching the rest: keep it moving
const waiting = new Set();
const tw = (ms) => new Promise(r => { // reveal pacing: quicker in Fast, at big tables, and when you tap
  const n = G.view ? G.view.n : 2, k = (Settings.get('fast') || benched() ? 0.55 : 1) * (n > 4 ? 0.62 : n > 3 ? 0.72 : 1) * (G.hurry ? 0.18 : 1);
  const done = () => { clearTimeout(t); waiting.delete(done); r(); }, t = setTimeout(done, ms * k);
  waiting.add(done);
});
function hurry() { if (!$('stage') || G.hurry) return; G.hurry = true; [...waiting].forEach(f => f()); }
$('game').addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) hurry(); }, true);

function actor(st, cls, w, h, html) { const e = document.createElement('div'); e.className = 'actor ' + cls; e.style.width = w + 'px'; e.style.height = h + 'px'; e.innerHTML = html; e._w = w; e._h = h; st.appendChild(e); return e; }
function at(e, x, y, s = 1, rot = 0) { e._at = { x, y, s, rot }; e.style.transform = `translate(${x - e._w / 2}px, ${y - e._h / 2}px) rotate(${rot}deg) scale(${s})`; }
function still(e, x, y, s, rot) { e.style.transition = 'none'; at(e, x, y, s, rot); e.getBoundingClientRect(); e.style.transition = ''; }

// One drink, standing on its own
function drinkActor(st, i, name, g) {
  const b = DRINK[name] || DRINK.wooden, CH = g.cup / 0.75, w = b[2] * CH / 1.489, h = b[3] * CH;
  const e = actor(st, 'drink ' + name, w, h, `<i class="shad"></i><img src="${drinkImg(name)}" alt="">`);
  const el = els.get('cup' + i), r = cupRect(i), box = el ? el.getBoundingClientRect() : null, off = board.getBoundingClientRect();
  const x = box ? box.left - off.left + box.width / 2 : r.x + r.w / 2, y = box ? box.top - off.top + box.height / 2 : r.y + r.h / 2;
  e._home = { x: x + (b[0] + b[2] / 2 - 0.5) * r.w, y: y + (b[1] + b[3] / 2 - 0.5) * r.h, s: b[2] * r.w / w };
  still(e, e._home.x, e._home.y, e._home.s, 0);
  return e;
}
const stand = (e, x, base, s = 1, rot = 0) => at(e, x, base - e._h * s / 2, s, rot);

// A glowing drop of whatever it was, from the cup to the drinker
async function flyOrb(from, to, colors, ms = 430) {
  const st = $('stage'); if (!st) return;
  const o = document.createElement('i'); o.className = 'orb'; o.style.setProperty('--c', colors[0]);
  st.appendChild(o);
  const t0 = performance.now(), mx = (from.x + to.x) / 2 + (to.x > from.x ? -60 : 60), my = Math.min(from.y, to.y) + Math.abs(from.y - to.y) * 0.35;
  const T = ms * (G.hurry ? 0.35 : 1);
  await new Promise(res => {
    const step = (now) => {
      const u = Math.min(1, (now - t0) / T), k = u * u * (3 - 2 * u), a = 1 - k;
      const x = a * a * from.x + 2 * a * k * mx + k * k * to.x, y = a * a * from.y + 2 * a * k * my + k * k * to.y;
      o.style.transform = `translate(${x}px, ${y}px) scale(${1.25 - k * 0.45})`;
      if (Math.random() < 0.7) burst(x, y, { count: 1, colors, speed: [0.1, 0.8], gravity: 0.02, size: [2, 4.5], life: [16, 30] });
      if (u < 1 && o.isConnected) requestAnimationFrame(step); else { o.remove(); res(); }
    };
    requestAnimationFrame(step);
  });
}

async function playRound(e, v) {
  const my = v.seat, rel = relOf, ep = G.epoch;
  const cupNames = e.cupNames || v.cupNames;
  const mineSeat = (seat) => seat === my && !v.spectator, you = (seat) => (mineSeat(seat) ? 'You' : v.names[seat]);
  const entry = { turn: v.turn, setter: you(e.setter), rows: [] };
  $('statusText').innerHTML = ''; $('statusText')._h = ''; $('btnAction').classList.add('hide'); $('btnAlt').classList.add('hide'); $('status').classList.remove('legend');
  $('coach').classList.add('hide'); const hn = $('hint'); if (hn) hn.remove();
  const hpNow = G.view.players.map(p => p.hp), poNow = G.view.players.map(p => p.poison);
  { // which cup knocks someone out? That one gets the slow, dramatic reveal
    const h = [...hpNow], po = [...poNow], lethal = (v.rules && v.rules.LETHAL_POISON) || RULES.LETHAL_POISON;
    for (const r of e.results) {
      if (r.role === 'dump' || r.seat == null || !r.fx) continue;
      const was = h[r.seat] > 0 && po[r.seat] < lethal;
      h[r.seat] += r.fx.hp; po[r.seat] += r.fx.poison;
      if (was && (h[r.seat] <= 0 || po[r.seat] >= lethal)) r._fatal = true;
    }
  }
  // everyone drinks at once, so the order is only for show: the cup that decides it goes last
  const shown = [...e.results].sort((a, b) => (a._fatal ? 1 : 0) - (b._fatal ? 1 : 0));
  G.tab.rounds++;
  const old = $('stage'); if (old) old.remove();
  const st = document.createElement('div'); st.id = 'stage'; st.innerHTML = '<div class="dim"></div><div class="ttl"></div>';
  board.appendChild(st); st.getBoundingClientRect(); st.classList.add('on'); $('game').classList.add('staging');
  const g = stageGeo(), ttl = st.querySelector('.ttl'); ttl.style.top = g.title + 'px'; ttl.style.left = g.cx + 'px';
  st.style.setProperty('--cx', g.cx + 'px'); st.style.setProperty('--cy', g.base - g.cup * 0.4 + 'px');
  const title = (html) => { ttl.innerHTML = html; ttl.classList.remove('go'); ttl.getBoundingClientRect(); ttl.classList.add('go'); };
  const drinks = {}; const drinkers = shown.filter(r => r.role !== 'dump');
  G.hurry = false;

  // everyone's drink lifts out of its card for a toast
  for (const r of e.results) { drinks[r.cup] = drinkActor(st, r.cup, cupNames[r.cup], g); els.get('cup' + r.cup)?.classList.add('used'); }
  sfx.whoosh(); everyoneLooks(g.cx, g.base, 9000);
  const nD = drinkers.length, span = drinkers.reduce((a, r) => a + drinks[r.cup]._w, 0), ts = nD > 2 ? Math.min(0.66, ((L.land ? L.midR - L.midL : L.W) - 24 - nD * 10) / span) : 0.86, tx = nD > 2 ? g.cup * 0.74 * ts : g.cup * 0.36, tb = g.base + (nD > 2 ? 0 : 30);
  await tw(40);
  const wide = drinkers.map(r => drinks[r.cup]._w * ts), row = wide.reduce((a, x) => a + x, 0) + (nD - 1) * 10; let rx = g.cx - row / 2;
  drinkers.forEach((r, k) => { const x = nD === 2 ? g.cx + (k ? 1 : -1) * tx * 1.7 : rx + wide[k] / 2; rx += wide[k] + 10; stand(drinks[r.cup], x, tb - (nD > 2 ? Math.sin((k + 0.5) / nD * Math.PI) * 26 : 0), ts, nD === 2 ? (k ? 7 : -7) : 0); });
  title('<b>Cheers!</b>');
  await tw(430);
  drinkers.forEach((r, k) => { const d = drinks[r.cup], a = d._at; at(d, nD === 2 ? g.cx + (k ? 1 : -1) * (d._w * ts * 0.5 + 1) : a.x, a.y - 12, ts, nD === 2 ? (k ? -9 : 9) : (k % 2 ? -7 : 7)); });
  await tw(170);
  sfx.clink(cupNames[drinkers[0].cup]); setTimeout(() => sfx.clink(cupNames[drinkers[nD - 1].cup]), 45); buzz(18);
  burst(g.cx, tb - g.cup * ts * 0.72, { count: 22, colors: ['#fff6d0', '#ffd86a', '#ffffff'], shape: 'star', speed: [1.5, 5], gravity: 0.06, size: [2.5, 5.5], life: [20, 40] });
  await tw(430);
  for (const r of e.results) { const d = drinks[r.cup]; if (r !== shown[0]) { d.classList.add('wait'); at(d, d._home.x, d._home.y, d._home.s, 0); } }

  // one cup at a time: the setter's cup, the chooser's cup, everyone else's, then the dumped one
  for (const r of shown) {
    G.hurry = false; if (ep !== G.epoch) return;
    st.querySelectorAll('.res').forEach(x => x.classList.add('out'));
    const name = cupNames[r.cup], d = drinks[r.cup], cupEl = els.get('cup' + r.cup);
    const cards = r.cards.map((c, owner) => c && { c, owner }).filter(Boolean), types = cards.map(x => x.c.t), fates = cardFates(types);
    const big = r._fatal && !G.tut, isDump = r.role === 'dump', me = !isDump && mineSeat(r.seat), who = isDump ? null : rel(r.seat);
    const tint = DRINK_TINT[name];
    st.style.setProperty('--cx', g.cupX + 'px'); st.classList.toggle('dark', !!big); d.classList.remove('wait'); d.classList.add('star'); d.style.zIndex = 4;
    stand(d, g.cupX, g.base, 1, 0);
    title(isDump ? `<small>Down the drain</small><b>The ${cupWord(name)}</b>` : `<small>${me ? 'You drink' : esc(shortName(r.seat)) + ' drinks'}</small><b>The ${cupWord(name)}</b>`);
    sfx.lift(name);
    if (big) { sfx.drumroll(1.5); setTimeout(() => sfx.heart(), 500); $('stage').classList.add('truth'); }
    if (!isDump && !me) { const own = r.cards[r.seat]; setMood(r.seat, big ? 'nervous' : own && isBad(own.t) ? 'worried' : 'think', 1800); }
    await tw(big ? 620 : 380);
    // the cards planted in it come along, face down, tagged with whose they are
    const n = cards.length, acts = cards.map(({ c, owner }, k) => {
      const el = els.get(c.id), a = actor(st, 'pcard ' + (mineSeat(owner) ? 'own-me' : 'own-opp'), g.cw, g.ch, `<div class="flip"><img class="b" src="img/back.webp" alt=""><img class="f" src="${bigImg(c.t)}" alt=""></div><span class="tag" style="--c:${colorOf(owner)}">${mineSeat(owner) ? 'YOURS' : esc(short(shortName(owner)))}</span>`);
      a.style.setProperty('--glow', TINT[c.t][0]);
      const p = el && el._pos; still(a, p ? p.cx : cupCX(r.cup), p ? p.cy : L.cupY + L.ch / 2, (p ? p.w : L.sw) / g.cw, p ? p.rot : 0);
      if (el) { el.style.transition = 'none'; el.style.opacity = 0; }
      return a;
    });
    acts.forEach((a, k) => { a.style.transitionDelay = k * 70 + 'ms'; at(a, g.cardX + (k - (n - 1) / 2) * (g.cw + 12), g.cardY, 1, (k - (n - 1) / 2) * 3); });
    if (n) sfx.card();
    await tw(big ? 620 : 400);
    // turn them over
    const say1 = e.talk && e.talk.cup === r.cup ? e.talk : null;
    for (let k = 0; k < n; k++) {
      const a = acts[k], t = types[k], delay = isDump ? 90 : big ? 760 : 330;
      a.style.transitionDelay = ''; a.classList.add('up'); at(a, a._at.x, a._at.y - 4, 1.05, 0); sfx.flip(); sfx.card3(t); buzz(8);
      setTimeout(() => { at(a, a._at.x, a._at.y + 4, 1, 0); }, 180);
      burst(a._at.x, a._at.y, { count: big ? 26 : 12, colors: TINT[t], shape: t === 'heal' ? 'plus' : t === 'poison' ? 'bubble' : t === 'acid' ? 'drop' : 'star', speed: [1, 3.4], gravity: 0.03, size: [2, 5], life: [24, 44], jitter: g.cw * 0.3 });
      await tw(delay);
    }
    if (say1 && say1.truth != null) { // was that claim true?
      const k = cards.findIndex(x => x.owner === say1.seat), s = document.createElement('span');
      s.className = 'verdict ' + (say1.truth ? 'true' : 'lie'); s.textContent = say1.truth ? 'TRUE' : 'BLUFF'; if (acts[k]) acts[k].appendChild(s); sfx.stamp(); buzz(20);
      judge(say1, v);
      await tw(420);
    }
    if (G.reads.cup === r.cup && G.reads.shown && !G.reads.done && r.cards[e.setter] && G.readKey === `${v.gid || G.gid}-${v.turn}`) { G.reads.done = true; noteFace(e.setter, (G.reads.shown === 'bad') === isBad(r.cards[e.setter].t)); }
    if (fates.some(Boolean)) {
      sfx.cancel(); acts.forEach((a, k) => { if (fates[k]) a.classList.add('x'); });
      await tw(360);
    }
    const [txt, cls] = resultText(r);
    entry.rows.push({ role: r.role, cup: name, who: r.seat == null ? null : you(r.seat), cards: cards.map(({ c, owner }, k) => ({ t: c.t, mine: owner === my, x: fates[k] })), txt, cls, said: say1 && say1.truth != null ? (say1.truth ? 'true' : 'lie') : null });
    if (name === 'chalice') Chalice.add(types.some(isBad));
    const cupAt = { x: g.cupX, y: g.base - d._h * 0.62 };

    if (isDump) {
      const side = tiltOf(r.cup) < 0 ? -1 : 1, bad = types.some((t, k) => isBad(t) && !fates[k]), good = types.some((t, k) => ['heal', 'antidote'].includes(t) && !fates[k]);
      at(d, d._at.x + side * d._w * 0.18, d._at.y + d._h * 0.1, 1, side * 96);
      sfx.pour(); setTimeout(() => sfx.splash(), 220);
      burst(g.cupX + side * d._w * 0.5, g.base - d._h * 0.35, { count: 34, colors: tint, shape: 'drop', speed: [2, 5.5], dir: side > 0 ? Math.PI * 0.12 : Math.PI * 0.88, spread: 0.8, gravity: 0.24, size: [2.5, 5], life: [30, 58] });
      result(st, g, bad ? 'Dodged!' : good ? 'What a waste!' : 'Nothing lost', bad ? 'good' : good ? 'bad' : 'meh');
      if (bad && v.chooser === my && !v.spectator) G.tab.dodged++;
      await tw(760);
      d.classList.add('bye'); cupEl && cupEl.classList.add('gone'); leave(acts, cards, rel);
      await tw(200);
      continue;
    }
    // drink up
    const tc = trackerCenter(who), fx = r.fx, toUp = tc.y < g.base;
    d.classList.add('sip'); at(d, d._at.x, d._at.y + (toUp ? -10 : 10), 1.04, toUp ? -14 : 14); sfx.gulp();
    await tw(260);
    const hpBefore = hpNow[r.seat];
    if (!G.tut && !v.spectator) cards.forEach(({ c, owner }, k) => {
      if (fates[k]) return;
      if (r.seat === my) { CardStats.add('drunk', c.t); if (isBad(c.t)) CardStats.add('sunk', c.t); else if (c.t !== 'placebo') CardStats.add('saved', c.t); }
      else if (owner === my && isBad(c.t)) CardStats.add('landed', c.t);
    });
    if (r._fatal) G.killBlow = { cup: name, cards: cards.map(({ c, owner }, k) => ({ t: c.t, owner, x: fates[k] })), seat: r.seat, txt, cls };
    if (G.gstat && r.seat !== my) { // for trophies: what my cards did to them
      G.gstat.myPoisonsDrunk += cards.filter(({ c, owner }, k) => owner === my && c.t === 'poison' && !fates[k]).length;
      if (name === 'chalice' && fx.poison > 0) G.gstat.chaliceTrap = true;
    }
    if (me) { G.tab.hurt += Math.max(0, -fx.hp); if (fx.hp < G.tab.worst.hp) G.tab.worst = { hp: fx.hp, cup: name }; if (fx.poison > 0) G.tab.poison += fx.poison; if (fx.hp > 0) G.tab.healed += fx.hp; }
    else if (v.n === 2 || (r.cards[my] && isBad(r.cards[my].t))) { G.tab.dealt += Math.max(0, -fx.hp); if (fx.hp < G.tab.best.hp) G.tab.best = { hp: fx.hp, cup: name, who: shortName(r.seat) }; if (fx.poison > 0) G.tab.poured += fx.poison; }

    const nothing = !fx.purified && !fx.hp && !fx.cured && !(fx.poison > 0);
    result(st, g, fx.purified ? 'Purified' : nothing ? (types.includes('heal') && types.includes('acid') ? 'Cancelled out' : 'Nothing at all') : txt, cls);
    if (nothing) { sfx.nothing(); if (!me) setMood(r.seat, 'happy', 1200); }
    if (fx.purified) sfx.purify();
    if (big) $('stage').classList.add('white');
    // the effect flies to their board and lands
    const orbs = [];
    if (fx.hp < 0) orbs.push(['bad', TINT.acid]); if (fx.poison > 0) orbs.push(['pois', TINT.poison]); if (fx.hp > 0) orbs.push(['good', TINT.heal]); if (fx.cured) orbs.push(['cure', TINT.antidote]); if (fx.purified) orbs.push(['pure', TINT.purify]);
    const fly = orbs.map(async ([k, col], j) => {
      await tw(j * 130); await flyOrb(cupAt, { x: tc.x, y: tc.y }, col);
      if (ep !== G.epoch) return;
      if (k === 'bad') {
        if (me && G.gstat) G.gstat.lostHp = true;
        sfx.acid(); FX.acid(tc.x, tc.y); hurt(who); buzz(me ? 60 : 30); shake(board, me ? (fx.hp <= -3 ? 3 : 2) : 1); if (me) flash('rgba(255,70,40,.62)', 620);
      } else if (k === 'pois') { sfx.poison(); FX.poison(tc.x, tc.y); buzz(25); if (fx.hp >= 0) { moodFor(who, 'sick', 1700); faceFor(who, 'sick', 1100); if (me) flash('rgba(150,80,255,.42)', 700); } }
      else if (k === 'good') { sfx.heal(); FX.heal(tc.x, tc.y); if (me && !fx.cured) flash('rgba(90,255,140,.5)', 600); faceFor(who, 'joy', 1100); moodFor(who, 'happy', 1500); }
      else if (k === 'cure') { sfx.cure(); FX.cure(tc.x, tc.y); if (me) flash('rgba(120,255,200,.5)', 600); faceFor(who, 'joy', 1100); moodFor(who, 'happy', 1500); }
      else { FX.purify(tc.x, tc.y); if (me) flash('rgba(200,245,255,.5)', 500); }
    });
    await Promise.all(fly);
    if (ep !== G.epoch) return;
    hpNow[r.seat] += fx.hp; poNow[r.seat] += fx.poison;
    const hpAfter = hpNow[r.seat];
    setTracker(who, hpAfter, poNow[r.seat]);
    if (big) { shake(board, 3); flash('rgba(255,255,255,.75)', 500); sfx.stamp(); }
    const sip = hpAfter === 1 && hpBefore > 1 && !G.tut && lastSip(r.seat, v);
    const NOTE = { brute: `${ico('brute')} Brute! +1 damage`, poisoner: `${ico('poisoner')} Poisoner! +1 ${ico('skull')}`, monk: `${ico('monk')} Monk: +1 ${ico('heart')}`, alchemist: `${ico('alchemist')} Alchemist: +1 ${ico('heart')}` };
    (fx.notes || []).forEach((nt, k) => floatText(who, NOTE[nt], nt === 'monk' || nt === 'alchemist' ? 'good' : 'pois', 150 + k * 380));
    // the ones who gave it to them enjoy the show
    if (me && (fx.hp < 0 || fx.poison > 0)) { if (e.chooser !== my) setMood(e.chooser, 'glee', 1900); else if (e.setter !== my) setMood(e.setter, 'glee', 1900); }
    await tw((big ? 1250 : 620) + (fx.notes && fx.notes.length ? 500 : 0) + (sip ? 1250 : 0));
    d.classList.add('bye'); cupEl && cupEl.classList.add('gone');
    leave(acts, cards, rel);
    st.classList.remove('dark', 'truth', 'white');
    await tw(190);
  }
  G.log.unshift(entry);
  $('btnLog').classList.add('dot');
  st.classList.remove('on'); $('game').classList.remove('staging');
  G.hurry = false;
  await wait(260);
  st.remove();
  if (ep !== G.epoch) return;
  e.results.forEach(r => r.cards.forEach(c => { if (c) { const el = els.get(c.id); if (el) { el.remove(); els.delete(c.id); } } }));
  els.forEach((el, id) => { if (id.startsWith('cup')) el.classList.remove('used'); });
  coachRound();
  aiQuip(e, v);
}
// used cards slide off to their owners' discard piles
function leave(acts, cards, rel) {
  acts.forEach((a, k) => { const ro = rel(cards[k].owner), d = ro === 'me' || ro === 'opp' ? barGeom(ro).disc : barGeom(ro).tr; a.classList.add('bye'); at(a, d.x + d.w / 2, d.y + d.h / 2, Math.min(0.5, d.w / a._w), 0); });
  if (acts.length) sfx.card();
}
function result(st, g, html, cls) {
  const r = document.createElement('div'); r.className = 'res ' + cls; r.innerHTML = html;
  r.style.top = g.base - g.cup * 0.52 + 'px'; st.appendChild(r);
  const w = r.offsetWidth / 2 + 4; r.style.left = clamp(g.cupX, (L.land ? L.midL : 0) + w, (L.land ? L.midR : L.W) - w) + 'px';
  setTimeout(() => r.classList.add('out'), G.hurry ? 300 : 950); setTimeout(() => r.remove(), 1500);
}
// A claim was put to the test
function judge(t, v) {
  const mine = t.seat === v.seat && !v.spectator, id = personaIdOf(t.seat);
  if (mine) { if (G.mode === 'ai' && !G.tut) Notes.myWord(t.truth); if (!t.truth) { G.tab.lies++; if (G.gstat) G.gstat.lies = (G.gstat.lies || 0) + 1; } }
  else {
    if (!t.truth) { G.tab.liedTo++; setMood(t.seat, 'smug', 1500); }
    if (id && !G.tut && Notes.word(id, t.truth)) setTimeout(() => noteFound(id, 'word'), 1400);
  }
}
function noteFace(seat, right) {
  const id = personaIdOf(seat); if (!id || G.tut) return;
  if (right && G.gstat) G.gstat.reads = (G.gstat.reads || 0) + 1;
  if (Notes.face(id, right)) setTimeout(() => noteFound(id, 'face'), 1400);
}
// You've worked something out: a page for the notebook
function noteFound(id, kind) {
  if (current !== 'game') return;
  const P = PERSONAS[id], el = document.createElement('div'); el.id = 'notepop';
  el.innerHTML = `<span class="np">${portrait(id, kind === 'face' ? TELLS[id].face.badYou : 'idle')}</span><div><small>${kind === 'face' ? 'You’ve worked out their tell' : 'You know what their word is worth'}</small><b>${esc(P.short)}</b><p>${esc(kind === 'face' ? TELLS[id].hint : TALKERS[id].note)}</p></div>`;
  $('app').appendChild(el); sfx.trophy(); buzz(20);
  requestAnimationFrame(() => el.classList.add('in'));
  const end = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 400); };
  el.addEventListener('pointerdown', end); setTimeout(end, 4600);
  if (Notes.solved() >= 6) { const t = Trophies.award('mindreader'); if (t) setTimeout(() => trophyPop(t), 5200); }
}

// The bill for the evening. The loser pays.
function tabHTML(v, win) {
  const t = G.tab, mins = Math.max(1, Math.round((Date.now() - t.t0) / 60000)), rung = G.state && G.state.ladder != null ? LADDER[G.state.ladder] : null;
  const rows = [[`${t.rounds} round${t.rounds === 1 ? '' : 's'} of drinks`, t.rounds * 3]];
  if (t.dealt) rows.push([`${t.dealt} heart${t.dealt > 1 ? 's' : ''} knocked out of ${v.n > 2 ? 'the table' : esc(shortName(v.opp.seat))}`, t.dealt * 2]);
  if (t.poured) rows.push([`${t.poured} dose${t.poured > 1 ? 's' : ''} of your Poison, served`, t.poured * 2]);
  if (t.dodged) rows.push([`${t.dodged} bad cup${t.dodged > 1 ? 's' : ''} down the drain`, t.dodged]);
  if (t.healed) rows.push([`${t.healed} heart${t.healed > 1 ? 's' : ''} of medicine`, t.healed]);
  if (t.lies) rows.push([`${t.lies} barefaced lie${t.lies > 1 ? 's' : ''} told`, t.lies * 4]);
  if (t.liedTo) rows.push([`${t.liedTo} lie${t.liedTo > 1 ? 's' : ''} listened to`, 0]);
  if (t.hurt > 5) rows.push(['Mopping up after you', 2]);
  const extra = [t.best.hp <= -2 ? `Best served: the ${cupWord(t.best.cup)}, ${-t.best.hp} damage` : '', t.worst.hp <= -2 ? `Worst sip: the ${cupWord(t.worst.cup)}, ${-t.worst.hp} damage` : ''].filter(Boolean);
  const total = rows.reduce((a, r) => a + r[1], 0), payer = win ? (v.teams ? 'the other team' : v.n > 2 ? 'everyone else' : esc(shortName(v.opp.seat))) : 'you';
  return `<div class="tab"><div class="tab-h"><b>The Tab</b><small>${rung ? esc(rung.place) + ' · ' : ''}${mins} min</small></div>
    ${rows.slice(0, 6).map(([a, n]) => `<div class="tab-r"><span>${a}</span><i></i><b>${n || 'free'}</b></div>`).join('')}
    <div class="tab-r tot"><span>Total</span><i></i><b>${total} coins</b></div>${extra.length ? `<p>${extra.join('<br>')}</p>` : ''}
    <div class="tab-paid">Paid by ${payer}</div></div>`;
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
  let head;
  let why = v.reason === 'poison' ? (win ? `${esc(loserName)} succumbed to the poison.` : 'The poison got you.') : (win ? `${esc(loserName)} is out of health.` : "You're out of health.");
  if (multi) why = v.teams ? (win ? 'Your team is the last one standing.' : `${v.winners.map(i => esc(v.names[i])).join(' & ')} outlasted your team.`) : (win ? 'Last one standing!' : `${esc(v.names[v.winner])} is the last one standing.`);
  win ? sfx.win() : sfx.lose(); buzz(win ? 30 : 60);
  if (win) { confetti(); } else { board.classList.add('lost'); flash('rgba(120,0,0,.9)', 1200); }
  const online = G.mode === 'host' || G.mode === 'guest';
  const m = v.match, need = m ? Math.ceil(m.bestOf / 2) : 0;
  const matchOver = !!m && Math.max(...m.wins) >= need;
  const matchWon = matchOver && m.wins[v.seat] >= need;
  let newTrophies = [];
  const rungI = G.mode === 'ai' && G.state && G.state.ladder != null && !G.tut ? G.state.ladder : null;
  const rung = rungI != null ? LADDER[rungI] : null;
  const rungBeat = !!rung && (rung.bestOf ? matchWon : win);
  const rungMore = !!rung && rung.bestOf && !matchOver; // the Keeper's match goes on
  if (G.counted !== G.gid) {
    G.counted = G.gid;
    if (rungBeat) Ladder.won(rungI);
    if (G.mode === 'ai' && !G.tut) { recordStat(win); saveHabits(G.state); }
    if (online && !multi) recordFriend(v.opp.name, win);
    if (!G.tut) newTrophies = Trophies.checkGame({
      solo: G.mode === 'ai', online, win, hp: v.me.hp, ...(G.gstat || {}), matchWon, variants: (v.rules && v.rules.variants) || [],
      players: v.n, teams: !!v.teams, ladderCleared: Ladder.cleared, drankAll: CardStats.drankAll(),
      persona: G.mode === 'ai' && G.state && !multi ? G.state.persona : null, games: getStats().w + getStats().l,
      level: G.mode === 'ai' && G.state ? ([...G.aiSeats].every(i => ((G.state.levels && G.state.levels[i]) || G.state.level) === 'expert') ? 'expert' : G.state.level) : null,
    });
    if (G.tut) finishTutorial();
  }
  if (G.mode === 'ai' && !G.tut) { const seat = v.winners.find(w => G.aiSeats.has(w)) ?? [...G.aiSeats][0]; setTimeout(() => say(relOf(seat), pickOne(win ? personaOf(seat).quips.lose : personaOf(seat).quips.win)), 700); }
  head = win ? (v.teams ? 'Your team wins!' : 'You Win!') : 'You Lose'; let line2 = '';
  if (m) {
    line2 = multi ? 'Match: ' + v.players.map(p => `${p.seat === v.seat ? 'You' : esc(p.name)} ${m.wins[p.seat]}`).join(' · ') : `Match: ${m.wins[v.seat]}–${m.wins[1 - v.seat]}`;
    if (matchOver) head = matchWon ? 'Match won!' : 'Match lost';
  }
  const fr = online ? friendLine(v.opp.name) : '';
  const guestWaits = G.mode === 'guest' && multi;
  let btnText = guestWaits ? 'Ready' : m && !matchOver ? `Game ${m.game + 1}` : online ? 'Rematch' : 'Play again';
  let ladderNote = '';
  if (rung && !rungMore) {
    const nxt = LADDER[rungI + 1];
    if (rungBeat && nxt) { btnText = `Next: ${nxt.place}`; ladderNote = `${esc(rung.place)} cleared! ${esc(PERSONAS[nxt.pid].name)} is waiting.`; }
    else if (rungBeat) { head = 'Top of the Ladder!'; ladderNote = 'You beat every regular and the Keeper himself. The Chalice is yours.'; btnText = 'Play again'; }
    else { btnText = 'Try again'; ladderNote = `${esc(PERSONAS[rung.pid].name)} still holds ${esc(rung.place)}.`; }
  }
  const loserId = personaIdOf(v.opp.seat);
  const body = sheet(`<div class="result-top">${multi ? '' : `<span class="rt ${win ? 'ko' : ''}">${portrait(loserId || 'guest', win ? 'ko' : 'glee', guestLook(v.opp.seat))}</span>`}<div class="result-big ${win ? '' : 'lose'}">${head}</div></div>
    <p>${why}${line2 ? `<br><b>${line2}</b>` : ''}</p>${G.tut || G.tab.rounds < 1 ? '' : tabHTML(v, win)}${ladderNote ? `<p class="ladder-note">${ico('crown')} ${ladderNote}</p>` : ''}${fr ? `<p class="muted">${esc(fr)}</p>` : ''}<p class="muted" id="rematchNote"></p>
    <div class="btns"><button class="btn gold" id="btnRematch">${btnText}</button>${G.lastBlow && !G.tut ? `<div class="row2"><button class="btn ghost" id="btnReplay">Watch it again</button><button class="btn ghost" id="btnOverMenu">${rung ? 'The Ladder' : 'Main menu'}</button></div>` : `<button class="btn ghost" id="btnOverMenu">${rung ? 'The Ladder' : 'Main menu'}</button>`}</div>`, { dismiss: false, kind: 'over' });
  const rp = body.querySelector('#btnReplay'); if (rp) rp.onclick = () => killReplay(v, G.lastBlow);
  body.querySelector('#btnRematch').onclick = () => {
    if (rung && !rungMore && rungBeat && LADDER[rungI + 1]) { closeSheet(); startRung(rungI + 1); return; }
    rematch();
  };
  if (rung) { body.querySelector('#btnOverMenu').onclick = () => { closeSheet(); try { localStorage.removeItem(SAVE_KEY); } catch (_) {} G.mode = null; openLadder(); }; } else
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
    teams: !!s.teams, players: s.n, level: s.pick || s.level, levels: s.levels, ladder: s.ladder ?? null,
  };
}

function rematch() {
  if (G.mode === 'ai') {
    const s = G.state, o = nextGameOpts(s);
    closeSheet();
    if (s.tutorial) { startSolo(null, { persona: 'barnaby' }); return; }
    startSolo(null, { ...o, personas: s.personas, ladder: s.ladder ?? null });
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
  const o = nextGameOpts(G.state), hats = G.state.seats.map(p => p.hat);
  G.state = newGame([myName(), G.peerName || 'Friend'], o.first, { variants: o.variants, match: o.match });
  G.state.seats.forEach((p, i) => { p.hat = hats[i]; });
  G.state.gid = Math.random().toString(36).slice(2);
  G.state.turnLimit = Settings.get('timer') || 0;
  pushState();
}

// ------------------------------------------------------------------ reactions, ledger, stats
const pickOne = (a) => a[Math.floor(Math.random() * a.length)];

function say(rel, text, ms = 2900) {
  if (current !== 'game' || !L || !rel) return;
  const g = $('game'), me = rel === 'me', b = barGeom(rel).label, pod = !me && rel !== 'opp' ? podGeom(+rel.slice(1)) : null;
  g.querySelectorAll(`.bubble[data-r="${rel}"]`).forEach(x => x.remove());
  const el = document.createElement('div');
  el.className = 'bubble'; el.dataset.r = rel; el.textContent = text; el.style.animationDuration = ms + 'ms';
  g.appendChild(el);
  const w = el.offsetWidth, h = el.offsetHeight; let x, y, tail;
  if (me) { x = b.x + 6; y = b.y - h - 4; tail = 22; }
  else if (L.land) { // beside whoever's talking
    if (rel === 'opp' || els.get('seat-focus')?.querySelector('.bustwrap')?.dataset.bust === rel.slice(1)) { el.classList.add('down', 'narrow'); el.style.maxWidth = L.rightW + 14 + 'px'; x = L.right - el.offsetWidth + 4; y = L.seat.y + L.seat.h + 20; tail = L.seat.x + L.seat.w / 2 - x; } else { el.classList.add('left'); x = pod.tr.x + pod.tr.w + 10; y = pod.tr.y + pod.tr.h / 2 - h / 2; }
  } else { el.classList.add('down'); const cx = b.x + b.w / 2; x = clamp(cx - w / 2, 8, L.W - w - 8); y = b.y + b.h + (rel === 'opp' ? 18 : 8); tail = cx - x; }
  el.style.left = clamp(x, 8, L.W - el.offsetWidth - 8) + 'px'; el.style.top = y + 'px'; if (tail != null) el.style.setProperty('--tail', tail + 'px');
  sfx.pop();
  setTimeout(() => el.remove(), ms + 60);
}

function aiQuip(e, v) {
  if (G.mode !== 'ai' || G.tut) return;
  if (e.talk && e.talk.truth != null && e.talk.seat === v.seat && G.aiSeats.has(e.chooser) && !G.view.players[e.chooser].out && Math.random() < 0.8) { // they found out whether you meant it
    const id = personaIdOf(e.chooser); if (id) { setMood(e.chooser, e.talk.truth ? 'happy' : id === 'magnus' || id === 'nightshade' ? 'glee' : 'shock', 2400); setTimeout(() => say(relOf(e.chooser), CAUGHT[id][e.talk.truth ? 1 : 0]), 300); return; }
  }
  if (Math.random() > 0.45) return;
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
  if (line && G.view && !G.view.players[seat].out) {
    setMood(seat, bad(mine) ? 'glee' : ai.filter(bad).some(r => r.seat === seat) ? 'sad' : 'happy', 2200);
    const emo = Math.random() < 0.35 ? (bad(mine) ? pickOne(['laugh', 'skull']) : line && ai.filter(bad).some(r => r.seat === seat) ? pickOne(['angry', 'cry']) : 'cheers') : null;
    setTimeout(() => emo ? showEmote(relOf(seat), emo) : say(relOf(seat), line), 300);
  }
}

// ---------- chat: emotes, saved quick texts, and typed messages ----------
const CHAT_REPLY = {
  barnaby: ['Ha! I like you.', 'Another round?', "Now that's tavern talk!"],
  aldous: ['Peace be with you.', 'Hmm. Interesting.', 'Silence is also an answer.'],
  hazel: ['Oh, you sweet thing.', 'Mind the bottles, dear.', 'I have a tonic for that.'],
  magnus: ['WHAT?', 'Less talk, more drinking!', 'HA!'],
  nightshade: ['How charming.', 'Careful what you say, darling.', 'Mm-hm.'],
  keeper: ['…', 'The Chalice hears you.', 'Words are cheap. Drinks are not.'],
};
const EMOTE_REPLY = { cheers: ['cheers'], laugh: ['angry', 'laugh'], gasp: ['laugh'], cry: ['laugh', 'love'], angry: ['laugh', 'skull'], love: ['love', 'cheers'], skull: ['laugh', 'angry'] };
const cleanText = (t) => String(t || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
const quickList = () => { const q = Settings.get('quick'); return Array.isArray(q) ? q : [...PHRASES]; };
function aiSeatToReply() { const c = [...G.aiSeats].filter(x => G.view && !G.view.players[x].out); return c.length ? pickOne(c) : null; }

function showEmote(rel, k) {
  if (current !== 'game' || !L || !EMOTES[k]) return;
  const seat = seatOfRelSafe(rel), at = rel === 'opp' ? L.seat : barGeom(rel).tr, c = { x: at.x + at.w / 2, y: at.y + at.h * 0.4 };
  if (seat != null && rel !== 'me') setMood(seat, EMOTES[k].mood || 'happy', 2300); else if (rel === 'me') faceFor('me', { happy: 'joy', shock: 'terrified', sad: 'worried', hurt: 'wince', smug: 'smile' }[EMOTES[k].mood] || 'joy', 2000);
  const el = document.createElement('div');
  el.className = 'emote-pop';
  el.innerHTML = EMOTES[k].svg;
  el.style.left = c.x + 'px'; el.style.top = c.y + 'px';
  $('game').appendChild(el);
  sfx.emote();
  setTimeout(() => el.remove(), 2300);
}
function sendEmote(k) {
  if (Date.now() - (G.lastEmote || 0) < 700) return;
  G.lastEmote = Date.now();
  showEmote('me', k);
  if (G.net && G.mode === 'host') { G.net.sendPlayers({ type: 'emote', e: k, seat: 0 }); if (G.net.watcherIds().length) G.net.sendWatchers({ type: 'emote', e: k, seat: 0 }); }
  else if (G.net && G.mode === 'guest') G.net.send({ type: 'emote', e: k });
  else if (G.mode === 'ai' && Math.random() < 0.7) { const seat = aiSeatToReply(); if (seat != null) setTimeout(() => showEmote(relOf(seat), pickOne(EMOTE_REPLY[k] || ['cheers'])), 900); }
}
function sendChat(text) {
  text = cleanText(text); if (!text) return;
  if (Date.now() - G.lastChat < 1200) { toast('Easy there, one at a time'); return; }
  G.lastChat = Date.now();
  say('me', text);
  const pi = PHRASES.indexOf(text);
  const msg = pi >= 0 ? { type: 'chat', i: pi, text } : { type: 'chat', text };
  if (G.net && G.mode === 'host') { G.net.sendPlayers({ ...msg, seat: 0 }); if (G.net.watcherIds().length) G.net.sendWatchers({ ...msg, seat: 0 }); }
  else if (G.net && G.mode === 'guest') G.net.send(msg);
  else if (G.mode === 'ai' && Math.random() < 0.65) {
    const seat = aiSeatToReply(); if (seat == null) return;
    const id = personaIdOf(seat) || 'barnaby';
    const reply = pi === 0 ? 'Cheers!' : pi === 3 ? 'I have no idea what you mean.' : pi === 1 ? 'After you.' : pi === 2 ? 'Who, me?' : pi === 5 ? 'Good game!' : pickOne(CHAT_REPLY[id] || CHAT_REPLY.barnaby);
    setTimeout(() => say(relOf(seat), reply), 1100);
  }
}
function openReactions(editing = false) {
  const list = quickList();
  const body = sheet(`<h2>Say something</h2>
    <div class="emote-row">${Object.entries(EMOTES).map(([k, e]) => `<button class="emo" data-e="${k}" aria-label="${e.name}">${e.svg}</button>`).join('')}</div>
    <div class="quick-list ${editing ? 'editing' : ''}">${list.map((t, i) => `<button class="btn quick" data-q="${i}">${esc(t)}${editing ? `<i class="qx">${ico('close')}</i>` : ''}</button>`).join('')}${!list.length ? '<p class="muted small">No quick texts. Type one below and save it.</p>' : ''}</div>
    <div class="chat-type"><input id="chatIn" maxlength="60" placeholder="Type a message…" enterkeyhint="send" autocomplete="off"><button class="btn gold small" id="chatSend">Send</button></div>
    <div class="chat-tools"><button class="btn ghost small" id="chatSave">${ico('star')} Save as quick text</button><button class="btn ghost small" id="chatEdit">${editing ? 'Done editing' : 'Edit list'}</button>${editing ? '<button class="btn ghost small" id="chatReset">Reset</button>' : ''}</div>`, { kind: 'chat' });
  body.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { closeSheet(); sendEmote(b.dataset.e); });
  body.querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
    const i = +b.dataset.q;
    if (editing) { const q = quickList(); q.splice(i, 1); Settings.set('quick', q); sfx.card(); openReactions(true); return; }
    closeSheet(); sendChat(list[i]);
  });
  const inp = body.querySelector('#chatIn');
  const send = () => { const t = cleanText(inp.value); if (!t) { inp.focus(); return; } closeSheet(); sendChat(t); };
  body.querySelector('#chatSend').onclick = send;
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
  body.querySelector('#chatSave').onclick = () => {
    const t = cleanText(inp.value); if (!t) { toast('Type something first'); inp.focus(); return; }
    const q = quickList(); if (q.includes(t)) { toast('Already saved'); return; }
    if (q.length >= 12) { toast('12 quick texts max. Edit the list to make room.'); return; }
    q.push(t); Settings.set('quick', q); sfx.pick(); toast('Saved'); openReactions(editing);
  };
  body.querySelector('#chatEdit').onclick = () => openReactions(!editing);
  const rs = body.querySelector('#chatReset'); if (rs) rs.onclick = () => { Settings.set('quick', [...PHRASES]); openReactions(true); };
}
function gotChat(m) {
  if (!G.view) return;
  const rel = relOf(m.seat ?? G.view.opp.seat);
  const t = m.text ? cleanText(m.text) : PHRASES[m.i];
  if (t) say(rel, t);
}
function gotEmote(m) { if (G.view && EMOTES[m.e]) showEmote(relOf(m.seat ?? G.view.opp.seat), m.e); }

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
  $('trophyName').textContent = t.won || 'Trophy: ' + t.name;
  $('trophyReward').textContent = t.won ? t.desc : Trophies.rewardText(t);
  const pi = $('trophyPic'); pi.innerHTML = t.reward[0] === 'hat' ? portrait('guest', 'happy', { hat: t.reward[1], tunic: 'tunic0' }) : ico('trophy', 'pop');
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
  stopAI(); clearTimeout(G.nextTimer); closeTalk();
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
    drawQR(code);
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
        G.lobby.push({ id: from, name, hat: HATS[m.hat] ? m.hat : 'none' }); seat = G.lobby.length; G.seatOf.set(from, seat);
      }
      if (seat == null) { // the table is full: they watch
        G.watchers.set(from, name);
        net.sendTo(from, { type: 'watch' });
        if (G.state) net.sendTo(from, { type: 'view', v: { ...viewFor(G.state, 0, true), watchers: G.watchers.size } });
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
      if (err) { net.sendTo(from, { type: 'err', msg: err }); net.sendTo(from, { type: 'view', v: viewFor(G.state, seat) }); return; }
      if (m.a.type === 'place' || m.a.type === 'dose') sfx.place();
      if (m.a.type === 'mark' || m.a.type === 'assign') sfx.slide();
      pushState();
    } else if (m.type === 'hold') { // their hand on a cup
      if (!G.state || G.state.phase !== 'choosing' || actorOf(G.state) !== seat) return;
      const out = { type: 'hold', c: +m.c, x: +m.x || 0, y: +m.y || 0, r: +m.r || 0, seat }; gotHold(out); tellTable(out, from);
    } else if (m.type === 'read') { // a guest is watching a computer's face
      const s = G.state; if (!s || s.phase !== 'choosing' || actorOf(s) !== seat || !G.aiSeats.has(s.setter) || (s.rules && s.rules.NO_TALK)) return;
      const key = `${s.gid}-${s.turn}`; if (!G.guestRead || G.guestRead.key !== key) G.guestRead = { key, cup: m.cup }; if (G.guestRead.cup !== m.cup) return;
      const rd = readAt(s.setter, m.cup, !!m.them); setMood(s.setter, rd.mood, 2600); tellTable({ type: 'mood', seat: s.setter, mood: rd.mood }, from); net.sendTo(from, { type: 'face', seat: s.setter, mood: rd.mood, shown: rd.shown });
    } else if (m.type === 'rematch') {
      if (G.state && G.state.n > 2) { const n = $('rematchNote'); if (n) n.textContent = `${G.state.seats[seat].name} is ready`; return; }
      G.want[1] = true;
      const n = $('rematchNote'); if (n) n.textContent = `${G.peerName} wants a rematch!`;
      maybeStartRematch();
    } else if (m.type === 'chat') {
      const out = { type: 'chat', i: m.i, text: m.text ? cleanText(m.text) : undefined, seat };
      gotChat(out);
      for (const [id] of G.seatOf) if (id !== from) net.sendTo(id, out);
      if (net.watcherIds().length) net.sendWatchers(out);
    } else if (m.type === 'emote') {
      if (!EMOTES[m.e]) return;
      const out = { type: 'emote', e: m.e, seat };
      gotEmote(out);
      for (const [id] of G.seatOf) if (id !== from) net.sendTo(id, out);
      if (net.watcherIds().length) net.sendWatchers(out);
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
  [myHat(), ...G.lobby.map(x => x.hat)].forEach((h, i) => { if (G.state.seats[i]) G.state.seats[i].hat = h || 'none'; });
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
  G.state.seats.forEach((p, i) => { p.hat = s.seats[i].hat; });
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
    else if (m.type === 'emote') gotEmote(m);
    else if (m.type === 'hold') gotHold(m);
    else if (m.type === 'hover') hoverCup(m.c, m.seat);
    else if (m.type === 'mood') setMood(m.seat, m.mood, 2600);
    else if (m.type === 'face') { const first = G.reads.shown === undefined; showRead(m, m.seat, first); }
    else if (m.type === 'bye') opponentLeft();
  };
  net.onstatus = (s) => {
    if (s === 'connected') { net.send({ type: 'hello', name: myName(), hat: myHat() }); }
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
  if (L) { el.style.left = (L.land ? L.midL : L.left) + 'px'; el.style.top = (L.land ? L.statusY + 8 : Math.max(L.topEnd + 14, (L.topEnd + L.tableY) / 2 - 4)) + 'px'; }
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

// A QR code of the invite link: a friend in the same room scans it with their camera
function qrSVG(code) { const q = window.qrcode(0, 'M'); q.addData(inviteLink(code)); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }
function drawQR(code) {
  const el = $('hostQR');
  try { el.innerHTML = qrSVG(code); } catch (_) { el.classList.add('hide'); $('hostQRNote').classList.add('hide'); return; }
  el.classList.remove('hide'); $('hostQRNote').classList.remove('hide');
  el.onclick = () => { const b = sheet(`<h2>Scan to join</h2><div class="qr big">${qrSVG(code)}</div><p class="center">Code <b>${code}</b></p><div class="btns"><button class="btn ghost" id="qrClose">Close</button></div>`); b.querySelector('#qrClose').onclick = closeSheet; };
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
  $('hostQR').classList.add('hide'); $('hostQRNote').classList.add('hide');
  $('lobbyChoose').classList.remove('hide'); $('lobbyHost').classList.add('hide'); $('lobbyJoin').classList.add('hide');
}

// ------------------------------------------------------------------ menus
function refreshMenu() {
  let saved = null; try { saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (_) {}
  $('btnContinue').classList.toggle('hide', !saved);
  $('btnTutorial').classList.toggle('hide', !!Settings.get('tutorialDone'));
  $('ladderMenuNote').textContent = Ladder.done() ? 'Cleared' : `${Ladder.cleared}/${LADDER.length}`;
  const st = getStats();
  $('stats').textContent = st.w + st.l ? `vs Computer: ${st.w} won · ${st.l} lost${st.best > 1 ? ` · best streak ${st.best}` : ''}` : '';
  if (isIOS() && !isStandalone() && !localStorage.getItem('tapc.a2hs')) $('a2hs').classList.remove('hide');
}

function openSettings() {
  const d = Settings.data;
  const body = sheet(`<h2>Settings</h2>
    <div class="setting"><span>Sound</span><input type="range" id="setVol" min="0" max="1" step="0.05" value="${d.sound}"></div>
    <div class="setting"><span>Tavern music</span><input type="range" id="setMus" min="0" max="1" step="0.05" value="${d.music}"></div>
    <div class="setting"><span>${isIOS() ? 'Button taps you can feel' : 'Vibration'}<small>${isIOS() ? 'A tiny tick on iOS 26.5 or newer. Restart the app after changing it' : 'Buzzes on hits, cards and cups'}</small></span><button class="toggle ${d.haptics ? 'on' : ''}" id="setHap" aria-label="Vibration"></button></div>
    <div class="setting"><span>Peek at my cups<small>Mark your face-down cards so you don't have to remember them</small></span><button class="toggle ${d.peek ? 'on' : ''}" id="setPeek" aria-label="Peek"></button></div>
    <div class="setting"><span>Reveal speed</span><span class="seg" id="setSpeed"><button data-v="0" class="${d.fast ? '' : 'on'}">Normal</button><button data-v="1" class="${d.fast ? 'on' : ''}">Fast</button></span></div>
    <div class="setting"><span>Name</span><input type="text" id="setName" maxlength="12" value="${esc(d.name || '')}" placeholder="Player"></div>
    <h3 class="set-h">Comfort</h3>
    <div class="setting wide"><span>Motion<small>Reduced: no shaking, softer flashes, fewer particles</small></span><span class="seg" id="setMotion"><button data-v="full" class="${d.motion !== 'reduced' ? 'on' : ''}">Full</button><button data-v="reduced" class="${d.motion === 'reduced' ? 'on' : ''}">Reduced</button></span></div>
    <div class="setting wide"><span>Text size</span><span class="seg" id="setText"><button data-v="0" class="${d.bigText ? '' : 'on'}">Normal</button><button data-v="1" class="${d.bigText ? 'on' : ''}">Large</button></span></div>
    <div class="setting wide"><span>Game buttons<small>Which side your buttons and the Done button sit on (tall screens)</small></span><span class="seg" id="setHand"><button data-v="0" class="${d.lefty ? '' : 'on'}">Right</button><button data-v="1" class="${d.lefty ? 'on' : ''}">Left</button></span></div>
    <div class="setting"><span>Colorblind marks<small>Adds a shape to every player's color</small></span><button class="toggle ${d.cbMarks ? 'on' : ''}" id="setCB" aria-label="Colorblind marks"></button></div>
    <p class="muted" style="font-size:13px">TAP-C ${VERSION}</p>
    <div class="btns"><button class="btn gold" id="setDone">Done</button></div>`);
  body.querySelector('#setVol').oninput = (e) => { unlockAudio(); setVolume(+e.target.value); if (L) placeButtons(); };
  body.querySelector('#setVol').onchange = () => sfx.place();
  body.querySelector('#setMus').oninput = (e) => { unlockAudio(); setMusic(+e.target.value); };
  body.querySelectorAll('#setSpeed button').forEach(b => b.onclick = () => { Settings.set('fast', b.dataset.v === '1'); body.querySelectorAll('#setSpeed button').forEach(x => x.classList.toggle('on', x === b)); sfx.pick(); });
  const segSet = (id, key, val) => body.querySelectorAll(id + ' button').forEach(b => b.onclick = () => { Settings.set(key, val(b.dataset.v)); body.querySelectorAll(id + ' button').forEach(x => x.classList.toggle('on', x === b)); applyComfort(); sfx.pick(); if (L && current === 'game') render(true); });
  segSet('#setMotion', 'motion', v => v);
  segSet('#setText', 'bigText', v => v === '1');
  segSet('#setHand', 'lefty', v => v === '1');
  body.querySelector('#setCB').onclick = (e) => { Settings.set('cbMarks', !Settings.get('cbMarks')); e.currentTarget.classList.toggle('on'); applyComfort(); };
  body.querySelector('#setHap').onclick = (e) => { Settings.set('haptics', !Settings.get('haptics')); e.currentTarget.classList.toggle('on'); buzz(20); };
  body.querySelector('#setPeek').onclick = (e) => { Settings.set('peek', !Settings.get('peek')); e.currentTarget.classList.toggle('on'); render(); };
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
      <span class="pp ${locked ? 'shadow' : ''}">${portrait(id)}</span><span><b>${locked ? ico('lock') + ' Locked' : esc(p.name)}</b> <i>${esc(locked ? '' : p.title)}</i>
      ${locked ? '' : `<span class="meta"><span class="plv" data-plv="${id}"></span>${Trophies.beaten(id) ? `<span class="beat">${ico('crown')} BEATEN</span>` : ''}</span>`}<small>${esc(p.blurb)}</small></span></button>`;
  }).join('');
  $('personaList').innerHTML = list;
  $('personaList').querySelectorAll('.persona').forEach(b => b.onclick = () => {
    if (b.classList.contains('locked')) { toast('Beat Barnaby, Aldous, Magnus and Nightshade to meet him', 3200); sfx.error(); return; }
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
  $('trophyList').innerHTML = TROPHIES.map(t => `<div class="trophy ${Trophies.has(t.id) ? 'got' : ''}">${icon}<div><b>${t.name}</b><small>${t.desc} ${Trophies.rewardText(t).replace(/([^.…!?])$/, '$1.')}</small></div></div>`).join('');
  const backs = Trophies.unlockedBacks(), tables = Trophies.unlockedTables(), look = Trophies.look;
  $('backPick').innerHTML = Object.entries(BACKS).map(([id, n]) => `<button class="cos ${look.back === id ? 'on' : ''} ${backs.includes(id) ? '' : 'locked'}" data-cb="${id}"><div class="sw b-${id}"></div>${backs.includes(id) ? n : ico('lock') + ' Locked'}</button>`).join('');
  $('tablePick').innerHTML = Object.entries(TABLES).map(([id, n]) => `<button class="cos ${look.table === id ? 'on' : ''} ${tables.includes(id) ? '' : 'locked'}" data-tl="${id}"><div class="tb t-${id}"></div>${tables.includes(id) ? n : ico('lock') + ' Locked'}</button>`).join('');
  const cups = Trophies.unlockedCups();
  $('cupPick').innerHTML = Object.entries(CUPS).map(([id, n]) => `<button class="cos ${(look.cup || 'classic') === id ? 'on' : ''} ${cups.includes(id) ? '' : 'locked'}" data-cs="${id}"><div class="cs c-${id}"><img src="${cupImg('chalice')}" alt=""></div>${cups.includes(id) ? n : ico('lock') + ' Locked'}</button>`).join('');
  $('cupPick').querySelectorAll('[data-cs]').forEach(b => b.onclick = () => { if (b.classList.contains('locked')) { toast('Win trophies to unlock'); return; } Trophies.setLook('cup', b.dataset.cs); sfx.pick(); openTrophies(); });
  $('backPick').querySelectorAll('[data-cb]').forEach(b => b.onclick = () => { if (b.classList.contains('locked')) { toast('Win trophies to unlock'); return; } Trophies.setLook('back', b.dataset.cb); sfx.pick(); openTrophies(); });
  $('tablePick').querySelectorAll('[data-tl]').forEach(b => b.onclick = () => { if (b.classList.contains('locked')) { toast('Win trophies to unlock'); return; } Trophies.setLook('table', b.dataset.tl); sfx.pick(); openTrophies(); });
  const hats = Trophies.unlockedHats();
  $('hatNow').innerHTML = portrait('guest', 'happy', { hat: myHat(), tunic: 'tunic0' });
  $('hatPick').innerHTML = hatGrid(hats);
  wireHats($('hatPick'), () => openTrophies());
  show('trophies');
}
const hatGrid = (hats) => Object.entries(HATS).map(([id, h]) => { const have = hats.includes(id); return `<button class="cos hat ${myHat() === id ? 'on' : ''} ${have ? '' : 'locked'}" data-hat="${id}"><span class="hp">${portrait('guest', 'idle', { hat: id, tunic: 'tunic0' })}</span>${have ? h.name : ico('lock') + ' ' + Trophies.hatHint(id)}</button>`; }).join('');
function wireHats(box, done) { box.querySelectorAll('[data-hat]').forEach(b => b.onclick = () => { if (b.classList.contains('locked')) { toast(Trophies.hatHint(b.dataset.hat, true)); sfx.error(); return; } Trophies.setLook('hat', b.dataset.hat); sfx.pick(); if (G.state && G.mode !== 'guest') G.state.seats[0].hat = b.dataset.hat; done(); }); }
function openHats() { // a quick hat change from the lobby
  const body = sheet(`<h2>Your hat</h2><p class="muted small">This is how friends see you across the table.</p><div class="cosmetic-pick" id="hatSheet">${hatGrid(Trophies.unlockedHats())}</div><div class="btns"><button class="btn gold" id="hatOk">Done</button></div>`);
  wireHats(body, () => { openHats(); paintLobbyHat(); }); body.querySelector('#hatOk').onclick = closeSheet;
}
function paintLobbyHat() { const b = $('btnHat'); if (b) b.innerHTML = portrait('guest', 'happy', { hat: myHat(), tunic: 'tunic0' }); }

// ---------- the Tavern Ladder ----------
function openLadder() {
  const nxt = Ladder.next(), done = Ladder.done();
  $('ladderProgress').innerHTML = done ? `${ico('crown')} Every tavern cleared. Replay any of them.` : `${Ladder.cleared} of ${LADDER.length} taverns cleared`;
  $('ladderMap').innerHTML = `<svg class="ladder-path" aria-hidden="true"></svg>` + LADDER.map((R, i) => i).reverse().map(i => {
    const R = LADDER[i], P = PERSONAS[R.pid], open = Ladder.open(i), beat = Ladder.beaten(i), cur = open && !beat;
    const lv = LEVELS[seatLevels([R.pid], 'own')[0]];
    return `<button class="rung ${i % 2 ? 'r' : 'l'} ${beat ? 'beat' : ''} ${cur ? 'cur' : ''} ${open ? '' : 'locked'} ${R.boss ? 'boss' : ''}" data-r="${i}">
      <span class="rp">${portrait(R.pid, beat ? 'ko' : 'idle')}${beat ? `<i class="rb">${ico('crown')}</i>` : open ? '' : `<i class="rb">${ico('lock')}</i>`}</span>
      <span class="ri"><small>${R.boss ? 'Final tavern' : 'Tavern ' + (i + 1)}</small><b>${esc(R.place)}</b><span class="rw">${open ? esc(P.name) : '???'} ${starsHTML(lv.stars)}</span><em>${esc(R.twist)}</em></span>
    </button>`;
  }).join('');
  $('ladderMap').querySelectorAll('[data-r]').forEach(b => b.onclick = () => rungSheet(+b.dataset.r));
  $('btnClimb').textContent = done ? 'Face the Keeper again' : `Climb: ${LADDER[nxt].place}`;
  $('btnClimb').onclick = () => startRung(done ? LADDER.length - 1 : nxt);
  show('ladder');
  requestAnimationFrame(() => { drawLadderPath(); const c = $('ladderMap').querySelector('.rung.cur') || $('ladderMap').querySelector('.rung.boss'); if (c) c.scrollIntoView({ block: 'center' }); });
}
function drawLadderPath() {
  const map = $('ladderMap'), svg = map.querySelector('.ladder-path'); if (!svg) return;
  const box = map.getBoundingClientRect();
  const pts = [...map.querySelectorAll('.rung')].reverse().map(b => { const r = b.querySelector('.rp').getBoundingClientRect(); return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2]; });
  svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
  let d = '', dDone = '';
  pts.forEach(([x, y], k) => {
    if (!k) { d = `M${x} ${y}`; dDone = d; return; }
    const [px, py] = pts[k - 1], my = (py + y) / 2, seg = ` C ${px} ${my}, ${x} ${my}, ${x} ${y}`;
    d += seg; if (k < Ladder.cleared + (Ladder.done() ? 0 : 1) && k <= Ladder.cleared) dDone += seg;
  });
  svg.innerHTML = `<path d="${d}" class="lp-all"/><path d="${dDone}" class="lp-done"/>`;
}
function rungSheet(i) {
  const R = LADDER[i], P = PERSONAS[R.pid], open = Ladder.open(i), beat = Ladder.beaten(i);
  const lv = LEVELS[seatLevels([R.pid], 'own')[0]];
  const body = sheet(`<div class="rung-sheet"><div class="rs-pic">${open ? portrait(R.pid, beat ? 'ko' : 'idle') : `<span class="shadow">${portrait(R.pid)}</span>`}</div>
    <small class="muted">${R.boss ? 'The final tavern' : 'Tavern ' + (i + 1) + ' of ' + LADDER.length}</small>
    <h2>${esc(R.place)}</h2>
    <p class="rs-who">${open ? `${esc(P.name)}, ${esc(P.title)}` : 'Someone waits in the dark…'}</p>
    <p class="rs-lv">${starsHTML(lv.stars)} ${lv.name}${lv.stars >= 3 ? ' · no take-backs' : ''}</p>
    <p class="rs-flavor">${esc(R.flavor)}</p>
    <div class="rs-twist"><b>${esc(R.twist)}</b><span>${esc(R.twistText)}</span></div>
    ${Ladder.tries(i) ? `<p class="muted small">Played ${Ladder.tries(i)} · won ${Ladder.wins(i)}</p>` : ''}
    <div class="btns">${open ? `<button class="btn gold" id="rsPlay">${beat ? 'Play again' : 'Take a seat'}</button>` : `<button class="btn" disabled>${ico('lock')} Clear ${esc(LADDER[i - 1].place)} first</button>`}<button class="btn ghost" id="rsClose">Back</button></div></div>`, { kind: 'rung' });
  if (open) body.querySelector('#rsPlay').onclick = () => { closeSheet(); startRung(i); };
  body.querySelector('#rsClose').onclick = closeSheet;
}
function startRung(i) {
  const R = LADDER[i];
  Ladder.tried(i);
  try { localStorage.removeItem(SAVE_KEY); } catch (_) {}
  startSolo(null, { persona: R.pid, personas: [null, R.pid], variants: R.variants, bestOf: R.bestOf || 1, level: 'own', players: 2, ladder: i });
}

// ---------- the card gallery ----------
function openGallery() {
  const deck = RULES.DECK;
  $('galleryCards').innerHTML = CARD_TYPES.map(t => `<button class="g-card" data-t="${t}"><img src="${cardImg(t)}" alt=""><b>${CARD_INFO[t][0]}</b><small>×${deck[t]} per deck${CardStats.get('drunk', t) ? ` · drunk ${CardStats.get('drunk', t)}` : ''}</small></button>`).join('');
  $('galleryCups').innerHTML = CUP_NAMES.map(n => `<button class="g-cup" data-c="${n}"><img src="${cupImg(n)}" alt=""><b>${CUP_LORE[n][0]}</b></button>`).join('');
  $('galleryChars').innerHTML = Object.entries(PERSONAS).map(([id, P]) => {
    const locked = P.locked && !Trophies.keeperOpen() && !Ladder.open(LADDER.length - 1);
    return `<button class="g-char ${locked ? 'locked' : ''}" data-p="${id}"><span class="pp ${locked ? 'shadow' : ''}">${portrait(id, Trophies.beaten(id) ? 'ko' : 'idle')}</span><b>${locked ? '???' : esc(P.name)}</b></button>`;
  }).join('');
  $('galleryCards').querySelectorAll('[data-t]').forEach(b => b.onclick = () => cardSheet(b.dataset.t));
  $('galleryCups').querySelectorAll('[data-c]').forEach(b => b.onclick = () => { const [n, l] = CUP_LORE[b.dataset.c]; sheet(`<div class="g-detail"><button class="g-cupbig" id="gCup" aria-label="Ring it"><img src="${drinkImg(b.dataset.c)}" alt=""></button><h2>${n}</h2><p class="rs-flavor">${l}${b.dataset.c === 'chalice' && Chalice.line() ? `<br>${Chalice.line()}` : ''}</p><div class="btns"><button class="btn ghost" id="gClose">Close</button></div></div>`); $('gClose').onclick = closeSheet; $('gCup').onpointerdown = () => { const g = $('gCup'); g.classList.remove('rock'); g.getBoundingClientRect(); g.classList.add('rock'); sfx.clink(b.dataset.c); }; sfx.clink(b.dataset.c, 0.7); });
  $('galleryChars').querySelectorAll('[data-p]').forEach(b => b.onclick = () => { if (b.classList.contains('locked')) { toast('Clear the Ladder, or beat the other regulars, to meet them'); return; } charSheet(b.dataset.p); });
  show('gallery');
}
function cardSheet(t) {
  const st = (k) => CardStats.get(k, t);
  const users = Object.values(ABILITIES).filter(a => a.card === t);
  const bad = t === 'acid' || t === 'poison';
  const rows = [['Set by you', st('set')], ['Drunk by you', st('drunk')], bad ? ['Sank you', st('sunk')] : t !== 'placebo' ? ['Saved you', st('saved')] : null, bad ? ['Landed on others', st('landed')] : null].filter(Boolean);
  const body = sheet(`<div class="g-detail"><div class="g-tilt"><img class="g-big" src="${bigImg(t)}" alt=""><i class="shine"></i></div>
    <h2>${CARD_INFO[t][0]}</h2><p>${CARD_INFO[t][1]}</p><p class="rs-flavor">${CARD_FLAVOR[t]}</p>
    <p class="muted small">${RULES.DECK[t]} in every deck${users.length ? ` · ${users.map(a => `${ico(Object.keys(ABILITIES).find(k => ABILITIES[k] === a))} ${a.name}s boost it`).join(', ')}` : ''}</p>
    <div class="g-stats">${rows.map(([k, n]) => `<div><b>${n}</b><small>${k}</small></div>`).join('')}</div>
    <div class="btns"><button class="btn ghost" id="gClose">Close</button></div></div>`);
  body.querySelector('#gClose').onclick = closeSheet;
  // tilt the card with your finger, like turning it in the light
  const tl = body.querySelector('.g-tilt'), img = tl.querySelector('img');
  tl.onpointermove = (e) => { const r = tl.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5; img.style.transform = `rotateY(${x * 24}deg) rotateX(${-y * 24}deg)`; tl.style.setProperty('--sx', (x + 0.5) * 100 + '%'); tl.style.setProperty('--sy', (y + 0.5) * 100 + '%'); tl.classList.add('lit'); };
  tl.onpointerleave = tl.onpointerup = () => { img.style.transform = ''; tl.classList.remove('lit'); };
}
function charSheet(id, seat) {
  const P = PERSONAS[id], A = ABILITIES[P.ability], lv = LEVELS[seat != null && G.state && G.state.levels && G.state.levels[seat] ? G.state.levels[seat] : seatLevels([id], 'own')[0]];
  const moods = ['idle', 'happy', 'smug', 'glee', 'think', 'nervous', 'shock', 'hurt', 'sad', 'sick', 'ko'];
  let k = 0;
  const body = sheet(`<div class="rung-sheet"><button class="rs-pic tap" id="csPic" aria-label="Change expression">${portrait(id)}</button>
    <h2>${esc(P.name)}</h2><p class="rs-who">${esc(P.title)}</p>
    <p class="rs-lv">${starsHTML(lv.stars)} ${lv.name}${Trophies.beaten(id) ? ` · <span class="beat">${ico('crown')} Beaten</span>` : ''}</p>
    <p class="rs-flavor">${esc(P.blurb)}</p>
    ${noteHTML(id)}
    ${seat == null || (G.view && G.view.rules.ABILITIES) ? `<div class="rs-twist"><b>${ico(P.ability)} ${A.name}</b><span>${A.desc}</span></div>` : ''}
    ${seat == null ? '<p class="muted small">Tap the portrait to change their mood.</p>' : ''}
    <div class="btns">${seat != null ? '<button class="btn" id="csDis">Their discards</button>' : ''}<button class="btn ghost" id="csClose">Close</button></div></div>`, { kind: 'char' });
  body.querySelector('#csClose').onclick = closeSheet;
  const dis = body.querySelector('#csDis'); if (dis) dis.onclick = () => showDiscards(seat);
  body.querySelector('#csPic').onclick = (e) => { k = (k + 1) % moods.length; e.currentTarget.innerHTML = portrait(id, moods[k]); sfx.pick(); };
}

// ---------- tutorial ----------
const TUT = [
  { text: '<b>Welcome to TAP-C!</b> Five cups sit between you and Barnaby. Each turn one player spikes the cups, and the other decides who drinks what.', btn: 'Next', at: 'down' },
  { text: 'These are your cards. <b>Press and hold</b> any card to read it. Some hurt whoever drinks them, some help.', btn: 'Next', at: 'mid' },
  { text: '<b>Your turn to spike.</b> Drag a card onto each glowing spot under the cups. Careful: Barnaby decides who drinks which cup!', until: (v) => v.canFinish || v.phase !== 'setting', at: 'up' },
  { text: 'All set. Tap <b>Done</b> to serve the cups.', until: (v) => v.phase !== 'setting', at: 'up' },
  { text: 'Barnaby now picks <b>one cup for you</b>, <b>one for himself</b>, and <b>dumps</b> one. Then everything turns over.', until: () => false, untilRound: 1, at: 'down' },
  { text: 'Each revealed card shows <b>who planted it</b>. Crossed-out cards were cancelled. The <b>ledger</b> button keeps every reveal.', btn: 'Next', at: 'mid' },
  { text: 'The two cups nobody picked <b>keep their cards</b> for next turn. Now Barnaby spikes the cups…', until: (v) => v.phase === 'choosing' && v.setter !== v.seat, at: 'down' },
  { text: '<b>Your turn to choose.</b> Slide a cup <b>up</b> to make Barnaby drink it, <b>down</b> to drink it yourself, and tip one <b>sideways</b> to dump it. <b>Watch his face</b> as you move the first one: he can’t hide much!', until: () => false, untilRound: 2, read: true, at: 'down' },
  { text: '<b>One more trick.</b> When it’s your turn to spike, tap a cup before you press Done to say it’s <b>safe</b> or <b>trouble</b>. It doesn’t have to be true. They do the same to you.', btn: 'Next', at: 'mid' },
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
  t.read = !!st.read; if (t.read) document.querySelectorAll('#board .seat').forEach(x => x.classList.toggle('readable', canRead() != null));
  const box = $('coach');
  $('coachText').innerHTML = st.text;
  $('coachBtn').textContent = st.btn || '';
  $('coachBtn').classList.toggle('hide', !st.btn);
  box.classList.remove('hide');
  // keep clear of whatever this step needs: 'up' covers the opponent, 'down' covers your hand, 'mid' covers the cups
  const at = st.at || 'mid', h = box.offsetHeight;
  box.classList.toggle('side', L.land);
  if (L.land) { box.style.top = L.top + 2 + 'px'; box.style.left = (at === 'up' ? L.right - 208 : L.left) + 'px'; }
  else { box.style.left = '50%'; box.style.top = (at === 'up' ? L.top : at === 'down' ? Math.min(L.myBarY - 4, L.bottom - h) : clamp(L.topEnd + 22, L.top, L.statusY - h - 4)) + 'px'; }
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
  applyComfort();
  initTouchGuards();
  initWakeLock();
  initServiceWorker();
  initTicks();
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
  $('btnLadder').onclick = () => openLadder();
  $('btnGallery').onclick = () => openGallery();
  $('btnAbout').onclick = () => { $('aboutVer').textContent = 'Version ' + VERSION; show('about'); };
  $('coachBtn').onclick = () => coachNext();
  setInterval(timerTick, 250);
  $('btnContinue').onclick = () => { let s = null; try { s = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (_) {} if (s) startSolo(s); };
  $('btnFriend').onclick = () => { lobbyReset(); paintLobbyHat(); show('lobby'); };
  $('btnHat').onclick = openHats;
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
  $('btnPause').onclick = () => { stopAI(); openPause(); };
  $('btnLog').onclick = () => { unlockAudio(); openLedger(); };
  $('btnChat').onclick = () => { unlockAudio(); openReactions(); };
  $('btnMute').onclick = () => { unlockAudio(); const off = !(Settings.get('muted') || !Settings.get('sound')); if (!off && !Settings.get('sound')) setVolume(0.7); else setMuted(off); placeButtons(); if (!off) sfx.pop(); };
  $('a2hsClose').onclick = () => { $('a2hs').classList.add('hide'); localStorage.setItem('tapc.a2hs', '1'); };
  document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => {
    if (current === 'lobby') { leaveNet(); G.mode = null; show('menu'); return; }
    if (['setup', 'trophies', 'ladder', 'gallery', 'about'].includes(current)) { show('menu'); return; }
    show(backTo === 'game' && G.view ? 'game' : 'menu'); backTo = 'menu';
  });
  const obs = new MutationObserver(() => { if (!$('sheet').classList.contains('show') && G.mode === 'ai') scheduleAI(); });
  obs.observe($('sheet'), { attributes: true, attributeFilter: ['class'] });

  addEventListener('resize', () => { closeTalk(); if (current === 'game') render(true); });
  addEventListener('orientationchange', () => setTimeout(() => { if (current === 'game') render(true); }, 250));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && current === 'game') render(true); });

  // Invite links: ?join=CODE goes straight into the game
  const q = new URLSearchParams(location.search);
  const j = cleanCode(q.get('join'));
  show('menu');
  if (j.length === 4) {
    history.replaceState(null, '', location.pathname + (q.get('net') ? '?net=' + q.get('net') : ''));
    lobbyReset(); paintLobbyHat(); show('lobby'); $('codeInput').value = j;
    setTimeout(() => joinGame(j), 300);
  }
  // fetch the close-up paintings once things are quiet, so the first reveal is instant
  setTimeout(() => [...CARD_TYPES.flatMap(t => [cardImg(t), bigImg(t)]), ...CUP_NAMES.flatMap(n => [cupImg(n), drinkImg(n)]), 'img/back.webp', 'img/board.webp'].forEach(u => { const i = new Image(); i.src = u; (G.kept ||= []).push(i); }), 900);
  document.documentElement.classList.toggle('app', isStandalone());
  window.__tapc = { G, Settings, act: (a) => doAction(a) }; // handy for debugging and tests
}
boot();
