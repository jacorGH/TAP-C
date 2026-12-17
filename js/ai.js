// Computer opponent. It only uses what a real player would know:
// its own hand, the cards it placed, both health trackers and the face-up discards.
import { RULES, CARD_TYPES, effectOf, chooserOf } from './engine.js';

const pick = (w) => { let r = Math.random() * w.reduce((a, b) => a + b[1], 0); for (const [k, v] of w) { if ((r -= v) <= 0) return k; } return w[w.length - 1][0]; };

// Odds of what a hidden card from `seat` might be: their full deck minus their face-up discards.
function unknownOdds(s, seat) {
  const left = { ...RULES.DECK };
  for (const c of s.seats[seat].discard) left[c.t] = Math.max(0, left[c.t] - 1);
  const tot = CARD_TYPES.reduce((a, t) => a + left[t], 0) || 1;
  return CARD_TYPES.map(t => [t, left[t] / tot]).filter(x => x[1] > 0);
}

// How good is this result for player p (bigger = better). willTick: p takes poison damage before acting again.
function utility(p, fx, willTick) {
  const hp = p.hp + fx.hp, po = p.poison + fx.poison;
  const after = willTick ? hp - po : hp;
  if (hp <= 0 || po >= RULES.LETHAL_POISON || after <= 0) return -40;
  return fx.hp - fx.poison * (1.6 + p.poison * 0.4) + (fx.poison < 0 ? 0.5 : 0);
}

// Expected utility of `drinker` drinking cup i, from the AI's point of view.
function cupValue(s, me, i, drinker, willTick) {
  const slots = s.cups[i].slots;
  const known = [], unknownOwners = [];
  slots.forEach((c, owner) => { if (!c) return; if (owner === me) known.push(c.t); else unknownOwners.push(owner); });
  const p = s.seats[drinker];
  if (!unknownOwners.length) return utility(p, effectOf(known, p), willTick);
  let ev = 0;
  for (const [t, pr] of unknownOdds(s, unknownOwners[0])) ev += pr * utility(p, effectOf([...known, t], p), willTick);
  return ev;
}

const NOISE = { easy: 6, normal: 0.8, hard: 0.1 };

export function aiNextAction(s, me, level = 'normal') {
  if (s.phase === 'setting' && s.setter === me) {
    const p = s.seats[me];
    const open = s.cups.map((c, i) => c.slots[me] ? -1 : i).filter(i => i >= 0);
    if (!open.length || !p.hand.length) return { type: 'doneSetting' };
    const cup = open[Math.floor(Math.random() * open.length)];
    const w = level === 'easy' ? { acid: 1, poison: 1, placebo: 1, purify: 1, heal: 1, antidote: 1 }
      : { acid: 3, poison: 3.2, placebo: 2.6, purify: 1.2, heal: p.hp <= 3 ? 2 : 1, antidote: p.poison ? 2.2 : 0.6 };
    if (level === 'hard') { // keep a cure in hand for when it matters, lean harder on poison when the other player is already poisoned
      const foe = s.seats[1 - me];
      if (!p.poison) w.antidote = 0.25;
      if (foe.poison) w.poison += 1.5;
      if (foe.hp <= 2) w.acid += 2;
    }
    const t = pick([...new Set(p.hand.map(c => c.t))].map(t => [t, w[t]]));
    return { type: 'place', cup, card: p.hand.find(c => c.t === t).id };
  }
  if (s.phase === 'choosing' && chooserOf(s) === me) {
    if (!s._aiPlan || s._aiPlan.turn !== s.turn) s._aiPlan = { ...planFate(s, me, NOISE[level] ?? 0.8), turn: s.turn }; // decide once per turn
    const plan = s._aiPlan;
    for (const k of ['drink', 'serve', 'dump']) if (s.choices[k] !== plan[k]) return { type: 'mark', cup: plan[k], what: k };
    return { type: 'pickFate' };
  }
  return null;
}

function planFate(s, me, noise) {
  const opp = 1 - me;
  const mine = [], theirs = [];
  for (let i = 0; i < RULES.CUPS; i++) {
    mine[i] = cupValue(s, me, i, me, true);    // I'll take poison damage on my next turn
    theirs[i] = cupValue(s, me, i, opp, false);
  }
  let best = null, bestScore = -1e9;
  for (let d = 0; d < 5; d++) for (let v = 0; v < 5; v++) {
    if (d === v) continue;
    const score = mine[d] - theirs[v] + (Math.random() - 0.5) * noise;
    if (score > bestScore) { bestScore = score; best = { drink: d, serve: v }; }
  }
  // Dump the leftover cup I'd least like to be left on the table
  const rest = [0, 1, 2, 3, 4].filter(i => i !== best.drink && i !== best.serve);
  rest.sort((a, b) => mine[a] - mine[b]);
  best.dump = rest[0];
  return best;
}
