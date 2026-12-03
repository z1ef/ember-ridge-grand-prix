[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/z1ef/ember-ridge-grand-prix/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/z1ef/ember-ridge-grand-prix/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

# Ember Ridge GP

A sunset top-down racing game that plays offline in a desktop browser from
its own static files — no build step, no network request.

**The game:** pick one of 3 tracks (Ember Ridge, Cinder Loop, Solar Flats)
and one of 3 cars (Solar Flare, Ember, Dusk Runner), then race 5 AI rivals
over 3 laps. Drift through corners to leave skid marks and smoke, watch the
lap counter, speed readout and minimap, and chase the results table.

**Controls:** WASD or arrow keys to drive (Up accelerate, Down brake/reverse,
Left/Right steer), P pause, R restart, M mute. Mouse picks tracks, cars and
menu buttons. Engine and skid sounds are synthesised live with WebAudio.

**Screenshots:** the four images under `screenshots/` are real renders of
this code, staged with `?shot=race|start|drift|finish&seed=7`.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

## Hand it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# out/ holds game/, screenshots/ and dossier.json
```

## How it works

- `game/main.js` — screens, fixed-step loop, input, deterministic shots
- `game/tracks.js` — the 3 circuits (Catmull-Rom centerlines) and geometry
- `game/physics.js` — arcade car physics, drift, collisions, AI drivers
- `game/render.js` — canvas drawing: sunset, track, cars, HUD, minimap
- `game/audio.js` — synthesised engine, skid and fanfare sounds
- `game/rng.js` — seeded random numbers, so replays are deterministic
- `main.ts` — copies `game/` + `screenshots/` to `/output`, writes `dossier.json`

Entry for the [make.fun bounty](https://make.fun/bounty/best-racing-game-20261202-2000).
