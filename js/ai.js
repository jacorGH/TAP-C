// Computer opponent. It only uses what a real player would know:
// its own hand, the cards it placed, both health trackers and the face-up discards.
import { RULES, CARD_TYPES, ABILITIES, effectOfCards, chooserOf, alive, teamOf, isBad } from './engine.js';
import { TALKERS } from './tells.js';

const pick = (w) => { let r = Math.random() * w.reduce((a, b) => a + b[1], 0); for (const [k, v] of w) { if ((r -= v) <= 0) return k; } return w[w.length - 1][0]; };

// Odds of what a hidden card from `seat` might be: their full deck minus their face-up discards.
// Challenge levels. Characters keep their style (which cards they like, their lines, their ability);
// the level decides how well they play.
//  noise   how sloppy their choices are     blunder  chance of a careless random move
//  count   card counting (uses face-up discards)      model    learns each player's habits from reveals
//  cunning sharper spiking, doses and trades           kill     goes hard for the finish
export const LEVELS = {
  easy: { name: 'Easy', stars: 1, noise: 12, blunder: 0.5, count: false, model: false, cunning: false },
  normal: { name: 'Normal', stars: 2, noise: 1.2, blunder: 0.04, count: true, model: false, cunning: false },
  hard: { name: 'Hard', stars: 3, noise: 0.3, blunder: 0, count: true, model: false, cunning: true },
  expert: { name: 'Expert', stars: 4, noise: 0, blunder: 0, count: true, model: true, cunning: true, kill: true },
};
let LV = LEVELS.normal; // set at the start of each decision

// Expert's notebook: what each player has put in which cup, from every reveal so far
export function noteRounds(s) { return remember(s); }
function remember(s) {
  const m = s._mem || (s._mem = { seq: 0, by: {}, cup: {} });
  for (const e of s.events) {
    if (e.kind !== 'round' || e.seq <= m.seq) continue;
    m.seq = e.seq;
    if (e.talk && e.talk.truth != null) { const w = (m.talk || (m.talk = {}))[e.talk.seat] || (m.talk[e.talk.seat] = { t: 0, f: 0 }); e.talk.truth ? w.t++ : w.f++; }
    for (const r of e.results) r.cards.forEach((c, owner) => {
      if (!c) return;
      const by = m.by[owner] || (m.by[owner] = { n: 0 }); by[c.t] = (by[c.t] || 0) + 1; by.n++;
      const name = (e.cupNames || [])[r.cup] || r.cup;
      const cu = (m.cup[owner] || (m.cup[owner] = {}))[name] || (m.cup[owner][name] = { n: 0 }); cu[c.t] = (cu[c.t] || 0) + 1; cu.n++;
    });
  }
  return m;
}

// How far a computer trusts what a player says about a cup: the chance it's true, from their record so far.
// Easy believes anything. The better they play, the faster they learn, and a known liar gets read backwards.
export function trustOf(s, seat, lv = LV) {
  if (!lv.count) return .85;
  const w = lv.model ? 1.4 : lv.cunning ? 1.1 : .8, r = (s._mem && s._mem.talk && s._mem.talk[seat]) || { t: 0, f: 0 };
  return Math.max(.12, Math.min(.92, (r.t * w + 3.2) / ((r.t + r.f) * w + 5.4)));
}

// Odds of what a hidden card from `seat` might be (cupName: which cup it's in, for Expert's habit model).
function unknownOdds(s, seat, cupName, cup) {
  const R = s.rules || RULES;
  const full = R.DECK;
  const left = { ...full };
  if (LV.count) for (const c of s.seats[seat].discard) left[c.t] = Math.max(0, left[c.t] - 1);
  let odds = CARD_TYPES.map(t => [t, left[t]]);
  if (LV.model && s._mem) {
    const tot0 = CARD_TYPES.reduce((a, t) => a + full[t], 0);
    const by = s._mem.by[seat], cu = s._mem.cup[seat] && s._mem.cup[seat][cupName];
    // only trust a habit once it's been seen a few times, and never let it swamp the card count
    const ratio = (tbl, t) => (tbl && tbl.n >= 6 ? Math.max(0.3, Math.min(3, Math.pow(((tbl[t] || 0) + 1) / (tbl.n * full[t] / tot0 + 1), 0.6))) : 1);
    odds = odds.map(([t, w]) => [t, w * ratio(cu, t)]);
  }
  const T = s.talk;
  if (T && T.seat === seat && T.cup === cup && s.phase !== 'setting') { const h = trustOf(s, seat); odds = odds.map(([t, w]) => [t, w * (isBad(t) === (T.say === 'bad') ? h : 1 - h)]); }
  const tot = odds.reduce((a, x) => a + x[1], 0) || 1;
  return odds.map(([t, w]) => [t, w / tot]).filter(x => x[1] > 0);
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
  const cn = s.cupNames ? s.cupNames[i] : i;
  const o1 = unknownOdds(s, unknown[0], cn, i);
  if (unknown.length === 1) { for (const [t, pr] of o1) ev += pr * val([...known, { t, owner: unknown[0] }]); return ev; }
  const o2 = unknownOdds(s, unknown[1], cn, i);
  for (const [t, pr] of o1) for (const [u, pu] of o2) ev += pr * pu * val([...known, { t, owner: unknown[0] }, { t: u, owner: unknown[1] }]);
  return ev;
}


