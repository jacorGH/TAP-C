// TAP-C rules engine. Pure game logic, no DOM.
// The host (or the solo game) owns the full state; each player only ever sees makeView(state, seat).

export const RULES = {
  MAX_HP: 5,          // health tracker starts at 5
  LETHAL_POISON: 5,   // poison clip reaching 5 = you lose
  HAND: 7,            // draw up to 7 on your turn
  CUPS: 5,
  MULLIGAN_PLACEBOS: 5, // first hand with MORE than this many Placebos is redrawn (once)
  DECK: { acid: 3, poison: 5, antidote: 2, heal: 3, purify: 3, placebo: 8 }, // 24 cards each
};

export const CUP_NAMES = ['martini', 'mojito', 'chalice', 'sake', 'wooden'];
export const CARD_TYPES = ['acid', 'poison', 'antidote', 'heal', 'purify', 'placebo'];

let uid = 0;
const rnd = () => Math.random();
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function newDeck(seat) {
  const d = [];
  for (const t of CARD_TYPES) for (let i = 0; i < RULES.DECK[t]; i++) d.push({ id: `${seat}-${++uid}-${Math.floor(rnd() * 1e6)}`, t });
  return shuffle(d);
}

export function newGame(names = ['You', 'Opponent'], firstSetter = rnd() < 0.5 ? 0 : 1) {
  const s = {
    v: 1,
    seats: [0, 1].map(i => ({ name: names[i], hp: RULES.MAX_HP, poison: 0, deck: newDeck(i), hand: [], discard: [], removed: 0 })),
    cups: CUP_NAMES.map(() => ({ slots: [null, null] })),
    setter: firstSetter,
    phase: 'setting',
    turn: 1,
    choices: { serve: null, drink: null, dump: null },
    placedThisTurn: [],
    events: [],
    seq: 0,
    winner: null,
    reason: null,
  };
  // Opening hands: 7 each; more than 5 Placebos -> reshuffle and redraw (first draw only)
  for (const p of s.seats) {
    drawTo(p, RULES.HAND);
    if (p.hand.filter(c => c.t === 'placebo').length > RULES.MULLIGAN_PLACEBOS) {
      p.deck.push(...p.hand); p.hand = []; shuffle(p.deck); drawTo(p, RULES.HAND);
      p.mulligan = true;
    }
  }
  pushEvent(s, { kind: 'start', setter: firstSetter });
  return s;
}

