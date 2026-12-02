// Ember Ridge GP — bootstrap and game loop. Wires input, audio, the race
// state machine and the renderer together, and handles menu clicks.

import { TRACKS, CARS } from './config.js';
import { makeRace, startRace, updateRace, playerPosition } from './race.js';
import { buildDecor, drawFrame, titleLayout, resultsLayout } from './render.js';
import { makeInput, driveInput, consumePress } from './input.js';
import { makeAudio } from './audio.js';
import { buildShot } from './shots.js';
import { aiInput, makeRival } from './ai.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const autodrive = params.get('autodrive') === '1';
const trackParam = Math.min(TRACKS.length - 1, Math.max(0, Number(params.get('track') || 0)));
const carParam = Math.min(CARS.length - 1, Math.max(0, Number(params.get('car') || 0)));

let race;
let decor;
let decorSeed = 20261202;

if (shotName) {
  // Deterministic screenshot scene: compose once, then hold still.
  race = buildShot(shotName, trackParam, carParam);
  decorSeed = 20261202 + race.trackIndex * 7919;
  decor = buildDecor(race.track, decorSeed);
} else {
  race = makeRace(trackParam, carParam);
  race.selectedTrack = trackParam;
  race.selectedCar = carParam;
  decor = buildDecor(race.track, decorSeed);
}

const input = makeInput(canvas);
const audio = makeAudio();
let autoBrain = null;
if (autodrive) {
  autoBrain = makeRival({ name: 'Auto', color: '#fff', dark: '#333', skill: 0.93, aggression: 0.5 }, 0.93, 0.5, 0, 4242);
}

// Debug / test handle: the verification script reads race state through it.
window.__game = {
  get race() {
    return race;
  },
  get state() {
    return race.state;
  },
  get position() {
    return playerPosition(race);
  },
  start() {
    if (race.state === 'title') race = startRace(race);
  },
};

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function inRect(p, r) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

function handleClicks() {
  if (input.clicks.length === 0) return;
  audio.ensure();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  for (const click of input.clicks) {
    if (race.state === 'title') {
      const layout = titleLayout(vw, vh);
      for (const card of layout.trackCards) {
        if (inRect(click, card) && card.index !== race.selectedTrack) {
          race.selectedTrack = card.index;
          race = makeRace(race.selectedTrack, race.selectedCar);
          decor = buildDecor(race.track, decorSeed);
        }
      }
      for (const card of layout.carCards) {
        if (inRect(click, card)) race.selectedCar = card.index;
      }
      if (inRect(click, layout.start)) {
        race = startRace(race);
        decor = buildDecor(race.track, decorSeed);
      }
    } else if (race.state === 'finished' && race.results) {
      const layout = resultsLayout(vw, vh);
      if (inRect(click, layout.again)) {
        race = startRace(race);
        decor = buildDecor(race.track, decorSeed);
      } else if (inRect(click, layout.change)) {
        race = makeRace(race.selectedTrack, race.selectedCar);
        decor = buildDecor(race.track, decorSeed);
      }
    }
  }
  input.clicks.length = 0;
}

let last = performance.now();
let time = 0;
let countdownShown = -1;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  time += dt;

  handleClicks();

  // Global keys.
  if (consumePress(input, 'KeyM')) {
    const muted = audio.toggleMute();
    document.title = muted ? 'Ember Ridge GP (muted)' : 'Ember Ridge GP';
  }
  if (race.state === 'title' && consumePress(input, 'Enter')) {
    audio.ensure();
    race = startRace(race);
    decor = buildDecor(race.track, decorSeed);
  }
  if ((race.state === 'racing' || race.state === 'countdown') && consumePress(input, 'KeyP')) {
    race.paused = !race.paused;
  }
  if ((race.state === 'racing' || race.state === 'finished' || race.state === 'countdown') && consumePress(input, 'KeyR')) {
    audio.ensure();
    race = startRace(race);
    decor = buildDecor(race.track, decorSeed);
  }

  if (!shotName) {
    const drive = autodrive && race.state === 'racing'
      ? aiInput(autoBrain, race.player, race.track, dt, race.player.totalProgress, race.cars)
      : driveInput(input);
    updateRace(race, dt, drive, {
      onCountdown: (n) => {
        if (n !== countdownShown) {
          countdownShown = n;
          audio.countdownBeep(n === 0);
        }
      },
      onLap: () => audio.lapChime(),
      onFinish: () => audio.finishFanfare(),
    });
    // Engine sound follows the player.
    if (race.state === 'racing') {
      audio.ensure();
      audio.engineUpdate(Math.min(1, Math.abs(race.player.speed) / race.player.def.topSpeed), drive.throttle, race.player.drifting, race.player.offTrack);
    } else {
      audio.engineOff();
    }
  }

  drawFrame(ctx, race, decor, window.innerWidth, window.innerHeight, time, input.mouse);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
