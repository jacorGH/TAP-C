// Computer opponent. It only uses what a real player would know:
// its own hand, the cards it placed, both health trackers and the face-up discards.
import { RULES, CARD_TYPES, ABILITIES, effectOfCards, chooserOf, alive, teamOf } from './engine.js';

const pick = (w) => { let r = Math.random() * w.reduce((a, b) => a + b[1], 0); for (const [k, v] of w) { if ((r -= v) <= 0) return k; } return w[w.length - 1][0]; };

// Odds of what a hidden card from `seat` might be: their full deck minus their face-up discards.
function unknownOdds(s, seat) {
  const left = { ...(s.rules || RULES).DECK };
  for (const c of s.seats[seat].discard) left[c.t] = Math.max(0, left[c.t] - 1);
  const tot = CARD_TYPES.reduce((a, t) => a + left[t], 0) || 1;
  return CARD_TYPES.map(t => [t, left[t] / tot]).filter(x => x[1] > 0);
}

// How good is this result for player p (bigger = better). willTick: p takes poison damage before acting again.
function utility(p, fx, willTick, R = RULES) {
  const hp = p.hp + fx.hp, po = p.poison + fx.poison;
  const after = willTick ? hp - po : hp;
  if (hp <= 0 || po >= R.LETHAL_POISON || after <= 0) return -40;
  return fx.hp - fx.poison * (1.6 + p.poison * 0.4) + (fx.poison < 0 ? 0.5 : 0);
}

// Expected utility of `drinker` drinking cup i, from the AI's point of view.
// Known: my own cards and any I tasted. Unknown cards are guessed from their owner's deck.
function cupValue(s, me, i, drinker, willTick) {
  const slots = s.cups[i].slots, myKnown = s.seats[me].known || {};
  const known = [], unknown = [];
  slots.forEach((c, owner) => { if (!c) return; if (owner === me || myKnown[c.id]) known.push({ t: c.t, owner }); else unknown.push(owner); });
  const p = s.seats[drinker], R = s.rules || RULES, ctx = { s, drinker };
  const val = (cards) => utility(p, effectOfCards(cards, p, R, ctx), willTick, R);
  if (!unknown.length) return val(known);
  let ev = 0;
  const o1 = unknownOdds(s, unknown[0]);
  if (unknown.length === 1) { for (const [t, pr] of o1) ev += pr * val([...known, { t, owner: unknown[0] }]); return ev; }
  const o2 = unknownOdds(s, unknown[1]);
  for (const [t, pr] of o1) for (const [u, pu] of o2) ev += pr * pu * val([...known, { t, owner: unknown[0] }, { t: u, owner: unknown[1] }]);
  return ev;
}

const NOISE = { easy: 6, normal: 0.8, hard: 0.1 };

// The computer characters. w = how much they like placing each card; noise = how sloppy their choices are.
export const PERSONAS = {
  barnaby: {
    name: 'Barnaby', title: 'the Barkeep', cup: 'wooden', stars: 2, ability: 'taster', noise: 1.4, w: {},
    blurb: 'Pours a fair drink. Mostly.',
    quips: { hi: ['Welcome in! First round is on me.'], youHurt: ['Drink up!', 'House special.', 'Should have dumped that one.'], meHurt: ['Ouch! Who mixed this?', 'Well played.'], meGood: ['Ahh, refreshing.'], win: ['Good game! Same time tomorrow?'], lose: ['Well played. Drinks are on me.'] },
  },
  aldous: {
    name: 'Brother Aldous', title: 'the Gentle', cup: 'sake', stars: 1, ability: 'monk', noise: 9, w: { heal: 3.5, purify: 3, antidote: 2.5, acid: 1, poison: 1, placebo: 2.5 },
    blurb: 'Kind and forgiving. Loves Heal and Purify.',
    quips: { hi: ['Peace be with you, friend.'], youHurt: ['Oh dear. I am so sorry.', 'Forgive me.'], meHurt: ['A lesson in humility.', 'Bless you anyway.'], meGood: ['A gift!'], win: ['A fair contest. Bless you.'], lose: ['Well earned, friend.'] },
  },
  magnus: {
    name: 'Mad Magnus', title: 'the Reckless', cup: 'mojito', stars: 2, ability: 'brute', noise: 2.6, w: { acid: 8, poison: 2, placebo: 1.5, purify: 0.6, heal: 0.8, antidote: 0.5 },
    blurb: 'Throws Acid at everything. Thinks later.',
    quips: { hi: ['ACID FOR EVERYONE!'], youHurt: ['HA! Sizzle!', 'Burns, does it?'], meHurt: ['Worth it!', 'GAH!'], meGood: ['More!'], win: ['MAGNUS WINS!'], lose: ['Again! AGAIN!'] },
  },
  nightshade: {
    name: 'Lady Nightshade', title: 'the Poisoner', cup: 'martini', stars: 3, ability: 'poisoner', noise: 0.15, hard: true, w: { poison: 7, acid: 2.5, placebo: 2, purify: 1, heal: 0.8 },
    blurb: 'Poison is her love language. Plays sharp.',
    quips: { hi: ['Shall we have a drink, darling?'], youHurt: ['Mmm. Savor it.', 'You look a little pale.'], meHurt: ['How rude.', 'Clever. For now.'], meGood: ['Delicious.'], win: ['Sweet dreams, darling.'], lose: ['Impressive. I hate it.'] },
  },
  hazel: {
    name: 'Mother Hazel', title: 'the Herbalist', cup: 'sake', stars: 2, ability: 'alchemist', noise: 1.2, w: { antidote: 2.5, heal: 2, poison: 3, placebo: 2.4 },
    blurb: 'Knows every herb. Cures herself, poisons you.',
    quips: { hi: ['Sit, dearie. Have some tea.'], youHurt: ['Bitter herbs, dearie.', 'Should have asked first.'], meHurt: ['Ooh, nasty brew.', 'Hm. Well done.'], meGood: ['Lovely.'], win: ['Off you go, dearie.'], lose: ['Clever thing, aren\u2019t you.'] },
  },
  keeper: {
    name: 'The Chalice Keeper', title: '', cup: 'chalice', stars: 4, ability: 'trickster', noise: 0, hard: true, chalice: true, locked: true, w: { poison: 4, acid: 3.5, placebo: 2 },
    blurb: 'Beat the other four to unlock. They always poison the Chalice.',
    quips: { hi: ['The Chalice awaits.'], youHurt: ['They always poison the Chalice.', 'As foretold.'], meHurt: ['Interesting.'], meGood: ['The Chalice provides.'], win: ['The Chalice remains mine.'], lose: ['The Chalice… is yours.'] },
  },
};

