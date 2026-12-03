// Track definitions and geometry for Ember Ridge GP.
//
// A track is a closed loop of control points. At load, the loop is sampled
// with Catmull-Rom splines into a dense centerline, so corners are smooth
// and the racing line, lap timing and the minimap all read from one table.
// World units are roughly metres; y grows downwards on the canvas.

const SAMPLES_PER_SEGMENT = 12;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

// Sample a closed control-point loop into a dense centerline.
function sampleLoop(points) {
  const n = points.length;
  const xs = [];
  const ys = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s++) {
      const t = s / SAMPLES_PER_SEGMENT;
      xs.push(catmullRom(p0[0], p1[0], p2[0], p3[0], t));
      ys.push(catmullRom(p0[1], p1[1], p2[1], p3[1], t));
    }
  }
  return { xs, ys };
}

export const TRACK_DEFS = [
  {
    id: 'ember-ridge',
    name: 'Ember Ridge',
    blurb: 'Flowing ridge circuit with a tight hairpin and a long sunset straight.',
    width: 116,
    // Clockwise loop, start/finish at the first point.
    points: [
      [280, 700], [420, 380], [750, 230], [1150, 210], [1500, 260],
      [1780, 420], [1920, 650], [1830, 900], [1650, 1050], [1700, 1220],
      [1350, 1310], [1000, 1240], [700, 1320], [420, 1180], [300, 950],
    ],
  },
  {
    id: 'cinder-loop',
    name: 'Cinder Loop',
    blurb: 'Short, twisty and technical — ten corners, no place to rest.',
    width: 108,
    points: [
      [300, 600], [500, 300], [850, 240], [1150, 300], [1400, 250],
      [1600, 450], [1500, 700], [1650, 900], [1350, 1050], [1100, 900],
      [850, 1080], [600, 950], [400, 1000], [250, 800],
    ],
  },
  {
    id: 'solar-flats',
    name: 'Solar Flats',
    blurb: 'Fast and wide open: long straights, sweeping bends, flat out.',
    width: 124,
    points: [
      [250, 600], [600, 300], [1100, 220], [1600, 240], [2000, 350],
      [2150, 600], [2000, 850], [1600, 980], [1100, 950], [650, 1000], [350, 850],
    ],
  },
];

export class Track {
  constructor(def) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.blurb = def.blurb;
    this.width = def.width;
    this.halfWidth = def.width / 2;
    const { xs, ys } = sampleLoop(def.points);
    this.xs = xs;
    this.ys = ys;
    this.count = xs.length;
    // Cumulative arc length, cum[i] = length from point 0 to point i.
    this.cum = new Array(this.count + 1);
    this.cum[0] = 0;
    for (let i = 0; i < this.count; i++) {
      const j = (i + 1) % this.count;
      const dx = xs[j] - xs[i];
      const dy = ys[j] - ys[i];
      this.cum[i + 1] = this.cum[i] + Math.hypot(dx, dy);
    }
    this.length = this.cum[this.count];
    // Bounding box, for the camera and the minimap.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < this.count; i++) {
      if (xs[i] < minX) minX = xs[i];
      if (xs[i] > maxX) maxX = xs[i];
      if (ys[i] < minY) minY = ys[i];
      if (ys[i] > maxY) maxY = ys[i];
    }
    this.bounds = { minX, minY, maxX, maxY };
  }

  // Position + heading at arc distance d (wraps around the loop).
  pointAt(d) {
    const total = this.length;
    let dist = ((d % total) + total) % total;
    // Binary search the segment holding dist.
    let lo = 0;
    let hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid + 1] < dist) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.min(lo, this.count - 1);
    const segLen = this.cum[i + 1] - this.cum[i];
    const f = segLen > 0 ? (dist - this.cum[i]) / segLen : 0;
    const j = (i + 1) % this.count;
    const x = this.xs[i] + (this.xs[j] - this.xs[i]) * f;
    const y = this.ys[i] + (this.ys[j] - this.ys[i]) * f;
    const angle = Math.atan2(this.ys[j] - this.ys[i], this.xs[j] - this.xs[i]);
    return { x, y, angle, index: i, dist };
  }

  // Nearest centerline point to (x, y). hint is the last known index and
  // makes the common case a small window search; a full scan is the fallback.
  nearest(x, y, hint = 0) {
    const n = this.count;
    let best = -1;
    let bestD2 = Infinity;
    const window = 90;
    const scan = (from, to) => {
      for (let k = from; k <= to; k++) {
        const i = ((k % n) + n) % n;
        const dx = this.xs[i] - x;
        const dy = this.ys[i] - y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
    };
    if (hint >= 0) {
      scan(hint - window, hint + window);
      // If the window's best is far away, the car may have teleported or the
      // hint is stale: fall back to a full scan.
      if (bestD2 > this.halfWidth * this.halfWidth * 9) {
        bestD2 = Infinity;
        scan(0, n - 1);
      }
    } else {
      scan(0, n - 1);
    }
    return { index: best, dist: Math.sqrt(bestD2), progress: this.cum[best] };
  }

  // Arc distance along the loop of the nearest point (0..length).
  progressAt(x, y, hint) {
    return this.nearest(x, y, hint).progress;
  }

  // How far a point sits off the centerline, signed: positive = left of the
  // direction of travel, negative = right. Used for off-track checks.
  lateralOffset(x, y, hint) {
    const near = this.nearest(x, y, hint);
    const p = this.pointAt(near.progress);
    const dx = x - p.x;
    const dy = y - p.y;
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    return { offset: dx * nx + dy * ny, dist: near.dist, index: near.index, progress: near.progress };
  }

  // Start/finish pose: on the line at arc 0, facing along the track.
  startPose() {
    const p = this.pointAt(0);
    return { x: p.x, y: p.y, angle: p.angle };
  }

  // Grid slot poses behind the line: slot 0 is the pole slot, on the line.
  gridPose(slot) {
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -1 : 1;
    const back = 46 + row * 52;
    const lateral = side * this.width * 0.22;
    const p = this.pointAt(-back);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    return { x: p.x + nx * lateral, y: p.y + ny * lateral, angle: p.angle };
  }
}
