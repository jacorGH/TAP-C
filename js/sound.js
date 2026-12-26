// Every sound in the game, made on the spot (no audio files): struck cups, cards, drinks, bells, plucked strings,
// a small wooden room around it all, and three tavern tunes that never quite play the same way twice.
import { Settings } from './system.js';

let ac = null, master = null, dry = null, wet = null, music = null, musicDry = null, squash = null;
const vol = () => (Settings.get('muted') ? 0 : Settings.get('sound'));
const SR = () => ac.sampleRate;
const rnd = (a = 1, b) => (b == null ? Math.random() * a : a + Math.random() * (b - a));

// ---------- the room ----------
function roomIR(sec = 1.15) { // a low tavern room: a few early knocks off the walls, then a soft dark tail
  const len = Math.floor(SR() * sec), buf = ac.createBuffer(2, len, SR());
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch); let lp = 0;
    for (const [t, g] of [[.011, .5], [.017, .4], [.023, .36], [.031, .3], [.043, .24], [.059, .17]]) d[Math.floor((t + ch * .0013) * SR())] += g * (ch ? .9 : 1);
    for (let i = 0; i < len; i++) { const t = i / SR(), k = Math.min(1, .12 + t * 1.1); lp += ((Math.random() * 2 - 1) - lp) * (1 - k * .82); d[i] += lp * Math.exp(-t * 5.6) * .34 * Math.min(1, t * 60); }
  }
  return buf;
}
// Build the signal path: effects and music, each with their own volume, through one gentle limiter
export function buildAudio(ctx) {
  ac = ctx; bufs.clear(); noiseBuf = null;
  squash = ac.createDynamicsCompressor(); Object.assign({}, squash);
  squash.threshold.value = -14; squash.knee.value = 10; squash.ratio.value = 5; squash.attack.value = .003; squash.release.value = .16;
  squash.connect(ac.destination);
  master = ac.createGain(); master.gain.value = vol(); master.connect(squash);
  dry = ac.createGain(); dry.connect(master);
  const verb = ac.createConvolver(); verb.normalize = false; verb.buffer = roomIR();
  wet = ac.createGain(); wet.gain.value = 1; wet.connect(verb); const wl = ac.createGain(); wl.gain.value = .5; verb.connect(wl); wl.connect(master);
  music = ac.createGain(); music.gain.value = 0; music.connect(squash);
  musicDry = ac.createGain(); musicDry.connect(music);
  const mv = ac.createConvolver(); mv.normalize = false; mv.buffer = roomIR(1.6); const ml = ac.createGain(); ml.gain.value = .42; musicDry.connect(mv); mv.connect(ml); ml.connect(music);
}
export function unlockAudio() {
  if (!ac) { try { buildAudio(new (window.AudioContext || window.webkitAudioContext)()); } catch (_) { ac = null; return; } }
  if (ac.state === 'suspended' || ac.state === 'interrupted') ac.resume();
  Music.start(); warm();
}
// Make the sounds ahead of time, a little at a time, so the first clink never makes the game stutter
let warmed = false;
function warm() {
  if (warmed) return; warmed = true;
  const jobs = [noise, thump, tap, () => paper('a', .13, .7), () => paper('b', .07, .8), ...Object.values(CUP), ...[50, 51, 57, 62, 66, 67, 69, 71, 73, 74, 76, 78, 79, 81, 85].map(n => () => string(n))];
  const next = () => { const j = jobs.shift(); if (!j) return; if (ac && ac.state === 'running') { try { j(); } catch (_) {} } else jobs.unshift(j); setTimeout(next, ac && ac.state === 'running' ? 45 : 400); };
  setTimeout(next, 250);
}
export function setVolume(v) { Settings.set('sound', v); Settings.set('muted', false); if (master) master.gain.value = vol(); Music.level(); }
export function setMuted(m) { Settings.set('muted', m); if (master) master.gain.value = vol(); Music.level(); }
export function setMusic(v) { Settings.set('music', v); if (v) Music.start(); Music.level(); }
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.visibilityState === 'hidden') ac.suspend(); else ac.resume(); });

