// Track geometry: a closed Catmull-Rom loop through the config control
// points, sampled densely. Everything else (physics, AI, rendering) asks
// this module where the road is.

import { WORLD } from './config.js';

// Sample the closed Catmull-Rom spline. Returns points [{x, y}] plus, for
// each sample, the tangent angle and the cumulative distance along the loop.
export function buildTrack(points, samplesPerSegment = 48) {
  const n = points.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let j = 0; j < samplesPerSegment; j++) {
      const t = j / samplesPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      raw.push({
        x: 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        y: 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      });
    }
  }
  // Cumulative distance and tangent angle per sample.
  let total = 0;
  const samples = raw.map((p, i) => {
    const q = raw[(i + 1) % raw.length];
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const seg = Math.hypot(dx, dy);
    const s = { x: p.x, y: p.y, angle: Math.atan2(dy, dx), dist: total };
    total += seg;
    return s;
  });
  return { samples, length: total };
}

// Axis-aligned bounds of the track (for the minimap and decoration).
export function trackBounds(track) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of track.samples) {
    minX = Math.min(minX, s.x);
    minY = Math.min(minY, s.y);
    maxX = Math.max(maxX, s.x);
    maxY = Math.max(maxY, s.y);
  }
  return { minX, minY, maxX, maxY };
}

// Nearest sample to (x, y). The track is searched coarsely first (every
// 8th sample) then refined around the best hit — fast enough per frame.
export function nearestSample(track, x, y, hint = 0) {
  const samples = track.samples;
  const count = samples.length;
  let best = hint % count;
  let bestD = Infinity;
  // Coarse pass around the hint: check every 8th sample across the loop.
  for (let k = 0; k < count; k += 8) {
    const i = (hint + k) % count;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  // Refine in a window around the coarse best.
  for (let k = -12; k <= 12; k++) {
    const i = (best + k + count) % count;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const s = samples[best];
  // Signed lateral offset: positive is to the left of the direction of travel.
  const dx = x - s.x;
  const dy = y - s.y;
  const lateral = -dx * Math.sin(s.angle) + dy * Math.cos(s.angle);
  return { index: best, dist: s.dist, lateral, gap: Math.sqrt(bestD) };
}

// Progress along the loop (0..length) for a sample index, handling wrap.
export function progressAt(track, index) {
  return track.samples[((index % track.samples.length) + track.samples.length) % track.samples.length].dist;
}

// The racing line: the centerline smoothed laterally so AI cars cut
// corners slightly. Returns a point {x, y, angle} at progress d.
export function linePoint(track, d) {
  const count = track.samples.length;
  const step = track.length / count;
  const idx = Math.floor(d / step) % count;
  // Look ahead to smooth the corner: blend the point with one further on.
  const a = track.samples[idx];
  const b = track.samples[(idx + 6) % count];
  return {
    x: (a.x * 2 + b.x) / 3,
    y: (a.y * 2 + b.y) / 3,
    angle: a.angle,
  };
}

// Is (x, y) on the road? Returns 0 on the asphalt, 1 on the curb ring,
// 2 off the track entirely.
export function surfaceAt(track, x, y, hint = 0) {
  const near = nearestSample(track, x, y, hint);
  const half = WORLD.roadHalfWidth;
  const abs = Math.abs(near.lateral);
  if (abs <= half) return { kind: 0, near };
  if (abs <= half + WORLD.curbWidth) return { kind: 1, near };
  return { kind: 2, near };
}
