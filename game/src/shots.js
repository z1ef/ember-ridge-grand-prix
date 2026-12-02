// Deterministic screenshot scenes (?shot=start|race|drift|finish).
// Each one sets the race up in a fixed state and runs the simulation a
// fixed number of steps, so the screenshots are reproducible renders of
// the game's own code — never edited or composed.

import { makeRace, startRace, updateRace, racePositions } from './race.js';
import { linePoint } from './track.js';
import { aiInput, makeRival } from './ai.js';

// Spread the rivals the shot does not feature around the track so the
// world looks alive and nobody bunches on the grid.
function spreadRivals(race, placed, centerProgress, lap) {
  const L = race.track.length;
  const offsets = [420, -380, 760, -720];
  let k = 0;
  for (const car of race.cars) {
    if (car.isPlayer || placed.includes(car)) continue;
    const progress = (((centerProgress + offsets[k % offsets.length]) % L) + L) % L;
    placeAt(race, car, progress, k % 2 ? 14 : -14, 500, lap);
    k++;
  }
}

// Place a car at a progress distance along the track with a lateral offset.
// `lap` is 1-based: total progress is progress + (lap - 1) full loops.
function placeAt(race, car, progress, lateral, speed, lap = 1) {
  const L = race.track.length;
  const p = linePoint(race.track, progress);
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  car.x = p.x + nx * lateral;
  car.y = p.y + ny * lateral;
  car.angle = p.angle;
  car.speed = speed;
  car.slide = 0;
  const step = L / race.track.samples.length;
  car.sampleIndex = Math.floor(progress / step) % race.track.samples.length;
  car.lastDist = race.track.samples[car.sampleIndex].dist;
  car.totalProgress = progress + (lap - 1) * L;
  car.progress = progress % L;
  car.lap = lap;
}

// Build a race in the requested shot state.
export function buildShot(shot, trackIndex = 0, carIndex = 0) {
  let race = makeRace(trackIndex, carIndex);
  race = startRace(race);
  // Skip the countdown: go straight to racing with the clock running.
  race.state = 'racing';
  race.countdown = 0;
  race.raceTime = 0;
  race.lapStart = 0;

  const L = race.track.length;
  const dt = 1 / 60;

  if (shot === 'start') {
    // Grid, countdown lights on 2 — the moment before the start.
    race = makeRace(trackIndex, carIndex);
    race = startRace(race);
    race.state = 'countdown';
    race.countdown = 2.4;
    return race;
  }

  if (shot === 'race') {
    // Lap 2, flat out on a fast sweeper, two rivals in frame.
    race.lapTimes = [12.431];
    race.bestLap = 12.431;
    race.lapStart = 0;
    race.raceTime = 24.2;
    placeAt(race, race.player, L * 0.32, -8, 560, 2);
    const rivals = racePositions(race).filter((c) => !c.isPlayer);
    placeAt(race, rivals[0], L * 0.32 + 150, 14, 540, 2);
    placeAt(race, rivals[1], L * 0.32 - 120, -16, 555, 2);
    spreadRivals(race, [rivals[0], rivals[1]], L * 0.32, 2);
    // Settle with the AI driving the player, so the car stays on the road
    // at speed instead of sliding off it.
    const brain = makeRival({ name: 'Auto', color: '#fff', dark: '#333', skill: 0.95, aggression: 0.5 }, 0.95, 0.5, 0, 777);
    for (let i = 0; i < 50; i++) {
      const drive = aiInput(brain, race.player, race.track, dt, race.player.totalProgress, race.cars);
      updateRace(race, dt, drive, {});
    }
    return race;
  }

  if (shot === 'drift') {
    // Mid-drift through a tight corner: smoke, skid marks, tail out.
    race.lapTimes = [12.4];
    race.bestLap = 12.4;
    race.lapStart = 0;
    race.raceTime = 25.7;
    // Find a sharp corner: the sample with the biggest local turn.
    let bestI = 0;
    let bestTurn = 0;
    const samples = race.track.samples;
    for (let i = 0; i < samples.length; i += 4) {
      const a = samples[(i - 10 + samples.length) % samples.length].angle;
      const c = samples[(i + 10) % samples.length].angle;
      let turn = c - a;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      if (Math.abs(turn) > bestTurn) {
        bestTurn = Math.abs(turn);
        bestI = i;
      }
    }
    const cornerProgress = samples[bestI].dist;
    // Start the drift just before the apex so the slide carries the car
    // through the corner, not off the road past it.
    placeAt(race, race.player, cornerProgress - 140, 0, 460, 2);
    const entryAngle = samples[Math.max(0, bestI - 12)].angle;
    // Nose pointed slightly to the outside of the corner: the drift then
    // swings the tail out and rotates the car through the turn.
    race.player.angle = entryAngle - (bestTurn > 0 ? 0.25 : -0.25);
    race.player.slide = 100;
    race.player.drifting = true;
    // A rival right behind, also sideways.
    const rivals = racePositions(race).filter((c) => !c.isPlayer);
    placeAt(race, rivals[0], cornerProgress - 230, 16, 440, 2);
    rivals[0].angle = entryAngle;
    rivals[0].drifting = true;
    rivals[0].slide = 110;
    spreadRivals(race, [rivals[0]], cornerProgress, 2);
    // Run the drift briefly so skid marks and smoke exist but the car
    // stays on the road.
    for (let i = 0; i < 20; i++) {
      updateRace(race, dt, { throttle: 0.9, brake: 0, steer: 0.5, handbrake: true }, {});
    }
    return race;
  }

  if (shot === 'finish') {
    // Final lap, crossing the finish line in P1 with the flag in view.
    race.lapTimes = [12.431, 11.208];
    race.bestLap = 11.208;
    race.lapStart = 0;
    race.raceTime = 36.4;
    placeAt(race, race.player, L - 30, -6, 620, 3);
    const rivals = racePositions(race).filter((c) => !c.isPlayer);
    placeAt(race, rivals[0], L - 190, 12, 600, 3);
    spreadRivals(race, [rivals[0]], L - 100, 3);
    for (let i = 0; i < 30 && race.state !== 'finished'; i++) {
      updateRace(race, dt, { throttle: 1, brake: 0, steer: 0, handbrake: false }, {});
    }
    // Freeze the car right on the checkered line, aligned with the road,
    // so the finish line reads in the shot.
    if (race.state === 'finished') {
      placeAt(race, race.player, 4, -6, 520, 3);
      race.player.totalProgress = L * 3 + 4;
      race.player.lap = 3;
    }
    return race;
  }

  return race;
}

export const SHOT_NAMES = ['start', 'race', 'drift', 'finish'];
