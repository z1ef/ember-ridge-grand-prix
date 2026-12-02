// Race state: grid, countdown, laps, timing, positions, results and the
// title menu. One race object owns the track, every car and the clock.

import { CARS, RIVALS, TRACKS, WORLD } from './config.js';
import { buildTrack, nearestSample, trackBounds } from './track.js';
import { makeCar, stepCar, collideCars } from './physics.js';
import { makeRival, aiInput } from './ai.js';
import { makeRng } from './rng.js';

export const RACE_STATES = ['title', 'countdown', 'racing', 'finished'];

function gridSlot(track, row, side) {
  // Start line is sample 0. Grid rows sit behind it, two columns.
  const count = track.samples.length;
  const idx = (count - 14 - row * 7 + count) % count;
  const s = track.samples[idx];
  const lateral = side === 0 ? -20 : 20;
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  return { x: s.x + nx * lateral, y: s.y + ny * lateral, angle: s.angle };
}

export function makeRace(trackIndex = 0, carIndex = 0) {
  const trackDef = TRACKS[trackIndex];
  const track = buildTrack(trackDef.points);
  track.def = trackDef;
  track.bounds = trackBounds(track);

  const rng = makeRng(20261202 + trackIndex * 7919);
  const race = {
    trackIndex,
    carIndex,
    track,
    state: 'title',
    // Menu selection (title screen).
    selectedTrack: trackIndex,
    selectedCar: carIndex,
    // Countdown: seconds remaining, and which light is lit (0..3).
    countdown: WORLD.countdownSeconds,
    raceTime: 0,
    lapStart: 0,
    lapTimes: [],
    bestLap: 0,
    message: '',
    messageUntil: 0,
    paused: false,
    cars: [],
    player: null,
    rivals: [],
    // Skid marks and smoke, capped so memory stays flat.
    skids: [],
    smoke: [],
    // Countdown beep bookkeeping.
    lastBeep: -1,
    results: null,
    resultsAt: 0,
    seed: 20261202,
    // One seeded stream for every in-race random draw (smoke puffs,
    // rival wobble phases): a scripted race replays identically.
    rng,
  };

  buildGrid(race, rng);
  return race;
}

function buildGrid(race, rng) {
  const { track } = race;
  const playerDef = CARS[race.carIndex];
  const cars = [];
  // Player starts last (P6) so the race is a fight back through the field.
  const order = [...RIVALS];
  for (let i = 0; i < order.length; i++) {
    const slot = gridSlot(track, i, i % 2);
    const car = makeCar(slot.x, slot.y, slot.angle, {
      ...order[i],
      topSpeed: 600,
      accel: 1,
      grip: 1,
      steer: 1,
    });
    car.name = order[i].name;
    car.isPlayer = false;
    car.sampleIndex = nearestSample(track, car.x, car.y).index;
    car.progress = 0;
    // Behind the start line: total progress is the sample distance minus
    // one full loop, so the first update adds no phantom jump.
    car.lastDist = track.samples[car.sampleIndex].dist;
    car.totalProgress = car.lastDist - track.length;
    cars.push(car);
    race.rivals.push({
      car,
      brain: makeRival(order[i], order[i].skill, order[i].aggression, (rng() - 0.5) * 30, 20261202 + race.trackIndex * 7919 + i * 131),
    });
  }
  const playerSlot = gridSlot(track, order.length, 1);
  const player = makeCar(playerSlot.x, playerSlot.y, playerSlot.angle, playerDef);
  player.name = 'You';
  player.isPlayer = true;
  player.sampleIndex = nearestSample(track, player.x, player.y).index;
  player.progress = 0;
  player.lastDist = track.samples[player.sampleIndex].dist;
  player.totalProgress = player.lastDist - track.length;
  race.player = player;
  cars.push(player);
  race.cars = cars;
}

// Advance one car's lap/progress bookkeeping from its nearest sample.
// A jump bigger than physically possible in one frame is ignored, so
// cutting across the infield earns no progress.
function updateProgress(race, car, dt) {
  const near = nearestSample(race.track, car.x, car.y, car.sampleIndex);
  car.sampleIndex = near.index;
  const dist = near.dist;
  let delta = dist - car.lastDist;
  const half = race.track.length / 2;
  if (delta > half) delta -= race.track.length;
  if (delta < -half) delta += race.track.length;
  const maxStep = 40 + Math.abs(car.speed) * dt * 2.5;
  if (Math.abs(delta) <= maxStep) {
    car.totalProgress += delta;
  }
  car.lastDist = dist;
  car.progress = ((car.totalProgress % race.track.length) + race.track.length) % race.track.length;
  const lap = Math.floor(car.totalProgress / race.track.length) + 1;
  if (lap !== car.lap && !car.finished) {
    if (car.isPlayer) {
      if (lap <= WORLD.laps) {
        const lapTime = race.raceTime - race.lapStart;
        race.lapTimes.push(lapTime);
        if (!race.bestLap || lapTime < race.bestLap) race.bestLap = lapTime;
        race.lapStart = race.raceTime;
        race.message = lap === WORLD.laps ? 'FINAL LAP' : `LAP ${lap}`;
        race.messageUntil = race.raceTime + 2;
        race.pendingLapChime = true;
      }
    }
    car.lap = lap;
  }
  if (!car.finished && car.totalProgress >= WORLD.laps * race.track.length) {
    car.finished = true;
    car.finishTime = race.raceTime;
    if (car.isPlayer) {
      race.state = 'finished';
      race.resultsAt = race.raceTime;
    }
  }
}

