# FAULTLINE ICE — the ice remembers every hit

![make.fun](https://make.fun/badge/best-curling-game-20261228-2125.svg)
![rank](https://make.fun/badge/best-curling-game-20261228-2125/surebe/faultline-ice-curling/rank.svg)
![reward](https://make.fun/badge/best-curling-game-20261228-2125/surebe/faultline-ice-curling/reward.svg)

A complete curling game for [make.fun](https://make.fun/bounty/best-curling-game-20261228-2125),
played offline in desktop Chrome with keyboard + mouse. No libraries, no network.

**The mechanic:** hard takeouts fracture the sheet. The fault lines stay on the
ice — later stones drag and deflect crossing them, and sweeping melts a crack
shut. Every smash is a decision: remove their stone now, and poison the line
for every stone after it. Faults heal a little between ends, never all the way.

- 10 ends, 8 stones per team, hammer, real curl/spin, sweeping that changes
  distance and curl, stone-on-stone physics, AI skips that read the house and
  call draw / guard / takeout.
- Breadth counted from the data itself: 12 rinks × 16 ice conditions × 24 rival
  skips = 4,608 matchups, 18 stone sets × 12 brushes, 160 throws per match —
  all listed in the in-game Tour Ledger (key L).
- Controls: mouse aims, A/D spin, hold SPACE to charge and release to throw,
  hold mouse + wiggle to sweep, 1/2/3 shot calls, L ledger, R restart, M mute.

Run locally: `node serve.ts` then open http://localhost:8080.
Hand-in: `MAKEFUN_OUTPUT_DIR=out node main.ts` writes game/, screenshots/ and
dossier.json. MIT licensed.
