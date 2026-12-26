// TAP-C rules engine. Pure game logic, no DOM.
// The host (or the solo game) owns the full state; each player only ever sees makeView(state, seat).
//
// Two ways to play:
//  classic: 2 players, 5 cups. The setter spikes, the chooser serves one cup to the setter, drinks one, dumps one.
//           The two unpicked cups keep their cards.
//  tavern:  3-6 players (or 2v2 teams). One cup per player plus one. The setter spikes every cup, the next player
//           adds one card of their own to any cup (the dose), then hands one cup to every player and dumps the extra.
//           Lose all your health or reach lethal poison and you're out. Last player (or team) standing wins.

export const RULES = {
  MAX_HP: 5,          // health tracker starts at 5
  LETHAL_POISON: 5,   // poison clip reaching 5 = you lose
  HAND: 7,            // draw up to 7 on your turn
  CUPS: 5,
  MULLIGAN_PLACEBOS: 5, // first hand with MORE than this many Placebos is redrawn (once)
  DECK: { acid: 3, poison: 5, antidote: 2, heal: 3, purify: 3, placebo: 8 }, // 24 cards each
  START_HP: 5,
  ABILITIES: false,
  NO_TALK: false,
};

// House rules. Each one changes a few numbers; several can be on at once.
export const VARIANTS = {
  sudden: { name: 'Sudden Death', desc: 'Everyone starts on 3 health.', rules: { START_HP: 3 } },
  toxic: { name: 'Toxic', desc: '3 poison is lethal instead of 5.', rules: { LETHAL_POISON: 3 } },
  bigdeck: { name: 'Big Decks', desc: '36-card decks, so more of everything.', rules: { DECK: { acid: 5, poison: 7, antidote: 3, heal: 5, purify: 4, placebo: 12 } } },
  memory: { name: 'Memory', desc: 'No peeking at your face-down cards, ever.', rules: { NO_PEEK: true } },
  poker: { name: 'Poker Faces', desc: 'No tells and no table talk. Nobody gives anything away.', rules: { NO_TALK: true } },
  abilities: { name: 'Abilities', desc: 'Everyone picks a character with a special power.', rules: { ABILITIES: true } },
};
export function rulesFor(ids = []) {
  const r = { ...RULES, DECK: { ...RULES.DECK }, variants: [] };
  for (const id of ids) if (VARIANTS[id]) { Object.assign(r, VARIANTS[id].rules); r.variants.push(id); }
  return r;
}

// Characters. Each player picks a different one at the start of the game.
export const ABILITIES = {
  alchemist: { name: 'Alchemist', desc: 'Your Antidotes also heal 1.', card: 'antidote' },
  brute: { name: 'Brute', desc: 'Your Acid deals 3 instead of 2.', card: 'acid' },
  taster: { name: 'Taster', desc: 'Once per game, while choosing, taste one cup to see its hidden cards.', card: 'heal', once: true },
  poisoner: { name: 'Poisoner', desc: 'Your Poison gives 2 poison to the player whose turn it is.', card: 'poison' },
  monk: { name: 'Monk', desc: 'Your Purify also heals the drinker 1.', card: 'purify' },
  trickster: { name: 'Trickster', desc: 'Once per game, trade the cup you were handed for another player\'s, right before the reveal.', card: 'placebo', once: true },
};

export const CUP_NAMES = ['martini', 'mojito', 'chalice', 'sake', 'wooden'];
export const isBad = (t) => t === 'acid' || t === 'poison';
export const CARD_TYPES = ['acid', 'poison', 'antidote', 'heal', 'purify', 'placebo'];
// k cups for a tavern table: the Chalice always sits in the middle
export function tavernCups(k) {
  const base = ['martini', 'mojito', 'sake', 'wooden', 'mojito', 'sake'];
  const others = base.slice(0, k - 1);
  others.splice(Math.floor((k - 1) / 2), 0, 'chalice');
  return others;
}

