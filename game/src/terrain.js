// terrain.js — the valley the game is flown over: a heightfield built from
// seeded noise, a river that winds down its middle, a flat cut for the
// runway, and the rim mountains that close the world in. Also owns the
// scatter of trees and the farm buildings, so the renderer and the collision
// code read the same ground.

import { WORLD_HALF, RIM_START, RUNWAY } from './config.js';
import { fbm, mulberry32 } from './random.js';

const TERRAIN_SEED = 20261220;

/** The river's centreline: a gentle sine curve running north-south. */
export function riverCenterX(z) {
  return 420 * Math.sin(z * 0.0011) + 180 * Math.sin(z * 0.00037 + 1.7);
}

/** Distance from a point to the river centreline (approximate, in metres). */
export function riverDistance(x, z) {
  return Math.abs(x - riverCenterX(z));
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(a, b, v) {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Ground height in metres at world (x, z). */
export function groundHeight(x, z) {
  // Rolling hills from fractal noise, taller toward the valley walls. The
  // valley floor stays calm so the airfield approaches are flyable.
  const dist = Math.hypot(x, z);
  const wallLift = smoothstep(1000, WORLD_HALF, dist) * 170;
  const calm = 0.35 + 0.65 * smoothstep(150, 950, dist);
  let h = 10 + fbm(x + 5000, z + 5000, TERRAIN_SEED) * 74 * calm + wallLift;

  // The rim: past RIM_START the ground climbs hard into a mountain ring.
  const rim = smoothstep(RIM_START, WORLD_HALF + 500, dist);
  h += rim * rim * 620;

  // Carve the river valley: near the centreline the ground dips to water.
  const rd = riverDistance(x, z);
  const carve = 1 - smoothstep(30, 190, rd);
  h = h * (1 - carve * 0.82) - carve * 4;

  // Flatten the airfield: a smooth plateau around the runway strip, with a
  // long, gentle corridor on the approach side (south) so a landing plane
  // is never staring at a hillside.
  const dx = Math.abs(x - RUNWAY.x);
  const dz = Math.abs(z - RUNWAY.z);
  const flat = (1 - smoothstep(RUNWAY.width * 1.6, RUNWAY.width * 4.2, dx))
    * (1 - smoothstep(RUNWAY.length * 0.62, RUNWAY.length * 1.6, dz));
  h = h * (1 - flat) + RUNWAY.elevation * flat;
  return h;
}

/** True when (x, z) is over the river's water. */
export function isWater(x, z) {
  return riverDistance(x, z) < 34 && groundHeight(x, z) < 3.5;
}

/** True when (x, z) is on the runway strip itself. */
export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2
    && Math.abs(z - RUNWAY.z) <= RUNWAY.length / 2;
}

/** Terrain colour at a point, by height and slope: grass, meadow, rock,
 *  then snow. Water is not decided here — the renderer paints it only where
 *  the river actually runs, since the airfield plateau shares its height.
 *  Returns an [r, g, b] triple. */
export function terrainColor(h, slope) {
  if (h < 26) return slope > 0.55 ? [110, 102, 88] : [77, 124, 79];
  if (h < 78) return slope > 0.62 ? [118, 108, 94] : [110, 142, 78];
  if (h < 150) return slope > 0.5 ? [125, 116, 104] : [122, 122, 96];
  if (h < 235) return [125, 116, 104]; // bare rock
  return [244, 246, 244]; // snow
}

// --- Scatter: trees and buildings, placed once with a seeded RNG ---------

export const trees = [];
export const buildings = [];

{
  const rng = mulberry32(TERRAIN_SEED ^ 0x5eed);
  for (let i = 0; i < 900 && trees.length < 620; i++) {
    const x = (rng() * 2 - 1) * (WORLD_HALF - 120);
    const z = (rng() * 2 - 1) * (WORLD_HALF - 120);
    const h = groundHeight(x, z);
    if (h < 4 || h > 120) continue; // no trees in the river or on the peaks
    if (Math.abs(x - RUNWAY.x) < 90 && Math.abs(z - RUNWAY.z) < RUNWAY.length) continue;
    if (riverDistance(x, z) < 60) continue;
    trees.push({ x, z, h, s: 0.75 + rng() * 0.9, lean: rng() * Math.PI * 2 });
  }
  for (let i = 0; i < 60 && buildings.length < 16; i++) {
    const x = (rng() * 2 - 1) * 1500;
    const z = (rng() * 2 - 1) * 1500;
    const h = groundHeight(x, z);
    if (h < 4 || h > 40) continue;
    if (Math.abs(x - RUNWAY.x) < 130 && Math.abs(z - RUNWAY.z) < RUNWAY.length * 0.8) continue;
    if (riverDistance(x, z) < 90) continue;
    buildings.push({ x, z, h, w: 14 + rng() * 16, d: 12 + rng() * 12, ht: 6 + rng() * 7, rot: rng() * Math.PI });
  }
}
