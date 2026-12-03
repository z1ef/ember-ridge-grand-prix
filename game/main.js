// Ember Ridge GP — bootstrap, game loop, screens and deterministic shots.
//
// The game runs on a fixed 1/60s step so a replay from the same seed is
// identical. Screenshots are staged scenes (?shot=start|race|drift|finish)
// that set up a fixed state and paint it twice, then raise
// window.__shotReady for the capture tool. ?autodrive=1 hands the player's
// car to the AI, which is how the race is verified end to end.

import { Track, TRACK_DEFS } from './tracks.js';
import { Car, PLAYER_CARS, AI_DRIVERS, aiInput, resolveCollisions, rankCars, clamp } from './physics.js';
import { Renderer } from './render.js';
import { SoundEngine } from './audio.js';
import { mulberry32 } from './rng.js';

const TOTAL_LAPS = 3;
const DT = 1 / 60;
const VIEW_W = 1280;
const VIEW_H = 800;

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const renderer = new Renderer(canvas);
const sound = new SoundEngine();

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) >>> 0;
const shotName = params.get('shot');
const autodrive = params.get('autodrive') === '1';

// Page errors are collected for the verification run.
window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message || e.error)));

const state = {
  mode: 'title',
  trackIndex: 0,
  carIndex: 1, // Ember, the balanced car, is the default pick.
  track: null,
  cars: [],
  player: null,
  raceTime: 0,
  countdownT: 0,
  countdownShown: '',
  flash: '',
  flashUntil: 0,
  skidMarks: [],
  particles: [],
  scenery: [],
  results: [],
  trackName: '',
  carName: '',
  waitAfterFinish: 0,
  rng: mulberry32(seed),
  shotReady: false,
};

function buildScenery(track, rng) {
  const out = [];
  const b = track.bounds;
  let guard = 0;
  while (out.length < 90 && guard++ < 900) {
    const x = b.minX - 80 + rng() * (b.maxX - b.minX + 160);
    const y = b.minY - 80 + rng() * (b.maxY - b.minY + 160);
    const near = track.nearest(x, y, -1);
    if (near.dist > track.halfWidth + 34) {
      out.push({ x, y, kind: rng() < 0.72 ? 'tree' : 'rock' });
    }
  }
  return out;
}

function startRace() {
  const def = TRACK_DEFS[state.trackIndex];
  const carDef = PLAYER_CARS[state.carIndex];
  state.track = new Track(def);
  state.trackName = def.name;
  state.carName = carDef.name;
  state.rng = mulberry32(seed);
  state.scenery = buildScenery(state.track, state.rng);
  state.skidMarks = [];
  state.particles = [];
  state.raceTime = 0;
  state.flash = '';
  state.flashUntil = 0;
  state.waitAfterFinish = 0;
  state.results = [];
  const cars = [];
  // AI rivals take grid slots 0-4; the player starts at the back, slot 5.
  AI_DRIVERS.forEach((d, i) => {
    const pose = state.track.gridPose(i);
    cars.push(new Car({
      name: d.name, color: d.color, isPlayer: false,
      topSpeed: 505, accel: 320, grip: 0.95,
      skill: d.skill, wobble: d.wobble,
      x: pose.x, y: pose.y, angle: pose.angle,
    }));
  });
  const pose = state.track.gridPose(5);
  const player = new Car({
    name: carDef.name, color: carDef.color, isPlayer: true,
    topSpeed: carDef.topSpeed, accel: carDef.accel, grip: carDef.grip,
    x: pose.x, y: pose.y, angle: pose.angle,
  });
  cars.push(player);
  state.cars = cars;
  state.player = player;
  // Seed each car's progress from the grid: a car behind the line starts
  // with a negative total progress, so lap 1 ends exactly when it crosses
  // the line for the second time.
  for (const car of cars) {
    const p = state.track.progressAt(car.x, car.y, -1);
    car.progress = p;
    car.lastProgress = p;
    car.totalProgress = p - state.track.length;
  }
  state.mode = 'countdown';
  state.countdownT = 0;
  state.countdownShown = '';
  renderer.fitTrack(state.track);
  renderer.follow(player);
}