let uid = 0;
const rnd = () => Math.random();
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function newDeck(seat, deck) {
  const d = [];
  for (const t of CARD_TYPES) for (let i = 0; i < deck[t]; i++) d.push({ id: `${seat}-${++uid}-${Math.floor(rnd() * 1e6)}`, t });
  return shuffle(d);
}

// opts: { variants, match: {bestOf, wins, game}, hands: [types|null per seat], teams: true (4 players), abilities: [id|null per seat] }
export function newGame(names = ['You', 'Opponent'], firstSetter, opts = {}) {
  const R = rulesFor(opts.variants);
  const n = names.length;
  const tavern = n > 2 || !!opts.teams;
  if (firstSetter == null) firstSetter = Math.floor(rnd() * n);
  const s = {
    v: 3,
    n,
    mode: tavern ? 'tavern' : 'classic',
    teams: opts.teams && n === 4 ? [0, 1, 0, 1] : null, // partners sit across: 0 & 2 vs 1 & 3
    rules: R,
    match: opts.match ? { ...opts.match, wins: [...opts.match.wins] } : null,
    seats: names.map((name, i) => ({ name, hp: R.START_HP, poison: 0, deck: newDeck(i, R.DECK), hand: [], discard: [], removed: 0, out: false, ability: null, used: {}, known: {} })),
    cups: [],
    cupNames: [],
    setter: firstSetter,
    phase: 'setting',
    turn: 1,
    choices: { serve: null, drink: null, dump: null },
    assign: [],
    placedThisTurn: [],
    talk: null,         // what the player who spiked the cups said about one of them: { seat, cup, say: 'safe' | 'bad' }
    events: [],
    seq: 0,
    winner: null,
    winners: [],
    reason: null,
  };
  if (s.match && s.match.wins.length !== n) s.match.wins = Array(n).fill(0);
  setupCups(s);
  s.seats.forEach((p, i) => {
    const rig = opts.hands && opts.hands[i];
    if (rig) { // a set opening hand (the tutorial)
      for (const t of rig) { const k = p.deck.findIndex(c => c.t === t); if (k >= 0) p.hand.push(p.deck.splice(k, 1)[0]); }
      return;
    }
    drawTo(p, R.HAND);
    if (p.hand.filter(c => c.t === 'placebo').length > R.MULLIGAN_PLACEBOS) {
      p.deck.push(...p.hand); p.hand = []; shuffle(p.deck); drawTo(p, R.HAND);
      p.mulligan = true;
    }
  });
  pushEvent(s, { kind: 'start', setter: firstSetter });
  if (R.ABILITIES) {
    s.phase = 'pick';
    // pick order: starting with the player who goes first; pre-chosen ones (computer characters) are set right away
    s.pickQueue = [];
    for (let k = 0; k < n; k++) {
      const seat = (firstSetter + k) % n, pre = opts.abilities && opts.abilities[seat];
      if (pre && ABILITIES[pre] && !s.seats.some(p => p.ability === pre)) s.seats[seat].ability = pre;
      else s.pickQueue.push(seat);
    }
    if (!s.pickQueue.length) finishPicks(s);
  }
  return s;
}

function setupCups(s) {
  if (s.mode === 'classic') {
    if (!s.cups.length) { s.cups = CUP_NAMES.map(() => ({ slots: [null, null] })); s.cupNames = [...CUP_NAMES]; }
    return;
  }
  const k = alive(s).length + 1;
  s.cups = Array.from({ length: k }, () => ({ slots: Array(s.n).fill(null) }));
  s.cupNames = tavernCups(k);
  s.assign = Array(k).fill(null);
}

function pushEvent(s, e) {
  e.seq = ++s.seq;
  s.events.push(e);
  if (s.events.length > 16) s.events.shift();
}

function drawTo(p, n) {
  while (p.hand.length < n) {
    if (!p.deck.length) {
      if (!p.discard.length) break;
      // Out of cards: shuffle the discard back in, but one random card leaves the game for good
      p.deck = shuffle(p.discard.splice(0));
      p.deck.splice(Math.floor(rnd() * p.deck.length), 1);
      p.removed++;
    }
    p.hand.push(p.deck.shift());
  }
}