// The computer characters. w = how much they like placing each card; noise = how sloppy their choices are.
export const PERSONAS = {
  barnaby: {
    name: 'Barnaby', short: 'Barnaby', title: 'the Barkeep', cup: 'wooden', ability: 'taster', level: 'easy', w: {},
    blurb: 'Pours a fair drink. Mostly.',
    quips: { hi: ['Welcome in! First round is on me.'], youHurt: ['Drink up!', 'House special.', 'Should have dumped that one.'], meHurt: ['Ouch! Who mixed this?', 'Well played.'], meGood: ['Ahh, refreshing.'], win: ['Good game! Same time tomorrow?'], lose: ['Well played. Drinks are on me.'] },
  },
  aldous: {
    name: 'Brother Aldous', short: 'Aldous', title: 'the Gentle', cup: 'sake', ability: 'monk', level: 'normal', w: { heal: 3.5, purify: 3, antidote: 2.5, acid: 1, poison: 1, placebo: 2.5 },
    blurb: 'Kind and forgiving. Loves Heal and Purify.',
    quips: { hi: ['Peace be with you, friend.'], youHurt: ['Oh dear. I am so sorry.', 'Forgive me.'], meHurt: ['A lesson in humility.', 'Bless you anyway.'], meGood: ['A gift!'], win: ['A fair contest. Bless you.'], lose: ['Well earned, friend.'] },
  },
  magnus: {
    name: 'Mad Magnus', short: 'Magnus', title: 'the Reckless', cup: 'mojito', ability: 'brute', level: 'hard', w: { acid: 8, poison: 2, placebo: 1.5, purify: 0.6, heal: 0.8, antidote: 0.5 },
    blurb: 'Throws Acid at everything. Thinks later.',
    quips: { hi: ['ACID FOR EVERYONE!'], youHurt: ['HA! Sizzle!', 'Burns, does it?'], meHurt: ['Worth it!', 'GAH!'], meGood: ['More!'], win: ['MAGNUS WINS!'], lose: ['Again! AGAIN!'] },
  },
  nightshade: {
    name: 'Lady Nightshade', short: 'Nightshade', title: 'the Poisoner', cup: 'martini', ability: 'poisoner', level: 'hard', w: { poison: 7, acid: 2.5, placebo: 2, purify: 1, heal: 0.8 },
    blurb: 'Poison is her love language. Plays sharp.',
    quips: { hi: ['Shall we have a drink, darling?'], youHurt: ['Mmm. Savor it.', 'You look a little pale.'], meHurt: ['How rude.', 'Clever. For now.'], meGood: ['Delicious.'], win: ['Sweet dreams, darling.'], lose: ['Impressive. I hate it.'] },
  },
  hazel: {
    name: 'Mother Hazel', short: 'Hazel', title: 'the Herbalist', cup: 'sake', ability: 'alchemist', level: 'normal', w: { antidote: 2.5, heal: 2, poison: 3, placebo: 2.4 },
    blurb: 'Knows every herb. Cures herself, poisons you.',
    quips: { hi: ['Sit, dearie. Have some tea.'], youHurt: ['Bitter herbs, dearie.', 'Should have asked first.'], meHurt: ['Ooh, nasty brew.', 'Hm. Well done.'], meGood: ['Lovely.'], win: ['Off you go, dearie.'], lose: ['Clever thing, aren\u2019t you.'] },
  },
  keeper: {
    name: 'The Chalice Keeper', short: 'Keeper', title: '', cup: 'chalice', ability: 'trickster', level: 'expert', minLevel: 'hard', chalice: true, locked: true, w: { poison: 4, acid: 3.5, placebo: 2 },
    blurb: 'Beat Barnaby, Aldous, Magnus and Nightshade to meet him.',
    quips: { hi: ['The Chalice awaits.'], youHurt: ['They always poison the Chalice.', 'As foretold.'], meHurt: ['Interesting.'], meGood: ['The Chalice provides.'], win: ['The Chalice remains mine.'], lose: ['The Chalice… is yours.'] },
  },
};

