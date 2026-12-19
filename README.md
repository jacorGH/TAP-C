# TAP-C: They Always Poison the Chalice

A two-player card game of poison, bluffing and nerve, as a phone-first web app for GitHub Pages.

- Play five computer characters, or a friend over peer-to-peer with a 4-letter code (text the invite link). More friends can join with the same code to watch.
- 2 players (classic) or 3-6 players (Tavern Round), plus 2v2 Teams. Empty seats are filled by computer players.
- Abilities house rule: Alchemist, Brute, Taster, Poisoner, Monk, Trickster.
- Computer challenge: "Their own" (each character has a default level, set in `PERSONAS` in `js/ai.js`) or one set level for the whole table: Easy, Normal, Hard, Expert (Expert learns your habits over games; levels are in `LEVELS` in `js/ai.js`). On Hard and Expert a set card is final: no take-backs and no peeking.
- Tutorial, best-of-3 matches, house rules (Sudden Death, Toxic, Big Decks, Memory), online turn timer.
- Trophies unlock card backs and tables. Generated tavern music.
- Choosing: swipe a cup up or down to hand it out, tip it sideways to dump it.
- Custom icon set, drawn in-house (the `<symbol>` sprite at the top of `index.html`).
- A face-off before each game, candlelight and dust, level stars and "thinking" dots on computer players.
- Updates: code is fetched fresh when online (cached copy offline); a new version reloads itself at the main menu.
- Tavern Ladder: six taverns, each with a twist on the rules, up to the Chalice Keeper (`js/ladder.js`).
- Drawn portraits for every character and a living face on each health tracker (`js/portraits.js`), plus 7 drawn emotes.
- Big moments: a slow, spotlit reveal for the deciding cup, a "Last sip!" stamp at one heart, a heartbeat, and a replay of the killing blow.
- Card Gallery with your own stats for every card, the cups and the regulars.
- Chat: emotes, saved quick texts you can edit, and typed messages; QR code in the lobby to join.
- Comfort settings: reduced motion, large text, buttons on the left, colorblind marks.
- About screen and `privacy.html` (privacy policy for the app stores).
- Works offline once loaded (no CDN files). Add it to your Home Screen to play full screen.
- Keeps the screen awake, no double-tap zoom, no text selection.

## Files
- `index.html`, `css/style.css`: the page
- `js/engine.js`: the rules (deck counts and limits are in `RULES` at the top)
- `js/ai.js`: the computer players (characters are in `PERSONAS`)
- `js/trophies.js`: trophies and unlockable looks
- `js/fx.js`: particles, flashes and shake
- `js/net.js`: peer-to-peer play (PeerJS, bundled in `vendor/`)
- `js/system.js`: settings, sound, wake lock, zoom guards, offline
- `js/main.js`: the table, animations, menus
- `sw.js`: offline cache. Bump `VERSION` with each release.

Test two players on one device: open the page twice with `?net=local`.

© 2026 Jacob Cooper · JustForFunGames