export const alive = (s) => s.seats.map((p, i) => i).filter(i => !s.seats[i].out);
export function nextAlive(s, from) {
  for (let k = 1; k <= s.n; k++) { const i = (from + k) % s.n; if (!s.seats[i].out) return i; }
  return from;
}
export const chooserOf = (s) => (s.mode === 'classic' ? 1 - s.setter : nextAlive(s, s.setter));
export const isDead = (p, R = RULES) => p.hp <= 0 || p.poison >= R.LETHAL_POISON;
export const teamOf = (s, seat) => (s.teams ? s.teams[seat] : seat);
const abilityOf = (s, seat) => (s.rules.ABILITIES && seat != null && s.seats[seat] ? s.seats[seat].ability : null);
const canUse = (s, seat, id) => abilityOf(s, seat) === id && !s.seats[seat].used[id];

// Who has to act right now (null while nobody does)
export function actorOf(s) {
  if (s.phase === 'pick') return s.pickQueue[0];
  if (s.phase === 'setting') return s.setter;
  if (s.phase === 'dosing' || s.phase === 'choosing') return chooserOf(s);
  if (s.phase === 'trick') return s.trickster;
  return null;
}

// What a drink does to a player. cards = [{t, owner}]; owner decides which abilities apply.
// ctx: { s, drinker } so the Poisoner knows if the drinker is the player whose turn it is.
export function effectOfCards(cards, p, R = RULES, ctx = {}) {
  const ab = (owner) => (ctx.s && owner != null ? abilityOf(ctx.s, owner) : null);
  const notes = [];
  const types = cards.map(c => c.t);
  if (!cards.length) return { hp: 0, poison: 0, note: 'Empty', notes };
  let hp = 0, poison = 0;
  if (types.includes('purify')) {
    for (const c of cards) if (c.t === 'purify' && ab(c.owner) === 'monk') { hp += 1; notes.push('monk'); }
    const nhp = Math.max(0, Math.min(R.MAX_HP, p.hp + hp));
    return { hp: nhp - p.hp, poison: 0, note: 'Purified', purified: true, notes };
  }
  const cured = types.includes('antidote');
  const turnPlayer = ctx.s && ctx.drinker === ctx.s.setter;
  for (const c of cards) {
    if (c.t === 'acid') { const brute = ab(c.owner) === 'brute'; hp -= brute ? 3 : 2; if (brute) notes.push('brute'); }
    else if (c.t === 'heal') hp += 2;
    else if (c.t === 'antidote' && ab(c.owner) === 'alchemist') { hp += 1; notes.push('alchemist'); }
    else if (c.t === 'poison' && !cured) { const pz = ab(c.owner) === 'poisoner' && turnPlayer; poison += pz ? 2 : 1; if (pz) notes.push('poisoner'); }
  }
  if (cured) poison = -p.poison;           // Antidote clears ALL poison, even a Poison in the same cup
  const nhp = Math.max(0, Math.min(R.MAX_HP, p.hp + hp));
  const npo = Math.max(0, Math.min(R.LETHAL_POISON, p.poison + poison));
  return { hp: nhp - p.hp, poison: npo - p.poison, cured, note: '', notes };
}
// Plain version for guessing (no owners known)
export function effectOf(types, p, R = RULES) { return effectOfCards(types.map(t => ({ t })), p, R); }

const cupCards = (c) => c.slots.map((x, owner) => x && { t: x.t, owner }).filter(Boolean);
const mySlotsOpen = (s, seat) => s.cups.filter(c => !c.slots[seat]).length;

export function canFinishSetting(s) {
  const p = s.seats[s.setter];
  return mySlotsOpen(s, s.setter) === 0 || p.hand.length === 0;
}
function assignComplete(s) {
  const seats = alive(s);
  const a = s.assign;
  return a.length === seats.length + 1 && a.every(x => x != null) && a.filter(x => x === -1).length === 1 && seats.every(i => a.filter(x => x === i).length === 1);
}