// ---------- building blocks ----------
const bufs = new Map(); let noiseBuf = null;
function make(key, sec, fn) { // render a sound once, keep it
  if (bufs.has(key)) return bufs.get(key);
  const b = ac.createBuffer(1, Math.max(1, Math.floor(SR() * sec)), SR()); fn(b.getChannelData(0), SR()); bufs.set(key, b); return b;
}
function play(buf, { at = 0, gain = 1, rate = 1, room = .25, lp = 0, out = null } = {}) {
  const t = ac.currentTime + at, s = ac.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
  const g = ac.createGain(); g.gain.value = gain; let n = s;
  if (lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; n.connect(f); n = f; }
  n.connect(g); g.connect(out || dry);
  if (room && !out) { const r = ac.createGain(); r.gain.value = room; g.connect(r); r.connect(wet); }
  s.start(t); return s;
}
// Something struck: a handful of ringing modes [Hz, loudness, seconds] and the tick of contact
function struck(key, modes, { sec = 1.4, tick = .3, tickHz = 4000, tickMs = 4 } = {}) {
  return make(key, sec, (d, sr) => {
    for (const [f, a, dec] of modes) { const w = 2 * Math.PI * f / sr, ph = Math.random() * .4, k = Math.exp(-6.9 / (dec * sr)); let e = a; for (let i = 0; i < d.length && e > 1e-4; i++) { d[i] += Math.sin(w * i + ph) * e; e *= k; } }
    let lp = 0, hp = 0; const c = Math.min(1, tickHz / sr * 6), n = Math.floor(tickMs / 1000 * sr * 5);
    for (let i = 0; i < n && i < d.length; i++) { const x = Math.random() * 2 - 1; lp += (x - lp) * c; hp += (lp - hp) * .06; d[i] += (lp - hp) * tick * Math.exp(-i / (tickMs / 1000 * sr)); }
    const ramp = Math.floor(sr * .0006); for (let i = 0; i < ramp; i++) d[i] *= i / ramp;
  });
}
const noise = () => noiseBuf || (noiseBuf = make('white', 2, (d) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }));
function hiss(dur, { f = 2000, q = 1, type = 'bandpass', gain = .4, attack = .005, at = 0, to = 0, room = .2 } = {}) {
  const t = ac.currentTime + at, s = ac.createBufferSource(); s.buffer = noise(); s.loop = true;
  const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur); fl.Q.value = q;
  const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
  s.connect(fl); fl.connect(g); g.connect(dry); if (room) { const r = ac.createGain(); r.gain.value = room; g.connect(r); r.connect(wet); }
  s.start(t, Math.random() * 1.5); s.stop(t + dur + .03);
}
function tone(freq, dur, { type = 'sine', gain = .25, at = 0, to = 0, attack = .008, room = .2, out = null } = {}) {
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
  o.connect(g); g.connect(out || dry); if (room && !out) { const r = ac.createGain(); r.gain.value = room; g.connect(r); r.connect(wet); }
  o.start(t); o.stop(t + dur + .03);
}

