// Canvas rendering for Ember Ridge GP.
import { CAR_LENGTH, CAR_WIDTH } from './physics.js';
//
// One renderer, two cameras: the race camera follows the player car, and
// the title/results screens fit the whole track in view. Everything is
// drawn with the 2D canvas API — no images, no fonts fetched from the
// network — so a screenshot is a render of this code alone. The sunset
// palette is the game's look: purple sky, orange sun, dark asphalt with
// glowing edges.

const SUNSET_TOP = '#2e1650';
const SUNSET_MID = '#a34a68';
const SUNSET_LOW = '#ff8c42';
const SUNSET_HORIZON = '#ffc46b';
const GROUND = '#33264a';
const ASPHALT = '#35324a';
const ASPHALT_EDGE = '#ff8c42';
const CENTER_LINE = '#ffd23f';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = canvas.width;
    this.h = canvas.height;
    this.camX = 0;
    this.camY = 0;
    this.zoom = 0.85;
    this.buttons = []; // clickable rects for the current screen
  }

  resize(w, h) {
    this.canvas.width = w;
    this.canvas.height = h;
    this.w = w;
    this.h = h;
  }

  // Camera follows the player with a little lookahead; zoom fixed so the
  // track reads at a glance.
  follow(car) {
    const lookX = Math.cos(car.angle) * 90;
    const lookY = Math.sin(car.angle) * 90;
    const tx = car.x + lookX - this.w / 2 / this.zoom;
    const ty = car.y + lookY - this.h / 2 / this.zoom;
    this.camX += (tx - this.camX) * 0.12;
    this.camY += (ty - this.camY) * 0.12;
  }

  fitTrack(track) {
    const b = track.bounds;
    const pad = 120;
    const zx = (this.w - pad * 2) / (b.maxX - b.minX);
    const zy = (this.h - pad * 2) / (b.maxY - b.minY);
    this.zoom = Math.min(zx, zy);
    this.camX = (b.minX + b.maxX) / 2 - this.w / 2 / this.zoom;
    this.camY = (b.minY + b.maxY) / 2 - this.h / 2 / this.zoom;
  }

  toScreen(x, y) {
    return { x: (x - this.camX) * this.zoom, y: (y - this.camY) * this.zoom };
  }

  drawBackground() {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, 0, 0, this.h);
    g.addColorStop(0, SUNSET_TOP);
    g.addColorStop(0.45, SUNSET_MID);
    g.addColorStop(0.72, SUNSET_LOW);
    g.addColorStop(1, SUNSET_HORIZON);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.w, this.h);
    // Low sun with a soft glow, fixed in the sky (screen space).
    const sunX = this.w * 0.78;
    const sunY = this.h * 0.2;
    const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
    glow.addColorStop(0, 'rgba(255, 214, 120, 0.9)');
    glow.addColorStop(0.35, 'rgba(255, 150, 80, 0.35)');
    glow.addColorStop(1, 'rgba(255, 150, 80, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 150, sunY - 150, 300, 300);
    ctx.fillStyle = '#ffd97a';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 42, 0, Math.PI * 2);
    ctx.fill();
    // Mountain ridges, parallaxed a little by the camera.
    this.ridge(0.12, '#5b2f63', 130);
    this.ridge(0.3, '#472752', 90);
    // Dusk ground.
    ctx.fillStyle = GROUND;
    ctx.fillRect(0, this.h * 0.62, this.w, this.h * 0.38);
  }

  ridge(parallax, color, height) {
    const ctx = this.ctx;
    const off = (this.camX * parallax) % 320;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-off, this.h * 0.62);
    for (let x = -off; x <= this.w + 320; x += 160) {
      const peak = ((x * 7919) % 1000) / 1000;
      ctx.lineTo(x + 80, this.h * 0.62 - height * (0.4 + peak * 0.6));
      ctx.lineTo(x + 160, this.h * 0.62);
    }
    ctx.lineTo(this.w, this.h * 0.62);
    ctx.lineTo(this.w, this.h);
    ctx.lineTo(0, this.h);
    ctx.closePath();
    ctx.fill();
  }

  drawTrack(track, scenery) {
    const ctx = this.ctx;
    const pts = [];
    for (let i = 0; i < track.count; i++) {
      pts.push(this.toScreen(track.xs[i], track.ys[i]));
    }
    const trace = (width, style) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.stroke();
    };
    // Ground shadow under the ribbon, then the glowing orange edge, then
    // the asphalt on top of it (the edge shows as a rim because the
    // asphalt is narrower), then the dashed centre line.
    trace(track.width * this.zoom + 26, 'rgba(0,0,0,0.35)');
    trace(track.width * this.zoom + 6, ASPHALT_EDGE);
    trace(track.width * this.zoom, ASPHALT);
    trace(track.width * this.zoom - 14, 'rgba(255,255,255,0.05)');
    // Dashed centre line.
    ctx.setLineDash([18 * this.zoom, 22 * this.zoom]);
    trace(3, CENTER_LINE);
    ctx.setLineDash([]);
    // Start/finish chequered line across the track at arc 0.
    const p = track.pointAt(0);
    const s = this.toScreen(p.x, p.y);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(p.angle + Math.PI / 2);
    const w = track.width * this.zoom;
    const cell = w / 8;
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#f5f5f5' : '#16161c';
      ctx.fillRect(-w / 2 + i * cell, -7, cell, 14);
    }
    ctx.restore();
    // Scenery: seeded trees and rocks, kept off the asphalt.
    for (const t of scenery) {
      const sp = this.toScreen(t.x, t.y);
      if (sp.x < -30 || sp.x > this.w + 30 || sp.y < -30 || sp.y > this.h + 30) continue;
      if (t.kind === 'tree') {
        ctx.fillStyle = '#1f4d2e';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 11 * this.zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2f6b3c';
        ctx.beginPath();
        ctx.arc(sp.x - 3 * this.zoom, sp.y - 3 * this.zoom, 7 * this.zoom, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#5d5470';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 7 * this.zoom, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawSkids(marks) {
    const ctx = this.ctx;
    ctx.lineCap = 'round';
    for (const m of marks) {
      const a = this.toScreen(m.x1, m.y1);
      const b = this.toScreen(m.x2, m.y2);
      ctx.strokeStyle = `rgba(12, 10, 18, ${0.5 * m.life})`;
      ctx.lineWidth = Math.max(2, 5 * this.zoom);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  drawParticles(particles) {
    const ctx = this.ctx;
    for (const p of particles) {
      const s = this.toScreen(p.x, p.y);
      const r = p.r * this.zoom * (1 + (1 - p.life) * 1.6);
      ctx.fillStyle = `rgba(220, 220, 228, ${0.32 * p.life})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawCar(car) {
    const ctx = this.ctx;
    const s = this.toScreen(car.x, car.y);
    const driftAngle = car.drifting ? car.steer * 0.38 : 0;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(car.angle + driftAngle);
    const L = CAR_LENGTH * this.zoom;
    const W = CAR_WIDTH * this.zoom;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.roundRect(-L / 2 + 3, -W / 2 + 4, L, W, 6);
    ctx.fill();
    // Body.
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.roundRect(-L / 2, -W / 2, L, W, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Nose stripe and windshield.
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(L * 0.08, -W / 2 + 2, L * 0.2, W - 4);
    ctx.fillStyle = '#bfe8ff';
    ctx.beginPath();
    ctx.roundRect(-L * 0.08, -W / 2 + 3, L * 0.22, W - 6, 3);
    ctx.fill();
    // Headlights.
    ctx.fillStyle = '#fff8c9';
    ctx.fillRect(L / 2 - 3, -W / 2 + 2, 3, 4);
    ctx.fillRect(L / 2 - 3, W / 2 - 6, 3, 4);
    ctx.restore();
    // Player marker: a white ring so the eye finds your car.
    if (car.isPlayer) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, (CAR_LENGTH * 0.72) * this.zoom, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawMinimap(track, cars, player) {
    const ctx = this.ctx;
    const mw = 208;
    const mh = 132;
    const mx = this.w - mw - 16;
    const my = 16;
    const b = track.bounds;
    const sx = mw / (b.maxX - b.minX + 80);
    const sy = mh / (b.maxY - b.minY + 80);
    const sc = Math.min(sx, sy);
    const ox = mx + (mw - (b.maxX - b.minX) * sc) / 2 - b.minX * sc;
    const oy = my + (mh - (b.maxY - b.minY) * sc) / 2 - b.minY * sc;
    ctx.fillStyle = 'rgba(10, 8, 20, 0.72)';
    ctx.beginPath();
    ctx.roundRect(mx, my, mw, mh, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = '#ff8c42';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < track.count; i += 2) {
      const x = ox + track.xs[i] * sc;
      const y = oy + track.ys[i] * sc;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    for (const car of cars) {
      const x = ox + car.x * sc;
      const y = oy + car.y * sc;
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(x, y, car === player ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (car === player) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  drawHud(state) {
    const ctx = this.ctx;
    const player = state.player;
    ctx.textBaseline = 'alphabetic';
    // Top-left: lap and position.
    this.panel(16, 16, 196, 86);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(`LAP ${Math.min(player.lap, state.totalLaps)}/${state.totalLaps}`, 30, 48);
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(`${player.position}${this.ordinal(player.position)} / ${state.cars.length}`, 30, 80);
    // Top-centre: race clock.
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.fillText(this.formatTime(state.raceTime), this.w / 2, 48);
    ctx.textAlign = 'left';
    // Bottom-right: speed.
    const kmh = Math.round(Math.abs(player.speed) * 0.55);
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'right';
    ctx.fillText(String(kmh), this.w - 30, this.h - 46);
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = '#ffb37a';
    ctx.fillText('km/h', this.w - 30, this.h - 22);
    ctx.textAlign = 'left';
    // Bottom-left: lap times.
    this.panel(16, this.h - 96, 250, 80);
    ctx.fillStyle = '#cfc4de';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(`LAST  ${player.lapTimes.length ? this.formatTime(player.lapTimes[player.lapTimes.length - 1]) : '--:--.---'}`, 30, this.h - 66);
    ctx.fillText(`BEST  ${player.bestLap !== null ? this.formatTime(player.bestLap) : '--:--.---'}`, 30, this.h - 40);
    if (player.offTrack) {
      ctx.fillStyle = '#ffb37a';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText('OFF TRACK — SLOW DOWN', 30, this.h - 112);
    }
    // Centre flash message.
    if (state.flash && state.flashUntil > state.raceTime) {
      ctx.font = 'bold 44px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255, 210, 63, 0.95)';
      ctx.fillText(state.flash, this.w / 2, this.h * 0.3);
      ctx.textAlign = 'left';
    }
  }

  panel(x, y, w, h) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(10, 8, 20, 0.66)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
  }

  ordinal(n) {
    if (n === 1) return 'st';
    if (n === 2) return 'nd';
    if (n === 3) return 'rd';
    return 'th';
  }

  formatTime(t) {
    if (t === null || t === undefined || !isFinite(t)) return '--:--.---';
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    const ms = Math.floor((t - Math.floor(t)) * 1000);
    return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  }

  drawTitle(state) {
    const ctx = this.ctx;
    this.buttons = [];
    ctx.fillStyle = 'rgba(16, 10, 32, 0.45)';
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText('EMBER RIDGE GP', this.w / 2, 108);
    ctx.fillStyle = '#fff';
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillText('A sunset top-down racer — 3 tracks, 3 cars, 5 rivals, 3 laps', this.w / 2, 146);
    ctx.textAlign = 'left';
    // Track cards.
    const cardW = 250;
    const gap = 24;
    const totalW = cardW * 3 + gap * 2;
    const x0 = (this.w - totalW) / 2;
    state.tracks.forEach((t, i) => {
      const x = x0 + i * (cardW + gap);
      const y = 190;
      const sel = state.trackIndex === i;
      this.card(x, y, cardW, 118, sel, t.name, t.blurb, `TRACK:${i}`);
    });
    // Car cards.
    state.carChoices.forEach((c, i) => {
      const x = x0 + i * (cardW + gap);
      const y = 336;
      const sel = state.carIndex === i;
      this.card(x, y, cardW, 96, sel, c.name, c.blurb, `CAR:${i}`, c.color);
    });
    // Start button.
    const bw = 260;
    const bh = 62;
    const bx = (this.w - bw) / 2;
    const by = 470;
    ctx.fillStyle = '#ff5a3c';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 12);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('START RACE', this.w / 2, by + 41);
    ctx.textAlign = 'left';
    this.buttons.push({ id: 'start', x: bx, y: by, w: bw, h: bh });
    // Controls line.
    ctx.fillStyle = '#cfc4de';
    ctx.font = '16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Drive: WASD or arrows · Brake: S / ↓ · Pause: P · Mute: M · Click the cards to choose', this.w / 2, 580);
    ctx.fillText('Drift by steering hard at speed — watch the skid marks and the smoke.', this.w / 2, 606);
    ctx.textAlign = 'left';
  }

  card(x, y, w, h, selected, title, blurb, id, swatch) {
    const ctx = this.ctx;
    ctx.fillStyle = selected ? 'rgba(255, 210, 63, 0.22)' : 'rgba(10, 8, 20, 0.66)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd23f' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.stroke();
    if (swatch) {
      ctx.fillStyle = swatch;
      ctx.beginPath();
      ctx.arc(x + 26, y + 26, 11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText(title, x + (swatch ? 46 : 18), y + 33);
    ctx.fillStyle = '#cfc4de';
    ctx.font = '14px system-ui, sans-serif';
    this.wrapText(blurb, x + 18, y + 58, w - 36, 18);
    this.buttons.push({ id, x, y, w, h });
  }

  wrapText(text, x, y, maxW, lineH) {
    const ctx = this.ctx;
    const words = text.split(' ');
    let line = '';
    let yy = y;
    for (const word of words) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, yy);
        line = word;
        yy += lineH;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, yy);
  }

  drawCountdown(n) {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.fillStyle = n === 'GO' ? '#9dff57' : '#ffd23f';
    ctx.font = 'bold 110px system-ui, sans-serif';
    ctx.fillText(String(n), this.w / 2, this.h / 2 + 40);
    ctx.textAlign = 'left';
  }

  drawResults(state) {
    const ctx = this.ctx;
    this.buttons = [];
    ctx.fillStyle = 'rgba(10, 8, 20, 0.72)';
    ctx.fillRect(0, 0, this.w, this.h);
    const order = state.results;
    const player = state.player;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 46px system-ui, sans-serif';
    ctx.fillText(player.position === 1 ? 'YOU WIN!' : `P${player.position} — RACE COMPLETE`, this.w / 2, 96);
    ctx.fillStyle = '#fff';
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText(`${state.trackName} · ${state.carName} · Best lap ${this.formatTime(player.bestLap)}`, this.w / 2, 132);
    ctx.textAlign = 'left';
    // Results table.
    const tw = 640;
    const tx = (this.w - tw) / 2;
    let ty = 170;
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillStyle = '#ffb37a';
    ctx.fillText('POS', tx, ty);
    ctx.fillText('DRIVER', tx + 70, ty);
    ctx.fillText('BEST LAP', tx + 300, ty);
    ctx.fillText('TOTAL', tx + 430, ty);
    ctx.fillText('GAP', tx + 550, ty);
    ty += 14;
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx + tw, ty);
    ctx.stroke();
    ty += 30;
    order.forEach((car, i) => {
      const isPlayer = car === player;
      if (isPlayer) {
        ctx.fillStyle = 'rgba(255, 210, 63, 0.16)';
        ctx.fillRect(tx - 12, ty - 22, tw + 24, 32);
      }
      ctx.fillStyle = isPlayer ? '#ffd23f' : '#fff';
      ctx.font = (isPlayer ? 'bold ' : '') + '18px system-ui, sans-serif';
      ctx.fillText(`P${i + 1}`, tx, ty);
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(tx + 56, ty - 6, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isPlayer ? '#ffd23f' : '#fff';
      ctx.fillText(car.name + (isPlayer ? ' (YOU)' : ''), tx + 70, ty);
      ctx.fillText(this.formatTime(car.bestLap), tx + 300, ty);
      ctx.fillText(car.finished ? this.formatTime(car.finishTime) : 'DNF', tx + 430, ty);
      const gap = i === 0 ? '—' : car.finished && order[0].finished ? '+' + (car.finishTime - order[0].finishTime).toFixed(1) + 's' : '—';
      ctx.fillText(gap, tx + 550, ty);
      ty += 34;
    });
    // Buttons.
    const bw = 220;
    const bh = 54;
    const by = ty + 30;
    const bx1 = this.w / 2 - bw - 16;
    const bx2 = this.w / 2 + 16;
    ctx.fillStyle = '#ff5a3c';
    ctx.beginPath();
    ctx.roundRect(bx1, by, bw, bh, 10);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.roundRect(bx2, by, bw, bh, 10);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RACE AGAIN', bx1 + bw / 2, by + 35);
    ctx.fillText('CHANGE SETUP', bx2 + bw / 2, by + 35);
    ctx.textAlign = 'left';
    this.buttons.push({ id: 'again', x: bx1, y: by, w: bw, h: bh });
    this.buttons.push({ id: 'menu', x: bx2, y: by, w: bw, h: bh });
  }

  drawPaused() {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(10, 8, 20, 0.6)';
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.fillText('PAUSED', this.w / 2, this.h / 2);
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillStyle = '#cfc4de';
    ctx.fillText('Press P to resume · R to restart', this.w / 2, this.h / 2 + 40);
    ctx.textAlign = 'left';
  }
}
