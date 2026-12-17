# TAP-C: They Always Poison the Chalice

A two-player card game of poison, bluffing and nerve, as a phone-first web app for GitHub Pages.

- Play the computer, or a friend over peer-to-peer with a 4-letter code (text the invite link).
- Works offline once loaded (no CDN files). Add it to your Home Screen to play full screen.
- Keeps the screen awake, no double-tap zoom, no text selection.

## Files
- `index.html`, `css/style.css`: the page
- `js/engine.js`: the rules (deck counts and limits are in `RULES` at the top)
- `js/ai.js`: the computer player
- `js/net.js`: peer-to-peer play (PeerJS, bundled in `vendor/`)
- `js/system.js`: settings, sound, wake lock, zoom guards, offline
- `js/main.js`: the table, animations, menus
- `sw.js`: offline cache. Bump `VERSION` with each release.

Test two players on one device: open the page twice with `?net=local`.

© 2026 Jacob Cooper · JustForFunGames
