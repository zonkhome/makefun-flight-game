// config.js — every tuning number for Skyline Sortie in one place: world size,
// flight model limits, mission layout and the shared colour palette. Keeping
// the numbers here means the physics, terrain and renderer all agree.

// World is a square valley, WORLD_HALF metres from centre to edge. Beyond it
// a ring of high rim mountains closes the valley in.
export const WORLD_HALF = 2600;
export const RIM_START = 2150; // distance where the rim starts rising
export const SEA_LEVEL = 0; // terrain heights are metres above this

// The runway sits on the flat at the valley centre, aligned north (-z).
export const RUNWAY = {
  x: 0,
  z: -150,
  length: 620,
  width: 34,
  heading: 0, // landing toward -z (north)
  elevation: 2,
};

// Flight model limits (arcade, but honest about energy).
export const PLANE = {
  minSpeed: 0, // m/s
  maxSpeed: 92, // m/s at full throttle, level
  throttleAccel: 14, // m/s gained per second at full throttle
  drag: 0.0016, // quadratic drag coefficient
  stallSpeed: 26, // m/s, below this the wing stops helping
  maxPitch: 0.5, // rad nose up
  minPitch: -0.62, // rad nose down
  maxBank: 1.05, // rad of roll the stick can ask for
  rollRate: 2.4, // rad/s the plane rolls toward the asked bank
  pitchRate: 1.5, // rad/s the nose moves toward the asked pitch
  turnFactor: 9.8, // g, scaled into yaw rate by bank and speed
  fuelCapacity: 100,
  fuelBurn: 0.55, // units per second at full throttle
  startAltitude: 210,
  startSpeed: 48,
};

// Mission: fly the rings in order, then land on the runway.
export const RING_COUNT = 6;
export const RING_RADIUS = 26;
export const RING_SCORE = 100;
export const FUEL_RING_BONUS = 45;

// Palette: one art direction — late-afternoon light, teal sky to warm haze.
export const COLORS = {
  skyTop: '#2e6da8',
  skyMid: '#7db6dd',
  skyHorizon: '#f2d8a7',
  fog: '#cfdde8',
  sun: '#fff3c4',
  grassLow: '#4d7c4f',
  grassHigh: '#7a9a52',
  rock: '#7d7468',
  snow: '#f4f6f4',
  river: '#3f7fae',
  runway: '#3c4147',
  runwayMark: '#e8e8e2',
  ringNext: '#ffb02e',
  ringDone: '#57c46a',
  ringFuel: '#37b6ff',
  hud: '#eaf6ff',
  hudDim: 'rgba(234,246,255,0.55)',
  warning: '#ff5347',
};