// Apply an action from a seat. Returns null on success or an error string.
// Hard and Expert: a set card is final. No take-backs, no peeking at it again.
export function isStrict(s) { return s.level === 'hard' || s.level === 'expert'; }

export function act(s, seat, a) {
  if (s.phase === 'over') return 'Game over';
  const R = s.rules || RULES;
  if (a.type === 'ability') {
    if (s.phase !== 'pick' || s.pickQueue[0] !== seat) return 'Not your pick';
    if (!ABILITIES[a.id] || s.seats.some(p => p.ability === a.id)) return 'Already taken';
    s.seats[seat].ability = a.id;
    s.pickQueue.shift();
    if (!s.pickQueue.length) finishPicks(s);
    return null;
  }
  if (a.type === 'place') {
    if (s.phase !== 'setting' || seat !== s.setter) return 'Not your turn';
    const p = s.seats[seat], cup = s.cups[a.cup];
    if (!cup || cup.slots[seat]) return 'That spot is taken';
    const i = p.hand.findIndex(c => c.id === a.card);
    if (i < 0) return 'Card not in hand';
    cup.slots[seat] = p.hand.splice(i, 1)[0];
    s.placedThisTurn.push(cup.slots[seat].id);
    return null;
  }
  if (a.type === 'unplace') {
    if (s.phase !== 'setting' || seat !== s.setter) return 'Not your turn';
    const cup = s.cups[a.cup], c = cup && cup.slots[seat];
    if (!c || !s.placedThisTurn.includes(c.id)) return 'Card is locked in';
    if (isStrict(s)) return 'No take-backs on Hard';
    s.seats[seat].hand.push(c); cup.slots[seat] = null;
    s.placedThisTurn = s.placedThisTurn.filter(id => id !== c.id);
    if (s.talk && s.talk.cup === a.cup) s.talk = null;
    return null;
  }
  if (a.type === 'talk') { // say one thing about one cup you've spiked. True or not is up to you. say: null takes it back
    if (R.NO_TALK) return 'Poker faces only';
    if (s.phase !== 'setting' || seat !== s.setter) return 'Not your turn';
    if (a.say == null) { s.talk = null; return null; }
    if (a.say !== 'safe' && a.say !== 'bad') return 'Say what?';
    if (!s.cups[a.cup] || !s.cups[a.cup].slots[seat]) return 'Spike it first';
    s.talk = { seat, cup: a.cup, say: a.say };
    return null;
  }
  if (a.type === 'gift') { // teams: once per game, hand a Heal straight to your partner
    if (s.phase !== 'setting' || seat !== s.setter || !s.teams) return 'Not now';
    if (s.seats[seat].used.gift) return 'Already used';
    const partner = s.teams.findIndex((t, i) => i !== seat && t === s.teams[seat]);
    if (partner < 0 || s.seats[partner].out) return 'No partner to help';
    const p = s.seats[seat], i = p.hand.findIndex(c => c.id === a.card && c.t === 'heal');
    if (i < 0) return 'Pick a Heal card';
    const c = p.hand.splice(i, 1)[0]; p.discard.push(c);
    const q = s.seats[partner], before = q.hp;
    q.hp = Math.min(R.MAX_HP, q.hp + 2);
    p.used.gift = true;
    drawTo(p, R.HAND); // keep enough cards to spike every cup
    pushEvent(s, { kind: 'gift', seat, to: partner, hp: q.hp, gained: q.hp - before });
    return null;
  }
  if (a.type === 'doneSetting') {
    if (s.phase !== 'setting' || seat !== s.setter) return 'Not your turn';
    if (!canFinishSetting(s)) return 'Put a card by every cup first';
    s.placedThisTurn = [];
    const ch = chooserOf(s);
    s.phase = s.mode === 'tavern' && s.seats[ch].hand.length ? 'dosing' : 'choosing';
    pushEvent(s, { kind: 'set', setter: seat, talk: s.talk ? { ...s.talk } : null });
    return null;
  }
  if (a.type === 'dose' || a.type === 'skipDose') {
    if (s.phase !== 'dosing' || seat !== chooserOf(s)) return 'Not your turn';
    if (a.type === 'dose') {
      const p = s.seats[seat], cup = s.cups[a.cup];
      if (!cup || cup.slots[seat]) return 'Pick a cup';
      const i = p.hand.findIndex(c => c.id === a.card);
      if (i < 0) return 'Card not in hand';
      cup.slots[seat] = p.hand.splice(i, 1)[0];
    }
    s.phase = 'choosing';
    pushEvent(s, { kind: 'dosed', seat, cup: a.type === 'dose' ? a.cup : null });
    return null;
  }
  if (a.type === 'taste') {
    if (s.phase !== 'choosing' || seat !== chooserOf(s)) return 'Not your turn';
    if (!canUse(s, seat, 'taster')) return 'You can\u2019t taste';
    const cup = s.cups[a.cup]; if (!cup) return 'Pick a cup';
    cup.slots.forEach((x, owner) => { if (x && owner !== seat) s.seats[seat].known[x.id] = x.t; });
    s.seats[seat].used.taster = true;
    pushEvent(s, { kind: 'taste', seat, cup: a.cup });
    return null;
  }
  if (a.type === 'mark') { // classic. a.what: 'serve' | 'drink' | 'dump' | null (clear)
    if (s.mode !== 'classic' || s.phase !== 'choosing' || seat !== chooserOf(s)) return 'Not your turn';
    const ch = s.choices;
    for (const k of ['serve', 'drink', 'dump']) if (ch[k] === a.cup) ch[k] = null;
    if (a.what) ch[a.what] = a.cup;
    return null;
  }
  if (a.type === 'assign') { // tavern. a.to: seat, -1 = dump, null = clear
    if (s.mode !== 'tavern' || s.phase !== 'choosing' || seat !== chooserOf(s)) return 'Not your turn';
    if (a.cup < 0 || a.cup >= s.cups.length) return 'Pick a cup';
    if (a.to != null && a.to !== -1 && (s.seats[a.to] == null || s.seats[a.to].out)) return 'Not at the table';
    if (a.to != null) s.assign = s.assign.map(x => (x === a.to ? null : x)); // each player gets one cup, one dump
    s.assign[a.cup] = a.to;
    return null;
  }
  if (a.type === 'pickFate') {
    if (s.phase !== 'choosing' || seat !== chooserOf(s)) return 'Not your turn';
    if (s.mode === 'classic') {
      const ch = s.choices;
      if (ch.serve == null || ch.drink == null || ch.dump == null) return 'Pick a cup for each';
    } else if (!assignComplete(s)) return 'Hand every player a cup and dump one';
    // a Trickster who isn't choosing may trade cups first
    const tr = alive(s).find(i => i !== seat && canUse(s, i, 'trickster'));
    if (tr != null) { s.phase = 'trick'; s.trickster = tr; pushEvent(s, { kind: 'trickWait', seat: tr }); return null; }
    resolve(s);
    return null;
  }
  if (a.type === 'trick') { // a.with: seat to trade cups with, or null to keep
    if (s.phase !== 'trick' || seat !== s.trickster) return 'Not your turn';
    if (a.with != null) {
      if (s.mode === 'classic') {
        if (a.with !== chooserOf(s) || seat !== s.setter) return 'Not allowed';
        const ch = s.choices; [ch.serve, ch.drink] = [ch.drink, ch.serve];
      } else {
        const mine = s.assign.indexOf(seat), theirs = s.assign.indexOf(a.with);
        if (mine < 0 || theirs < 0 || a.with === seat) return 'Not allowed';
        s.assign[mine] = a.with; s.assign[theirs] = seat;
      }
      s.seats[seat].used.trickster = true;
      pushEvent(s, { kind: 'trick', seat, with: a.with });
    } else pushEvent(s, { kind: 'trick', seat, with: null });
    s.trickster = null;
    resolve(s);
    return null;
  }
  if (a.type === 'next') {
    if (s.phase !== 'reveal') return 'Not now';
    nextTurn(s);
    return null;
  }
  return 'Unknown action';
}

