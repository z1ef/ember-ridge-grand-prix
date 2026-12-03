// Car physics and AI drivers for Ember Ridge GP.
//
// Arcade model on purpose: a forward speed, a steering angle and a lateral
// slide vector. Drift is the slide vector growing when the driver steers
// hard at speed; the renderer turns it into skid marks and smoke. All
// randomness comes from the seeded stream passed in — nothing here reads
// Math.random or the wall clock, so a fixed-step replay is deterministic.

export const CAR_LENGTH = 34;
export const CAR_WIDTH = 18;
export const CAR_RADIUS = 15;

// The three cars the player can pick. topSpeed is world units per second
// (about 2 units = 1 km/h on the speed readout), accel is units per s^2,
// grip scales steering authority and how fast a drift settles.
export const PLAYER_CARS = [
  { id: 'solar-flare', name: 'Solar Flare', color: '#ffd23f', topSpeed: 530, accel: 305, grip: 0.86, blurb: 'Top speed · loose tail' },
  { id: 'ember', name: 'Ember', color: '#ff5a3c', topSpeed: 495, accel: 325, grip: 0.96, blurb: 'Balanced · easy to drive' },
  { id: 'dusk-runner', name: 'Dusk Runner', color: '#7ec8ff', topSpeed: 465, accel: 345, grip: 1.08, blurb: 'Grip · corners flat out' },
];

// The five AI rivals. skill scales their target speed; wobble is how much
// their steering wanders off the racing line.
export const AI_DRIVERS = [
  { name: 'Vega', color: '#ff7ad9', skill: 0.985, wobble: 0.010 },
  { name: 'Orion', color: '#9dff57', skill: 0.965, wobble: 0.014 },
  { name: 'Lyra', color: '#c792ff', skill: 0.945, wobble: 0.018 },
  { name: 'Comet', color: '#ff9f43', skill: 0.925, wobble: 0.022 },
  { name: 'Nova', color: '#5fe8e0', skill: 0.905, wobble: 0.026 },
];

const TAU = Math.PI * 2;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Shortest signed angle from a to b, in (-PI, PI].
export function angleDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d <= -Math.PI) d += TAU;
  return d;
}

export class Car {
  constructor(opts) {
    this.name = opts.name;
    this.color = opts.color;
    this.isPlayer = !!opts.isPlayer;
    this.topSpeed = opts.topSpeed;
    this.accel = opts.accel;
    this.grip = opts.grip;
    this.skill = opts.skill ?? 1;
    this.wobble = opts.wobble ?? 0;
    this.x = opts.x;
    this.y = opts.y;
    this.angle = opts.angle;
    this.speed = 0;
    this.slideX = 0;
    this.slideY = 0;
    this.steer = 0;
    this.drifting = false;
    this.driftTime = 0;
    this.offTrack = false;
    this.nearestIndex = 0;
    this.progress = 0;
    this.lastProgress = 0;
    this.totalProgress = 0;
    this.lap = 1;
    this.lapsDone = 0;
    this.lapStart = 0;
    this.lapTimes = [];
    this.bestLap = null;
    this.finished = false;
    this.finishTime = null;
    this.position = 1;
    this.skid = 0; // 0..1, how hard the tyres are sliding this step
    this.wobblePhase = 0;
  }

