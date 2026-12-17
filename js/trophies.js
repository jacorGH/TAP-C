// Trophies, the characters you've beaten, and the card backs / tables they unlock.
const KEY = 'tapc.trophies.v1';

export const BACKS = { classic: 'Classic', crimson: 'Crimson', emerald: 'Emerald', midnight: 'Midnight', frost: 'Frost', ivory: 'Ivory', gilded: 'Gilded', obsidian: 'Obsidian' };
export const TABLES = { oak: 'Oak', walnut: 'Walnut', ember: 'Ember', royal: 'Royal', felt: 'Green Felt', night: 'Night' };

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
];
const REWARD_NAME = { back: (v) => `New card back: ${BACKS[v]}`, table: (v) => `New table: ${TABLES[v]}`, persona: () => 'The Chalice Keeper wants a word…' };

function load() {
  try { return Object.assign({ got: {}, beaten: {}, back: 'classic', table: 'oak' }, JSON.parse(localStorage.getItem(KEY) || '{}')); }
  catch (_) { return { got: {}, beaten: {}, back: 'classic', table: 'oak' }; }
}
const data = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (_) {} };

export const Trophies = {
  has: (id) => !!data.got[id],
  count: () => Object.keys(data.got).length,
  beaten: (pid) => !!data.beaten[pid],
  unlockedBacks: () => ['classic', ...TROPHIES.filter(t => data.got[t.id] && t.reward[0] === 'back').map(t => t.reward[1])],
  unlockedTables: () => ['oak', ...TROPHIES.filter(t => data.got[t.id] && t.reward[0] === 'table').map(t => t.reward[1])],
  keeperOpen: () => !!data.got.legend,
  get look() { return { back: data.back, table: data.table }; },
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
    if (ctx.win) {
      add('survivor');
      if (ctx.hp === 1) add('lastgasp');
      if (!ctx.everPoisoned) add('clean');
      if (ctx.variants && ctx.variants.length) add('house');
      if (ctx.matchWon) add('match');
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
}
applyLook();
