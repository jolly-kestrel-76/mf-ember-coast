// Instruments and overlays: compass tape, mission card, radar, the lit
// instrument cluster (speed, artificial horizon, altimeter), throttle / fuel
// / hull bars, target marker, warnings, and the title / briefing / debrief
// screens. Everything a screenshot needs to read as "a real flight game".

import { PALETTE, clamp, headingDelta, rad2deg } from './config.js';
import { ISLANDS } from './terrain.js';
import { altitudeFeet, headingDeg, speedKnots } from './physics.js';
import { project } from './render-world.js';

const FONT = 'system-ui, "Segoe UI", sans-serif';

function panel(ctx, x, y, w, h, r = 14) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PALETTE.panel;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function label(ctx, text, x, y, size = 12, colour = '#ffcf96', align = 'center', weight = 700) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

export function drawHud(ctx, state) {
  const { view, plane } = state;
  drawCompass(ctx, view, plane);
  drawMissionCard(ctx, state);
  drawRadar(ctx, state);
  drawTargetMarker(ctx, state);
  drawInstrumentCluster(ctx, state);
  drawWarnings(ctx, state);
  if (state.message && state.time < state.message.until) drawToast(ctx, state);
  label(ctx, 'W/S throttle · Arrows pitch & bank · Mouse steers · Space drop · P pause · M mute',
    18, view.h - 16, 12.5, 'rgba(255,230,200,0.75)', 'left', 600);
}

function drawCompass(ctx, view, plane) {
  const w = 470, x = view.w / 2 - w / 2, y = 14, h = 46;
  panel(ctx, x, y, w, h, 12);
  const hdg = headingDeg(plane);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 4, w - 8, h - 8, 9);
  ctx.clip();
  const pxPerDeg = 3.4;
  for (let d = -80; d <= 80; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const offset = headingDelta(hdg, deg);
    const tx = view.w / 2 + offset * pxPerDeg;
    if (tx < x + 8 || tx > x + w - 8) continue;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? '#ffd166' : 'rgba(255,220,180,0.55)';
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(tx, y + h - 8);
    ctx.lineTo(tx, y + h - (major ? 20 : 14));
    ctx.stroke();
    if (major) {
      const names = { 0: 'N', 30: '03', 60: '06', 90: 'E', 120: '12', 150: '15', 180: 'S', 210: '21', 240: '24', 270: 'W', 300: '30', 330: '33' };
      label(ctx, names[deg] ?? '', tx, y + 15, deg % 90 === 0 ? 17 : 13.5, deg % 90 === 0 ? '#ffd166' : '#ffe9bd');
    }
  }
  ctx.restore();
  // Heading bug and digital readout.
  ctx.fillStyle = '#ff5d5d';
  ctx.beginPath();
  ctx.moveTo(view.w / 2 - 8, y + 2);
  ctx.lineTo(view.w / 2 + 8, y + 2);
  ctx.lineTo(view.w / 2, y + 13);
  ctx.closePath();
  ctx.fill();
  label(ctx, `HDG ${String(Math.round(hdg) % 360).padStart(3, '0')}°`, view.w / 2, y + h + 17, 17, '#fff3e0');
}