// ---------- the things on the table ----------
const CUP = {
  martini: () => struck('martini', [[2130, .34, .95], [2142, .2, .9], [4710, .16, .5], [7350, .09, .28], [10100, .05, .16]], { sec: 1.3, tick: .3, tickHz: 9000, tickMs: 1.5 }),
  mojito: () => struck('mojito', [[1320, .32, .3], [2890, .2, .2], [4630, .1, .13], [6900, .05, .1]], { sec: .6, tick: .42, tickHz: 6000, tickMs: 2.5 }),
  chalice: () => struck('chalice', [[588, .2, 1.7], [593, .15, 1.6], [1395, .17, 1.3], [2470, .12, .95], [3820, .08, .6], [5450, .04, .4]], { sec: 2.2, tick: .26, tickHz: 5000, tickMs: 2.5 }),
  sake: () => struck('sake', [[1640, .32, .12], [2950, .22, .08], [4900, .12, .05]], { sec: .35, tick: .45, tickHz: 5000, tickMs: 2.5 }),
  wooden: () => struck('wooden', [[205, .55, .11], [418, .4, .08], [790, .22, .05], [1290, .1, .035]], { sec: .35, tick: .5, tickHz: 1400, tickMs: 5 }),
};
const ice = (at = 0, g = .16) => { for (let i = 0; i < 4; i++) play(struck('ice', [[3350, .3, .05], [5200, .2, .035], [7700, .1, .02]], { sec: .16, tick: .3, tickHz: 9000, tickMs: 1 }), { at: at + i * rnd(.028, .06), gain: g * rnd(.5, 1), rate: rnd(.86, 1.2), room: .15 }); };
const thump = () => make('thump', .4, (d, sr) => { let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; ph += 2 * Math.PI * (52 + 120 * Math.exp(-t * 42)) / sr; d[i] = Math.sin(ph) * Math.exp(-t * 16) * Math.min(1, t * 900); } });
const tap = () => make('tap', .16, (d, sr) => { let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, x = Math.random() * 2 - 1; lp += (x - lp) * .32; d[i] = lp * Math.exp(-t * 95) * 1.2 + Math.sin(2 * Math.PI * 176 * t) * Math.exp(-t * 62) * .5; } });
// card stock: a dry papery sweep with a little flutter in it
const paper = (k, sec, bright) => make('paper' + k, sec, (d, sr) => { let a = 0, b = 0, fl = 1; for (let i = 0; i < d.length; i++) { const t = i / d.length, x = Math.random() * 2 - 1; if (i % Math.floor(sr * .0035) === 0) fl = .55 + Math.random() * .45; a += (x - a) * bright; b += (a - b) * .09; d[i] = (a - b) * fl * Math.sin(Math.PI * Math.pow(t, .55)) * .95; } });
const plop = (f0, f1, dur, gain, at = 0, room = .35) => tone(f0, dur, { to: f1, gain, at, attack: .004, room });

// Plucked string (a lute): a noise burst circling a delay line, plucked off-centre, through a small wooden body
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
function string(n) {
  return make('s' + n, 2.8, (d, sr) => {
    // the loop is exactly one period long: whole samples, a soft filter (half a sample), and an all-pass for the rest
    const P = sr / midi(n), S = n < 60 ? .46 : .38, N = Math.floor(P - S - .2), D = P - S - N, C = (1 - D) / (1 + D), ring = new Float32Array(N); let lp = 0;
    for (let i = 0; i < N; i++) { lp += ((Math.random() * 2 - 1) - lp) * .66; ring[i] = lp; }
    const pick = Math.max(1, Math.floor(N * .21)), ex = ring.slice(); for (let i = 0; i < N; i++) ring[i] = ex[i] - .75 * ex[(i + N - pick) % N];
    const loss = Math.pow(.001, 1 / (midi(n) * (n < 52 ? 3.6 : 2.7))); let idx = 0, px = 0, ax = 0, ay = 0, b1 = 0, b2 = 0, m = 0;
    for (let i = 0; i < d.length; i++) {
      const x = ring[idx], f = (1 - S) * x + S * px; px = x; const y = C * f + ax - C * ay; ax = f; ay = y; ring[idx] = y * loss; idx = (idx + 1) % N;
      b1 += (x - b1) * .5; b2 += (x - b2) * .025; d[i] = b1 * .9 + b2 * .9; m = Math.max(m, Math.abs(d[i]));
    }
    const f = Math.floor(sr * .35), g = .8 / (m || 1); for (let i = 0; i < d.length; i++) d[i] *= g * Math.min(1, (d.length - i) / f);
  });
}
export const _string = string; // for the tuning test
const pluck = (n, o = {}) => play(string(n), { gain: .3, room: .3, lp: 3800, ...o });
const bell = (n, { at = 0, gain = .2, room = .5 } = {}) => { const f = midi(n); play(struck('bell' + n, [[f, .5, 1.3], [f * 2.01, .22, .9], [f * 2.99, .13, .55], [f * 4.2, .07, .32]], { sec: 1.6, tick: .08, tickHz: 7000, tickMs: 1.5 }), { at, gain, room }); };
const on = () => ac && vol() > 0;

