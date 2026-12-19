// The Tavern Ladder: beat the regulars one tavern at a time, each with a twist on the rules,
// up to the Chalice Keeper's vault. Progress lives on this device.
const KEY = 'tapc.ladder.v1';

export const LADDER = [
  { pid: 'barnaby', place: "Barnaby's Inn", variants: [], twist: 'House pour', twistText: 'The standard rules. A gentle start.', flavor: 'Barnaby pours the first round himself and swears it’s only ale.' },
  { pid: 'aldous', place: 'The Quiet Cloister', variants: ['memory'], twist: 'Vow of Silence', twistText: 'No peeking at your face-down cards, ever.', flavor: 'The brothers keep their secrets. Keep yours in your head.' },
  { pid: 'hazel', place: "Hazel's Stillroom", variants: ['bigdeck'], twist: 'Well Stocked', twistText: '36-card decks: more of everything.', flavor: 'Every shelf is full, and every bottle is labelled wrong on purpose.' },
  { pid: 'magnus', place: 'The Broken Tankard', variants: ['sudden'], twist: 'No Patience', twistText: 'Everyone starts on 3 health.', flavor: 'Magnus doesn’t do long games. Or furniture that survives them.' },
  { pid: 'nightshade', place: 'The Nightshade Garden', variants: ['toxic'], twist: 'Strong Brew', twistText: '3 poison is lethal instead of 5.', flavor: 'Everything in her garden is beautiful, and almost all of it is deadly.' },
  { pid: 'keeper', place: 'The Chalice Vault', variants: ['abilities'], bestOf: 3, twist: 'The Final Toast', twistText: 'Best of 3, and everyone has a character power.', flavor: 'The Keeper has waited a long time for a worthy guest.', boss: true },
];

function load() { try { return Object.assign({ cleared: 0, wins: {}, tries: {} }, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) { return { cleared: 0, wins: {}, tries: {} }; } }
const data = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (_) {} };

export const Ladder = {
  get cleared() { return data.cleared; },                  // how many rungs are beaten, in order
  open: (i) => i <= data.cleared,                           // you can play any beaten rung, and the next one
  beaten: (i) => i < data.cleared,
  tries: (i) => data.tries[i] || 0,
  wins: (i) => data.wins[i] || 0,
  next: () => Math.min(data.cleared, LADDER.length - 1),
  done: () => data.cleared >= LADDER.length,
  tried(i) { data.tries[i] = (data.tries[i] || 0) + 1; save(); },
  // a win on rung i; returns true if it was a new rung
  won(i) { data.wins[i] = (data.wins[i] || 0) + 1; const fresh = i === data.cleared; if (fresh) data.cleared = i + 1; save(); return fresh; },
};