function playerInput() {
  const k = keys;
  const up = k['arrowup'] || k['w'];
  const down = k['arrowdown'] || k['s'];
  const left = k['arrowleft'] || k['a'];
  const right = k['arrowright'] || k['d'];
  return {
    throttle: up ? 1 : 0,
    brake: down ? 1 : 0,
    steer: (left ? -1 : 0) + (right ? 1 : 0),
  };
}

function addSkidsAndSmoke(car, rng) {
  // Rear-wheel positions, for skid marks and smoke puffs.
  const bx = Math.cos(car.angle);
  const by = Math.sin(car.angle);
  const px = -Math.sin(car.angle);
  const py = Math.cos(car.angle);
  for (const side of [-1, 1]) {
    const wx = car.x - bx * 12 + px * side * 8;
    const wy = car.y - by * 12 + py * side * 8;
    if (car.drifting && Math.abs(car.speed) > 120) {
      const prev = car['prevWheel' + side] || { x: wx, y: wy };
      state.skidMarks.push({ x1: prev.x, y1: prev.y, x2: wx, y2: wy, life: 1 });
      car['prevWheel' + side] = { x: wx, y: wy };
      if (rng() < 0.5) {
        state.particles.push({ x: wx, y: wy, r: 5 + rng() * 4, life: 1 });
      }
    } else {
      car['prevWheel' + side] = { x: wx, y: wy };
    }
    if (car.offTrack && Math.abs(car.speed) > 90 && rng() < 0.3) {
      state.particles.push({ x: wx, y: wy, r: 6 + rng() * 5, life: 0.9 });
    }
  }
  if (state.skidMarks.length > 700) state.skidMarks.splice(0, state.skidMarks.length - 700);
  if (state.particles.length > 240) state.particles.splice(0, state.particles.length - 240);
}

function stepRace(dt) {
  const track = state.track;
  const player = state.player;
  // Player input: the keyboard, the AI when autodriving (or after the
  // player finishes), and always the AI in a staged shot scene, where no
  // human is holding the keys.
  const pInput = (autodrive || player.finished || shotName)
    ? aiInput(player, track, state.rng, dt, null, state.raceTime)
    : playerInput();
  player.step(dt, pInput, track);
  for (const car of state.cars) {
    if (car === player) continue;
    car.step(dt, aiInput(car, track, state.rng, dt, player.totalProgress, state.raceTime), track);
  }
  resolveCollisions(state.cars);
  // Lap completions.
  for (const car of state.cars) {
    const lapTime = car.lapCheck(track, state.raceTime, TOTAL_LAPS);
    if (lapTime !== null && car === player) {
      if (player.finished) {
        state.flash = 'FINISH!';
        state.flashUntil = state.raceTime + 2.5;
        sound.finishFanfare();
      } else if (player.lapsDone === TOTAL_LAPS - 1) {
        state.flash = 'FINAL LAP';
        state.flashUntil = state.raceTime + 2;
        sound.lapChime();
      } else {
        state.flash = `LAP ${player.lap}`;
        state.flashUntil = state.raceTime + 2;
        sound.lapChime();
      }
    }
  }
  rankCars(state.cars);
  // Skids, smoke, decay.
  for (const car of state.cars) addSkidsAndSmoke(car, state.rng);
  for (const m of state.skidMarks) m.life -= dt / 5;
  state.skidMarks = state.skidMarks.filter((m) => m.life > 0);
  for (const p of state.particles) p.life -= dt / 0.9;
  state.particles = state.particles.filter((p) => p.life > 0);
  state.raceTime += dt;
  renderer.follow(player);
  sound.update(clamp(Math.abs(player.speed) / player.topSpeed, 0, 1), player.drifting, true);
  // End of race: all cars home, or the player finished and 20s have passed.
  if (player.finished) {
    state.waitAfterFinish += dt;
    const allDone = state.cars.every((c) => c.finished);
    if (allDone || state.waitAfterFinish > 20) {
      state.results = rankCars(state.cars);
      state.mode = 'finished';
      sound.update(0, false, false);
    }
  }
}