  // One fixed step. input: { throttle 0..1, brake 0..1, steer -1..1 }.
  // Returns nothing; reads track for off-track drag and lap progress.
  step(dt, input, track) {
    const grip = this.grip;
    // Steering: full lock at low speed, less as speed rises; drift lets the
    // tail come round faster.
    const speedFactor = clamp(Math.abs(this.speed) / 260, 0.12, 1);
    const steerTarget = clamp(input.steer, -1, 1);
    this.steer += (steerTarget - this.steer) * Math.min(1, dt * 10);
    const maxTurn = 2.9 * grip * (this.drifting ? 1.35 : 1);
    const turn = this.steer * maxTurn * (this.speed >= 0 ? 1 : -1) * (0.55 + 0.45 * (1 - speedFactor * 0.6));
    this.angle += turn * dt * clamp(Math.abs(this.speed) / 60, 0, 1);

    // Longitudinal: engine, brakes, reverse, drag.
    const offTrackCap = this.offTrack ? 0.42 : 1;
    const top = this.topSpeed * offTrackCap;
    if (input.throttle > 0 && this.speed < top) {
      this.speed += this.accel * input.throttle * dt * (1 - (this.speed / (top * 1.15)) * 0.55);
    }
    if (input.brake > 0) {
      if (this.speed > 8) this.speed -= 620 * input.brake * dt;
      else this.speed -= 150 * input.brake * dt; // reverse, capped below
    }
    this.speed -= this.speed * 0.22 * dt; // rolling drag
    if (this.offTrack) this.speed -= this.speed * 1.1 * dt; // grass/gravel drag
    if (this.speed < -70) this.speed = -70;
    if (this.speed > top * 1.08) this.speed = top * 1.08;

    // Drift: hard steering at speed feeds the lateral slide; the slide
    // decays with grip, and while it lasts the car leaves skid marks.
    const wantDrift = Math.abs(this.steer) > 0.68 && Math.abs(this.speed) > 185;
    if (wantDrift) {
      this.driftTime += dt;
      this.drifting = this.driftTime > 0.12;
    } else {
      this.driftTime = Math.max(0, this.driftTime - dt * 2.5);
      if (this.driftTime <= 0) this.drifting = false;
    }
    const slideGain = this.drifting ? 0.9 : 0.12;
    const perpX = -Math.sin(this.angle);
    const perpY = Math.cos(this.angle);
    const lateral = this.slideX * perpX + this.slideY * perpY;
    const targetLateral = this.drifting ? this.steer * this.speed * 0.42 : 0;
    const newLateral = lateral + (targetLateral - lateral) * Math.min(1, dt * slideGain * 6);
    const forward = this.slideX * Math.cos(this.angle) + this.slideY * Math.sin(this.angle);
    this.slideX = Math.cos(this.angle) * forward + perpX * newLateral;
    this.slideY = Math.sin(this.angle) * forward + perpY * newLateral;
    // Slide decays with grip; a grippy car settles faster.
    const decay = Math.exp(-dt * (this.drifting ? 0.9 : 3.2) * grip);
    this.slideX *= decay;
    this.slideY *= decay;
    this.skid = clamp(Math.abs(newLateral) / 130, 0, 1);

    this.x += (Math.cos(this.angle) * this.speed + this.slideX) * dt;
    this.y += (Math.sin(this.angle) * this.speed + this.slideY) * dt;

    // Track position, off-track state and lap counting.
    const near = track.nearest(this.x, this.y, this.nearestIndex);
    this.nearestIndex = near.index;
    this.offTrack = near.dist > track.halfWidth - 6;
    const prev = this.progress;
    this.progress = near.progress;
    let dProgress = this.progress - prev;
    if (dProgress < -track.length / 2) dProgress += track.length; // crossed the line forward
    else if (dProgress > track.length / 2) dProgress -= track.length; // crossed it backwards
    if (Math.abs(dProgress) < track.length / 4) this.totalProgress += dProgress;
  }

  // Call once per step after step(): returns the lap time when a lap is
  // completed this step, else null. raceTime is the race clock in seconds.
  lapCheck(track, raceTime, totalLaps) {
    const crossed = this.totalProgress >= this.lapsDone * track.length + track.length;
    if (!crossed || this.finished) return null;
    this.lapsDone += 1;
    const lapTime = raceTime - this.lapStart;
    this.lapStart = raceTime;
    this.lapTimes.push(lapTime);
    if (this.bestLap === null || lapTime < this.bestLap) this.bestLap = lapTime;
    this.lap = Math.min(this.lapsDone + 1, totalLaps);
    if (this.lapsDone >= totalLaps) {
      this.finished = true;
      this.finishTime = raceTime;
    }
    return lapTime;
  }
}

// Push overlapping cars apart and trade a little speed, arcade style.
export function resolveCollisions(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = CAR_RADIUS * 2 - 2;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const avg = (a.speed + b.speed) / 2;
        a.speed = a.speed * 0.92 + avg * 0.08;
        b.speed = b.speed * 0.92 + avg * 0.08;
      }
    }
  }
}

// Rank cars by total progress (finished cars first, by finish time).
export function rankCars(cars) {
  const order = cars.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  order.forEach((car, i) => {
    car.position = i + 1;
  });
  return order;
}

// AI input for one step. The driver aims at a point ahead on the racing
// line, slows for corners, and rubber-bands gently to the player's pace so
// the pack stays together without looking scripted.
export function aiInput(car, track, rng, dt, playerTotal, raceTime) {
  car.wobblePhase += dt;
  const lookAhead = 150 + Math.abs(car.speed) * 0.55;
  const ahead = track.pointAt(car.progress + lookAhead);
  const wobble = Math.sin(car.wobblePhase * 1.7 + car.skill * 9) * car.wobble;
  const targetAngle = Math.atan2(ahead.y - car.y, ahead.x - car.x) + wobble;
  const steer = clamp(angleDiff(car.angle, targetAngle) * 2.2, -1, 1);

  // Corner ahead? Measure how much the track turns over the next stretch
  // and cap the target speed accordingly.
  const near = track.pointAt(car.progress + 60);
  const far = track.pointAt(car.progress + 260);
  const turn = Math.abs(angleDiff(near.angle, far.angle));
  let targetSpeed = car.topSpeed * car.skill;
  if (turn > 0.5) targetSpeed = Math.min(targetSpeed, 300);
  else if (turn > 0.9) targetSpeed = Math.min(targetSpeed, 210);
  else if (turn > 1.4) targetSpeed = Math.min(targetSpeed, 150);
  // Rubber band: up to +/-6% around the player's pace.
  if (playerTotal !== null && playerTotal !== undefined) {
    const gap = playerTotal - car.totalProgress;
    targetSpeed *= clamp(1 + gap / track.length / 3, 0.94, 1.06);
  }
  if (car.offTrack) targetSpeed = Math.min(targetSpeed, 200);
  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 25 ? 1 : 0;
  return { throttle, brake, steer };
}
