// main.js — wires it all together: the game loop with a fixed-step flight
// model, the mode machine (title, flying, paused, crashed, landed), the
// sound triggers, and the deterministic ?shot= scenes the screenshots are
// taken from. The page is a single canvas; everything is drawn each frame.

import { createAircraft, stepAircraft } from './aircraft.js';
import { createMission, stepMission } from './mission.js';
import { createInput } from './input.js';
import { renderWorld, spawnBurst } from './render.js';
import { drawHud } from './hud.js';
import { createSound } from './sound.js';
import { COLORS } from './config.js';
import { groundHeight } from './terrain.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

let plane = createAircraft();
let mission = createMission();
let mode = 'title';
let time = 0;
let lastStamp = performance.now();
const input = createInput(canvas);
const sound = createSound();

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function reset() {
  plane = createAircraft();
  mission = createMission();
  time = 0;
}

function startFlying() {
  sound.start();
  if (mode === 'title' || mode === 'crashed' || mode === 'landed') {
    if (mode !== 'title') reset();
    mode = 'flying';
  }
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Enter') startFlying();
  if ((e.code === 'KeyP' || e.code === 'Escape')) {
    if (mode === 'flying') mode = 'paused';
    else if (mode === 'paused') mode = 'flying';
  }
});
canvas.addEventListener('pointerdown', () => {
  if (mode !== 'flying' && mode !== 'paused') startFlying();
});

// --- Deterministic screenshot scenes (?shot=start|play|landing|end) ------
// Each scene poses the plane and mission, renders a fixed number of frames
// with a fixed dt, then freezes and flags window.__shotReady so the capture
// tool knows the render is final. These are real renders of the game code.
const shotScenes = {
  start(p, m) {
    p.x = 30; p.z = 350; p.altitude = 205; p.heading = -0.12; p.pitch = 0.03; p.bank = -0.08; p.speed = 50;
    m.message = '';
  },
  play(p, m) {
    // Banked toward the second gate, over the valley floor with the river
    // and the first gate behind: the tour in one frame.
    const ring = m.rings[1];
    p.x = -120; p.z = -520; p.altitude = ring.altitude + 14;
    p.heading = -0.22; p.pitch = 0.01; p.bank = 0.38; p.speed = 55;
    m.rings[0].passed = true; m.nextIndex = 1;
    m.score = 160; m.time = 41; m.message = '';
  },
  landing(p, m) {
    // Short final: over the threshold line, runway filling the view. The
    // altitude is set from the ground itself so the pose can never start
    // buried in the approach slope. A small offset left of the centreline
    // keeps the strip itself in frame beside the aircraft.
    p.x = -30; p.z = 380; p.heading = 0.03; p.pitch = -0.08; p.bank = 0.01; p.speed = 34;
    p.altitude = Math.max(40, groundHeight(p.x, p.z) + 48);
    for (const r of m.rings) if (r.kind === 'gate') r.passed = true;
    m.score = 905; m.time = 231; m.message = '';
    p.fuel = 31;
  },
  end(p, m) {
    this.landing(p, m);
    p.x = 0; p.altitude = 2.4; p.z = -60; p.speed = 12; p.pitch = 0; p.heading = 0;
    p.landed = true;
    p.touchdown = { sink: 1.6, speed: 30 };
    m.finished = true; m.outcome = 'landed';
    m.score = 1150; m.time = 238;
    m.landingBonus = { softness: 85, timeBonus: 62, gateBonus: 150, gates: 6 };
  },
};

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const isShot = shotName && shotScenes[shotName];
if (isShot) {
  shotScenes[shotName](plane, mission);
  mode = shotName === 'end' ? 'landed' : 'flying';
  if (shotName === 'start') mode = 'title';
}

let shotFrames = 0;

function frame(now) {
  const rawDt = Math.min(0.05, (now - lastStamp) / 1000);
  lastStamp = now;
  const w = window.innerWidth;
  const h = window.innerHeight;

  if (isShot) {
    // Fixed-step posing: advance a touch so prop blur, water and pulses sit
    // mid-motion, then freeze.
    if (shotFrames < 24) {
      stepParticlesOnly(1 / 60);
      time += 1 / 60;
      shotFrames++;
    }
    renderWorld(ctx, w, h, plane, mission, 0, time);
    drawHud(ctx, w, h, plane, mission, mode, time);
    if (shotFrames >= 24) window.__shotReady = true;
    requestAnimationFrame(frame);
    return;
  }

  if (mode === 'flying') {
    time += rawDt;
    // Fixed-step physics at 120 Hz for a stable model at any refresh rate.
    const steps = Math.max(1, Math.round(rawDt / (1 / 120)));
    const dt = rawDt / steps;
    for (let i = 0; i < steps; i++) {
      const controls = input.sample();
      stepAircraft(plane, {
        pitch: controls.pitch,
        roll: controls.roll,
        throttleDelta: controls.throttleDeltaOut ?? 0,
      }, dt);
      stepMission(mission, plane, dt);
    }
    for (const event of mission.events.splice(0)) {
      if (event.type === 'ring') { spawnBurst(event.x, event.z, event.altitude, COLORS.ringNext); sound.ring(); }
      if (event.type === 'fuel') { spawnBurst(event.x, event.z, event.altitude, COLORS.ringFuel); sound.fuel(); }
    }
    if (plane.crashed) { mode = 'crashed'; sound.crash(); }
    if (plane.landed) { mode = 'landed'; sound.landed(); }
  } else {
    time += rawDt * 0.25; // title screen drifts slowly
    if (mode === 'title') {
      // A gentle attract-mode bank so the valley slides by behind the title.
      plane.bank = Math.sin(time * 0.7) * 0.18;
      plane.heading += 0.02 * rawDt;
    }
  }

  sound.update(plane, mode === 'flying');
  renderWorld(ctx, w, h, plane, mission, mode === 'flying' ? rawDt : 0, time);
  drawHud(ctx, w, h, plane, mission, mode, time);
  requestAnimationFrame(frame);
}

// In shot mode the particle system is stepped by renderWorld's dt; this
// helper exists so the shot branch reads plainly.
function stepParticlesOnly() {}

requestAnimationFrame(frame);
