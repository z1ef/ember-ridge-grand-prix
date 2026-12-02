// Ember Ridge GP — game configuration: tracks, cars, rivals and tuning.
// All art, names and sounds in this game are original.

export const GAME_TITLE = 'Ember Ridge GP';
export const GAME_SUBTITLE = 'Sunset Circuit Racing';

// World units are pixels on the track map. The camera scales them to the screen.
export const WORLD = {
  roadHalfWidth: 34,
  curbWidth: 8,
  laps: 3,
  countdownSeconds: 3,
};

export const PHYSICS = {
  // Player car base values; each car multiplies them (see CARS).
  engineAccel: 560, // px/s^2 at full throttle
  brakeDecel: 900,
  reverseAccel: 320,
  maxReverseSpeed: 160,
  drag: 0.22, // 1/s quadratic-ish drag factor (applied as v *= 1 - drag*dt*speedFactor)
  rollingDrag: 0.35,
  offTrackDrag: 1.6, // extra drag when on grass/sand
  offTrackMaxSpeed: 240,
  steerRate: 2.55, // rad/s at low speed
  steerFalloff: 0.42, // steering authority left at top speed
  grip: 7.5, // 1/s lateral velocity damping on road
  offTrackGrip: 3.2,
  driftGrip: 2.6, // lateral damping while handbrake drifting
  driftSteerBoost: 1.45,
};

// Three cars that play differently: grip vs top speed vs acceleration.
export const CARS = [
  {
    id: 'comet',
    name: 'Comet S',
    color: '#ff5a3c',
    dark: '#a92c16',
    accent: '#ffd23c',
    topSpeed: 640,
    accel: 1.0,
    grip: 1.0,
    steer: 1.0,
    blurb: 'Balanced. Quick everywhere, forgiving in the corners.',
  },
  {
    id: 'badger',
    name: 'Badger GT',
    color: '#2fae5f',
    dark: '#14663a',
    accent: '#e8f5e9',
    topSpeed: 585,
    accel: 1.08,
    grip: 1.28,
    steer: 1.12,
    blurb: 'Grips like glue. Slower on the straights, fearless in corners.',
  },
  {
    id: 'falcon',
    name: 'Falcon X',
    color: '#3c8cff',
    dark: '#174a9e',
    accent: '#ffd23c',
    topSpeed: 705,
    accel: 0.92,
    grip: 0.82,
    steer: 0.94,
    blurb: 'A rocket on the straights. Loose tail — brake early, drift often.',
  },
];

// Five AI rivals, each with a skill and a driving style.
export const RIVALS = [
  { name: 'Vex', color: '#f2c230', dark: '#8a6d0d', skill: 0.97, aggression: 0.8 },
  { name: 'Mira', color: '#c65df0', dark: '#6d2a86', skill: 0.94, aggression: 0.6 },
  { name: 'Juno', color: '#37d6c8', dark: '#14746c', skill: 0.91, aggression: 0.7 },
  { name: 'Kip', color: '#ff8fb2', dark: '#96324f', skill: 0.88, aggression: 0.9 },
  { name: 'Sable', color: '#9aa5b1', dark: '#4c565f', skill: 0.85, aggression: 0.5 },
];

// Tracks: closed loops of Catmull-Rom control points. Each has its own
// palette, surface and character so it reads differently in one screenshot.
export const TRACKS = [
  {
    id: 'sunset-loop',
    name: 'Sunset Loop',
    tagline: 'Fast sweepers around the old lighthouse bay',
    difficulty: 'Easy',
    skyTop: '#2b1a4e',
    skyBottom: '#ff7a3c',
    ground: '#3f7a44',
    groundDark: '#356b3a',
    sand: '#d9a066',
    road: '#3a3f4a',
    roadEdge: '#e8e8e8',
    curbA: '#e8442e',
    curbB: '#f5f0e6',
    water: '#274b8f',
    points: [
      [495, 930], [495, 450], [930, 315], [1575, 330], [2070, 480],
      [2340, 930], [2175, 1410], [1725, 1575], [1140, 1515], [705, 1350],],
  },
  {
    id: 'harbor-switchbacks',
    name: 'Harbor Switchbacks',
    tagline: 'Tight S-curves between the docks and the dunes',
    difficulty: 'Medium',
    skyTop: '#123a5c',
    skyBottom: '#f2a541',
    ground: '#4a7d5a',
    groundDark: '#3f6d4e',
    sand: '#cbb27a',
    road: '#40454f',
    roadEdge: '#ffd23c',
    curbA: '#2e6fd8',
    curbB: '#f5f0e6',
    water: '#1f6f8b',
    points: [
      [450, 1050], [450, 570], [840, 390], [1230, 630], [1575, 390],
      [1995, 510], [2250, 900], [1980, 1245], [1515, 1050], [1245, 1395],
      [840, 1470], [570, 1320],],
  },
  {
    id: 'ember-ridge',
    name: 'Ember Ridge',
    tagline: 'Long straights, a mountain hairpin and a nasty chicane',
    difficulty: 'Hard',
    skyTop: '#3d1445',
    skyBottom: '#ff5a3c',
    ground: '#6b7a3f',
    groundDark: '#5c6a36',
    sand: '#b98a4e',
    road: '#383d47',
    roadEdge: '#e8e8e8',
    curbA: '#e8442e',
    curbB: '#f5f0e6',
    water: '#274b8f',
    points: [
      [450, 600], [1050, 450], [1800, 450], [2250, 570], [2430, 825],
      [2250, 1080], [1800, 1170], [1500, 975], [1200, 1170], [750, 1170],
      [450, 975],],
  },
];

// Speed shown to the player: world px/s mapped to km/h.
export const KMH_PER_PXS = 0.42;

// Keys: arrows or WASD to drive, Space handbrake, P pause, M mute, R restart.
export const KEYS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  brake: ['Space'],
};
