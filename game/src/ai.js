// AI rivals: follow the racing line, brake for corners, overtake with a
// lateral offset, and rubber-band gently so the field stays close.

import { linePoint } from './track.js';

export function makeRival(def, skill, aggression, laneOffset, seed = 1) {
  // The wobble phase comes from a seeded value, never Math.random, so a
  // scripted run of the race is reproducible from the race seed alone.
  let s = (seed >>> 0) || 1;
  s = (Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5) | 0;
  const phase = ((s >>> 0) / 4294967296) * Math.PI * 2;
  return {
    def,
    skill, // 0..1, scales target speed
    aggression, // 0..1, how eagerly it moves off-line to pass
    laneOffset, // preferred lateral offset from the centerline
    targetSpeed: 0,
    wobble: phase,
  };
}

// Steer toward a point ahead on the racing line, at the given lateral offset.
function steerToward(car, tx, ty) {
  const dx = tx - car.x;
  const dy = ty - car.y;
  const want = Math.atan2(dy, dx);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.max(-1, Math.min(1, diff * 2.2));
}

// Curvature ahead: how much the track turns in the next stretch, as the
// angle change per metre. Used to pick a cornering speed.
function curvatureAhead(track, progress, lookAhead) {
  const count = track.samples.length;
  const step = track.length / count;
  const i0 = Math.floor(progress / step) % count;
  const ahead = Math.floor((progress + lookAhead) / step) % count;
  let turn = track.samples[ahead].angle - track.samples[i0].angle;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  return Math.abs(turn) / Math.max(1, lookAhead);
}

// One AI decision step. Returns an input like the player's {throttle,
// brake, steer, handbrake}. `others` are the other cars, for overtaking.
export function aiInput(rival, car, track, dt, playerProgress, others) {
  const topSpeed = car.def.topSpeed * (0.88 + 0.12 * rival.skill);
  // Rubber-band: a rival far behind the player gets a little extra pace,
  // one far ahead eases off — the field stays close for a whole race.
  const gap = playerProgress - car.progress;
  const band = Math.max(-0.06, Math.min(0.06, gap / 4000));
  const pace = topSpeed * (1 + band);

  // Corner speed: slow for what is coming, not just what is under the car.
  const look = 260 + Math.abs(car.speed) * 0.55;
  const curve = curvatureAhead(track, car.progress, look);
  const cornerSpeed = Math.min(pace, 700 / (1 + curve * 900) + 180);
  rival.targetSpeed = cornerSpeed;

  // Aim point: ahead on the racing line, offset to this rival's lane.
  const aimD = car.progress + 90 + Math.abs(car.speed) * 0.45;
  const aim = linePoint(track, aimD);
  const nx = -Math.sin(aim.angle);
  const ny = Math.cos(aim.angle);

  // Overtake: if a car is close ahead, shift to the freer side.
  let offset = rival.laneOffset;
  for (const other of others) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
    const side = -dx * Math.sin(car.angle) + dy * Math.cos(car.angle);
    if (ahead > 0 && ahead < 130 && Math.abs(side) < 46) {
      offset = side >= 0 ? -26 * rival.aggression - 8 : 26 * rival.aggression + 8;
    }
  }
  // A little human wobble so rivals don't look glued to the line.
  rival.wobble += dt * 0.9;
  offset += Math.sin(rival.wobble) * 5;

  const tx = aim.x + nx * offset;
  const ty = aim.y + ny * offset;
  const steer = steerToward(car, tx, ty);

  const input = { throttle: 0, brake: 0, steer, handbrake: false };
  if (car.speed < cornerSpeed) {
    input.throttle = 1;
  } else if (car.speed > cornerSpeed * 1.06) {
    input.brake = Math.min(1, (car.speed - cornerSpeed) / 120);
  } else {
    input.throttle = 0.35;
  }
  // Drift the tightest corners: handbrake when the turn ahead is sharp.
  if (curve > 0.0045 && car.speed > 300 && Math.abs(steer) > 0.55) {
    input.handbrake = true;
  }
  return input;
}