export const sfx = {
  // cards
  card() { play(paper('a', .13, .7), { gain: .5, rate: rnd(.92, 1.12), room: .12 }); },
  pick() { play(paper('b', .07, .8), { gain: .36, rate: rnd(1.05, 1.25), room: .1 }); },
  place(t) { play(paper('b', .07, .8), { gain: .3, rate: .9 }); play(tap(), { at: .025, gain: .72, rate: rnd(.92, 1.06), room: .3 }); if (t === 'acid') hiss(.3, { f: 5200, type: 'highpass', gain: .05, at: .05 }); else if (t === 'poison') plop(300, 520, .09, .09, .07); },
  flip() { play(paper('a', .13, .7), { gain: .46, rate: rnd(1.1, 1.3), room: .15 }); play(tap(), { at: .085, gain: .4, rate: 1.25, room: .2 }); },
  deal() { play(paper('b', .07, .8), { gain: .42, rate: rnd(.95, 1.15), room: .15 }); play(tap(), { at: .03, gain: .2, rate: 1.4 }); },
  riffle() { for (let i = 0; i < 18; i++) play(tap(), { at: i * .022 + i * i * .0006, gain: .13 + .1 * Math.sin(i / 18 * Math.PI), rate: 1.9 + i * .03, room: .15 }); play(paper('a', .13, .7), { at: .5, gain: .5, rate: .7 }); },
  // what's on the card as it turns over: a hint of it, before it hits
  card3(t) {
    if (t === 'acid') hiss(.42, { f: 4200, type: 'highpass', gain: .1, attack: .03, at: .06 });
    else if (t === 'poison') { plop(230, 420, .1, .16, .07); plop(280, 560, .09, .12, .16); }
    else if (t === 'heal') pluck(74, { at: .06, gain: .26 });
    else if (t === 'antidote') pluck(78, { at: .06, gain: .26 });
    else if (t === 'purify') bell(88, { at: .06, gain: .1 });
    else play(CUP.wooden(), { at: .06, gain: .2, rate: 1.5 });
  },
  cancel() { play(paper('a', .13, .7), { gain: .7, rate: .6 }); tone(210, .2, { type: 'triangle', gain: .14, to: 120 }); },
  // cups and drinks
  clink(name = 'martini', g = 1) { play((CUP[name] || CUP.martini)(), { gain: .5 * g, rate: rnd(.985, 1.015), room: .5 }); if (name === 'mojito') ice(.03, .2 * g); },
  lift(name = 'wooden') { play((CUP[name] || CUP.wooden)(), { gain: .13, rate: rnd(1, 1.04), room: .3 }); if (name === 'mojito') ice(.02, .1); play(paper('b', .07, .8), { gain: .16, rate: .7 }); },
  slide(name) { hiss(.22, { f: 700, q: .6, gain: .12, attack: .06, to: 480 }); play(tap(), { at: .17, gain: .42, rate: .8, room: .3 }); if (name) play((CUP[name] || CUP.wooden)(), { at: .175, gain: .13, room: .35 }); if (name === 'mojito') ice(.19, .1); },
  gulp() { for (const [k, at] of [[1, 0], [.88, .17]]) { plop(300 * k, 130 * k, .11, .34, at, .2); plop(620 * k, 250 * k, .07, .1, at, .1); hiss(.06, { f: 900, q: 1, gain: .06, at: at + .02 }); } },
  pour() { hiss(.85, { f: 900, q: 1.2, gain: .11, attack: .08, to: 2100 }); for (let i = 0; i < 15; i++) plop(rnd(380, 900) * (1 + i * .03), rnd(900, 1500), rnd(.03, .06), .07, .05 + i * .047 + rnd(.02), .25); },
  splash() { hiss(.38, { f: 1500, q: .5, gain: .3, attack: .004, to: 600, room: .4 }); for (let i = 0; i < 7; i++) plop(rnd(500, 1200), rnd(1200, 2200), .045, .08, .06 + i * .045 + rnd(.03), .4); },
  drip() { plop(620, 1500, .07, .2, 0, .9); plop(900, 1900, .05, .07, .1, .9); },
  // what they do to you
  acid() { play(thump(), { gain: .75 }); hiss(.85, { f: 5200, type: 'highpass', gain: .17, attack: .01, room: .3 }); for (let i = 0; i < 16; i++) hiss(.03, { f: rnd(2500, 7000), q: 3, gain: rnd(.05, .2), at: rnd(.02, .75), room: .15 }); tone(92, .35, { type: 'sawtooth', gain: .07, to: 48 }); },
  poison() { for (let i = 0; i < 8; i++) plop(rnd(130, 300), rnd(300, 640), rnd(.06, .12), rnd(.1, .2), i * .075 + rnd(.03), .5); tone(233, .9, { type: 'triangle', gain: .055, attack: .12, room: .6 }); tone(220, .9, { type: 'triangle', gain: .055, attack: .12, room: .6 }); tone(311, .8, { type: 'sine', gain: .035, attack: .2, at: .08, room: .6 }); },
  heal() { [67, 71, 74, 79].forEach((n, i) => pluck(n, { at: i * .07, gain: .29, room: .45 })); bell(91, { at: .3, gain: .07 }); },
  cure() { [69, 73, 76, 81, 85].forEach((n, i) => pluck(n, { at: i * .055, gain: .32, room: .5 })); bell(93, { at: .3, gain: .1 }); },
  purify() { [76, 83, 88].forEach((n, i) => bell(n, { at: i * .05, gain: .16, room: .9 })); hiss(.9, { f: 7000, type: 'highpass', gain: .035, attack: .25, room: .5 }); },
  nothing() { play(CUP.wooden(), { gain: .34 }); play(CUP.wooden(), { at: .13, gain: .22, rate: .84 }); },
  tick() { play(thump(), { gain: .8 }); pluck(50, { gain: .4 }); pluck(51, { gain: .3, at: .02 }); plop(180, 90, .2, .16, .05); },
  heart() { play(thump(), { gain: .75, rate: .82, room: .1 }); play(thump(), { at: .2, gain: .5, rate: .74, room: .1 }); },
  // moments
  turn() { bell(74, { gain: .17 }); bell(81, { at: .11, gain: .15 }); },
  reveal() { pluck(50, { gain: .28 }); pluck(57, { at: .04, gain: .2 }); },
  whoosh() { hiss(.45, { f: 420, q: 1.1, gain: .17, attack: .2, to: 2300, room: .3 }); },
  drumroll(dur = 1.3) { const n = Math.floor(dur / .058); for (let i = 0; i < n; i++) play(tap(), { at: i * .058 + rnd(.006), gain: .1 + .42 * Math.pow(i / n, 1.6), rate: .52 + (i % 2) * .04, room: .3 }); play(thump(), { at: dur, gain: .85, rate: .85, room: .4 }); },
  stamp() { play(thump(), { gain: .95, rate: 1.05, room: .3 }); play(tap(), { gain: .9, rate: .62, room: .4 }); },
  tell() { bell(88, { gain: .1, room: .8 }); bell(95, { at: .07, gain: .085, room: .8 }); },
  pop() { plop(520, 980, .075, .3, 0, .25); },
  emote() { plop(460, 900, .07, .15); plop(700, 1300, .08, .12, .08); },
  win() {
    [[50, 57, 62, 66], [55, 59, 62, 67], [57, 61, 64, 69], [50, 57, 62, 69, 74]].forEach((ch, k) => { const t = [0, .3, .6, .95][k]; ch.forEach((n, i) => pluck(n, { at: t + i * .018, gain: .34, room: .45 })); play(tap(), { at: t, gain: .5, rate: .6, room: .3 }); });
    [78, 81, 86].forEach((n, i) => bell(n, { at: 1 + i * .09, gain: .16 }));
  },
  lose() { [[62, 65], [60, 64], [58, 62], [57, 61]].forEach((ch, k) => ch.forEach((n, i) => pluck(n - 5, { at: k * .3 + i * .03, gain: .3, lp: 2400, room: .45 }))); play(thump(), { at: 1.22, gain: .7, rate: .7, room: .4 }); pluck(38, { at: 1.22, gain: .4, lp: 1200, room: .4 }); },
  trophy() { [74, 78, 81, 86].forEach((n, i) => bell(n, { at: i * .08, gain: .18, room: .7 })); hiss(.7, { f: 8000, type: 'highpass', gain: .025, at: .25, attack: .2 }); },
  tick5() { play(CUP.wooden(), { gain: .6, rate: 1.9 }); },
  error() { play(CUP.wooden(), { gain: .34, rate: .75 }); play(CUP.wooden(), { at: .1, gain: .34, rate: .68 }); },
  click() { play(CUP.wooden(), { gain: .42, rate: rnd(1.5, 1.6), room: .1 }); },
};
// nothing plays (or breaks) before the first touch, or while muted
for (const k in sfx) { const f = sfx[k]; sfx[k] = (...a) => { if (!on() || (ac.state === 'suspended' && !ac.startRendering)) return; try { f(...a); } catch (e) { console.warn('sound', k, e); } }; }

