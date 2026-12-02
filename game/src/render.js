// All canvas drawing: the world (ground, track, decor, cars, skid marks,
// smoke), the HUD (lap counter, speed readout, minimap, timers), the title
// menu and the results screen.

import { CARS, TRACKS, WORLD, KMH_PER_PXS } from './config.js';
import { buildTrack, nearestSample, trackBounds } from './track.js';
import { makeRng, range } from './rng.js';
import { formatTime, formatKmh, playerPosition } from './race.js';

// ---- decoration: seeded, placed only where the road is not ----
export function buildDecor(track, seed) {
  const rng = makeRng(seed);
  const b = track.bounds;
  const decor = { trees: [], tires: [], stands: [], flags: [], rocks: [] };
  const margin = 90;
  // Scatter trees and rocks, rejecting anything near the road.
  for (let i = 0; i < 260; i++) {
    const x = range(rng, b.minX - 260, b.maxX + 260);
    const y = range(rng, b.minY - 260, b.maxY + 260);
    const near = nearestSample(track, x, y);
    if (near.gap < WORLD.roadHalfWidth + margin) continue;
    const r = rng();
    if (r < 0.62) {
      decor.trees.push({ x, y, s: range(rng, 13, 26), hue: rng() });
    } else if (r < 0.8) {
      decor.rocks.push({ x, y, s: range(rng, 6, 14) });
    }
  }
  // Tire stacks guarding the outside of corners: sample the track, keep
  // spots where the direction changes a lot.
  const samples = track.samples;
  for (let i = 0; i < samples.length; i += 6) {
    const a = samples[(i - 10 + samples.length) % samples.length].angle;
    const c = samples[(i + 10) % samples.length].angle;
    let turn = c - a;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    if (Math.abs(turn) > 0.5) {
      const s = samples[i];
      const side = turn > 0 ? 1 : -1;
      const nx = -Math.sin(s.angle) * side;
      const ny = Math.cos(s.angle) * side;
      decor.tires.push({
        x: s.x + nx * (WORLD.roadHalfWidth + 26),
        y: s.y + ny * (WORLD.roadHalfWidth + 26),
        n: 3,
      });
    }
  }
  // Grandstands along the start straight, outside the road.
  const s0 = samples[0];
  const nx = -Math.sin(s0.angle);
  const ny = Math.cos(s0.angle);
  decor.stands.push({ x: s0.x + nx * 150, y: s0.y + ny * 150, angle: s0.angle });
  decor.stands.push({ x: s0.x - nx * 150, y: s0.y - ny * 150, angle: s0.angle });
  // Flags near the start line.
  for (let i = -2; i <= 2; i++) {
    const s = samples[(i * 4 + samples.length) % samples.length];
    decor.flags.push({ x: s.x + nx * 62, y: s.y + ny * 62, phase: i });
    decor.flags.push({ x: s.x - nx * 62, y: s.y - ny * 62, phase: i + 0.5 });
  }
  return decor;
}

// ---- camera ----
function cameraFor(race, vw, vh) {
  const p = race.player;
  const speedRatio = Math.min(1, Math.abs(p.speed) / p.def.topSpeed);
  const base = Math.min(vw / 850, vh / 560);
  const zoom = base * (1 - speedRatio * 0.16);
  const look = 60 + speedRatio * 90;
  return {
    x: p.x + Math.cos(p.angle) * look,
    y: p.y + Math.sin(p.angle) * look,
    zoom,
  };
}