function pushEvent(s, e) {
  e.seq = ++s.seq;
  s.events.push(e);
  if (s.events.length > 12) s.events.shift();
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

export const chooserOf = s => 1 - s.setter;
export const isDead = p => p.hp <= 0 || p.poison >= RULES.LETHAL_POISON;

// What a drink does to a player. types = card types in the cup.
export function effectOf(types, p) {
  if (!types.length) return { hp: 0, poison: 0, note: 'Empty' };
  if (types.includes('purify')) return { hp: 0, poison: 0, note: 'Purified', purified: true };
  let hp = 0, poison = 0;
  const cured = types.includes('antidote');
  for (const t of types) {
    if (t === 'acid') hp -= 2;
    else if (t === 'heal') hp += 2;
    else if (t === 'poison' && !cured) poison += 1;
  }
  if (cured) poison = -p.poison;           // Antidote clears ALL poison, even a Poison in the same cup
  const nhp = Math.max(0, Math.min(RULES.MAX_HP, p.hp + hp));
  const npo = Math.max(0, Math.min(RULES.LETHAL_POISON, p.poison + poison));
  return { hp: nhp - p.hp, poison: npo - p.poison, cured, note: '' };
}

const cupTypes = c => c.slots.filter(Boolean).map(x => x.t);
const mySlotsOpen = (s, seat) => s.cups.filter(c => !c.slots[seat]).length;

export function canFinishSetting(s) {
  const p = s.seats[s.setter];
  return mySlotsOpen(s, s.setter) === 0 || p.hand.length === 0;
}

// Apply an action from a seat. Returns null on success or an error string.
export function act(s, seat, a) {
  if (s.phase === 'over') return 'Game over';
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
    s.seats[seat].hand.push(c); cup.slots[seat] = null;
    s.placedThisTurn = s.placedThisTurn.filter(id => id !== c.id);
    return null;
  }
  if (a.type === 'doneSetting') {
    if (s.phase !== 'setting' || seat !== s.setter) return 'Not your turn';
    if (!canFinishSetting(s)) return 'Put a card by every cup first';
    s.phase = 'choosing'; s.placedThisTurn = [];
    pushEvent(s, { kind: 'set', setter: seat });
    return null;
  }
  if (a.type === 'mark') { // a.what: 'serve' | 'drink' | 'dump' | null (clear)
    if (s.phase !== 'choosing' || seat !== chooserOf(s)) return 'Not your turn';
    const ch = s.choices;
    for (const k of ['serve', 'drink', 'dump']) if (ch[k] === a.cup) ch[k] = null;
    if (a.what) ch[a.what] = a.cup;
    return null;
  }
  if (a.type === 'pickFate') {
    if (s.phase !== 'choosing' || seat !== chooserOf(s)) return 'Not your turn';
    const ch = s.choices;
    if (ch.serve == null || ch.drink == null || ch.dump == null) return 'Pick a cup for each';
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

function resolve(s) {
  const setter = s.setter, chooser = chooserOf(s), ch = s.choices;
  const out = [];
  const drinkIt = (cupIdx, seat, role) => {
    const p = s.seats[seat];
    const types = cupTypes(s.cups[cupIdx]);
    const fx = effectOf(types, p);
    p.hp += fx.hp; p.poison += fx.poison;
    out.push({ cup: cupIdx, role, seat, cards: s.cups[cupIdx].slots.map(x => x && { ...x }), fx });
  };
  drinkIt(ch.serve, setter, 'serve');  // setter drinks the cup the chooser served them
  drinkIt(ch.drink, chooser, 'drink'); // chooser drinks their own pick
  out.push({ cup: ch.dump, role: 'dump', seat: null, cards: s.cups[ch.dump].slots.map(x => x && { ...x }), fx: null });
  // Used cups: every card goes to its owner's discard. The other two cups keep their cards.
  for (const i of [ch.serve, ch.drink, ch.dump]) {
    s.cups[i].slots.forEach((c, owner) => { if (c) s.seats[owner].discard.push(c); });
    s.cups[i].slots = [null, null];
  }
  const sd = isDead(s.seats[setter]), cd = isDead(s.seats[chooser]);
  pushEvent(s, { kind: 'round', setter, chooser, results: out, hp: s.seats.map(p => p.hp), poison: s.seats.map(p => p.poison) });
  if (sd || cd) {
    const loser = sd && cd ? setter : sd ? setter : chooser; // both fall: the chooser wins
    finish(s, 1 - loser, reasonFor(s.seats[loser]));
  } else {
    s.phase = 'reveal';
  }
}

function reasonFor(p) { return p.hp <= 0 ? 'health' : 'poison'; }
function finish(s, winner, reason) {
  s.phase = 'over'; s.winner = winner; s.reason = reason;
  pushEvent(s, { kind: 'over', winner, reason });
}

function nextTurn(s) {
  s.setter = 1 - s.setter;
  s.turn++;
  s.choices = { serve: null, drink: null, dump: null };
  const p = s.seats[s.setter];
  // Poison bites at the start of your turn: 1 damage per poison counter
  if (p.poison > 0) {
    const dmg = Math.min(p.hp, p.poison);
    p.hp -= dmg;
    pushEvent(s, { kind: 'tick', seat: s.setter, dmg, hp: p.hp });
    if (isDead(p)) { finish(s, 1 - s.setter, 'poison'); return; }
  }
  drawTo(p, RULES.HAND);
  s.phase = 'setting';
  pushEvent(s, { kind: 'turn', setter: s.setter });
}

// What one seat is allowed to see.
export function makeView(s, seat) {
  const opp = 1 - seat;
  const pub = p => ({ name: p.name, hp: p.hp, poison: p.poison, deck: p.deck.length, hand: p.hand.length, discard: p.discard.map(c => c.t), removed: p.removed });
  return {
    seat,
    me: { ...pub(s.seats[seat]), handCards: s.seats[seat].hand.map(c => ({ ...c })) },
    opp: pub(s.seats[opp]),
    names: s.seats.map(p => p.name),
    // Placed cards are face down. You know your own; the other side is hidden.
    cups: s.cups.map(c => ({ slots: c.slots.map((x, owner) => x && (owner === seat ? { id: x.id, t: x.t, mine: true } : { id: x.id })) })),
    setter: s.setter,
    phase: s.phase,
    turn: s.turn,
    choices: { ...s.choices },
    placedThisTurn: seat === s.setter ? [...s.placedThisTurn] : [],
    canFinish: s.phase === 'setting' && seat === s.setter && canFinishSetting(s),
    events: s.events.map(e => ({ ...e })),
    seq: s.seq,
    winner: s.winner,
    reason: s.reason,
  };
}