function drawMissionCard(ctx, state) {
  const { sortie, sortieIndex, progress, score, elapsed, cratesLeft } = state;
  const x = 16, y = 14, w = 356, h = cratesLeft != null ? 128 : 108;
  panel(ctx, x, y, w, h);
  label(ctx, sortie.short, x + 16, y + 24, 15.5, '#ffd166', 'left');
  label(ctx, sortie.objective, x + 16, y + 50, 14.5, '#fff3e0', 'left', 600);
  // Progress pips.
  const total = progress.total, done = progress.done;
  for (let i = 0; i < total; i++) {
    ctx.beginPath();
    ctx.arc(x + 24 + i * 26, y + 78, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = i < done ? '#4fe3c1' : i === done ? '#ffd166' : 'rgba(255,230,200,0.25)';
    ctx.fill();
    if (i === done) {
      ctx.strokeStyle = '#fff3e0';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  const mins = Math.floor(elapsed / 60), secs = Math.floor(elapsed % 60);
  label(ctx, `SCORE ${score}`, x + w - 16, y + 24, 16.5, '#fff3e0', 'right');
  label(ctx, `${mins}:${String(secs).padStart(2, '0')}`, x + w - 16, y + 50, 14, 'rgba(255,230,200,0.8)', 'right', 600);
  if (cratesLeft != null) {
    label(ctx, `CRATES ${'▣ '.repeat(cratesLeft).trim() || '— none left'}`, x + 16, y + 106, 14, '#ffcf96', 'left');
  }
  void sortieIndex;
}

function drawRadar(ctx, state) {
  const { view, plane, target } = state;
  const cx = view.w - 96, cy = 96, r = 78, range = 3400;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.panel;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(23,64,84,0.9)';
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  // North-up chart: islands as warm blobs, runway as a strip.
  for (const isle of ISLANDS) {
    const ix = cx + ((isle.x - plane.x) / range) * r;
    const iy = cy + ((isle.z - plane.z) / range) * r;
    const ir = (isle.radius / range) * r * 0.82;
    if (ix < cx - r - ir || ix > cx + r + ir || iy < cy - r - ir || iy > cy + r + ir) continue;
    ctx.beginPath();
    ctx.arc(ix, iy, ir, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(214,150,90,0.55)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ix, iy, ir * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(110,148,74,0.65)';
    ctx.fill();
  }
  const rx = cx + ((0 - plane.x) / range) * r;
  const ry = cy + ((0 - plane.z) / range) * r;
  ctx.fillStyle = '#fff3e0';
  ctx.fillRect(rx - 2, ry - 11, 4, 22);
  // Sweep.
  const sweep = state.time * 1.4;
  const grad = ctx.createConicGradient?.(sweep, cx, cy);
  if (grad) {
    grad.addColorStop(0, 'rgba(79,227,193,0.35)');
    grad.addColorStop(0.12, 'rgba(79,227,193,0)');
    grad.addColorStop(1, 'rgba(79,227,193,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  ctx.strokeStyle = 'rgba(79,227,193,0.35)';
  ctx.lineWidth = 1;
  for (const rr of [r / 3, (2 * r) / 3, r]) {
    ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke();
  }
  if (target) {
    const tx = cx + clamp(((target.x - plane.x) / range) * r, -r + 8, r - 8);
    const ty = cy + clamp(((target.z - plane.z) / range) * r, -r + 8, r - 8);
    const pulse = 5 + Math.sin(state.time * 5) * 1.6;
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(tx, ty - pulse - 3);
    ctx.lineTo(tx + pulse, ty);
    ctx.lineTo(tx, ty + pulse + 3);
    ctx.lineTo(tx - pulse, ty);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // Own ship: a little arrow on heading.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#fff3e0';
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(7, 8);
  ctx.lineTo(0, 4);
  ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  label(ctx, 'N', cx, cy - r - 16, 13, '#ffd166');
}

function drawTargetMarker(ctx, state) {
  const { view, cam, target, plane } = state;
  if (!target) return;
  const p = project(cam, view, target);
  const dist = Math.hypot(target.x - plane.x, target.z - plane.z);
  const distText = dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
  const onScreen = p && p.x > 70 && p.x < view.w - 70 && p.y > 90 && p.y < view.h - 190;
  if (onScreen) {
    const s = 17 + Math.sin(state.time * 5) * 2.5;
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - s);
    ctx.lineTo(p.x + s, p.y);
    ctx.lineTo(p.x, p.y + s);
    ctx.lineTo(p.x - s, p.y);
    ctx.closePath();
    ctx.stroke();
    label(ctx, `${target.label} · ${distText}`, p.x, p.y - s - 16, 15, '#ffd166');
  } else {
    // Edge arrow pointing the way to turn.
    const bearing = Math.atan2(target.x - plane.x, -(target.z - plane.z));
    const rel = bearing - plane.heading;
    const cx = view.w / 2, cy = view.h / 2 - 40;
    const ax = cx + Math.sin(rel) * (view.w / 2 - 90);
    const ay = cy - Math.cos(rel) * (view.h / 2 - 170);
    ctx.save();
    ctx.translate(clamp(ax, 60, view.w - 60), clamp(ay, 110, view.h - 220));
    ctx.rotate(rel);
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(14, 12);
    ctx.lineTo(0, 5);
    ctx.lineTo(-14, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    label(ctx, `${target.label} · ${distText}`,
      clamp(ax, 90, view.w - 90), clamp(ay, 110, view.h - 220) + 34, 14.5, '#ffd166');
  }
}

function gaugeFace(ctx, cx, cy, r, title) {
  ctx.beginPath();
  ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
  ctx.fillStyle = '#241f3a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,180,84,0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#17142a';
  ctx.fill();
  label(ctx, title, cx, cy + r - 11, 10.5, '#ffcf96');
}

function needle(ctx, cx, cy, r, angle, colour = '#ffd166', width = 3.4) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * r * 0.18, cy - Math.sin(angle) * r * 0.18);
  ctx.lineTo(cx + Math.cos(angle) * r * 0.82, cy + Math.sin(angle) * r * 0.82);
  ctx.stroke();
  ctx.fillStyle = '#fff3e0';
  ctx.beginPath();
  ctx.arc(cx, cy, 4.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawInstrumentCluster(ctx, state) {
  const { view, plane } = state;
  const w = 668, h = 148;
  const x = view.w / 2 - w / 2, y = view.h - h - 14;
  panel(ctx, x, y, w, h, 18);
  const cy = y + 74, r = 47;

  // --- Airspeed (knots) ---
  const sx = x + 92;
  gaugeFace(ctx, sx, cy, r, 'KNOTS');
  for (let kt = 0; kt <= 200; kt += 20) {
    const a = Math.PI * 0.75 + (kt / 200) * Math.PI * 1.5;
    const inner = kt % 40 === 0 ? 0.78 : 0.86;
    ctx.strokeStyle = kt < 62 ? '#ff5d5d' : '#ffe9bd';
    ctx.lineWidth = kt % 40 === 0 ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(sx + Math.cos(a) * r * inner, cy + Math.sin(a) * r * inner);
    ctx.lineTo(sx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95);
    ctx.stroke();
    if (kt % 40 === 0) label(ctx, String(kt), sx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62, 11, '#ffe9bd');
  }
  needle(ctx, sx, cy, r, Math.PI * 0.75 + (clamp(speedKnots(plane), 0, 200) / 200) * Math.PI * 1.5);
  label(ctx, `${Math.round(speedKnots(plane))} KT`, sx, y + 20, 17, '#fff3e0');

  // --- Artificial horizon ---
  const hx = x + 226;
  gaugeFace(ctx, hx, cy, r, 'HORIZON');
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx, cy, r - 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(hx, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(rad2deg(plane.pitch), -32, 32) * 1.35;
  ctx.fillStyle = '#3d7d8c';
  ctx.fillRect(-r - 8, -r - 8 + pitchPx, (r + 8) * 2, r + 8);
  ctx.fillStyle = '#8a5a3a';
  ctx.fillRect(-r - 8, pitchPx, (r + 8) * 2, r + 8);
  ctx.strokeStyle = '#fff3e0';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-r - 8, pitchPx);
  ctx.lineTo(r + 8, pitchPx);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,243,224,0.65)';
  ctx.lineWidth = 1.4;
  for (const deg of [-20, -10, 10, 20]) {
    const yy = pitchPx - deg * 1.35;
    const half = deg % 20 === 0 ? 15 : 9;
    ctx.beginPath();
    ctx.moveTo(-half, yy);
    ctx.lineTo(half, yy);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hx - 26, cy);
  ctx.lineTo(hx - 9, cy);
  ctx.lineTo(hx - 9, cy + 6);
  ctx.moveTo(hx + 26, cy);
  ctx.lineTo(hx + 9, cy);
  ctx.lineTo(hx + 9, cy + 6);
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(hx, cy, 3.4, 0, Math.PI * 2);
  ctx.fill();
  label(ctx, plane.grounded ? 'ON GROUND' : 'AIRBORNE', hx, y + 20, 13.5, plane.grounded ? '#4fe3c1' : '#ffcf96');

  // --- Altimeter (feet) ---
  const ax = x + 360;
  gaugeFace(ctx, ax, cy, r, 'ALT FT');
  for (let ft = 0; ft < 1000; ft += 100) {
    const a = -Math.PI / 2 + (ft / 1000) * Math.PI * 2;
    ctx.strokeStyle = '#ffe9bd';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ax + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
    ctx.lineTo(ax + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95);
    ctx.stroke();
    label(ctx, String(ft / 100), ax + Math.cos(a) * r * 0.63, cy + Math.sin(a) * r * 0.63, 12, '#ffe9bd');
  }
  const feet = altitudeFeet(plane);
  needle(ctx, ax, cy, r, -Math.PI / 2 + ((feet % 1000) / 1000) * Math.PI * 2);
  needle(ctx, ax, cy, r * 0.55, -Math.PI / 2 + ((feet % 10000) / 10000) * Math.PI * 2, '#ff9d5c', 4.6);
  label(ctx, `${Math.round(feet)} FT`, ax, y + 20, 17, '#fff3e0');

  // --- Throttle lever ---
  const tx = x + 452;
  label(ctx, 'THR', tx + 13, y + 20, 13, '#ffcf96');
  ctx.fillStyle = 'rgba(255,230,200,0.16)';
  ctx.beginPath();
  ctx.roundRect(tx, y + 34, 26, 92, 8);
  ctx.fill();
  const thrH = plane.throttle * 92;
  const thrGrad = ctx.createLinearGradient(0, y + 126, 0, y + 34);
  thrGrad.addColorStop(0, '#4fe3c1');
  thrGrad.addColorStop(0.65, '#ffd166');
  thrGrad.addColorStop(1, '#ff5d5d');
  ctx.fillStyle = thrGrad;
  ctx.beginPath();
  ctx.roundRect(tx, y + 126 - thrH, 26, Math.max(thrH, 3), 8);
  ctx.fill();
  label(ctx, `${Math.round(plane.throttle * 100)}%`, tx + 13, y + 139, 12.5, '#fff3e0');

  // --- Fuel and hull bars ---
  const bx = x + 508, bw = 138;
  bar(ctx, bx, y + 40, bw, 'FUEL', plane.fuel / 100, plane.fuel < 22 ? '#ff5d5d' : '#ffb454');
  bar(ctx, bx, y + 82, bw, 'HULL', plane.hull / 100, plane.hull < 35 ? '#ff5d5d' : '#4fe3c1');
  label(ctx, `V/S ${plane.verticalSpeed >= 0 ? '+' : ''}${Math.round(plane.verticalSpeed * 197)} fpm`,
    bx + bw / 2, y + 124, 13, 'rgba(255,230,200,0.9)');
}

function bar(ctx, x, y, w, title, fraction, colour) {
  label(ctx, title, x, y - 12, 12, '#ffcf96', 'left');
  label(ctx, `${Math.round(clamp(fraction, 0, 1) * 100)}%`, x + w, y - 12, 12.5, '#fff3e0', 'right');
  ctx.fillStyle = 'rgba(255,230,200,0.16)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, 15, 7);
  ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(w * clamp(fraction, 0, 1), 4), 15, 7);
  ctx.fill();
}

function drawWarnings(ctx, state) {
  const { view, plane, time } = state;
  const warnings = [];
  if (plane.stalled && !plane.grounded) warnings.push(['STALL — NOSE DOWN, ADD POWER', '#ff5d5d']);
  else if (!plane.grounded && plane.speed < 39) warnings.push(['STALL WARNING', '#ffb454']);
  if (plane.fuel <= 0) warnings.push(['FUEL EMPTY — GLIDE FOR THE STRIP', '#ff5d5d']);
  else if (plane.fuel < 18) warnings.push(['LOW FUEL', '#ffb454']);
  if (plane.hull < 35 && plane.hull > 0) warnings.push(['HULL CRITICAL', '#ff5d5d']);
  if (state.storm && !plane.grounded) warnings.push(['SQUALL — GUSTS ON FINAL', '#9fd8dd']);
  warnings.slice(0, 2).forEach(([text, colour], i) => {
    if (Math.floor(time * 2.4) % 2 === 0 && colour === '#ff5d5d') return;
    const y = view.h * 0.3 + i * 44;
    const w = ctx.measureText(text).width;
    void w;
    ctx.font = `800 25px ${FONT}`;
    const tw = ctx.measureText(text).width;
    panel(ctx, view.w / 2 - tw / 2 - 22, y - 24, tw + 44, 48, 12);
    label(ctx, text, view.w / 2, y, 25, colour);
  });
}

function drawToast(ctx, state) {
  const { view, message } = state;
  ctx.font = `800 27px ${FONT}`;
  const tw = ctx.measureText(message.text).width;
  const y = view.h * 0.2;
  panel(ctx, view.w / 2 - tw / 2 - 26, y - 28, tw + 52, 56, 14);
  label(ctx, message.text, view.w / 2, y, 27, message.colour || '#ffd166');
}

// ---------- Full-screen overlays ----------

export function startButtonRect(view) {
  return { x: view.w / 2 - 150, y: view.h - 168, w: 300, h: 62 };
}

function dim(ctx, view, alpha = 0.34) {
  ctx.fillStyle = `rgba(24,18,44,${alpha})`;
  ctx.fillRect(0, 0, view.w, view.h);
}

export function drawTitle(ctx, state) {
  const { view, time } = state;
  dim(ctx, view, 0.3);
  label(ctx, 'EMBER COAST', view.w / 2, 118, 84, '#fff3e0');
  label(ctx, 'R E S C U E', view.w / 2, 182, 44, '#ffd166');
  label(ctx, 'Three dusk sorties over a sunset archipelago — rings, supply drops, and a storm landing home.',
    view.w / 2, 232, 19, 'rgba(255,240,220,0.95)', 'center', 600);
  const cards = [
    ['1 · LANTERN RUN', 'Thread six golden rings'],
    ['2 · SUPPLY DROPS', 'Crate the waiting crews'],
    ['3 · STORM RETURN', 'Land her home in the squall'],
  ];
  cards.forEach(([title, sub], i) => {
    const x = view.w / 2 - 480 + i * 330, y = 282;
    panel(ctx, x, y, 300, 92);
    label(ctx, title, x + 150, y + 32, 19, '#ffd166');
    label(ctx, sub, x + 150, y + 64, 15.5, '#fff3e0', 'center', 600);
  });
  label(ctx, 'W/S throttle · Arrow keys pitch & bank · Mouse steers · Space drops a crate · P pause · M mute',
    view.w / 2, 430, 17.5, 'rgba(255,240,220,0.95)', 'center', 600);
  label(ctx, 'Bank to turn. Slow flight stalls. Fuel and hull are yours to spend wisely.',
    view.w / 2, 462, 16, 'rgba(255,220,190,0.85)', 'center', 600);
  const btn = startButtonRect(view);
  const pulse = 1 + Math.sin(time * 3.2) * 0.02;
  ctx.save();
  ctx.translate(view.w / 2, btn.y + btn.h / 2);
  ctx.scale(pulse, pulse);
  ctx.beginPath();
  ctx.roundRect(-btn.w / 2, -btn.h / 2, btn.w, btn.h, 16);
  const grad = ctx.createLinearGradient(0, -btn.h / 2, 0, btn.h / 2);
  grad.addColorStop(0, '#ffb454');
  grad.addColorStop(1, '#e2703a');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#ffe9bd';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  label(ctx, '✈  TAKE OFF', 0, 1, 27, '#2c1c34');
  ctx.restore();
  label(ctx, 'or press Enter', view.w / 2, btn.y + btn.h + 30, 15, 'rgba(255,240,220,0.85)', 'center', 600);
}

export function drawBriefing(ctx, state) {
  const { view, sortie } = state;
  dim(ctx, view, 0.42);
  const w = 720, h = 330, x = view.w / 2 - w / 2, y = view.h / 2 - h / 2 - 30;
  panel(ctx, x, y, w, h, 20);
  label(ctx, sortie.name, view.w / 2, y + 56, 36, '#ffd166');
  wrapText(ctx, sortie.briefing, view.w / 2, y + 118, w - 110, 21, 30, '#fff3e0');
  label(ctx, 'Ground crew tops up fuel and patches the hull between sorties.',
    view.w / 2, y + h - 92, 15.5, 'rgba(255,220,190,0.85)', 'center', 600);
  label(ctx, 'Press Enter to fly', view.w / 2, y + h - 44, 22, '#4fe3c1');
}

export function drawDebrief(ctx, state) {
  const { view, result } = state;
  dim(ctx, view, 0.48);
  const w = 700, h = 460, x = view.w / 2 - w / 2, y = view.h / 2 - h / 2 - 20;
  panel(ctx, x, y, w, h, 20);
  label(ctx, result.title, view.w / 2, y + 58, 40, result.won ? '#ffd166' : '#ff8a7a');
  label(ctx, result.subtitle, view.w / 2, y + 104, 18, '#fff3e0', 'center', 600);
  const rows = result.rows;
  rows.forEach(([k, v], i) => {
    const yy = y + 152 + i * 40;
    label(ctx, k, x + 90, yy, 18, 'rgba(255,220,190,0.9)', 'left', 600);
    label(ctx, v, x + w - 90, yy, 19, '#fff3e0', 'right');
  });
  label(ctx, result.grade, view.w / 2, y + h - 96, 25, '#4fe3c1');
  label(ctx, 'Press Enter to fly again', view.w / 2, y + h - 46, 20, '#ffd166');
}

export function drawPause(ctx, state) {
  const { view } = state;
  dim(ctx, view, 0.45);
  label(ctx, 'PAUSED', view.w / 2, view.h / 2 - 60, 54, '#fff3e0');
  label(ctx, 'The Ember Coast waits. Press P or Esc to resume · R to restart',
    view.w / 2, view.h / 2 + 4, 18, 'rgba(255,240,220,0.92)', 'center', 600);
}

function wrapText(ctx, text, cx, y, maxWidth, size, lineHeight, colour) {
  ctx.font = `600 ${size}px ${FONT}`;
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = trial;
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => label(ctx, l, cx, y + i * lineHeight, size, colour, 'center', 600));
}