// ---------- the band in the corner ----------
// Melodies are [note, eighths]; 0 is a rest. Chords are one per bar: [bass, inner notes...].
const TUNES = [
  { name: 'The Sweetest Poison', beat: .262, bar: 6, // in D, a lilting 6/8
    A: [[74, 2], [77, 1], [81, 2], [79, 1], [76, 2], [79, 1], [76, 1], [74, 1], [72, 1], [74, 2], [77, 1], [81, 2], [83, 1], [84, 2], [83, 1], [81, 3], [86, 2], [84, 1], [81, 2], [77, 1], [79, 2], [76, 1], [72, 1], [74, 1], [76, 1], [77, 2], [81, 1], [79, 2], [76, 1], [74, 5], [0, 1]],
    AC: [[38, 57, 62, 65], [36, 55, 60, 64], [38, 57, 62, 65], [45, 57, 60, 64], [38, 57, 62, 65], [36, 55, 60, 64], [41, 57, 60, 65], [38, 57, 62, 65]],
    B: [[81, 2], [84, 1], [81, 2], [77, 1], [79, 2], [76, 1], [79, 3], [83, 2], [86, 1], [83, 2], [79, 1], [81, 2], [77, 1], [81, 3], [84, 2], [81, 1], [77, 2], [81, 1], [79, 1], [81, 1], [79, 1], [76, 2], [72, 1], [73, 2], [76, 1], [81, 1], [79, 1], [76, 1], [74, 5], [0, 1]],
    BC: [[41, 57, 60, 65], [36, 55, 60, 64], [43, 55, 59, 62], [38, 57, 62, 65], [41, 57, 60, 65], [36, 55, 60, 64], [45, 57, 61, 64], [38, 57, 62, 65]] },
  { name: 'Last Orders', beat: .36, bar: 6, // in A, slow and a little sad
    A: [[69, 2], [72, 2], [76, 2], [77, 3], [76, 1], [74, 2], [72, 2], [71, 1], [72, 1], [74, 2], [76, 6], [69, 2], [72, 2], [76, 2], [79, 3], [77, 1], [76, 2], [74, 2], [72, 2], [71, 2], [69, 5], [0, 1]],
    AC: [[45, 57, 60, 64], [41, 57, 60, 65], [43, 55, 59, 62], [36, 55, 60, 64], [45, 57, 60, 64], [36, 55, 60, 64], [40, 56, 59, 64], [45, 57, 60, 64]],
    B: [[76, 2], [79, 2], [81, 2], [79, 4], [76, 2], [77, 2], [76, 1], [74, 1], [72, 2], [74, 5], [0, 1], [72, 2], [76, 2], [79, 2], [77, 3], [76, 1], [74, 2], [71, 2], [74, 2], [68, 2], [69, 5], [0, 1]],
    BC: [[36, 55, 60, 64], [43, 55, 59, 62], [41, 57, 60, 65], [43, 55, 59, 62], [36, 55, 60, 64], [41, 57, 60, 65], [40, 56, 59, 64], [45, 57, 60, 64]] },
  { name: 'Barnaby Waters the Ale', beat: .205, bar: 6, // in G, a quick jig
    A: [[79, 1], [78, 1], [79, 1], [83, 1], [81, 1], [79, 1], [81, 1], [79, 1], [78, 1], [74, 3], [79, 1], [78, 1], [79, 1], [83, 1], [84, 1], [86, 1], [84, 1], [83, 1], [81, 1], [79, 3], [76, 1], [79, 1], [76, 1], [74, 1], [79, 1], [74, 1], [72, 1], [76, 1], [79, 1], [78, 1], [74, 1], [78, 1], [79, 1], [83, 1], [79, 1], [81, 1], [78, 1], [74, 1], [79, 5], [0, 1]],
    AC: [[43, 55, 59, 62], [38, 54, 57, 62], [43, 55, 59, 62], [36, 55, 60, 64], [36, 55, 60, 64], [38, 54, 57, 62], [38, 54, 57, 62], [43, 55, 59, 62]],
    B: [[86, 2], [83, 1], [86, 1], [88, 1], [86, 1], [84, 2], [81, 1], [84, 3], [83, 2], [79, 1], [83, 1], [84, 1], [83, 1], [81, 2], [78, 1], [81, 3], [86, 2], [83, 1], [84, 1], [83, 1], [81, 1], [83, 1], [81, 1], [79, 1], [76, 2], [79, 1], [78, 1], [74, 1], [78, 1], [81, 1], [78, 1], [74, 1], [79, 5], [0, 1]],
    BC: [[43, 55, 59, 62], [45, 57, 60, 64], [43, 55, 59, 62], [38, 54, 57, 62], [43, 55, 59, 62], [36, 55, 60, 64], [38, 54, 57, 62], [43, 55, 59, 62]] },
];
// how the band shares each pass of a tune: who has the melody (null = just the chords)
const PASSES = [{ A: null, B: null }, { A: 'lute', B: 'lute' }, { A: 'flute', B: 'lute' }, { A: 'lute', B: 'flute', drum: 1 }, { A: 'both', B: 'both', drum: 1 }];