// ---- car shape ----
function drawCar(ctx, car, isPlayer, time) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  const body = car.def.color;
  const dark = car.def.dark || '#222';
  const accent = car.def.accent || '#fff';

  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  roundRect(ctx, -17, -9, 38, 20, 7);
  ctx.fill();

  // Wheels: front pair steers with the car.
  ctx.fillStyle = '#14161a';
  const steer = (car.steer || 0) * 0.42;
  wheel(ctx, 9, -11, steer);
  wheel(ctx, 9, 11, steer);
  wheel(ctx, -11, -11, 0);
  wheel(ctx, -11, 11, 0);

  // Body: nose taper via a path.
  ctx.beginPath();
  ctx.moveTo(21, 0);
  ctx.lineTo(15, -10);
  ctx.lineTo(-14, -11);
  ctx.quadraticCurveTo(-20, -11, -20, -6);
  ctx.lineTo(-20, 6);
  ctx.quadraticCurveTo(-20, 11, -14, 11);
  ctx.lineTo(15, 10);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.stroke();

  // Nose stripe and roof.
  ctx.fillStyle = accent;
  ctx.fillRect(8, -2.5, 11, 5);
  ctx.fillStyle = dark;
  roundRect(ctx, -6, -7.5, 15, 15, 4);
  ctx.fill();
  // Windshield + rear window.
  ctx.fillStyle = 'rgba(180,220,255,0.85)';
  ctx.fillRect(7, -6.5, 3.5, 13);
  ctx.fillRect(-7.5, -6.5, 3, 13);
  // Rear wing.
  ctx.fillStyle = dark;
  ctx.fillRect(-21, -12, 4, 24);
  // Headlights.
  ctx.fillStyle = '#fff8c9';
  ctx.fillRect(19.5, -7, 2, 3.5);
  ctx.fillRect(19.5, 3.5, 2, 3.5);

  if (isPlayer) {
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(21, 0);
    ctx.lineTo(15, -10);
    ctx.lineTo(-14, -11);
    ctx.quadraticCurveTo(-20, -11, -20, -6);
    ctx.lineTo(-20, 6);
    ctx.quadraticCurveTo(-20, 11, -14, 11);
    ctx.lineTo(15, 10);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

function wheel(ctx, x, y, steer) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(steer);
  ctx.fillRect(-5, -2.5, 10, 5);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---- world ----
function drawWorld(ctx, race, decor, time, view) {
  const { track } = race;
  const def = track.def;
  const samples = track.samples;
  const half = WORLD.roadHalfWidth;

  // Ground.
  ctx.fillStyle = def.ground;
  ctx.fillRect(-800, -800, 4200, 3400);
  // Mown patches for texture, spread across the track's bounds.
  const b = trackBounds(track);
  ctx.fillStyle = def.groundDark;
  ctx.globalAlpha = 0.4;
  for (let i = 0; i < 16; i++) {
    const a = (i * 2.399) % (Math.PI * 2);
    const x = (b.minX + b.maxX) / 2 + Math.cos(a) * ((b.maxX - b.minX) / 2) * (0.35 + (i % 5) * 0.13);
    const y = (b.minY + b.maxY) / 2 + Math.sin(a) * ((b.maxY - b.minY) / 2) * (0.35 + (i % 4) * 0.15);
    ctx.beginPath();
    ctx.ellipse(x, y, 240, 150, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Trees and rocks.
  for (const t of decor.trees) {
    ctx.fillStyle = t.hue > 0.5 ? '#2c6b34' : '#3a7d3f';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    ctx.beginPath();
    ctx.arc(t.x + t.s * 0.25, t.y + t.s * 0.3, t.s * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5d4023';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.s * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const r of decor.rocks) {
    ctx.fillStyle = '#8d8d84';
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.s, 0, Math.PI * 2);
    ctx.fill();
  }

  // Grandstands.
  for (const st of decor.stands) {
    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.rotate(st.angle);
    ctx.fillStyle = '#c9c2b4';
    roundRect(ctx, -70, -26, 140, 52, 6);
    ctx.fill();
    ctx.fillStyle = '#7a7468';
    for (let i = 0; i < 4; i++) ctx.fillRect(-64, -20 + i * 11, 128, 5);
    // Crowd dots.
    const cols = ['#e8442e', '#ffd23c', '#3c8cff', '#f5f0e6', '#2fae5f'];
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath();
      ctx.arc(-60 + (i % 10) * 13, -18 + Math.floor(i / 10) * 11, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Road ribbon: outer asphalt, then edge lines, then curbs at corners.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(samples[0].x, samples[0].y);
    for (let i = 1; i < samples.length; i++) ctx.lineTo(samples[i].x, samples[i].y);
    ctx.closePath();
  };
  ctx.strokeStyle = def.road;
  ctx.lineWidth = half * 2;
  path();
  ctx.stroke();
  // Edge lines.
  ctx.strokeStyle = def.roadEdge;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([]);
  path();
  ctx.stroke();
  // Center dashes.
  ctx.strokeStyle = 'rgba(245,240,230,0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  path();
  ctx.stroke();
  ctx.setLineDash([]);

  // Red/white curbs on the outside of corners.
  ctx.lineWidth = WORLD.curbWidth;
  for (let i = 0; i < samples.length; i += 4) {
    const a = samples[(i - 8 + samples.length) % samples.length].angle;
    const c = samples[(i + 8) % samples.length].angle;
    let turn = c - a;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    if (Math.abs(turn) < 0.28) continue;
    const s = samples[i];
    const side = turn > 0 ? 1 : -1;
    const nx = -Math.sin(s.angle) * side;
    const ny = Math.cos(s.angle) * side;
    ctx.strokeStyle = (Math.floor(i / 4) % 2 === 0) ? def.curbA : def.curbB;
    ctx.beginPath();
    ctx.moveTo(s.x + nx * (half + 2), s.y + ny * (half + 2));
    ctx.lineTo(samples[(i + 4) % samples.length].x + nx * (half + 2), samples[(i + 4) % samples.length].y + ny * (half + 2));
    ctx.stroke();
  }

  // Tire stacks.
  for (const t of decor.tires) {
    for (let k = 0; k < t.n; k++) {
      ctx.fillStyle = k % 2 ? '#c22e1f' : '#e8e4da';
      ctx.beginPath();
      ctx.arc(t.x + (k - 1) * 13, t.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#222';
      ctx.beginPath();
      ctx.arc(t.x + (k - 1) * 13, t.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Start/finish line: checkered band across the road at sample 0.
  const s0 = samples[0];
  const fx = Math.cos(s0.angle);
  const fy = Math.sin(s0.angle);
  const px = -fy;
  const py = fx;
  for (let r = -2; r < 2; r++) {
    for (let c = 0; c < 8; c++) {
      const along = r * 9;
      const across = -half + c * (half * 2) / 8;
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#f5f0e6';
      ctx.fillRect(s0.x + fx * along + px * across, s0.y + fy * along + py * across, 9, (half * 2) / 8 + 1);
    }
  }
  // Start gantry: two posts and a banner over the line.
  ctx.fillStyle = '#22242a';
  ctx.fillRect(s0.x + px * (-half - 16), s0.y + py * (-half - 16), 8, 8);
  ctx.fillRect(s0.x + px * (half + 8), s0.y + py * (half + 8), 8, 8);
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(s0.angle);
  ctx.fillStyle = '#1d1f26';
  ctx.fillRect(-4, -half - 14, 8, half * 2 + 28);
  ctx.fillStyle = '#ffd23c';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.rotate(Math.PI / 2);
  ctx.fillText('EMBER RIDGE GP', 0, 0);
  ctx.restore();
  ctx.restore();

  // Flags wave near the line.
  for (const f of decor.flags) {
    const wave = Math.sin(time * 5 + f.phase * 2.4) * 3;
    ctx.strokeStyle = '#d8d2c2';
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(f.x, f.y - 26);
    ctx.stroke();
    ctx.fillStyle = f.phase % 1 === 0 ? '#e8442e' : '#ffd23c';
    ctx.beginPath();
    ctx.moveTo(f.x, f.y - 26);
    ctx.lineTo(f.x + 16, f.y - 22 + wave);
    ctx.lineTo(f.x, f.y - 17);
    ctx.closePath();
    ctx.fill();
  }

  // Skid marks.
  ctx.strokeStyle = 'rgba(20,18,16,0.55)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (const s of race.skids) {
    ctx.globalAlpha = Math.min(1, s.life / 3);
    ctx.beginPath();
    ctx.moveTo(s.x - Math.cos(s.angle) * 7, s.y - Math.sin(s.angle) * 7);
    ctx.lineTo(s.x + Math.cos(s.angle) * 7, s.y + Math.sin(s.angle) * 7);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Smoke.
  for (const p of race.smoke) {
    ctx.fillStyle = `rgba(235,235,230,${(p.life / p.max) * 0.5})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cars, backmarkers first so the player draws on top.
  const order = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  // HUD rectangles (screen space) a name tag must not sit under.
  const hudRects = view ? [
    { x: 16, y: 14, w: 250, h: 64 },
    { x: view.vw - 266, y: 14, w: 250, h: 64 },
    { x: view.vw - 216, y: view.vh - 96, w: 200, h: 80 },
    { x: 16, y: view.vh - 156, w: 190, h: 140 },
  ] : [];
  const underHud = (car) => {
    if (!view) return false;
    const sx = (car.x - view.cam.x) * view.cam.zoom + view.vw / 2;
    const sy = (car.y - 30 - view.cam.y) * view.cam.zoom + view.vh / 2;
    return hudRects.some((r) => sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h);
  };
  for (const car of order) {
    drawCar(ctx, car, !!car.isPlayer, time);
    // Name tag over rivals (skipped where a HUD panel would cover it).
    if (!car.isPlayer && !underHud(car)) {
      ctx.save();
      ctx.translate(car.x, car.y - 30);
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const w = ctx.measureText(car.name).width + 12;
      ctx.fillStyle = 'rgba(10,10,14,0.65)';
      roundRect(ctx, -w / 2, -9, w, 17, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(car.name, 0, 3.5);
      ctx.restore();
    }
  }
}

// ---- HUD ----
function drawHud(ctx, race, vw, vh, time) {
  const player = race.player;
  const pos = playerPosition(race);
  const lap = Math.min(player.lap, WORLD.laps);
  const kmh = formatKmh(player.speed);

  ctx.textBaseline = 'alphabetic';

  // Top-left: lap + position pill.
  pill(ctx, 16, 14, 250, 64, 'rgba(10,10,16,0.62)');
  ctx.fillStyle = '#ffd23c';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${lap}/${WORLD.laps}`, 30, 42);
  ctx.fillStyle = '#fff';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillText(`P${pos}/6`, 30, 68);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(race.track.def.name.toUpperCase(), 130, 42);
  ctx.fillText(formatTime(race.raceTime), 130, 68);

  // Top-right: lap times.
  pill(ctx, vw - 266, 14, 250, 64, 'rgba(10,10,16,0.62)');
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('LAST', vw - 176, 36);
  ctx.fillText('BEST', vw - 176, 60);
  ctx.fillStyle = '#fff';
  ctx.font = '700 15px system-ui, monospace';
  const lastLap = race.lapTimes.length ? race.lapTimes[race.lapTimes.length - 1] : null;
  ctx.fillText(formatTime(lastLap), vw - 30, 36);
  ctx.fillText(formatTime(race.bestLap || null), vw - 30, 60);
  ctx.textAlign = 'left';

  // Bottom-right: big speed readout.
  pill(ctx, vw - 216, vh - 96, 200, 80, 'rgba(10,10,16,0.62)');
  ctx.fillStyle = '#fff';
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(kmh), vw - 66, vh - 42);
  ctx.fillStyle = '#ffd23c';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('km/h', vw - 30, vh - 42);
  ctx.textAlign = 'left';
  // Speed bar under the number.
  const ratio = Math.min(1, Math.abs(player.speed) / player.def.topSpeed);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  roundRect(ctx, vw - 200, vh - 32, 168, 8, 4);
  ctx.fill();
  ctx.fillStyle = player.offTrack ? '#e8442e' : '#2fae5f';
  roundRect(ctx, vw - 200, vh - 32, 168 * ratio, 8, 4);
  ctx.fill();

  // Bottom-left: minimap.
  drawMinimap(ctx, race, 16, vh - 156, 190, 140);

  // Off-track warning.
  if (player.offTrack && race.state === 'racing') {
    ctx.fillStyle = '#ff5a3c';
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('OFF TRACK — SLOWING DOWN', vw / 2, vh - 48);
    ctx.textAlign = 'left';
  }

  // Center message (LAP 2, FINAL LAP).
  if (race.message && race.raceTime < race.messageUntil) {
    ctx.fillStyle = 'rgba(10,10,16,0.55)';
    const w = ctx.measureText(race.message).width + 60;
    pill(ctx, vw / 2 - 130, 110, 260, 56, 'rgba(10,10,16,0.55)');
    ctx.fillStyle = '#ffd23c';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(race.message, vw / 2, 148);
    ctx.textAlign = 'left';
  }

  // Countdown lights.
  if (race.state === 'countdown') {
    const n = Math.ceil(race.countdown);
    for (let i = 0; i < 3; i++) {
      const x = vw / 2 - 70 + i * 70;
      const y = 190;
      ctx.beginPath();
      ctx.arc(x, y, 26, 0, Math.PI * 2);
      ctx.fillStyle = i < n ? '#e8442e' : 'rgba(255,255,255,0.25)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GET READY', vw / 2, 250);
    ctx.textAlign = 'left';
  }

  // GO flash.
  if (race.state === 'racing' && race.raceTime < 0.9) {
    ctx.fillStyle = '#2fae5f';
    ctx.font = '800 54px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GO!', vw / 2, 250);
    ctx.textAlign = 'left';
  }

  // Paused.
  if (race.paused) {
    ctx.fillStyle = 'rgba(8,8,12,0.6)';
    ctx.fillRect(0, 0, vw, vh);
    ctx.fillStyle = '#fff';
    ctx.font = '800 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', vw / 2, vh / 2 - 10);
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillText('Press P to resume · R to restart', vw / 2, vh / 2 + 26);
    ctx.textAlign = 'left';
  }
}

function pill(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
}

function drawMinimap(ctx, race, x, y, w, h) {
  pill(ctx, x, y, w, h, 'rgba(10,10,16,0.62)');
  const b = race.track.bounds;
  const pad = 14;
  const sx = (w - pad * 2) / (b.maxX - b.minX);
  const sy = (h - pad * 2) / (b.maxY - b.minY);
  const s = Math.min(sx, sy);
  const ox = x + pad + ((w - pad * 2) - (b.maxX - b.minX) * s) / 2;
  const oy = y + pad + ((h - pad * 2) - (b.maxY - b.minY) * s) / 2;
  const px = (wx) => ox + (wx - b.minX) * s;
  const py = (wy) => oy + (wy - b.minY) * s;
  ctx.beginPath();
  const samples = race.track.samples;
  ctx.moveTo(px(samples[0].x), py(samples[0].y));
  for (let i = 4; i < samples.length; i += 4) ctx.lineTo(px(samples[i].x), py(samples[i].y));
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = race.track.def.road;
  ctx.lineWidth = 3;
  ctx.stroke();
  // Start line tick.
  const s0 = samples[0];
  ctx.fillStyle = '#ffd23c';
  ctx.fillRect(px(s0.x) - 3, py(s0.y) - 3, 6, 6);
  // Cars.
  for (const car of race.cars) {
    ctx.fillStyle = car.isPlayer ? '#fff' : car.def.color;
    ctx.beginPath();
    ctx.arc(px(car.x), py(car.y), car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(race.track.def.name.toUpperCase(), x + 10, y + 14);
}

// ---- title menu ----
export function titleLayout(vw, vh) {
  const cardW = 300;
  const gap = 24;
  const totalW = cardW * 3 + gap * 2;
  const x0 = (vw - totalW) / 2;
  return {
    trackCards: TRACKS.map((t, i) => ({
      x: x0 + i * (cardW + gap), y: 218, w: cardW, h: 210, index: i,
    })),
    carCards: CARS.map((c, i) => ({
      x: x0 + i * (cardW + gap), y: 458, w: cardW, h: 92, index: i,
    })),
    start: { x: vw / 2 - 150, y: 580, w: 300, h: 64 },
    helpY: 668,
  };
}

function drawTrackPreview(ctx, trackDef, x, y, w, h) {
  const track = buildTrack(trackDef.points, 24);
  const b = trackBounds(track);
  const pad = 16;
  const s = Math.min((w - pad * 2) / (b.maxX - b.minX), (h - pad * 2) / (b.maxY - b.minY));
  const ox = x + pad + ((w - pad * 2) - (b.maxX - b.minX) * s) / 2;
  const oy = y + pad + ((h - pad * 2) - (b.maxY - b.minY) * s) / 2;
  ctx.beginPath();
  ctx.moveTo(ox + (track.samples[0].x - b.minX) * s, oy + (track.samples[0].y - b.minY) * s);
  for (let i = 1; i < track.samples.length; i++) {
    ctx.lineTo(ox + (track.samples[i].x - b.minX) * s, oy + (track.samples[i].y - b.minY) * s);
  }
  ctx.closePath();
  ctx.strokeStyle = '#f5f0e6';
  ctx.lineWidth = 10;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = trackDef.road;
  ctx.lineWidth = 7;
  ctx.stroke();
}

export function drawTitle(ctx, race, vw, vh, mouse) {
  // Sunset gradient sky.
  const g = ctx.createLinearGradient(0, 0, 0, vh);
  g.addColorStop(0, '#2b1a4e');
  g.addColorStop(0.55, '#c94b6d');
  g.addColorStop(1, '#ff7a3c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, vw, vh);
  // Sun.
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath();
  ctx.arc(vw - 190, 120, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,210,60,0.25)';
  ctx.beginPath();
  ctx.arc(vw - 190, 120, 78, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = '800 64px system-ui, sans-serif';
  ctx.fillText('EMBER RIDGE GP', vw / 2, 92);
  ctx.fillStyle = '#ffd23c';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillText('SUNSET CIRCUIT RACING  ·  3 LAPS  ·  6 CARS  ·  KEYBOARD + MOUSE', vw / 2, 128);
  ctx.textAlign = 'left';

  const layout = titleLayout(vw, vh);
  ctx.fillStyle = '#fff';
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText('CHOOSE A TRACK', layout.trackCards[0].x, 206);

  for (const card of layout.trackCards) {
    const t = TRACKS[card.index];
    const selected = race.selectedTrack === card.index;
    const hover = mouse.x >= card.x && mouse.x <= card.x + card.w && mouse.y >= card.y && mouse.y <= card.y + card.h;
    ctx.fillStyle = selected ? 'rgba(255,210,60,0.16)' : 'rgba(10,10,16,0.45)';
    roundRect(ctx, card.x, card.y, card.w, card.h, 14);
    ctx.fill();
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.strokeStyle = selected ? '#ffd23c' : hover ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.25)';
    ctx.stroke();
    drawTrackPreview(ctx, t, card.x + 10, card.y + 10, card.w - 20, 118);
    ctx.fillStyle = '#fff';
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(t.name, card.x + card.w / 2, card.y + 158);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(`${t.difficulty}  ·  ${t.tagline}`, card.x + card.w / 2, card.y + 182, card.w - 20);
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = '#fff';
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText('CHOOSE YOUR CAR', layout.carCards[0].x, 446);
  for (const card of layout.carCards) {
    const c = CARS[card.index];
    const selected = race.selectedCar === card.index;
    const hover = mouse.x >= card.x && mouse.x <= card.x + card.w && mouse.y >= card.y && mouse.y <= card.y + card.h;
    ctx.fillStyle = selected ? 'rgba(255,210,60,0.16)' : 'rgba(10,10,16,0.45)';
    roundRect(ctx, card.x, card.y, card.w, card.h, 14);
    ctx.fill();
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.strokeStyle = selected ? '#ffd23c' : hover ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.25)';
    ctx.stroke();
    // Car swatch (top-down mini car).
    ctx.save();
    ctx.translate(card.x + 44, card.y + 46);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = c.color;
    roundRect(ctx, -16, -9, 34, 18, 6);
    ctx.fill();
    ctx.fillStyle = c.dark;
    roundRect(ctx, -5, -7, 13, 14, 3);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillText(c.name, card.x + 78, card.y + 36);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText(`Top ${Math.round(c.topSpeed * KMH_PER_PXS)} km/h  ·  ${c.blurb}`, card.x + 78, card.y + 58, card.w - 90);
  }

  // Start button.
  const b = layout.start;
  const hoverStart = mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h;
  ctx.fillStyle = hoverStart ? '#ffdf5e' : '#ffd23c';
  roundRect(ctx, b.x, b.y, b.w, b.h, 14);
  ctx.fill();
  ctx.fillStyle = '#231a05';
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('START RACE  ▶', vw / 2, b.y + 41);
  ctx.textAlign = 'left';

  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Drive: ↑ / W accelerate · ↓ / S brake & reverse · ← → steer · SPACE drift · P pause · M mute · R restart', vw / 2, layout.helpY);
  ctx.textAlign = 'left';
}

// ---- results ----
export function resultsLayout(vw, vh) {
  return {
    again: { x: vw / 2 - 320, y: vh - 108, w: 300, h: 56 },
    change: { x: vw / 2 + 20, y: vh - 108, w: 300, h: 56 },
  };
}

export function drawResults(ctx, race, vw, vh, mouse) {
  ctx.fillStyle = 'rgba(8,8,14,0.72)';
  ctx.fillRect(0, 0, vw, vh);
  const rows = race.results || [];
  const tableW = 560;
  const x0 = vw / 2 - tableW / 2;
  const y0 = 150;
  const rowH = 52;

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23c';
  ctx.font = '800 44px system-ui, sans-serif';
  const playerRow = rows.find((r) => r.isPlayer);
  ctx.fillText(playerRow && playerRow.place === 1 ? 'YOU WIN!' : 'RACE COMPLETE', vw / 2, 96);
  ctx.fillStyle = '#fff';
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillText(
    `${race.track.def.name}  ·  ${playerRow ? `You finished P${playerRow.place} in ${formatTime(playerRow.time)}` : ''}`,
    vw / 2, 126,
  );
  ctx.textAlign = 'left';

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const y = y0 + i * rowH;
    ctx.fillStyle = r.isPlayer ? 'rgba(255,210,60,0.22)' : 'rgba(255,255,255,0.07)';
    roundRect(ctx, x0, y, tableW, rowH - 8, 10);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText(`P${r.place}`, x0 + 18, y + 32);
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.arc(x0 + 92, y + 22, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '700 19px system-ui, sans-serif';
    ctx.fillText(r.name + (r.isPlayer ? '  (you)' : ''), x0 + 112, y + 29);
    ctx.textAlign = 'right';
    ctx.font = '700 17px system-ui, monospace';
    ctx.fillText(r.time != null ? formatTime(r.time) : `Lap ${r.lap}/${WORLD.laps}`, x0 + tableW - 18, y + 29);
    ctx.textAlign = 'left';
  }

  const layout = resultsLayout(vw, vh);
  for (const [key, rect, label] of [
    ['again', layout.again, 'RACE AGAIN  ↻'],
    ['change', layout.change, 'CHANGE TRACK / CAR'],
  ]) {
    const hover = mouse.x >= rect.x && mouse.x <= rect.x + rect.w && mouse.y >= rect.y && mouse.y <= rect.y + rect.h;
    ctx.fillStyle = key === 'again' ? (hover ? '#ffdf5e' : '#ffd23c') : hover ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.14)';
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
    ctx.fill();
    ctx.fillStyle = key === 'again' ? '#231a05' : '#fff';
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, rect.x + rect.w / 2, rect.y + 36);
    ctx.textAlign = 'left';
  }
}

// ---- main frame entry ----
export function drawFrame(ctx, race, decor, vw, vh, time, mouse) {
  if (race.state === 'title') {
    drawTitle(ctx, race, vw, vh, mouse);
    return;
  }
  const cam = cameraFor(race, vw, vh);
  ctx.save();
  ctx.translate(vw / 2, vh / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  drawWorld(ctx, race, decor, time, { cam, vw, vh });
  ctx.restore();
  // Speed lines at high speed: screen-space streaks at the edges.
  const speedRatio = Math.min(1, Math.abs(race.player.speed) / race.player.def.topSpeed);
  if (speedRatio > 0.72 && race.state === 'racing') {
    ctx.strokeStyle = `rgba(255,255,255,${(speedRatio - 0.72) * 1.1})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const yy = ((i * 97 + Math.floor(time * 900)) % 760) + 20;
      ctx.beginPath();
      ctx.moveTo(6, yy);
      ctx.lineTo(6 + 46 * speedRatio, yy);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(vw - 6, yy + 40);
      ctx.lineTo(vw - 6 - 46 * speedRatio, yy + 40);
      ctx.stroke();
    }
  }
  drawHud(ctx, race, vw, vh, time);
  if (race.state === 'finished' && race.results) {
    drawResults(ctx, race, vw, vh, mouse);
  }
}
