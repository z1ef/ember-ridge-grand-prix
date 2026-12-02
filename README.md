# Ember Ridge GP

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/z1ef/ember-ridge-grand-prix/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/z1ef/ember-ridge-grand-prix/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Ember Ridge GP is an original top-down sunset circuit racer: three tracks with different characters, three cars that handle differently, five AI rivals, three laps, drifting, skid marks, smoke, synthesized engine sound, and a full race weekend — grid start with countdown lights, lap times, positions, and a results table.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. No network requests, no build step — `game/` is plain static files.

## How to play

- **↑ / W** accelerate · **↓ / S** brake & reverse · **← →** steer · **SPACE** handbrake drift
- **P** pause · **M** mute · **R** restart · **Enter** start from the title screen
- Pick a track and a car with the mouse (or keyboard) on the title screen.
- 3 laps, 6 cars. Brake early for the hairpins, drift the switchbacks, and mind the grass — it slows you down.

## Layout

- `game/index.html` — the page; `game/style.css` — page styling
- `game/src/config.js` — tracks, cars, rivals, tuning
- `game/src/track.js` — Catmull-Rom track geometry and road queries
- `game/src/physics.js` — arcade car physics, drift, collisions
- `game/src/ai.js` — rival drivers (racing line, corner speed, overtaking)
- `game/src/race.js` — race state: grid, countdown, laps, timing, results
- `game/src/render.js` — canvas drawing: world, cars, HUD, menus, minimap
- `game/src/audio.js` — synthesized WebAudio engine, skid, chimes
- `game/src/input.js` — keyboard + mouse
- `game/src/shots.js` — deterministic screenshot scenes (`?shot=start|race|drift|finish`)
- `game/src/main.js` — bootstrap and game loop
- `game/src/rng.js` — seeded random numbers
- `main.ts` — the make.fun entry program: copies `game/` + `screenshots/` to `/output` and writes `dossier.json`
- `screenshots/` — real renders of the game's own code (cover first)

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