function flute(n, at, dur, g) { // a soft wooden whistle
  const f = midi(n), t = at, out = ac.createGain(), v = ac.createOscillator(), vg = ac.createGain();
  out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(g, t + .07); out.gain.setValueAtTime(g, t + Math.max(.08, dur - .09)); out.gain.linearRampToValueAtTime(0, t + dur + .05); out.connect(musicDry);
  v.frequency.value = 5.1; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * .006, t + Math.min(.4, dur * .8)); v.connect(vg); v.start(t); v.stop(t + dur + .1);
  for (const [k, a] of [[1, 1], [2, .2], [3, .07]]) { const o = ac.createOscillator(), og = ac.createGain(); o.frequency.setValueAtTime(f * k * .99, t); o.frequency.linearRampToValueAtTime(f * k, t + .05); vg.connect(o.frequency); og.gain.value = a; o.connect(og); og.connect(out); o.start(t); o.stop(t + dur + .1); }
  const s = ac.createBufferSource(), bf = ac.createBiquadFilter(), bg = ac.createGain(); s.buffer = noise(); s.loop = true; bf.type = 'bandpass'; bf.frequency.value = f * 2; bf.Q.value = 2; bg.gain.value = .09; s.connect(bf); bf.connect(bg); bg.connect(out); s.start(t, Math.random()); s.stop(t + dur + .1);
}
const mpluck = (n, at, g, lp = 2600) => { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), gg = ac.createGain(); s.buffer = string(n); f.type = 'lowpass'; f.frequency.value = lp + rnd(-300, 500); gg.gain.value = g * rnd(.88, 1.08); s.connect(f); f.connect(gg); gg.connect(musicDry); s.start(Math.max(ac.currentTime, at + rnd(-.006, .01))); };
const mdrum = (at, g, r) => { const s = ac.createBufferSource(), gg = ac.createGain(); s.buffer = r > 1 ? tap() : thump(); s.playbackRate.value = r > 1 ? .7 : .9; gg.gain.value = g; s.connect(gg); gg.connect(musicDry); s.start(Math.max(ac.currentTime, at)); };

