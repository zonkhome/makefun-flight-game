// hud.js — the instrument panel and the screens around the flying: airspeed
// and altitude tapes, a heading strip, an artificial horizon with a pitch
// ladder, throttle and fuel bars, the guide arrow to the next ring, pilot
// messages and warnings, and the title / crash / landed panels.

import { COLORS } from './config.js';
import { nextGate, bearingTo, HOME } from './mission.js';
import { heightAboveGround } from './aircraft.js';

const MS_TO_KT = 1.94384;
const M_TO_FT = 3.28084;

function box(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,24,36,0.55)';
  ctx.strokeStyle = 'rgba(234,246,255,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();
}

function label(ctx, text, x, y, size = 11, color = COLORS.hudDim, align = 'left') {
  ctx.fillStyle = color;
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

function value(ctx, text, x, y, size = 24, align = 'left') {
  ctx.fillStyle = COLORS.hud;
  ctx.font = `700 ${size}px ui-monospace, monospace`;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

export function drawHud(ctx, w, h, p, mission, mode, time) {
  if (mode === 'title') {
    drawTitle(ctx, w, h, time);
    return;
  }
  drawTapes(ctx, w, h, p);
  drawHeadingTape(ctx, w, h, p);
  drawHorizon(ctx, w, h, p);
  drawBars(ctx, w, h, p);
  drawScore(ctx, w, h, mission);
  drawGuide(ctx, w, h, p, mission);
  drawWarnings(ctx, w, h, p, mission, time);
  if (mission.message && mission.time < mission.messageUntil && mode === 'flying') {
    label(ctx, mission.message, w / 2, h * 0.2, 17, COLORS.hud, 'center');
  }
  if (mode === 'crashed') drawEndPanel(ctx, w, h, 'DOWN', p.crashReason, mission, 'Press Enter to fly again');
  if (mode === 'landed') drawEndPanel(ctx, w, h, 'HOME SAFE', 'You landed on the runway.', mission, 'Press Enter to fly again');
  if (mode === 'paused') drawEndPanel(ctx, w, h, 'PAUSED', 'The sortie is on hold.', mission, 'Press P to resume');
}

function drawTapes(ctx, w, h, p) {
  // Airspeed, left.
  box(ctx, 18, h * 0.34, 92, 64);
  label(ctx, 'AIRSPEED', 64, h * 0.34 + 17, 10, COLORS.hudDim, 'center');
  value(ctx, `${Math.round(p.speed * MS_TO_KT)}`, 64, h * 0.34 + 46, 25, 'center');
  label(ctx, 'KT', 64, h * 0.34 + 60, 9, COLORS.hudDim, 'center');
  // Altitude, right: sea-level and above-ground.
  box(ctx, w - 128, h * 0.34, 110, 64);
  label(ctx, 'ALTITUDE', w - 73, h * 0.34 + 17, 10, COLORS.hudDim, 'center');
  value(ctx, `${Math.round(p.altitude * M_TO_FT)}`, w - 73, h * 0.34 + 46, 25, 'center');
  label(ctx, `FT · AGL ${Math.max(0, Math.round(heightAboveGround(p) * M_TO_FT))}`, w - 73, h * 0.34 + 60, 9, COLORS.hudDim, 'center');
  // Vertical speed under the altitude tape.
  const vs = Math.round(p.verticalSpeed * 196.85); // m/s -> ft/min
  label(ctx, `${vs >= 0 ? '+' : ''}${vs} FT/MIN`, w - 73, h * 0.34 + 82, 11, p.verticalSpeed < -3 ? COLORS.warning : COLORS.hudDim, 'center');
}

function drawHeadingTape(ctx, w, h, p) {
  const cx = w / 2;
  box(ctx, cx - 110, 14, 220, 30);
  const deg = ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - 106, 16, 212, 26);
  ctx.clip();
  for (let d = -60; d <= 60; d += 5) {
    const shown = ((Math.round(deg / 5) * 5 + d) % 360 + 360) % 360;
    const x = cx + (shown - deg + (Math.round(deg / 5) * 5 - deg)) * 2.4 + (d - (Math.round(deg / 5) * 5 - deg)) * 0; // centred ticks
    const tickX = cx + (d - (deg - Math.round(deg / 5) * 5)) * 2.4;
    void x;
    ctx.strokeStyle = 'rgba(234,246,255,0.6)';
    ctx.beginPath();
    ctx.moveTo(tickX, 38);
    ctx.lineTo(tickX, shown % 30 === 0 ? 30 : 34);
    ctx.stroke();
    if (shown % 30 === 0) {
      const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      label(ctx, names[shown] ?? `${shown / 10}`, tickX, 27, 11, COLORS.hud, 'center');
    }
  }
  ctx.restore();
  ctx.fillStyle = COLORS.ringNext;
  ctx.beginPath();
  ctx.moveTo(cx - 5, 46);
  ctx.lineTo(cx + 5, 46);
  ctx.lineTo(cx, 52);
  ctx.closePath();
  ctx.fill();
  value(ctx, `${String(Math.round(deg)).padStart(3, '0')}°`, cx, 72, 14, 'center');
}

function drawHorizon(ctx, w, h, p) {
  const cx = w / 2;
  const cy = h * 0.52;
  // Fixed aircraft symbol.
  ctx.strokeStyle = COLORS.ringNext;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy);
  ctx.lineTo(cx - 10, cy);
  ctx.lineTo(cx - 10, cy + 6);
  ctx.moveTo(cx + 34, cy);
  ctx.lineTo(cx + 10, cy);
  ctx.lineTo(cx + 10, cy + 6);
  ctx.stroke();
  ctx.fillStyle = COLORS.ringNext;
  ctx.beginPath();
  ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
  ctx.fill();
  // Pitch ladder, rolling with the plane.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-p.bank);
  ctx.strokeStyle = 'rgba(234,246,255,0.5)';
  ctx.fillStyle = 'rgba(234,246,255,0.7)';
  ctx.font = '600 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const deg of [-20, -10, 10, 20]) {
    const y = -Math.tan(deg * Math.PI / 180) * h * 0.42 + Math.tan(p.pitch) * h * 0.42;
    if (Math.abs(y) > 90) continue;
    const half = deg % 20 === 0 ? 26 : 16;
    ctx.beginPath();
    if (deg > 0) { ctx.moveTo(-half, y); ctx.lineTo(half, y); }
    else { ctx.moveTo(-half, y); ctx.lineTo(-half + 10, y); ctx.moveTo(half, y); ctx.lineTo(half - 10, y); }
    ctx.stroke();
    ctx.fillText(`${Math.abs(deg)}`, -half - 12, y + 3);
    ctx.fillText(`${Math.abs(deg)}`, half + 12, y + 3);
  }
  // Horizon line itself.
  const hy = Math.tan(p.pitch) * h * 0.42;
  ctx.strokeStyle = 'rgba(234,246,255,0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-70, hy);
  ctx.lineTo(70, hy);
  ctx.stroke();
  ctx.restore();
}

