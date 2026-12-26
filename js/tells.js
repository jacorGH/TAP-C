// Tells and table talk.
// A computer character knows what it slipped into each cup, and its face shows it when you move that cup:
// some can't hide a thing, some smile sweetly and lie. Whatever you work out is kept in your notebook.
const KEY = 'tapc.notes.v1';

// r: how often their face tells the truth, fake: how often it lies (the rest is a poker face).
// The four moods: a bad cup coming to them, a bad cup going to you, a harmless one to them, a harmless one to you.
export const TELLS = {
  barnaby: { r: .9, fake: 0, face: { badMe: 'nervous', badYou: 'glee', goodMe: 'happy', goodYou: 'sad' }, hint: 'Sweats buckets when a bad cup slides his way, and beams when you reach for one.' },
  aldous: { r: .74, fake: 0, face: { badMe: 'peek', badYou: 'peek', goodMe: 'happy', goodYou: 'happy' }, hint: 'Opens one eye when you touch something nasty.' },
  hazel: { r: .64, fake: .06, face: { badMe: 'worried', badYou: 'smug', goodMe: 'happy', goodYou: 'think' }, hint: 'Her glasses glint when a bad cup heads for you.' },
  magnus: { r: .74, fake: .04, face: { badMe: 'shock', badYou: 'glee', goodMe: 'happy', goodYou: 'sad' }, hint: 'Can’t hide his glee when you reach for something that burns.' },
  nightshade: { r: .48, fake: .32, face: { badMe: 'worried', badYou: 'smug', goodMe: 'happy', goodYou: 'sad' }, hint: 'Smirks when you’re in trouble. Also smirks when you’re not.' },
  keeper: { r: .4, fake: .22, face: { badMe: 'worried', badYou: 'glee', goodMe: 'smug', goodYou: 'think' }, hint: 'The mask barely moves. Watch the eyes, and don’t trust them.' },
};

// talk: how often they say something about a cup, honest: how often it's true
export const TALKERS = {
  barnaby: {
    talk: .7, honest: .9, note: 'Hardly ever lies. It isn’t good for business.',
    safe: ['The {c}’s fine. Poured it myself.', 'You’ll like the {c}.', 'Nothing wrong with the {c}, friend.'],
    bad: ['I’d skip the {c}, friend.', 'Not the {c}. Trust me.', 'Between us? Leave the {c}.'],
  },
  aldous: {
    talk: .6, honest: 1, note: 'Has never told a lie. Not one.',
    safe: ['The {c} will do you no harm.', 'You may drink the {c} in peace.'],
    bad: ['I must confess: beware the {c}.', 'Please. Not the {c}.'],
  },
  hazel: {
    talk: .55, honest: .55, note: 'Tells the truth about half the time, always sweetly.',
    safe: ['The {c}? Good for the joints, dearie.', 'Have the {c}, love. You look tired.'],
    bad: ['Ooh, not the {c}, dearie.', 'I spilled something in the {c}…'],
  },
  magnus: {
    talk: .6, honest: .72, note: 'Too excited to lie well, but he tries.',
    safe: ['The {c} is FINE! Drink it!', 'The {c}! It’s GOOD! Probably!'],
    bad: ['Touch the {c} and you’ll SIZZLE!', 'NOT the {c}! …or DO!'],
  },
  nightshade: {
    talk: .72, honest: .3, note: 'Lies the way other people breathe.',
    safe: ['The {c} is exquisite, darling.', 'I made the {c} just for you.'],
    bad: ['I wouldn’t touch the {c}, darling.', 'The {c} would ruin your evening.'],
  },
  keeper: {
    talk: .55, honest: .5, note: 'A coin toss, and he knows you know.',
    safe: ['The {c} holds no harm.', 'The {c} is as it should be.'],
    bad: ['Death waits in the {c}.', 'Leave the {c} to me.'],
  },
};
// How they take what you tell them: they believe you, they aren't sure, or they've been burned before
export const HEARD = {
  barnaby: ['Good enough for me!', 'Is that so?', 'Heard that one before.'],
  aldous: ['Thank you, friend.', 'I shall consider it.', 'Your last word was… less true.'],
  hazel: ['Such a dear.', 'Is it now?', 'You fibbed last time, dearie.'],
  magnus: ['OKAY!', 'HMMM.', 'LIAR! …maybe!'],
  nightshade: ['How honest of you.', 'Mm. Perhaps.', 'You lie almost as well as I do.'],
  keeper: ['The Chalice believes you.', 'We shall see.', 'Your word is worth little here.'],
};
// What they say once they find out whether you were telling the truth: [caught bluffing, honest after all]
export const CAUGHT = {
  barnaby: ['You said that one was fine!', 'An honest pour. I respect that.'],
  aldous: ['Oh, friend. A lie?', 'The truth. Thank you.'],
  hazel: ['Naughty. I’ll remember that.', 'Well, aren’t you a dear.'],
  magnus: ['YOU LIED! I LOVE IT!', 'IT WAS TRUE?! WEIRD!'],
  nightshade: ['A lie? From you? Delicious.', 'Honesty. How quaint.'],
  keeper: ['The Chalice keeps a list of liars.', 'The Chalice heard you speak true.'],
};
// The stage direction under a face that slips
export const CUES = { nervous: 'breaks into a sweat', worried: 'swallows hard', shock: 'goes very pale', glee: 'can’t stop grinning', smug: 'smirks', happy: 'relaxes', sad: 'looks disappointed', peek: 'opens one eye', think: 'gives nothing away' };
export const cupWord = (n) => ({ martini: 'Martini', mojito: 'Mojito', chalice: 'Chalice', sake: 'Sake', wooden: 'Tankard' }[n] || 'cup');

