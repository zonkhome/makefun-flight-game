// random.js — a tiny seeded random number generator and the value-noise
// field the terrain is built from. Seeded so the valley is the same valley
// on every flight (and in every screenshot).

/** mulberry32: a small, fast, seedable PRNG. Returns a function giving
 *  floats in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A deterministic 2D hash from integer lattice coordinates, in [0, 1). */
function latticeHash(ix, iz, seed) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 974634211) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

/** Value noise at (x, z) with the given cell size: bilinear interpolation of
 *  hashed lattice points with smoothstep easing. */
export function valueNoise(x, z, cell, seed) {
  const ix = Math.floor(x / cell);
  const iz = Math.floor(z / cell);
  const fx = smooth((x - ix * cell) / cell);
  const fz = smooth((z - iz * cell) / cell);
  const a = latticeHash(ix, iz, seed);
  const b = latticeHash(ix + 1, iz, seed);
  const c = latticeHash(ix, iz + 1, seed);
  const d = latticeHash(ix + 1, iz + 1, seed);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

/** Fractal Brownian motion: a few octaves of value noise summed. */
export function fbm(x, z, seed, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let cell = 720;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x, z, cell, seed + i * 101);
    amp *= 0.5;
    cell *= 0.45;
  }
  return sum; // roughly [0, 1)
}
