// Trophies, the characters you've beaten, and the card backs / tables they unlock.
const KEY = 'tapc.trophies.v1';

export const BACKS = { classic: 'Classic', crimson: 'Crimson', emerald: 'Emerald', midnight: 'Midnight', frost: 'Frost', ivory: 'Ivory', gilded: 'Gilded', obsidian: 'Obsidian', rose: 'Rose', ashen: 'Ashen' };
export const TABLES = { oak: 'Oak', walnut: 'Walnut', ember: 'Ember', royal: 'Royal', felt: 'Green Felt', night: 'Night', moonlit: 'Moonlit', blood: 'Bloodwood' };
export const CUPS = { classic: 'Classic', frosted: 'Frosted', ember: 'Ember', ghost: 'Ghostly', gilded: 'Gilded' };

export const TROPHIES = [
  { id: 'graduate', name: 'Graduate', desc: 'Finish the tutorial.', reward: ['back', 'emerald'] },
  { id: 'first', name: 'First Sip', desc: 'Finish a game.', reward: ['table', 'walnut'] },
  { id: 'survivor', name: 'Survivor', desc: 'Win a game.', reward: ['back', 'crimson'] },
  { id: 'lastgasp', name: 'Last Gasp', desc: 'Win with 1 health left.', reward: ['table', 'ember'] },
  { id: 'clean', name: 'Clean Living', desc: 'Win without ever being poisoned.', reward: ['back', 'frost'] },
  { id: 'poisoner', name: 'Poisoner', desc: 'Make your opponent drink 3 of your Poisons in one game.', reward: ['back', 'midnight'] },
  { id: 'chalice', name: 'Chalice Trap', desc: 'Poison your opponent with the Chalice.', reward: ['table', 'royal'] },
  { id: 'match', name: 'Match Winner', desc: 'Win a best-of-3 match.', reward: ['table', 'felt'] },
  { id: 'house', name: 'House Rules', desc: 'Win with a house rule turned on.', reward: ['back', 'ivory'] },
  { id: 'company', name: 'Good Company', desc: 'Finish a game against a friend.', reward: ['table', 'night'] },
  { id: 'legend', name: 'Tavern Legend', desc: 'Beat Barnaby, Brother Aldous, Mad Magnus and Lady Nightshade.', reward: ['persona', 'keeper'] },
  { id: 'keeper', name: 'Keeper of the Chalice', desc: 'Beat the Chalice Keeper.', reward: ['back', 'gilded'] },
  { id: 'expert', name: 'Out-Foxed the Expert', desc: 'Win a game against Expert computers.', reward: ['back', 'obsidian'] },
  { id: 'rung1', name: 'First Rung', desc: 'Clear the first tavern on the Tavern Ladder.', reward: ['cup', 'frosted'] },
  { id: 'halfway', name: 'Halfway Up', desc: 'Clear three taverns on the Tavern Ladder.', reward: ['back', 'ashen'] },
  { id: 'ladder', name: 'Top of the Ladder', desc: 'Beat the Chalice Keeper in his vault.', reward: ['cup', 'gilded'] },
  { id: 'untouchable', name: 'Untouchable', desc: 'Win without losing a single heart.', reward: ['cup', 'ghost'] },
  { id: 'brawler', name: 'Tavern Brawler', desc: 'Win a Tavern Round of 3 or more players.', reward: ['cup', 'ember'] },
  { id: 'fullhouse', name: 'Full House', desc: 'Win at a 6-player table.', reward: ['table', 'blood'] },
  { id: 'partners', name: 'Partners in Crime', desc: 'Win a 2v2 Teams game.', reward: ['back', 'rose'] },
  { id: 'connoisseur', name: 'Connoisseur', desc: 'Drink every kind of card at least once.', reward: ['table', 'moonlit'] },
];
const REWARD_NAME = { back: (v) => `New card back: ${BACKS[v]}`, table: (v) => `New table: ${TABLES[v]}`, cup: (v) => `New cup style: ${CUPS[v]}`, persona: () => 'The Chalice Keeper wants a word…' };

function load() {
  try { return Object.assign({ got: {}, beaten: {}, back: 'classic', table: 'oak', cup: 'classic' }, JSON.parse(localStorage.getItem(KEY) || '{}')); }
  catch (_) { return { got: {}, beaten: {}, back: 'classic', table: 'oak', cup: 'classic' }; }
}
const data = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (_) {} };

export const Trophies = {
  has: (id) => !!data.got[id],
  count: () => Object.keys(data.got).length,
  beaten: (pid) => !!data.beaten[pid],
  unlockedBacks: () => ['classic', ...TROPHIES.filter(t => data.got[t.id] && t.reward[0] === 'back').map(t => t.reward[1])],
  unlockedTables: () => ['oak', ...TROPHIES.filter(t => data.got[t.id] && t.reward[0] === 'table').map(t => t.reward[1])],
  unlockedCups: () => ['classic', ...TROPHIES.filter(t => data.got[t.id] && t.reward[0] === 'cup').map(t => t.reward[1])],
  keeperOpen: () => !!data.got.legend,
  get look() { return { back: data.back, table: data.table, cup: data.cup }; },
  setLook(kind, v) { data[kind] = v; save(); applyLook(); },
  rewardText: (t) => REWARD_NAME[t.reward[0]](t.reward[1]),
  // Award one trophy; returns it if it's new.
  award(id) {
    if (data.got[id]) return null;
    const t = TROPHIES.find(x => x.id === id);
    if (!t) return null;
    data.got[id] = Date.now(); save();
    return t;
  },
  markBeaten(pid) { data.beaten[pid] = true; save(); },
  // Check a finished game. ctx: { solo, online, win, hp, everPoisoned, myPoisonsDrunk, chaliceTrap, matchWon, variants, persona }
  checkGame(ctx) {
    const out = [];
    const add = (id) => { const t = this.award(id); if (t) out.push(t); };
    add('first');
    if (ctx.online) add('company');
    if (ctx.chaliceTrap) add('chalice');
    if (ctx.myPoisonsDrunk >= 3) add('poisoner');
    if (ctx.drankAll) add('connoisseur');
    if (ctx.ladderCleared >= 1) add('rung1');
    if (ctx.ladderCleared >= 3) add('halfway');
    if (ctx.ladderCleared >= 6) add('ladder');
    if (ctx.win) {
      add('survivor');
      if (ctx.hp === 1) add('lastgasp');
      if (!ctx.everPoisoned) add('clean');
      if (ctx.variants && ctx.variants.length) add('house');
      if (ctx.matchWon) add('match');
      if (!ctx.lostHp) add('untouchable');
      if (ctx.players >= 3 && !ctx.teams) add('brawler');
      if (ctx.players === 6) add('fullhouse');
      if (ctx.teams) add('partners');
      if (ctx.solo && ctx.level === 'expert') add('expert');
      if (ctx.solo && ctx.persona) {
        this.markBeaten(ctx.persona);
        if (['barnaby', 'aldous', 'magnus', 'nightshade'].every(p => data.beaten[p])) add('legend'); // Mother Hazel isn't needed for the Keeper
        if (ctx.persona === 'keeper') add('keeper');
      }
    }
    return out;
  },
};

export function applyLook() {
  document.documentElement.dataset.cardback = data.back;
  document.documentElement.dataset.tablelook = data.table;
  document.documentElement.dataset.cupskin = data.cup || 'classic';
}
applyLook();