export const Music = {
  on: false, timer: null, next: 0, bar: 0, tune: 0, pass: 0, rest: 0, ev: [],
  level() { if (music) music.gain.setTargetAtTime(Settings.get('muted') ? 0 : Settings.get('music') * .8, ac.currentTime, .4); },
  start() {
    if (!ac) return;
    if (this.on || !Settings.get('music')) { this.level(); return; }
    this.on = true; this.room(); this.tune = Math.floor(Math.random() * TUNES.length); this.pass = 0; this.bar = 0; this.next = ac.currentTime + .6;
    this.level(); this.timer = setInterval(() => this.tick(), 150);
  },
  room() { // the fire, and the murmur of other tables
    const mur = make('murmur', 5, (d, sr) => { let a = 0, b = 0, e = 0, te = 0; for (let i = 0; i < d.length; i++) { if (i % Math.floor(sr * .11) === 0) te = Math.random() < .55 ? Math.random() : .15; e += (te - e) * .0009; a += (Math.random() * 2 - 1 - a) * .045; b += (a - b) * .006; d[i] = (a - b) * (.35 + e) * 1.9; } const f = Math.floor(sr * .3); for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * k + d[d.length - f + i] * (1 - k); } });
    const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter(); s.buffer = mur; s.loop = true; s.loopEnd = 4.7; f.type = 'lowpass'; f.frequency.value = 650; g.gain.value = .11; s.connect(f); f.connect(g); g.connect(music); s.start();
  },
  tick() {
    if (!ac || (ac.state && ac.state !== 'running')) return;
    if (this.next < ac.currentTime - .5) this.next = ac.currentTime + .1; // the phone was asleep
    while (this.next < ac.currentTime + .7) {
      if (Math.random() < .55) this.crackle(this.next + rnd(1));
      if (this.rest > 0) { this.rest--; this.next += .5; continue; }
      this.playBar();
    }
  },
  playBar() {
    const T = TUNES[this.tune], pass = PASSES[this.pass], half = this.bar < 8 ? 'A' : 'B', b = this.bar % 8, t0 = this.next, ch = T[half + 'C'][b], E = T.beat, swing = (k) => t0 + k * E + (k % 3 === 1 ? E * .06 : 0);
    // the accompaniment: bass on the beat, chord tones rolling around it
    mpluck(ch[0] < 40 ? ch[0] + 12 : ch[0], swing(0), .3, 1500);
    const lead = pass[half], roll = [[1, 1], [2, 2], [3, 0], [4, 3], [5, 2]];
    for (const [k, c] of roll) { if (Math.random() < (lead ? .62 : .86)) mpluck(c ? ch[c] : ch[1] - 0, swing(k), lead ? .13 : .19, 2200); }
    if (pass.drum) { mdrum(swing(0), .2, 1); mdrum(swing(3), .1, 2); if (Math.random() < .5) mdrum(swing(5), .06, 2); }
    if (lead) { // this bar's slice of the melody
      let at = 0; const from = b * 6, to = from + 6;
      for (const [n, len] of T[half]) {
        if (at >= from && at < to && n) {
          const s = swing(at - from);
          if (lead !== 'flute') { mpluck(n, s, .27, 3400); if (len >= 3 && Math.random() < .3) mpluck(n + (Math.random() < .5 ? 3 : 2), s - .05, .07, 3000); }
          if (lead !== 'lute') flute(n, s, len * E * .94, lead === 'both' ? .035 : .055);
        }
        at += len;
      }
    }
    this.next += 6 * E; this.bar++;
    if (this.bar >= 16) { this.bar = 0; this.pass++; if (this.pass >= PASSES.length) { this.pass = 0; this.rest = 10 + Math.floor(rnd(10)); this.tune = (this.tune + 1 + Math.floor(rnd(TUNES.length - 1))) % TUNES.length; } }
  },
  crackle(t) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = make('crack', .03, (d) => { for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 5); }); s.playbackRate.value = rnd(.5, 1.6); f.type = 'highpass'; f.frequency.value = rnd(900, 3200); g.gain.value = rnd(.03, .13); s.connect(f); f.connect(g); g.connect(music); s.start(Math.max(t, ac.currentTime)); },
};

// A low string note that creeps in when things get serious (0 to 1)
export const Tension = {
  v: 0, node: null,
  set(x) {
    if (x === this.v || !ac) { this.v = x; return; }
    this.v = x;
    if (!this.node) {
      if (!x) return;
      const g = ac.createGain(), f = ac.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 260; f.Q.value = 2; f.connect(g); g.connect(musicDry);
      for (const [fr, a] of [[73.4, .5], [73.9, .5], [110.2, .3], [146.6, .16]]) { const o = ac.createOscillator(), og = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = fr; og.gain.value = a; o.connect(og); og.connect(f); o.start(); }
      const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 5.4; lg.gain.value = .25; const trem = ac.createGain(); trem.gain.value = 1; l.connect(lg); lg.connect(trem.gain); g.disconnect(); g.connect(trem); trem.connect(musicDry); l.start();
      this.node = { g, f };
    }
    this.node.g.gain.setTargetAtTime(x * .085, ac.currentTime, x > 0 ? .9 : .5); this.node.f.frequency.setTargetAtTime(220 + x * 420, ac.currentTime, .8);
  },
};