function finishPicks(s) {
  s.phase = 'setting';
  pushEvent(s, { kind: 'picked', abilities: s.seats.map(p => p.ability) });
}

function resolve(s) {
  const R = s.rules || RULES;
  const setter = s.setter, chooser = chooserOf(s);
  const out = [];
  const drinkIt = (cupIdx, seat, role) => {
    const p = s.seats[seat];
    const fx = effectOfCards(cupCards(s.cups[cupIdx]), p, R, { s, drinker: seat });
    p.hp += fx.hp; p.poison += fx.poison;
    out.push({ cup: cupIdx, role, seat, cards: s.cups[cupIdx].slots.map(x => x && { ...x }), fx });
  };
  let used;
  if (s.mode === 'classic') {
    const ch = s.choices;
    drinkIt(ch.serve, setter, 'serve');  // setter drinks the cup the chooser served them
    drinkIt(ch.drink, chooser, 'drink'); // chooser drinks their own pick
    out.push({ cup: ch.dump, role: 'dump', seat: null, cards: s.cups[ch.dump].slots.map(x => x && { ...x }), fx: null });
    used = [ch.serve, ch.drink, ch.dump];
  } else {
    // setter first, then around the table from the chooser, dump last
    const order = [setter]; for (let k = chooser; k !== setter; k = nextAlive(s, k)) order.push(k);
    for (const seat of order) drinkIt(s.assign.indexOf(seat), seat, seat === setter ? 'serve' : seat === chooser ? 'drink' : 'other');
    const d = s.assign.indexOf(-1);
    out.push({ cup: d, role: 'dump', seat: null, cards: s.cups[d].slots.map(x => x && { ...x }), fx: null });
    used = s.cups.map((_, i) => i);
  }
  // was it true? Only a cup that's turned over can prove it
  const talk = s.talk && used.includes(s.talk.cup) ? { ...s.talk, truth: isBad((s.cups[s.talk.cup].slots[s.talk.seat] || {}).t) === (s.talk.say === 'bad') } : null;
  for (const i of used) {
    s.cups[i].slots.forEach((c, owner) => { if (c) s.seats[owner].discard.push(c); });
    s.cups[i].slots = s.cups[i].slots.map(() => null);
  }
  for (const p of s.seats) p.known = {};
  const fallen = alive(s).filter(i => isDead(s.seats[i], R));
  pushEvent(s, { kind: 'round', setter, chooser, cupNames: [...s.cupNames], results: out, hp: s.seats.map(p => p.hp), poison: s.seats.map(p => p.poison), fallen, talk });
  if (s.mode === 'classic') {
    if (fallen.length) {
      const loser = fallen.length === 2 ? setter : fallen[0]; // both fall: the chooser wins
      finish(s, 1 - loser, reasonFor(s.seats[loser]));
    } else s.phase = 'reveal';
    return;
  }
  knockOut(s, fallen);
  if (!checkTavernWin(s, chooser)) s.phase = 'reveal';
}