const asPersona = (p) => (typeof p === 'string' || !p ? PERSONAS.barnaby : p);
const ORDER = ['easy', 'normal', 'hard', 'expert'];
// the level a character actually plays at (the Chalice Keeper never plays below Hard)
export const LEVEL_ORDER = ['easy', 'normal', 'hard', 'expert'];
export function levelFor(level, persona) { const min = persona && persona.minLevel; return min && ORDER.indexOf(min) > ORDER.indexOf(level) ? min : LEVELS[level] ? level : 'normal'; }

export function aiNextAction(s, me, persona = 'barnaby', level) {
  // older callers passed a level name as the persona
  if (typeof persona === 'string' && LEVELS[persona] && !level) { level = persona; persona = null; }
  const P = asPersona(persona);
  LV = LEVELS[levelFor(level || s.level || 'normal', P)];
  if (LV.model) remember(s);
  const sloppy = Math.random() < LV.blunder;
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
    if (!open.length || !p.hand.length) {
      const say = planTalk(s, me, P);
      return say && !s.talk ? { type: 'talk', ...say } : { type: 'doneSetting' };
    }
    // The Chalice Keeper always fills the Chalice first, with Poison when it can
    const ch = s.cupNames.indexOf('chalice');
    if (P.chalice && open.includes(ch)) {
      const c = p.hand.find(x => x.t === 'poison') || p.hand.find(x => x.t === 'acid');
      if (c) return { type: 'place', cup: ch, card: c.id };
    }
    const cup = open[Math.floor(Math.random() * open.length)];
    // Classic read: a cup the chooser already has a card in is the one they'll serve me if their card is bad,
    // so guard it (Purify, a cure); save Acid and Poison for the cups they'd drink from.
    let guard = null;
    if (LV.cunning && !sloppy && s.mode === 'classic') {
      const foeCard = s.cups[cup].slots.some((c, o) => c && o !== me);
      guard = foeCard ? { purify: 5, antidote: p.poison ? 3 : 1.6, heal: 1.6, placebo: 1, poison: 0.45, acid: 0.25 }
        : { acid: 2.6, poison: 2.3, placebo: 1, purify: 0.25, heal: 0.6, antidote: 0.5 };
    } else if (LV.cunning && !sloppy && !s.teams) {
      // Tavern: the chooser usually hands the dosed cup to the player whose turn it is, so spike to protect myself
      guard = { purify: 3, placebo: 1.5, antidote: p.poison ? 2.5 : 1.2, heal: 1.2, acid: 0.7, poison: 0.7 };
    }
    const w = sloppy || !LV.count ? { acid: 1, poison: 1, placebo: 1, purify: 1, heal: 1, antidote: 1, ...(sloppy ? {} : P.w) }
      : { acid: 3, poison: 3.2, placebo: 2.6, purify: 1.2, heal: p.hp <= 3 ? 2 : 1, antidote: p.poison ? 2.2 : 0.6, ...P.w };
    if (LV.cunning) { // keep a cure for when it matters, press harder when the other player is hurting
      const foes = alive(s).filter(i => teamOf(s, i) !== teamOf(s, me));
      if (!p.poison) w.antidote = 0.25;
      if (foes.some(i => s.seats[i].poison)) w.poison = (w.poison || 1) + 1.5;
      if (foes.some(i => s.seats[i].hp <= 2)) w.acid = (w.acid || 1) + (LV.kill ? 4 : 2);
      if (LV.kill && foes.some(i => s.seats[i].poison >= R.LETHAL_POISON - 1)) w.poison = (w.poison || 1) + 4;
    }
    const t = pick([...new Set(p.hand.map(c => c.t))].map(t => [t, (w[t] ?? 1) * (guard ? guard[t] : 1)]));
    return { type: 'place', cup, card: p.hand.find(c => c.t === t).id };
  }
  if (s.phase === 'dosing' && chooserOf(s) === me) {
    // add one bad card to a cup, to hand to a rival later
    const p = s.seats[me];
    let want = R.LETHAL_POISON <= 3 ? 'poison' : 'acid';
    if (LV.kill) { // finish someone off if a single card can do it
      const rivals = alive(s).filter(i => teamOf(s, i) !== teamOf(s, me));
      if (rivals.some(i => s.seats[i].poison >= R.LETHAL_POISON - 1)) want = 'poison';
      if (rivals.some(i => s.seats[i].hp <= 2)) want = 'acid';
    }
    const bad = p.hand.find(c => c.t === want) || p.hand.find(c => c.t === 'acid' || c.t === 'poison');
    if (!bad || Math.random() < (sloppy || !LV.count ? 0.5 : 0.1)) return { type: 'skipDose' };
    return { type: 'dose', cup: Math.floor(Math.random() * s.cups.length), card: bad.id };
  }
  if (s.phase === 'choosing' && chooserOf(s) === me) {
    const p = s.seats[me];
    // Taster: taste the cup with the most hidden cards before deciding
    if (R.ABILITIES && p.ability === 'taster' && !p.used.taster && !(LV.blunder > 0.2 && Math.random() < 0.6)) {
      let bi = 0, bc = -1;
      s.cups.forEach((c, i) => { const hidden = c.slots.filter((x, o) => x && o !== me).length; if (hidden > bc) { bc = hidden; bi = i; } });
      return { type: 'taste', cup: bi };
    }
    if (!s._aiPlan || s._aiPlan.turn !== s.turn) {
      const noise = sloppy ? 60 : LV.noise; // a blunder is a near-random hand-out
      s._aiPlan = s.mode === 'classic' ? { ...planFate(s, me, noise), turn: s.turn } : { assign: planTavern(s, me, noise), turn: s.turn };
    }
    const plan = s._aiPlan;
    if (s.mode === 'classic') {
      for (const k of ['drink', 'serve', 'dump']) if (s.choices[k] !== plan[k]) return { type: 'mark', cup: plan[k], what: k };
    } else {
      for (let i = 0; i < plan.assign.length; i++) if (s.assign[i] !== plan.assign[i]) return { type: 'assign', cup: i, to: plan.assign[i] };
    }
    return { type: 'pickFate' };
  }
  if (s.phase === 'trick' && s.trickster === me) return { type: 'trick', with: LV.cunning || Math.random() < 0.5 ? planTrick(s, me) : null };
  return null;
}

