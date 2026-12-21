// render.js — draws the world from the chase camera: sky and sun, the
// terrain heightfield as projected strips, the river and runway, trees and
// farm buildings, the target rings, and the aircraft itself from behind,
// banking and pitching with the stick. Plain 2D canvas, no libraries: every
// vertex is projected by hand so the game is one self-contained page.

import { COLORS, RUNWAY, WORLD_HALF } from './config.js';
import { groundHeight, terrainColor, trees, buildings, riverDistance } from './terrain.js';

const FOV = 1.05; // vertical field of view, radians
const VIEW_FAR = 2500;
const ROWS = 40;
const COLS = 46;

const particles = [];

export function spawnBurst(x, z, altitude, color) {
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    particles.push({
      x: x + Math.cos(a) * 8, z: z + Math.sin(a) * 8, y: altitude + Math.sin(a * 2) * 5,
      vx: Math.cos(a) * 14, vz: Math.sin(a) * 14, vy: (Math.random() - 0.3) * 10,
      life: 1, color,
    });
  }
}

function stepParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const s = particles[i];
    s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt;
    s.vy -= 9 * dt;
    s.life -= dt * 0.9;
    if (s.life <= 0) particles.splice(i, 1);
  }
}

// A projector bound to one frame's camera.
function makeCamera(p, w, h) {
  const camAlt = p.altitude + 11;
  const back = 34;
  const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
  const cam = { x: p.x - fx * back, z: p.z - fz * back, y: camAlt };
  const pitch = p.pitch * 0.55;
  const cosP = Math.cos(pitch), sinP = Math.sin(pitch);
  const cosH = Math.cos(p.heading), sinH = Math.sin(p.heading);
  const f = (h / 2) / Math.tan(FOV / 2);
  const cx = w / 2, cy = h / 2;

  // World point -> screen [x, y, depth] or null when behind the camera.
  function project(x, y, z) {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const vx = dx * cosH + dz * sinH;
    const vz = dx * sinH - dz * cosH;
    const vy = dy * cosP - vz * sinP;
    const vz2 = dy * sinP + vz * cosP;
    if (vz2 < 3) return null;
    return [cx + (vx * f) / vz2, cy - (vy * f) / vz2, vz2];
  }
  return { cam, project, f, cx, cy };
}

function shade([r, g, b], k) {
  return `rgb(${Math.min(255, r * k) | 0},${Math.min(255, g * k) | 0},${Math.min(255, b * k) | 0})`;
}

function fogMix([r, g, b], depth) {
  const t = Math.min(1, Math.max(0, (depth - 500) / (VIEW_FAR - 500)));
  const fr = 207, fg = 221, fb = 232;
  const k = t * t * 0.85;
  return `rgb(${r + (fr - r) * k | 0},${g + (fg - g) * k | 0},${b + (fb - b) * k | 0})`;
}

export function renderWorld(ctx, w, h, p, mission, dt, time) {
  const cam = makeCamera(p, w, h);
  drawSky(ctx, w, h, p, cam);
  drawTerrain(ctx, w, h, p, cam);
  drawRunway(ctx, cam);
  drawScatter(ctx, cam, p);
  drawRings(ctx, cam, mission, time);
  stepParticles(dt);
  drawParticles(ctx, cam);
  drawPlaneShadow(ctx, cam, p);
  drawPlane(ctx, w, h, p, time);
  return cam;
}

function drawSky(ctx, w, h, p, cam) {
  const horizonY = cam.cy + Math.tan(p.pitch * 0.55) * cam.f * 0.9 + h * 0.02;
  const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizonY, 1));
  grad.addColorStop(0, COLORS.skyTop);
  grad.addColorStop(0.62, COLORS.skyMid);
  grad.addColorStop(1, COLORS.skyHorizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // The sun rides a fixed world bearing (west-northwest), so turning the
  // plane moves it across the sky as it should.
  const sunBearing = -2.25; // rad, world direction
  const rel = Math.atan2(Math.sin(sunBearing - p.heading), Math.cos(sunBearing - p.heading));
  const sunX = cam.cx + Math.tan(rel) * cam.f * 0.9;
  const sunY = horizonY - h * 0.16;
  if (sunX > -120 && sunX < w + 120) {
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 120);
    glow.addColorStop(0, 'rgba(255,243,196,0.9)');
    glow.addColorStop(0.25, 'rgba(255,232,170,0.35)');
    glow.addColorStop(1, 'rgba(255,232,170,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 120, sunY - 120, 240, 240);
    ctx.fillStyle = COLORS.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 17, 0, Math.PI * 2);
    ctx.fill();
  }

  // Two far ridge silhouettes for parallax depth at the horizon.
  for (const [lift, color, seed] of [[26, 'rgba(90,120,150,0.35)', 3], [12, 'rgba(70,100,130,0.4)', 9]]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 2);
    for (let x = 0; x <= w; x += 16) {
      const a = (x / w - 0.5) * 2.4 + p.heading * 3;
      const ridge = Math.sin(a * 2.1 + seed) * 9 + Math.sin(a * 5.3 + seed * 2) * 5;
      ctx.lineTo(x, horizonY - lift - ridge);
    }
    ctx.lineTo(w, horizonY + 2);
    ctx.closePath();
    ctx.fill();
  }
}