function stepCountdown(dt) {
  state.countdownT += dt;
  const idx = Math.min(3, Math.floor(state.countdownT));
  const label = idx < 3 ? String(3 - idx) : 'GO';
  if (label !== state.countdownShown) {
    state.countdownShown = label;
    sound.countdown(label === 'GO');
  }
  if (state.countdownT >= 3.6) {
    state.mode = 'race';
    state.raceTime = 0;
    for (const car of state.cars) car.lapStart = 0;
  }
}

function viewState() {
  return {
    mode: state.mode,
    tracks: TRACK_DEFS,
    carChoices: PLAYER_CARS,
    trackIndex: state.trackIndex,
    carIndex: state.carIndex,
    track: state.track,
    cars: state.cars,
    player: state.player,
    raceTime: state.raceTime,
    totalLaps: TOTAL_LAPS,
    flash: state.flash,
    flashUntil: state.flashUntil,
    results: state.results,
    trackName: state.trackName,
    carName: state.carName,
  };
}

function draw() {
  const ctx = renderer.ctx;
  if (state.mode === 'title') {
    if (!state.track) {
      state.track = new Track(TRACK_DEFS[state.trackIndex]);
      state.scenery = buildScenery(state.track, mulberry32(seed + 99));
      renderer.fitTrack(state.track);
    }
    renderer.drawBackground();
    renderer.drawTrack(state.track, state.scenery);
    renderer.drawTitle(viewState());
    return;
  }
  renderer.drawBackground();
  renderer.drawTrack(state.track, state.scenery);
  renderer.drawSkids(state.skidMarks);
  renderer.drawParticles(state.particles);
  const order = state.cars.slice().sort((a, b) => b.totalProgress - a.totalProgress);
  for (const car of order) renderer.drawCar(car);
  if (state.mode === 'countdown') {
    renderer.drawCountdown(state.countdownShown || '3');
  } else if (state.mode === 'finished') {
    renderer.drawMinimap(state.track, state.cars, state.player);
    renderer.drawHud(viewState());
    renderer.drawResults(viewState());
  } else {
    renderer.drawMinimap(state.track, state.cars, state.player);
    renderer.drawHud(viewState());
    if (state.mode === 'paused') renderer.drawPaused();
  }
  void ctx;
}

// ---- input ----
const keys = {};
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  keys[k] = true;
  sound.ensure();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (k === 'm') sound.toggleMute();
  if (k === 'p' && (state.mode === 'race' || state.mode === 'paused')) {
    state.mode = state.mode === 'race' ? 'paused' : 'race';
  }
  if (k === 'r' && (state.mode === 'race' || state.mode === 'paused' || state.mode === 'finished')) startRace();
  if (k === 'enter' && state.mode === 'title') startRace();
});
window.addEventListener('keyup', (e) => {
  keys[e.key.toLowerCase()] = false;
});
canvas.addEventListener('click', (e) => {
  sound.ensure();
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (VIEW_W / rect.width);
  const y = (e.clientY - rect.top) * (VIEW_H / rect.height);
  for (const b of renderer.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      if (b.id === 'start') startRace();
      else if (b.id === 'again') startRace();
      else if (b.id === 'menu') {
        state.mode = 'title';
        state.track = null;
        renderer.buttons = [];
      } else if (b.id.startsWith('TRACK:')) {
        state.trackIndex = Number(b.id.slice(6));
        state.track = null;
      } else if (b.id.startsWith('CAR:')) {
        state.carIndex = Number(b.id.slice(4));
      }
      break;
    }
  }
});