function drawBars(ctx, w, h, p) {
  const x = 18, y = h - 64;
  label(ctx, 'THROTTLE', x, y - 6, 10);
  bar(ctx, x, y, 130, 10, p.throttle, '#ffb02e');
  label(ctx, 'FUEL', x, y + 26, 10, p.fuel < 25 ? COLORS.warning : COLORS.hudDim);
  bar(ctx, x, y + 32, 130, 10, p.fuel / 100, p.fuel < 25 ? COLORS.warning : '#57c46a');
  if (!p.engineOn) label(ctx, 'ENGINE DRY — GLIDE', x, y + 58, 11, COLORS.warning);
}

function bar(ctx, x, y, w, h, frac, color) {
  ctx.fillStyle = 'rgba(10,24,36,0.55)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(3, w * Math.min(1, frac)), h, 4);
  ctx.fill();
}

function drawScore(ctx, w, h, mission) {
  const gates = mission.rings.filter((r) => r.kind === 'gate');
  const done = gates.filter((r) => r.passed).length;
  box(ctx, 18, 14, 168, 52);
  label(ctx, 'SCORE', 28, 32, 10);
  value(ctx, `${mission.score}`, 28, 56, 20);
  label(ctx, `RINGS ${done}/${gates.length}`, 108, 32, 10);
  const t = Math.floor(mission.time);
  label(ctx, `TIME ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, 108, 52, 11, COLORS.hud);
}

function drawGuide(ctx, w, h, p, mission) {
  const gate = nextGate(mission);
  const target = gate ?? HOME;
  const { relative, distance } = bearingTo(p, target.x, target.z);
  const cx = w / 2, cy = h * 0.52;
  const ang = relative; // 0 = straight ahead
  const R = 120;
  const x = cx + Math.sin(ang) * R;
  const y = cy - Math.cos(ang) * R * 0.28 - 66;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = gate ? COLORS.ringNext : '#57c46a';
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(7, 6);
  ctx.lineTo(0, 2);
  ctx.lineTo(-7, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  label(ctx, gate ? `RING ${Math.round(distance)} M` : `RUNWAY ${Math.round(distance)} M`, x, y + 24, 10, COLORS.hudDim, 'center');
}

function drawWarnings(ctx, w, h, p, mission, time) {
  const warnings = [];
  if (p.stalled && !p.crashed && !p.landed) warnings.push('STALL');
  if (p.fuel < 25 && p.engineOn) warnings.push('LOW FUEL');
  if (heightAboveGround(p) < 26 && p.verticalSpeed < -6) warnings.push('PULL UP');
  if (warnings.length === 0) return;
  if (Math.sin(time * 7) < -0.25) return; // blink
  ctx.fillStyle = COLORS.warning;
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(warnings.join('  ·  '), w / 2, h * 0.3);
}

function drawTitle(ctx, w, h, time) {
  ctx.fillStyle = 'rgba(8,20,32,0.38)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff7e0';
  ctx.font = '800 54px system-ui, sans-serif';
  ctx.fillText('SKYLINE SORTIE', w / 2, h * 0.3);
  ctx.fillStyle = COLORS.hud;
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText('Fly the amber rings around the valley, mind your fuel, and land back on the runway.', w / 2, h * 0.3 + 36);
  const lines = [
    'Arrows or mouse — steer and climb   ·   W/S also pitch',
    'Shift / Ctrl or mouse wheel — throttle   ·   R/F work too',
    'Blue ring — fuel   ·   P — pause   ·   Enter — start',
  ];
  ctx.font = '500 14px system-ui, sans-serif';
  ctx.fillStyle = COLORS.hudDim;
  lines.forEach((line, i) => ctx.fillText(line, w / 2, h * 0.62 + i * 22));
  if (Math.sin(time * 3) > -0.3) {
    ctx.fillStyle = COLORS.ringNext;
    ctx.font = '700 19px system-ui, sans-serif';
    ctx.fillText('PRESS ENTER OR CLICK TO FLY', w / 2, h * 0.82);
  }
}

function drawEndPanel(ctx, w, h, title, reason, mission, hint) {
  ctx.fillStyle = 'rgba(8,20,32,0.5)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff7e0';
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillText(title, w / 2, h * 0.34);
  ctx.fillStyle = COLORS.hud;
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(reason, w / 2, h * 0.34 + 32);
  const gates = mission.rings.filter((r) => r.kind === 'gate' && r.passed).length;
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText(`Score ${mission.score} · Rings ${gates}/${mission.rings.filter((r) => r.kind === 'gate').length} · Time ${Math.floor(mission.time)}s`, w / 2, h * 0.34 + 62);
  if (mission.landingBonus) {
    const b = mission.landingBonus;
    ctx.fillStyle = COLORS.hudDim;
    ctx.fillText(`Landing +${b.softness} · Time +${b.timeBonus} · All rings +${b.gateBonus}`, w / 2, h * 0.34 + 86);
  }
  ctx.fillStyle = COLORS.ringNext;
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillText(hint, w / 2, h * 0.72);
}