const asPersona = (p) => (typeof p === 'string' ? { noise: NOISE[p] ?? 0.8, hard: p === 'hard', easy: p === 'easy', w: {} } : p || PERSONAS.barnaby);

export function aiNextAction(s, me, persona = 'normal') {
  const P = asPersona(persona);
  const R = s.rules || RULES;
  if (s.phase === 'pick' && s.pickQueue[0] === me) {
    const free = Object.keys(ABILITIES).filter(id => !s.seats.some(p => p.ability === id));
    const want = P.ability && free.includes(P.ability) ? P.ability : free[Math.floor(Math.random() * free.length)];
    return { type: 'ability', id: want };
  }
  if (s.phase === 'setting' && s.setter === me) {
    const p = s.seats[me];
    // teams: hand a Heal to a struggling partner
    if (s.teams && !p.used.gift) {
      const partner = s.teams.findIndex((t, i) => i !== me && t === s.teams[me]);
      const heal = p.hand.find(c => c.t === 'heal');
      if (partner >= 0 && !s.seats[partner].out && heal && s.seats[partner].hp <= 2) return { type: 'gift', card: heal.id };
    }
    const open = s.cups.map((c, i) => c.slots[me] ? -1 : i).filter(i => i >= 0);
    if (!open.length || !p.hand.length) return { type: 'doneSetting' };
    // The Chalice Keeper always fills the Chalice first, with Poison when it can
    const ch = s.cupNames.indexOf('chalice');
    if (P.chalice && open.includes(ch)) {
      const c = p.hand.find(x => x.t === 'poison') || p.hand.find(x => x.t === 'acid');
      if (c) return { type: 'place', cup: ch, card: c.id };
    }
    const cup = open[Math.floor(Math.random() * open.length)];
    const w = P.easy ? { acid: 1, poison: 1, placebo: 1, purify: 1, heal: 1, antidote: 1 }
      : { acid: 3, poison: 3.2, placebo: 2.6, purify: 1.2, heal: p.hp <= 3 ? 2 : 1, antidote: p.poison ? 2.2 : 0.6, ...P.w };
    if (P.hard) { // keep a cure for when it matters, press harder when the other player is hurting
      const foes = alive(s).filter(i => teamOf(s, i) !== teamOf(s, me));
      if (!p.poison) w.antidote = 0.25;
      if (foes.some(i => s.seats[i].poison)) w.poison = (w.poison || 1) + 1.5;
      if (foes.some(i => s.seats[i].hp <= 2)) w.acid = (w.acid || 1) + 2;
    }
    const t = pick([...new Set(p.hand.map(c => c.t))].map(t => [t, w[t] ?? 1]));
    return { type: 'place', cup, card: p.hand.find(c => c.t === t).id };
  }
  if (s.phase === 'dosing' && chooserOf(s) === me) {
    // add one bad card to a cup, to hand to a rival later
    const p = s.seats[me];
    const bad = p.hand.find(c => c.t === (R.LETHAL_POISON <= 3 ? 'poison' : 'acid')) || p.hand.find(c => c.t === 'acid' || c.t === 'poison');
    if (!bad || Math.random() < (P.easy ? 0.5 : 0.1)) return { type: 'skipDose' };
    return { type: 'dose', cup: Math.floor(Math.random() * s.cups.length), card: bad.id };
  }
  if (s.phase === 'choosing' && chooserOf(s) === me) {
    const p = s.seats[me];
    // Taster: taste the cup with the most hidden cards before deciding
    if (R.ABILITIES && p.ability === 'taster' && !p.used.taster) {
      let bi = 0, bc = -1;
      s.cups.forEach((c, i) => { const hidden = c.slots.filter((x, o) => x && o !== me).length; if (hidden > bc) { bc = hidden; bi = i; } });
      return { type: 'taste', cup: bi };
    }
    if (!s._aiPlan || s._aiPlan.turn !== s.turn) {
      s._aiPlan = s.mode === 'classic' ? { ...planFate(s, me, P.noise ?? 0.8), turn: s.turn } : { assign: planTavern(s, me, P.noise ?? 0.8), turn: s.turn };
    }
    const plan = s._aiPlan;
    if (s.mode === 'classic') {
      for (const k of ['drink', 'serve', 'dump']) if (s.choices[k] !== plan[k]) return { type: 'mark', cup: plan[k], what: k };
    } else {
      for (let i = 0; i < plan.assign.length; i++) if (s.assign[i] !== plan.assign[i]) return { type: 'assign', cup: i, to: plan.assign[i] };
    }
    return { type: 'pickFate' };
  }
  if (s.phase === 'trick' && s.trickster === me) return { type: 'trick', with: planTrick(s, me) };
  return null;
}

