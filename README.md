# mf-ember-coast

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/jolly-kestrel-76/mf-ember-coast/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/jolly-kestrel-76/mf-ember-coast/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Ember Coast Rescue** is an original sunset flight game. You fly a little
cream-and-ember rescue plane (EC-7) in chase view over a seeded archipelago —
eleven islands, a harbour village, a lighthouse sweeping the dusk, and one
lit strip on Ember Cay. The instruments are all live: compass tape, airspeed,
artificial horizon, altimeter, throttle, fuel and hull, plus a radar chart
with your next objective marked.

Three sorties make one run:

1. **Lantern Run** — thread six golden rings in order between the islands.
   Bank to turn; a hard turn bleeds speed toward the stall.
2. **Supply Drops** — three fishing crews wait in marked bays. Line up low
   and slow, drop a crate with **Space**, and lead the bay by about a
   hundred metres: the parachute keeps your forward speed.
3. **Storm Return** — a squall rolls in with gusts and rain. Bring her home
   and land on the Ember Cay strip, gentle and centred, before the fuel does.

The flight model is arcade but honest: throttle buys speed, pitch trades
speed for height, bank turns the nose (faster flight turns wider), and slow
flight stalls with a horn, a dropped nose and a sink you must fly out of.
Fuel burns faster at full throttle; hull damage comes from hard arrivals,
rough ground and island shoulders. Landing on the strip mid-run refuels and
patches you — roll out, pull back past flying speed, and climb away. The
ground crew also tops you up between sorties. Score comes from rings
(centre hits pay more), drop accuracy and your landing grade (S/A/B/C),
with hull and fuel kept in hand counting at the end.

## How to play

- **W / S** (or Shift / Ctrl) — throttle up / down
- **Arrow keys** — pitch and roll (bank to turn)
- **Mouse** — move to steer gently
- **Space** or **B** — drop a supply crate (Sortie 2)
- **P** or **Esc** — pause · **M** — mute · **R** — restart · **Enter** — confirm

Sound is fully synthesised with WebAudio (engine, slipstream, ring chimes,
stall horn) — no audio files. Everything is drawn with a hand-written 3D
projector on Canvas 2D: no libraries, no network requests, works offline.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Plain static files under `game/` — no build step. Screenshot states:
`?shot=cover`, `?shot=title`, `?shot=mission`, `?shot=landing` (add
`&seed=N` for a reproducible archipelago). Logic self-test: `node test.mjs`
— it covers the flight model, stall, fuel, rings, drops and landing grades,
then flies an autopilot through all three sorties end to end.

Entered on make.fun: https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200