function knockOut(s, seats) {
  for (const i of seats) {
    const p = s.seats[i];
    p.out = true; p.reason = reasonFor(p);
    p.discard.push(...p.hand); p.hand = [];
    pushEvent(s, { kind: 'out', seat: i, reason: p.reason });
  }
}
// Last player (or team) standing. If everyone falls at once, the chooser's side wins.
function checkTavernWin(s, tiebreak) {
  const left = alive(s);
  const sides = new Set(left.map(i => teamOf(s, i)));
  if (sides.size > 1) return false;
  const win = left.length ? left[0] : tiebreak;
  const lastOut = s.seats.filter(p => p.out).map(p => p.reason).pop();
  finish(s, win, lastOut || 'health');
  return true;
}

function reasonFor(p) { return p.hp <= 0 ? 'health' : 'poison'; }
function finish(s, winner, reason) {
  s.phase = 'over'; s.winner = winner; s.reason = reason;
  s.winners = s.teams ? s.teams.map((t, i) => i).filter(i => s.teams[i] === s.teams[winner]) : [winner];
  if (s.match) for (const w of s.winners) s.match.wins[w]++;
  pushEvent(s, { kind: 'over', winner, winners: s.winners, reason });
}

function nextTurn(s) {
  const R = s.rules || RULES;
  s.turn++;
  s.talk = null;
  s.choices = { serve: null, drink: null, dump: null };
  s.setter = s.mode === 'classic' ? 1 - s.setter : nextAlive(s, s.setter);
  // Poison bites at the start of your turn: 1 damage per poison counter
  for (let guard = 0; guard < s.n; guard++) {
    const p = s.seats[s.setter];
    if (p.poison > 0) {
      const dmg = Math.min(p.hp, p.poison);
      p.hp -= dmg;
      pushEvent(s, { kind: 'tick', seat: s.setter, dmg, hp: p.hp });
      if (isDead(p, R)) {
        if (s.mode === 'classic') { finish(s, 1 - s.setter, 'poison'); return; }
        knockOut(s, [s.setter]);
        if (checkTavernWin(s, nextAlive(s, s.setter))) return;
        s.setter = nextAlive(s, s.setter);
        continue;
      }
    }
    break;
  }
  drawTo(s.seats[s.setter], R.HAND);
  setupCups(s);
  s.phase = 'setting';
  pushEvent(s, { kind: 'turn', setter: s.setter });
}