// Say something about one cup? Decided once a turn. Honest characters tell you what's in it; a liar picks the lie that pays.
function planTalk(s, me, P) {
  if ((s.rules || RULES).NO_TALK || s.tutorial) return null;
  if (s._aiSay && s._aiSay.turn === s.turn && s._aiSay.me === me) return s._aiSay.say;
  const id = Object.keys(PERSONAS).find(k => PERSONAS[k] === P), T = TALKERS[id];
  let say = null;
  if (T && Math.random() < T.talk) {
    const mine = s.cups.map((c, i) => (c.slots[me] ? { i, bad: isBad(c.slots[me].t) } : null)).filter(Boolean);
    const lie = Math.random() >= T.honest;
    const want = lie ? Math.random() < .7 : Math.random() < .5;   // which kind of cup to talk about: a bad one?
    const from = mine.filter(x => x.bad === want), x = pick((from.length ? from : mine).map(m => [m, 1]));
    if (x) say = { cup: x.i, say: x.bad !== lie ? 'bad' : 'safe' };
  }
  s._aiSay = { turn: s.turn, me, say };
  return say;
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
  const strength = (i) => s.seats[i].hp - s.seats[i].poison;
  // the strongest rival gets the worst cup; Expert first finishes off anyone one bad cup would knock out
  const killable = (i) => LV.kill && (s.seats[i].hp <= 2 || s.seats[i].poison >= (s.rules || RULES).LETHAL_POISON - 1);
  // ties are broken at random, so nobody (like the human in seat 0) gets picked on by default
  const tie = Object.fromEntries(seats.map(i => [i, Math.random()]));
  const rivals = seats.filter(i => teamOf(s, i) !== teamOf(s, me)).sort((a, b) => (killable(b) - killable(a)) || (strength(b) - strength(a)) || (tie[a] - tie[b]));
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
