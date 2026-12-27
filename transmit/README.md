# Transmit (working name)
Windows, Mac and Linux app, two panes: the computer and a Digitone II's +Drive (RIFT, or the DN2 mod from sample link 8). Owner's request 2026-12-23. **No firmware in it.**
- `src/link.js` the sample link (one question at a time; lost answers; a silent instrument waited for and resumed), `src/core.js` taken unchanged from dn2mk2/index.html, `src/sim.js` a simulated Digitone written from csrc/sampler/lib.c,
  `src/app.js` the window, `src/main.js` the computer's files.
- `npm i`, `npm test` (the link against the simulation), `npm run demo`, `npm run win` (dist/Transmit-x.exe), `npm run mac` on a Mac (dist/Transmit-x-mac.dmg, universal, ad-hoc signed), `npm run linux` (an AppImage and a .deb), `xvfb-run python3 test/drive_app.py /tmp` (the real window, driven).
- Renaming: a folder = a new one, everything moved in, the old one dropped. A sample = copied off, put back under the new name, the old one deleted last. RENAME (RIFT link 14) is built in but off (`Drive.RENAME`) until it has run on a unit.
- Export needs link 12 (READ, ENTRY): RIFT only. Samples go over as mono (no stereo). Checked in the simulation only: not on Windows, not on a real Digitone (2026-12-23).