// What one seat is allowed to see.
// spectator: someone watching; they see neither hand nor any face-down card.
export function makeView(s, seat, spectator = false) {
  const pub = (p, i) => ({ seat: i, name: p.name, hat: p.hat || null, hp: p.hp, poison: p.poison, deck: p.deck.length, hand: p.hand.length, discard: p.discard.map(c => c.t), removed: p.removed, out: p.out, ability: p.ability, used: { ...p.used }, team: s.teams ? s.teams[i] : null });
  const players = s.seats.map(pub);
  const known = spectator ? {} : s.seats[seat].known || {};
  const chooser = chooserOf(s);
  const oppSeat = s.mode === 'classic' ? 1 - seat : (seat === s.setter ? chooser : s.setter);
  return {
    seat,
    n: s.n,
    mode: s.mode,
    teams: s.teams,
    players,
    me: { ...players[seat], handCards: spectator ? [] : s.seats[seat].hand.map(c => ({ ...c })) },
    opp: players[oppSeat],
    spectator,
    rules: s.rules || RULES,
    match: s.match,
    timeLeft: s.deadlineAt ? Math.max(0, s.deadlineAt - Date.now()) : null,
    names: s.seats.map(p => p.name),
    cupNames: [...s.cupNames],
    // Placed cards are face down. You know your own (and any you tasted); everything else is hidden.
    cups: s.cups.map(c => ({ slots: c.slots.map((x, owner) => x && (owner === seat && !spectator ? { id: x.id, t: x.t, mine: true } : known[x.id] ? { id: x.id, t: x.t, tasted: true } : { id: x.id })) })),
    setter: s.setter,
    chooser,
    phase: s.phase,
    turn: s.turn,
    choices: { ...s.choices },
    assign: [...(s.assign || [])],
    talk: s.talk && (s.phase !== 'setting' || (seat === s.setter && !spectator)) ? { ...s.talk } : null, // others hear it once you're done
    pickQueue: s.pickQueue ? [...s.pickQueue] : [],
    trickster: s.trickster ?? null,
    actor: actorOf(s),
    placedThisTurn: seat === s.setter && !spectator ? [...s.placedThisTurn] : [],
    strict: isStrict(s),
    level: s.level || null,
    canFinish: !spectator && s.phase === 'setting' && seat === s.setter && canFinishSetting(s),
    events: s.events.map(e => ({ ...e })),
    seq: s.seq,
    winner: s.winner,
    winners: [...(s.winners || [])],
    reason: s.reason,
  };
}
