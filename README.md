# TAP-C: They Always Poison the Chalice

A tavern card game of poison, bluffing and nerve, as a phone-first web app for GitHub Pages. 1 to 6 players.

## The game
- Play six computer characters, or friends over peer-to-peer with a 4-letter code (text the invite link, or let them scan the QR code). More friends can join with the same code to watch.
- 2 players (classic) or 3 to 6 (Tavern Round), plus 2v2 Teams. Empty seats are filled by computer players.
- **Table talk:** before you press Done, tell the table one cup is safe or trouble. It doesn't have to be true. When that cup turns over it's stamped TRUE or BLUFF. Computers remember how honest you've been and act on it.
- **Tells:** computers know what they slipped into each cup, and their face can show it when you move one. One slip a turn. What you work out goes in your notebook (tap their face).
- Choosing: slide a cup up or down (or drag it onto a player at a big table), tip it sideways to dump it. Friends see your hand on the cup while you make up your mind.
- The reveal plays centre stage: everyone toasts, the planted cards turn over one by one, and the effect flies to whoever drank it. Tap to hurry. The cup that decides the game always goes last.
- Results come as The Tab, a tavern bill for the game. The loser pays.
- Tavern Ladder: six taverns, each with a twist on the rules, up to the Chalice Keeper (`js/ladder.js`).
- House rules: Sudden Death, Toxic, Big Decks, Memory, Poker Faces (no tells, no talk), Abilities.
- Computer challenge: "Their own" (each character has a default level, set in `PERSONAS` in `js/ai.js`) or one level for the whole table: Easy, Normal, Hard, Expert (`LEVELS` in the same file). On Hard and Expert a set card is final.
- Trophies unlock card backs, tables, cups and hats. Beat a regular one on one and you win their hat; friends see it on you online.
- Tutorial, best-of-3 matches, turn timer, Card Gallery with your own stats, emotes, saved quick texts and typed chat.
- Comfort settings: reduced motion, large text, buttons on the left, colorblind marks.
- Works offline once loaded. Add it to your Home Screen to play full screen, upright or sideways. Keeps the screen awake, no double-tap zoom, no text selection.

## Files
- `index.html`, `css/style.css`: the page
- `js/main.js`: the table, animations, menus, online play
- `js/engine.js`: the rules (deck counts and limits are in `RULES` at the top)
- `js/ai.js`: how the computer players think (characters are in `PERSONAS`)
- `js/tells.js`: how each character gives themself away, how honest they are, what they say, and your notebook
- `js/portraits.js`: every face, expression and hat, drawn in code
- `js/board.js`: the health board and the seats around the table
- `js/title.js`: the title screen and the Chalice tally
- `js/sound.js`: every sound and the three tavern tunes, made on the spot (no audio files)
- `js/fx.js`: particles, flashes and shake
- `js/trophies.js`, `js/ladder.js`: unlocks and the Tavern Ladder
- `js/net.js`: peer-to-peer play (PeerJS, bundled in `vendor/`)
- `js/system.js`: settings, buzzes, wake lock, zoom guards, offline
- `img/cards`, `img/cups`: the cards; `img/big`: the same paintings full size for close-ups; `img/drinks`: each cup on its own
- `fonts/caprasimo.woff2`: Caprasimo, SIL Open Font License (`fonts/OFL.txt`)
- `sw.js`: offline cache. Bump `VERSION` with each release (and `VERSION` in `js/main.js`).

Test two players on one device: open the page twice with `?net=local`.

© 2026 Jacob Cooper · JustForFunGames