// ---- deterministic shot scenes ----
function setupShot(name) {
  const rng = mulberry32(seed);
  if (name === 'start') {
    startRace();
    state.mode = 'countdown';
    state.countdownT = 0.5;
    state.countdownShown = '3';
    renderer.follow(state.player);
  } else if (name === 'race') {
    startRace();
    state.mode = 'race';
    // Simulate ~25 seconds of racing with the player on autopilot, so the
    // shot catches the pack fighting mid-race rather than the start.
    for (let i = 0; i < 1500; i++) stepRace(DT);
    state.flash = '';
  } else if (name === 'drift') {
    startRace();
    state.mode = 'race';
    // Put the player mid-drift through a corner: place the car on the
    // track at a fixed arc distance, sliding sideways, and paint the
    // skid marks and smoke the drift already made.
    const track = state.track;
    const at = track.pointAt(track.length * 0.31);
    const player = state.player;
    player.x = at.x;
    player.y = at.y;
    player.angle = at.angle + 0.12;
    player.speed = 330;
    player.drifting = true;
    player.driftTime = 1;
    player.steer = 0.9;
    // Lay skid marks back along the corner and a smoke trail.
    for (let i = 0; i < 26; i++) {
      const back = track.pointAt(track.length * 0.31 - 14 - i * 9);
      const lat = Math.sin(i * 0.5) * 6;
      const nx = -Math.sin(back.angle);
      const ny = Math.cos(back.angle);
      state.skidMarks.push({
        x1: back.x + nx * (lat - 8), y1: back.y + ny * (lat - 8),
        x2: back.x + nx * (lat + 8), y2: back.y + ny * (lat + 8),
        life: 1 - i / 30,
      });
      if (i % 2 === 0) {
        state.particles.push({ x: back.x + nx * lat + (rng() - 0.5) * 20, y: back.y + ny * lat + (rng() - 0.5) * 20, r: 6 + rng() * 6, life: 0.7 });
      }
    }
    // Rivals visible just ahead and behind.
    state.cars[0].x = at.x + 130;
    state.cars[0].y = at.y - 40;
    state.cars[0].angle = at.angle;
    state.cars[1].x = at.x - 150;
    state.cars[1].y = at.y + 55;
    state.cars[1].angle = at.angle;
    state.raceTime = 47.3;
    player.lap = 2;
    player.lapsDone = 1;
    player.position = 3;
    player.bestLap = 38.42;
    player.lapTimes = [38.42];
    renderer.follow(player);
  } else if (name === 'finish') {
    startRace();
    state.mode = 'finished';
    // A finished race, fabricated from the seed: plausible lap times,
    // the player on the podium.
    const base = 36 + rng() * 4;
    state.cars.forEach((car, i) => {
      car.finished = true;
      car.lapsDone = TOTAL_LAPS;
      car.lap = TOTAL_LAPS;
      car.bestLap = base + i * 0.7 + rng() * 0.5;
      car.lapTimes = [car.bestLap, car.bestLap + 0.4, car.bestLap + 0.2];
      car.finishTime = 112 + i * 2.3 + rng() * 1.5;
    });
    state.player.position = 2;
    state.player.bestLap = state.cars[5].bestLap;
    state.player.finishTime = state.cars[5].finishTime;
    state.results = rankCars(state.cars);
    state.raceTime = state.results[0].finishTime;
    renderer.follow(state.player);
  } else {
    startRace();
  }
}

// ---- main loop ----
let last = performance.now();
let acc = 0;
function frame(now) {
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!shotName) {
    acc += elapsed;
    while (acc >= DT) {
      acc -= DT;
      if (state.mode === 'countdown') stepCountdown(DT);
      else if (state.mode === 'race') stepRace(DT);
    }
  }
  draw();
  window.__raceState = {
    mode: state.mode,
    raceTime: state.raceTime,
    playerLap: state.player ? state.player.lap : 0,
    playerPosition: state.player ? state.player.position : 0,
    playerFinished: state.player ? state.player.finished : false,
    carsFinished: state.cars.filter((c) => c.finished).length,
    errors: window.__errors,
  };
  if (shotName && !state.shotReady) {
    // Paint twice, then signal the capture tool.
    if (!state._painted) state._painted = 1;
    else if (state._painted === 1) {
      state._painted = 2;
      state.shotReady = true;
      window.__shotReady = true;
    }
  }
  requestAnimationFrame(frame);
}

if (shotName) {
  setupShot(shotName);
  state.shotReady = false;
  window.__shotReady = false;
} else if (autodrive) {
  // Verification mode: start the race on load so the autopilot can drive
  // the player's car through all three laps with no human input.
  startRace();
}
requestAnimationFrame(frame);