// Terrain as camera-aligned strips: rows of constant depth, so the mesh is
// dense near the camera and sparse at the fog line.
function drawTerrain(ctx, w, h, p, cam) {
  const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
  const rx = Math.cos(p.heading), rz = Math.sin(p.heading);
  const grid = [];
  for (let r = 0; r <= ROWS; r++) {
    const t = r / ROWS;
    const depth = 6 + (VIEW_FAR - 6) * t * t;
    const halfWidth = depth * Math.tan(FOV / 2) * (w / h) * 1.25;
    const row = [];
    for (let c = 0; c <= COLS; c++) {
      const side = -halfWidth + (2 * halfWidth * c) / COLS;
      const wx = cam.cam.x + fx * depth + rx * side;
      const wz = cam.cam.z + fz * depth + rz * side;
      const gy = groundHeight(wx, wz);
      row.push({ wx, wz, gy, s: cam.project(wx, gy, wz) });
    }
    grid.push(row);
  }
  for (let r = ROWS - 1; r >= 0; r--) {
    for (let c = 0; c < COLS; c++) {
      const a = grid[r][c], b = grid[r][c + 1], d = grid[r + 1][c], e = grid[r + 1][c + 1];
      if (!a.s || !b.s || !d.s || !e.s) continue;
      const midH = (a.gy + b.gy + d.gy + e.gy) / 4;
      const slope = Math.min(1, Math.abs(a.gy - e.gy) / 26);
      // Water only where the river actually runs: the airfield plateau sits
      // at the same height as the waterline and must not read as a lake.
      const midX = (a.wx + b.wx + d.wx + e.wx) / 4;
      const midZ = (a.wz + b.wz + d.wz + e.wz) / 4;
      const base = midH < 3.2 && riverDistance(midX, midZ) < 42
        ? [63, 127, 174]
        : terrainColor(midH, slope);
      // Cheap sun shading: faces that fall away eastward sit darker.
      const east = (b.gy + e.gy - a.gy - d.gy) / 30;
      const lit = 0.92 + Math.max(-0.16, Math.min(0.2, east));
      const depth = a.s[2];
      const fill = depth > 480 ? fogMix(base, depth) : shade(base, lit);
      ctx.fillStyle = fill;
      ctx.strokeStyle = fill; // stroke closes the anti-aliasing seams
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a.s[0], a.s[1]);
      ctx.lineTo(b.s[0], b.s[1]);
      ctx.lineTo(e.s[0], e.s[1]);
      ctx.lineTo(d.s[0], d.s[1]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
}

function drawRunway(ctx, cam) {
  const { x, z, length, width, elevation } = RUNWAY;
  const hw = width / 2, hl = length / 2;
  const corners = [
    cam.project(x - hw, elevation + 0.4, z - hl),
    cam.project(x + hw, elevation + 0.4, z - hl),
    cam.project(x + hw, elevation + 0.4, z + hl),
    cam.project(x - hw, elevation + 0.4, z + hl),
  ];
  if (corners.some((c) => !c)) return;
  ctx.fillStyle = COLORS.runway;
  ctx.beginPath();
  corners.forEach((c, i) => (i === 0 ? ctx.moveTo(c[0], c[1]) : ctx.lineTo(c[0], c[1])));
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = COLORS.runwayMark;
  // Centreline dashes.
  for (let i = -hl + 30; i < hl - 20; i += 44) {
    const a = cam.project(x, elevation + 0.5, z + i);
    const b = cam.project(x, elevation + 0.5, z + i + 22);
    if (!a || !b) continue;
    ctx.lineWidth = Math.max(1, 130 / a[2]);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
  // Threshold bars at the north end (the landing end when flying north).
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const a = cam.project(x + i * 2.4, elevation + 0.5, z - hl + 6);
    const b = cam.project(x + i * 2.4, elevation + 0.5, z - hl + 26);
    if (!a || !b) continue;
    ctx.lineWidth = Math.max(1, 60 / a[2]);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
  // Edge lights.
  ctx.fillStyle = '#ffd98a';
  for (let i = -hl; i <= hl; i += 40) {
    for (const sideSign of [-1, 1]) {
      const s = cam.project(x + sideSign * (hw + 2), elevation + 1.2, z + i);
      if (!s) continue;
      const r = Math.max(1, 60 / s[2]);
      ctx.beginPath();
      ctx.arc(s[0], s[1], r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawScatter(ctx, cam, p) {
  const items = [];
  for (const t of trees) {
    const d = Math.hypot(t.x - p.x, t.z - p.z);
    if (d < 1500) items.push({ d, kind: 'tree', o: t });
  }
  for (const b of buildings) {
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    if (d < 1500) items.push({ d, kind: 'barn', o: b });
  }
  items.sort((a, b) => b.d - a.d);
  for (const { kind, o } of items) {
    if (kind === 'tree') drawTree(ctx, cam, o);
    else drawBarn(ctx, cam, o);
  }
}

function drawTree(ctx, cam, t) {
  const base = cam.project(t.x, t.h, t.z);
  if (!base) return;
  const size = (15 * t.s * cam.f) / base[2] / 10;
  if (size < 1.5) return;
  ctx.strokeStyle = '#5a4632';
  ctx.lineWidth = Math.max(1, size * 0.14);
  ctx.beginPath();
  ctx.moveTo(base[0], base[1]);
  ctx.lineTo(base[0], base[1] - size * 0.5);
  ctx.stroke();
  ctx.fillStyle = '#2f5d33';
  for (let i = 0; i < 3; i++) {
    const y = base[1] - size * (0.35 + i * 0.3);
    const wHalf = size * (0.62 - i * 0.15);
    ctx.beginPath();
    ctx.moveTo(base[0] - wHalf, y);
    ctx.lineTo(base[0] + wHalf, y);
    ctx.lineTo(base[0], y - size * 0.55);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBarn(ctx, cam, b) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  const corner = (lx, lz, y) => cam.project(b.x + lx * c - lz * s, b.h + y, b.z + lx * s + lz * c);
  const base = [
    corner(-b.w / 2, -b.d / 2, 0), corner(b.w / 2, -b.d / 2, 0),
    corner(b.w / 2, b.d / 2, 0), corner(-b.w / 2, b.d / 2, 0),
  ];
  const top = [
    corner(-b.w / 2, -b.d / 2, b.ht), corner(b.w / 2, -b.d / 2, b.ht),
    corner(b.w / 2, b.d / 2, b.ht), corner(-b.w / 2, b.d / 2, b.ht),
  ];
  if (base.some((v) => !v) || top.some((v) => !v)) return;
  ctx.fillStyle = '#8a4f3a';
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    ctx.beginPath();
    ctx.moveTo(base[i][0], base[i][1]);
    ctx.lineTo(base[j][0], base[j][1]);
    ctx.lineTo(top[j][0], top[j][1]);
    ctx.lineTo(top[i][0], top[i][1]);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#6e3b2a';
  ctx.beginPath();
  top.forEach((v, i) => (i === 0 ? ctx.moveTo(v[0], v[1]) : ctx.lineTo(v[0], v[1])));
  ctx.closePath();
  ctx.fill();
}

function drawRings(ctx, cam, mission, time) {
  const next = mission.rings.find((r) => r.kind === 'gate' && !r.passed);
  for (const ring of mission.rings) {
    const isNext = ring === next;
    const isFuel = ring.kind === 'fuel';
    if (ring.passed) continue;
    const ux = Math.cos(ring.heading), uz = Math.sin(ring.heading);
    const pts = [];
    let ok = true;
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const s = cam.project(
        ring.x + ux * Math.cos(a) * ring.radius,
        ring.altitude + Math.sin(a) * ring.radius,
        ring.z + uz * Math.cos(a) * ring.radius,
      );
      if (!s) { ok = false; break; }
      pts.push(s);
    }
    if (!ok || pts.length === 0) continue;
    const depth = pts[0][2];
    const pulse = isNext ? 0.75 + 0.25 * Math.sin(time * 4) : 1;
    ctx.strokeStyle = isFuel ? COLORS.ringFuel : COLORS.ringNext;
    ctx.globalAlpha = (isNext ? 0.95 : 0.5) * pulse;
    ctx.lineWidth = Math.max(2, Math.min(11, 340 / depth));
    ctx.beginPath();
    pts.forEach((s, i) => (i === 0 ? ctx.moveTo(s[0], s[1]) : ctx.lineTo(s[0], s[1])));
    ctx.stroke();
    ctx.globalAlpha = 0.1 * pulse;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawParticles(ctx, cam) {
  for (const s of particles) {
    const pt = cam.project(s.x, s.y, s.z);
    if (!pt) continue;
    ctx.globalAlpha = Math.max(0, s.life) * 0.9;
    ctx.fillStyle = s.color;
    const r = Math.max(1.5, 90 / pt[2]);
    ctx.beginPath();
    ctx.arc(pt[0], pt[1], r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPlaneShadow(ctx, cam, p) {
  const g = groundHeight(p.x, p.z);
  const s = cam.project(p.x, g + 0.6, p.z);
  if (!s) return;
  const agl = Math.max(0, p.altitude - g);
  const scale = Math.max(0.25, 1 - agl / 320);
  ctx.fillStyle = `rgba(20,30,20,${0.34 * scale})`;
  ctx.beginPath();
  ctx.ellipse(s[0], s[1], 34 * scale * (cam.f / s[2]) * 0.09 + 8, 10 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
}

// The aircraft, drawn from the chase view: a cream-and-red bush plane seen
// from behind and above. Bank rolls the drawing; pitch nudges it on screen.
export function drawPlane(ctx, w, h, p, time) {
  const cx = w / 2;
  const cy = h * 0.60 + Math.sin(p.pitch) * h * 0.05;
  const S = Math.min(w, h) / 5.4; // plane scale on screen
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-p.bank * 0.8);
  ctx.scale(S / 100, S / 100);

  // Main wing.
  ctx.fillStyle = '#c33f2e';
  roundRect(ctx, -104, -6, 208, 17, 8);
  ctx.fill();
  ctx.fillStyle = '#e8e2d4';
  roundRect(ctx, -104, -9, 208, 8, 4);
  ctx.fill();
  // Wing struts.
  ctx.strokeStyle = '#7a7f85';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-16, 8); ctx.lineTo(-52, 26);
  ctx.moveTo(16, 8); ctx.lineTo(52, 26);
  ctx.stroke();
  // Fuselage, tail toward the viewer.
  const body = ctx.createLinearGradient(0, -64, 0, 44);
  body.addColorStop(0, '#f2ecdc');
  body.addColorStop(1, '#cfc7b2');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -66);
  ctx.bezierCurveTo(15, -58, 19, -20, 17, 12);
  ctx.bezierCurveTo(16, 34, 9, 46, 0, 46);
  ctx.bezierCurveTo(-9, 46, -16, 34, -17, 12);
  ctx.bezierCurveTo(-19, -20, -15, -58, 0, -66);
  ctx.fill();
  // Red cheatline.
  ctx.fillStyle = '#c33f2e';
  ctx.fillRect(-17.5, 6, 35, 6);
  // Canopy.
  ctx.fillStyle = '#9fd4e8';
  ctx.beginPath();
  ctx.ellipse(0, -34, 10.5, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.ellipse(-3.5, -40, 3.6, 8, -0.3, 0, Math.PI * 2);
  ctx.fill();
  // Vertical fin and rudder.
  ctx.fillStyle = '#c33f2e';
  ctx.beginPath();
  ctx.moveTo(-3.4, 30);
  ctx.lineTo(0, 6);
  ctx.lineTo(3.4, 30);
  ctx.lineTo(3.4, 44);
  ctx.lineTo(-3.4, 44);
  ctx.closePath();
  ctx.fill();
  // Tailplane.
  ctx.fillStyle = '#e8e2d4';
  roundRect(ctx, -36, 36, 72, 9, 4);
  ctx.fill();
  // Tail wheel and main gear.
  ctx.fillStyle = '#2c2f33';
  ctx.beginPath(); ctx.arc(-26, 30, 8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(26, 30, 8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(0, 48, 4.5, 0, Math.PI * 2); ctx.fill();
  // Nav lights: port red, starboard green, tail white (blinking).
  ctx.fillStyle = '#ff4040';
  ctx.beginPath(); ctx.arc(-103, -2, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3aff70';
  ctx.beginPath(); ctx.arc(103, -2, 3.6, 0, Math.PI * 2); ctx.fill();
  if (Math.sin(time * 5) > 0.2) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, 47, 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
