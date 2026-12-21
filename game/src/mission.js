// mission.js — the sortie: a course of target rings laid around the valley
// in order, one blue fuel ring off the racing line, and the flight home to
// land on the runway. Owns the score, the clock and the pilot messages.

import { RING_COUNT, RING_RADIUS, RING_SCORE, FUEL_RING_BONUS, RUNWAY } from './config.js';
import { groundHeight } from './terrain.js';
import { wrapAngle } from './aircraft.js';
import { mulberry32 } from './random.js';

export function createMission() {
  const rings = [];
  const rng = mulberry32(987123);

  // A course that tours the valley: north up the river, a turn east over the
  // farms, back south along the hills, and a final gate lined up with home.
  const layout = [
    { x: 60, z: -620 },
    { x: -260, z: -1180 },
    { x: 420, z: -1560 },
    { x: 1080, z: -980 },
    { x: 860, z: -60 },
    { x: 240, z: 620 },
  ];
  for (let i = 0; i < RING_COUNT; i++) {
    const { x, z } = layout[i];
    const altitude = groundHeight(x, z) + 68 + rng() * 45;
    // Each ring faces the direction of travel from the previous point.
    const prev = i === 0 ? { x: 40, z: 830 } : layout[i - 1];
    const heading = Math.atan2(x - prev.x, -(z - prev.z));
    rings.push({ x, z, altitude, heading, radius: RING_RADIUS, kind: 'gate', passed: false });
  }
  // One fuel ring, a short detour west of the second gate.
  const fx = -640;
  const fz = -1020;
  rings.splice(2, 0, {
    x: fx, z: fz,
    altitude: groundHeight(fx, fz) + 80,
    heading: Math.PI / 2,
    radius: RING_RADIUS + 4,
    kind: 'fuel',
    passed: false,
    optional: true,
  });

  return {
    rings,
    nextIndex: 0, // index into rings of the gate to fly (fuel ring is free)
    score: 0,
    time: 0,
    finished: false,
    outcome: '', // 'landed' | 'crashed'
    message: 'Fly the amber rings in order, then land on the runway.',
    messageUntil: 6,
    events: [], // transient {type, x, z, altitude, t} for effects/sound
  };
}

/** The gate the pilot should fly next (never the fuel ring). */
export function nextGate(mission) {
  for (let i = mission.nextIndex; i < mission.rings.length; i++) {
    if (mission.rings[i].kind === 'gate' && !mission.rings[i].passed) return mission.rings[i];
  }
  return null;
}

/** Bearing and distance from the plane to a world point, for the HUD arrow. */
export function bearingTo(p, x, z) {
  const dx = x - p.x;
  const dz = z - p.z;
  const bearing = Math.atan2(dx, -dz);
  return { relative: wrapAngle(bearing - p.heading), distance: Math.hypot(dx, dz) };
}

export function stepMission(mission, p, dt) {
  if (mission.finished) return;
  mission.time += dt;

  for (const ring of mission.rings) {
    if (ring.passed) continue;
    if (crossesRing(p, ring)) {
      ring.passed = true;
      if (ring.kind === 'fuel') {
        p.fuel = Math.min(100, p.fuel + FUEL_RING_BONUS);
        mission.score += 25;
        say(mission, `Fuel +${FUEL_RING_BONUS}. Tanks topped up.`);
        mission.events.push({ type: 'fuel', x: ring.x, z: ring.z, altitude: ring.altitude, t: 0 });
      } else {
        const centre = centreBonus(p, ring);
        const gained = RING_SCORE + centre;
        mission.score += gained;
        say(mission, `Ring clear: +${gained}. ${remaining(mission)} to go.`);
        mission.events.push({ type: 'ring', x: ring.x, z: ring.z, altitude: ring.altitude, t: 0 });
        mission.nextIndex = mission.rings.indexOf(ring) + 1;
      }
    }
  }

  if (p.landed) {
    mission.finished = true;
    mission.outcome = 'landed';
    const gates = mission.rings.filter((r) => r.kind === 'gate' && r.passed).length;
    const softness = Math.max(0, 120 - Math.round(p.touchdown.sink * 22));
    const timeBonus = Math.max(0, 300 - Math.round(mission.time));
    const gateBonus = gates === RING_COUNT ? 150 : 0;
    mission.score += softness + timeBonus + gateBonus;
    mission.landingBonus = { softness, timeBonus, gateBonus, gates };
  } else if (p.crashed) {
    mission.finished = true;
    mission.outcome = 'crashed';
  }
}

function remaining(mission) {
  return mission.rings.filter((r) => r.kind === 'gate' && !r.passed).length;
}

function say(mission, text) {
  mission.message = text;
  mission.messageUntil = mission.time + 4.5;
}

/** True when the plane passes through the ring's disc this frame: close to
 *  the ring plane, inside the radius, and roughly at its altitude. */
function crossesRing(p, ring) {
  const dx = p.x - ring.x;
  const dz = p.z - ring.z;
  const dist = Math.hypot(dx, dz);
  if (dist > ring.radius * 1.15) return false;
  return Math.abs(p.altitude - ring.altitude) < ring.radius * 0.95;
}

function centreBonus(p, ring) {
  const d = Math.hypot(p.x - ring.x, p.z - ring.z, (p.altitude - ring.altitude) * 0.8);
  return Math.max(0, Math.round(60 - d * 1.6));
}

/** Where the sortie ends: the runway threshold, for the HUD guide. */
export const HOME = { x: RUNWAY.x, z: RUNWAY.z };