export function racePositions(race) {
  // Finished cars first (by finish time), then by total progress.
  return [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
}

export function playerPosition(race) {
  return racePositions(race).indexOf(race.player) + 1;
}

function addSkidsAndSmoke(race, dt) {
  const rng = race.rng;
  for (const car of race.cars) {
    const speed = Math.abs(car.speed);
    const sliding = Math.abs(car.slide) > 60;
    if ((car.drifting && speed > 150) || (sliding && speed > 240)) {
      // Rear wheels drop skid marks.
      const fx = Math.cos(car.angle);
      const fy = Math.sin(car.angle);
      const px = -fy;
      const py = fx;
      for (const side of [-1, 1]) {
        race.skids.push({
          x: car.x - fx * 14 + px * 8 * side,
          y: car.y - fy * 14 + py * 8 * side,
          angle: car.angle,
          life: 9,
        });
      }
      if (race.skids.length > 900) race.skids.splice(0, race.skids.length - 900);
      // Smoke puffs at the rear wheels.
      if (rng() < 0.55) {
        race.smoke.push({
          x: car.x - fx * 16,
          y: car.y - fy * 16,
          vx: (rng() - 0.5) * 40 - px * car.slide * 0.4,
          vy: (rng() - 0.5) * 40 - py * car.slide * 0.4,
          r: 5 + rng() * 5,
          life: 0.7,
          max: 0.7,
        });
      }
    }
  }
  for (const s of race.skids) s.life -= dt;
  race.skids = race.skids.filter((s) => s.life > 0);
  for (const p of race.smoke) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.r += 26 * dt;
    p.life -= dt;
  }
  race.smoke = race.smoke.filter((p) => p.life > 0);
}

// One update step. `drive` is the player's driving input; `events` carries
// callbacks the game wires to sound ({onCountdown, onLap, onFinish}).
export function updateRace(race, dt, drive, events = {}) {
  if (race.state === 'title') return;
  if (race.paused) return;

  if (race.state === 'countdown') {
    const before = Math.ceil(race.countdown);
    race.countdown -= dt;
    const now = Math.ceil(race.countdown);
    if (now !== before && events.onCountdown) events.onCountdown(now);
    if (race.countdown <= 0) {
      race.state = 'racing';
      race.raceTime = 0;
      race.lapStart = 0;
      if (events.onCountdown) events.onCountdown(0);
    }
    return;
  }

  if (race.state === 'racing' || race.state === 'finished') {
    race.raceTime += dt;
    const player = race.player;

    if (race.state === 'racing') {
      stepCar(player, drive, dt, race.track);
    } else {
      // After finishing, the player car coasts to a stop.
      stepCar(player, { throttle: 0, brake: 0.4, steer: 0, handbrake: false }, dt, race.track);
    }
    updateProgress(race, player, dt);

    // Rivals drive until they finish too.
    for (const { car, brain } of race.rivals) {
      if (!car.finished) {
        const input = aiInput(brain, car, race.track, dt, player.totalProgress, race.cars);
        stepCar(car, input, dt, race.track);
      } else {
        stepCar(car, { throttle: 0, brake: 0.5, steer: 0, handbrake: false }, dt, race.track);
      }
      updateProgress(race, car, dt);
    }

    // Car-vs-car collisions.
    for (let i = 0; i < race.cars.length; i++) {
      for (let j = i + 1; j < race.cars.length; j++) {
        collideCars(race.cars[i], race.cars[j]);
      }
    }

    addSkidsAndSmoke(race, dt);

    // Lap chime for the player (once per lap line).
    if (race.pendingLapChime && events.onLap) {
      events.onLap(player.lap);
      race.pendingLapChime = false;
    }

    // Results once everyone finished or 10s after the player finished.
    if (race.state === 'finished' && !race.results) {
      const allDone = race.cars.every((c) => c.finished);
      if (allDone || race.raceTime - race.resultsAt > 10) {
        race.results = racePositions(race).map((c, i) => ({
          place: i + 1,
          name: c.name,
          color: c.def.color,
          isPlayer: !!c.isPlayer,
          time: c.finished ? c.finishTime : null,
          lap: c.lap,
        }));
        if (events.onFinish) events.onFinish();
      }
    }
  }
}

// Start a race from the title screen with the selected track and car.
export function startRace(race) {
  const fresh = makeRace(race.selectedTrack, race.selectedCar);
  // Keep the menu selection on the fresh object.
  fresh.selectedTrack = race.selectedTrack;
  fresh.selectedCar = race.selectedCar;
  fresh.state = 'countdown';
  fresh.countdown = WORLD.countdownSeconds;
  return fresh;
}

export function formatTime(t) {
  if (t == null || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

export function formatKmh(speed) {
  return Math.max(0, Math.round(Math.abs(speed) * 0.42));
}
