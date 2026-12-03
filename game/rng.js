// Seeded random numbers for Ember Ridge GP.
//
// Every random choice in the game (AI wobble, smoke puffs, scenery scatter,
// countdown jitter) comes from here, so a race started from the same seed
// plays out the same way twice. No Math.random anywhere in the game.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A small helper: pick a value in [min, max) from a seeded stream.
export function range(rng, min, max) {
  return min + rng() * (max - min);
}

// Shuffle a copy of an array with a seeded stream (Fisher-Yates).
export function shuffle(rng, arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}