function planFate(s, me, noise) {
  const opp = 1 - me, n = s.cups.length;
  const mine = [], theirs = [];
  for (let i = 0; i < n; i++) {
    mine[i] = cupValue(s, me, i, me, true);    // I'll take poison damage on my next turn
    theirs[i] = cupValue(s, me, i, opp, false);
  }
  let best = null, bestScore = -1e9;
  for (let d = 0; d < n; d++) for (let v = 0; v < n; v++) {
    if (d === v) continue;
    const score = mine[d] - theirs[v] + (Math.random() - 0.5) * noise;
    if (score > bestScore) { bestScore = score; best = { drink: d, serve: v }; }
  }
  // Dump the leftover cup I'd least like to be left on the table
  const rest = [...Array(n).keys()].filter(i => i !== best.drink && i !== best.serve);
  rest.sort((a, b) => mine[a] - mine[b]);
  best.dump = rest[0];
  return best;
}

// Tavern Round: hand out every cup. Best for me, next best for my partner, worst ones to the strongest rivals,
// and dump the one that would help a rival most.
function planTavern(s, me, noise) {
  const k = s.cups.length, seats = alive(s);
  const jitter = () => (Math.random() - 0.5) * noise;
  const forMe = [...Array(k).keys()].map(i => cupValue(s, me, i, me, true) + jitter());
  const plan = Array(k).fill(null);
  const take = (i, who) => { plan[i] = who; };
  const free = () => [...Array(k).keys()].filter(i => plan[i] == null);
  const myCup = free().sort((a, b) => forMe[b] - forMe[a])[0]; take(myCup, me);
  const friends = seats.filter(i => i !== me && teamOf(s, i) === teamOf(s, me));
  for (const f of friends) { const c = free().sort((a, b) => cupValue(s, me, b, f, false) - cupValue(s, me, a, f, false))[0]; take(c, f); }
  const rivals = seats.filter(i => teamOf(s, i) !== teamOf(s, me)).sort((a, b) => (s.seats[b].hp - s.seats[b].poison) - (s.seats[a].hp - s.seats[a].poison));
  // dump the cup that looks best for the strongest rival
  if (rivals.length) { const r = rivals[0]; const d = free().sort((a, b) => cupValue(s, me, b, r, false) - cupValue(s, me, a, r, false) + jitter())[0]; take(d, -1); }
  for (const r of rivals) { const c = free().sort((a, b) => cupValue(s, me, a, r, false) - cupValue(s, me, b, r, false) + jitter())[0]; if (c != null) take(c, r); }
  for (const i of free()) take(i, plan.includes(-1) ? seats.find(x => !plan.includes(x)) : -1);
  return plan;
}

// The Trickster: trade my cup for someone else's if theirs looks clearly better for me.
function planTrick(s, me) {
  if (s.mode === 'classic') {
    const ch = s.choices;
    return cupValue(s, me, ch.drink, me, false) > cupValue(s, me, ch.serve, me, false) + 0.8 ? chooserOf(s) : null;
  }
  const mine = s.assign.indexOf(me), base = cupValue(s, me, mine, me, false);
  let best = null, bv = base + 0.8;
  s.assign.forEach((who, i) => { if (who == null || who < 0 || who === me || teamOf(s, who) === teamOf(s, me)) return; const v = cupValue(s, me, i, me, false); if (v > bv) { bv = v; best = who; } });
  return best;
}
