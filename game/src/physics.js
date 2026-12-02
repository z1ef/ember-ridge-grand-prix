// Arcade car physics: throttle, brake, steering with speed falloff, drift
// on the handbrake, off-track drag, and simple circle collisions between cars.

import { PHYSICS } from './config.js';
import { surfaceAt } from './track.js';

export function makeCar(x, y, angle, carDef) {
  return {
    x,
    y,
    angle,
    // Forward speed (px/s) along the car's heading.
    speed: 0,
    // Lateral slide velocity (px/s), perpendicular to the heading.
    slide: 0,
    steer: 0, // smoothed steering input -1..1
    def: carDef,
    // Driving state, read by the renderer and the race logic.
    drifting: false,
    offTrack: false,
    onCurb: false,
    throttle: 0,
    brake: 0,
    // Progress bookkeeping, filled in by the race module.
    sampleIndex: 0,
    progress: 0,
    lap: 1,
    finished: false,
    finishTime: 0,
  };
}

// One physics step. `input` is {throttle 0..1, brake 0..1, steer -1..1,
// handbrake bool}. `dt` is seconds (clamped by the caller).
export function stepCar(car, input, dt, track) {
  const def = car.def;
  const topSpeed = def.topSpeed;
  const surface = surfaceAt(track, car.x, car.y, car.sampleIndex);
  car.sampleIndex = surface.near.index;
  car.offTrack = surface.kind === 2;
  car.onCurb = surface.kind === 1;

  // --- steering: smooth the input, less authority at high speed ---
  const speedAbs = Math.abs(car.speed);
  const speedRatio = Math.min(1, speedAbs / topSpeed);
  const steerAuthority = 1 - speedRatio * (1 - PHYSICS.steerFalloff);
  const targetSteer = input.steer * steerAuthority * def.steer;
  const steerSpeed = 9;
  car.steer += (targetSteer - car.steer) * Math.min(1, steerSpeed * dt);

  const drifting = input.handbrake && speedAbs > 120;
  car.drifting = drifting;
  const steerRate = PHYSICS.steerRate * (drifting ? PHYSICS.driftSteerBoost : 1);
  car.angle += car.steer * steerRate * dt * (car.speed >= 0 ? 1 : -1) * (1 - speedRatio * 0.35);

  // --- longitudinal: engine, brake, reverse, drag ---
  let accel = 0;
  if (input.throttle > 0) {
    const falloff = Math.max(0, 1 - car.speed / topSpeed);
    accel += PHYSICS.engineAccel * def.accel * falloff * input.throttle;
  }
  if (input.brake > 0) {
    if (car.speed > 20) {
      accel -= PHYSICS.brakeDecel * input.brake;
    } else {
      // Standing still (or nearly): brake becomes reverse.
      accel -= PHYSICS.reverseAccel * input.brake;
    }
  }
  car.speed += accel * dt;

  // Drag: quadratic-ish, plus rolling resistance.
  const dragK = PHYSICS.drag * (speedAbs / topSpeed) + PHYSICS.rollingDrag * 0.06;
  car.speed -= car.speed * dragK * dt;
  if (car.offTrack) {
    car.speed -= car.speed * PHYSICS.offTrackDrag * dt;
    if (car.speed > PHYSICS.offTrackMaxSpeed) {
      car.speed += (PHYSICS.offTrackMaxSpeed - car.speed) * Math.min(1, 3 * dt);
    }
  }
  if (car.speed < -PHYSICS.maxReverseSpeed) car.speed = -PHYSICS.maxReverseSpeed;

  // --- lateral: grip pulls the slide back to zero; drifting loosens it ---
  let grip = car.offTrack ? PHYSICS.offTrackGrip : PHYSICS.grip * def.grip;
  if (drifting) grip = PHYSICS.driftGrip;
  // Steering at speed feeds lateral slide (the start of a drift).
  car.slide += car.steer * speedAbs * 1.9 * dt * (drifting ? 1.6 : 1);
  car.slide -= car.slide * Math.min(1, grip * dt);
  if (Math.abs(car.slide) > 320) car.slide = Math.sign(car.slide) * 320;

  // --- integrate ---
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const px = -fy;
  const py = fx;
  car.x += (fx * car.speed + px * car.slide) * dt;
  car.y += (fy * car.speed + py * car.slide) * dt;

  car.throttle = input.throttle;
  car.brake = input.brake;
}

// Push two cars apart when their circles overlap, and trade a little speed.
// Cars are ~34px long, 18px wide; a 20px radius circle is a fair hitbox.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 34;
  if (d >= min || d < 0.001) return;
  const push = (min - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  // Scrub a little speed off both, more off the faster one.
  const avg = (a.speed + b.speed) / 2;
  a.speed = avg + (a.speed - avg) * 0.7;
  b.speed = avg + (b.speed - avg) * 0.7;
}
