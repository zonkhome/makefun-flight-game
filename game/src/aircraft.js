// aircraft.js — the flight model. An arcade model that still respects
// energy: throttle makes speed, speed makes lift, pitch trades one for the
// other, and below the stall speed the nose drops and the sink builds.
// State is a plain object the renderer and HUD read.

import { PLANE, RUNWAY } from './config.js';
import { groundHeight, onRunway, isWater } from './terrain.js';

export function createAircraft() {
  return {
    x: RUNWAY.x + 40,
    z: RUNWAY.z + 980, // south of the field, flying north toward the rings
    altitude: PLANE.startAltitude,
    heading: 0, // rad, 0 = north (-z), positive turns east
    pitch: 0.02, // rad, positive = nose up
    bank: 0, // rad, positive = right wing down
    speed: PLANE.startSpeed, // m/s
    throttle: 0.62, // 0..1
    verticalSpeed: 0,
    fuel: PLANE.fuelCapacity,
    stalled: false,
    engineOn: true,
    crashed: false,
    landed: false,
    crashReason: '',
    touchdown: null, // { sink, speed } recorded at a landing
  };
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Advance the flight model by dt seconds.
 * input: { pitch: -1..1 (positive = pull, nose up), roll: -1..1, throttleDelta }
 * Returns nothing; reads results off the state (crashed / landed flags).
 */
export function stepAircraft(p, input, dt) {
  if (p.crashed || p.landed) return;

  // Throttle and fuel.
  p.throttle = clamp(p.throttle + (input.throttleDelta ?? 0) * dt, 0, 1);
  if (p.fuel <= 0) {
    p.fuel = 0;
    p.engineOn = false;
  }
  const burn = p.engineOn ? PLANE.fuelBurn * (0.25 + p.throttle) * dt : 0;
  p.fuel = Math.max(0, p.fuel - burn);
  const thrust = p.engineOn ? p.throttle : 0;

  // Attitude: roll and pitch chase the stick.
  const targetBank = (input.roll ?? 0) * PLANE.maxBank;
  p.bank += clamp(targetBank - p.bank, -PLANE.rollRate * dt, PLANE.rollRate * dt);
  const targetPitch = (input.pitch ?? 0) * (input.pitch > 0 ? PLANE.maxPitch : -PLANE.minPitch);
  p.pitch += clamp(targetPitch - p.pitch, -PLANE.pitchRate * dt, PLANE.pitchRate * dt);

  // Stall: below stall speed the nose falls away on its own.
  p.stalled = p.speed < PLANE.stallSpeed;
  if (p.stalled) p.pitch = Math.max(p.pitch - 0.55 * dt, PLANE.minPitch * 0.8);

  // Speed: thrust against drag and the gravity trade of climbing.
  const accel = thrust * PLANE.throttleAccel
    - PLANE.drag * p.speed * p.speed
    - Math.sin(p.pitch) * 9.4;
  p.speed = clamp(p.speed + accel * dt, 6, PLANE.maxSpeed + 26);

  // Heading: bank turns the plane, faster flight turns wider.
  const turnRate = (PLANE.turnFactor * Math.tan(p.bank)) / Math.max(p.speed, 12);
  p.heading += turnRate * dt;

  // Vertical: the flight-path angle is the pitch, softened when stalled,
  // minus the wing's own sink at low energy.
  const sink = p.stalled ? 7.5 : Math.max(0, (PLANE.stallSpeed - p.speed) * 0.06);
  p.verticalSpeed = Math.sin(p.pitch) * p.speed - sink;
  p.altitude += p.verticalSpeed * dt;

  // Move along the heading.
  p.x += Math.sin(p.heading) * p.speed * dt;
  p.z -= Math.cos(p.heading) * p.speed * dt;

  resolveGroundContact(p);
}

function resolveGroundContact(p) {
  const ground = groundHeight(p.x, p.z);
  if (p.altitude > ground + 1.2) return;

  const overStrip = onRunway(p.x, p.z);
  const headingError = Math.abs(wrapAngle(p.heading - RUNWAY.heading));
  if (overStrip && p.verticalSpeed > -4.2 && p.speed < 46 && headingError < 0.3) {
    p.altitude = ground;
    p.landed = true;
    p.touchdown = { sink: -p.verticalSpeed, speed: p.speed };
    return;
  }
  p.crashed = true;
  if (isWater(p.x, p.z)) p.crashReason = 'You ditched in the river.';
  else if (overStrip) p.crashReason = 'That arrival was too hard for the runway.';
  else p.crashReason = 'You flew into the terrain.';
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Altitude above the ground directly below, in metres. */
export function heightAboveGround(p) {
  return p.altitude - groundHeight(p.x, p.z);
}