const hash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const LEVEL_IX = { easy: 0, normal: 1, hard: 2, expert: 3 };

// What their face does about one cup. key fixes the answer for this cup this turn, so asking twice never helps.
// Returns { shown: 'bad' | 'good' | null, mood }.
export function readFace(pid, own, level, key, bad, toThem) {
  const T = TELLS[pid]; if (!T) return { shown: null, mood: 'idle' };
  const shift = ((LEVEL_IX[own] ?? 1) - (LEVEL_IX[level] ?? 1)) * .12; // played above their own level, they guard their face
  const r = Math.max(.12, Math.min(.96, T.r + shift)), u = hash(key);
  const shown = u < r ? (bad ? 'bad' : 'good') : u < r + T.fake ? (bad ? 'good' : 'bad') : null;
  return { shown, mood: shown ? T.face[shown + (toThem ? 'Me' : 'You')] : 'think' };
}

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { return {}; } };
const data = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (_) {} };
const of = (pid) => data[pid] || (data[pid] = { seen: 0, right: 0, said: 0, true: 0 });
export const Notes = {
  get: (pid) => ({ seen: 0, right: 0, said: 0, true: 0, ...(data[pid] || {}) }),
  // you saw a reaction, and the card behind it came up. Returns true the moment their tell is worked out.
  face(pid, right) { const n = of(pid), was = n.seen >= 3; n.seen++; if (right) n.right++; save(); return !was && n.seen >= 3; },
  word(pid, truth) { const n = of(pid), was = n.said >= 3; n.said++; if (truth) n.true++; save(); return !was && n.said >= 3; },
  knowsFace: (pid) => (data[pid] ? data[pid].seen >= 3 : false),
  knowsWord: (pid) => (data[pid] ? data[pid].said >= 3 : false),
  solved: () => Object.keys(TELLS).filter(id => data[id] && data[id].seen >= 3).length,
  mine: () => ({ t: 0, f: 0, ...(data._me || {}) }),       // how honest you have been, as the computers remember it
  myWord(truth) { const m = data._me || (data._me = { t: 0, f: 0 }); truth ? m.t++ : m.f++; if (m.t + m.f > 30) { m.t = Math.round(m.t / 2); m.f = Math.round(m.f / 2); } save(); },
};
