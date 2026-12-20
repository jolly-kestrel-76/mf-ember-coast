// The world renderer: a small hand-written 3D projector over Canvas 2D.
// Sky, sun, sea, seeded islands, trees, village, lighthouse, runway, rings,
// bays and crates — painter's algorithm, far to near, sunset fog throughout.

import { PALETTE, WORLD, clamp, deg2rad, dirOf, lerp, rightOf } from './config.js';
import { cloudField, hash2, heightAt, onRunway, scatterProps, surfaceAt } from './terrain.js';

const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// Chase camera: behind and above the plane, rolling a little less than the
// wing so the horizon tilts but never spins the player sick.
export function makeCamera(plane, opts = {}) {
  const dist = opts.dist ?? 30;
  const height = opts.height ?? 9.5;
  const dir = dirOf(plane.heading);
  const cam = {
    x: plane.x - dir.x * dist,
    y: plane.y + height,
    z: plane.z - dir.z * dist,
    heading: plane.heading,
    pitch: (opts.pitch ?? -0.125) + plane.pitch * 0.38,
    roll: plane.roll * 0.55,
  };
  return finishCamera(cam);
}

export function orbitCamera(centre, angle, radius, height, pitch = -0.12) {
  const cam = {
    x: centre.x + Math.sin(angle) * radius,
    y: centre.y + height,
    z: centre.z + Math.cos(angle) * radius,
    heading: Math.atan2(centre.x - (centre.x + Math.sin(angle) * radius), -((centre.z) - (centre.z + Math.cos(angle) * radius))),
    pitch, roll: 0,
  };
  cam.heading = Math.atan2(-Math.sin(angle), Math.cos(angle));
  return finishCamera(cam);
}

function finishCamera(cam) {
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const f = { x: Math.sin(cam.heading) * cp, y: sp, z: -Math.cos(cam.heading) * cp };
  let r = { x: -f.z, y: 0, z: f.x };
  const rl = Math.hypot(r.x, r.z) || 1;
  r = { x: r.x / rl, y: 0, z: r.z / rl };
  const u = {
    x: r.y * f.z - r.z * f.y,
    y: r.z * f.x - r.x * f.z,
    z: r.x * f.y - r.y * f.x,
  };
  const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
  cam.f = f;
  cam.r = { x: r.x * cr - u.x * sr, y: r.y * cr - u.y * sr, z: r.z * cr - u.z * sr };
  cam.u = { x: r.x * sr + u.x * cr, y: r.y * sr + u.y * cr, z: r.z * sr + u.z * cr };
  return cam;
}

// Project a world point. Returns {x, y, depth, scale} or null behind camera.
export function project(cam, view, p) {
  const dx = p.x - cam.x, dy = p.y - cam.y, dz = p.z - cam.z;
  const depth = dx * cam.f.x + dy * cam.f.y + dz * cam.f.z;
  if (depth < 2) return null;
  const cx = dx * cam.r.x + dy * cam.r.y + dz * cam.r.z;
  const cy = dx * cam.u.x + dy * cam.u.y + dz * cam.u.z;
  return {
    x: view.w / 2 + (cx / depth) * view.focal,
    y: view.horizonY - (cy / depth) * view.focal,
    depth,
    scale: view.focal / depth,
  };
}

export class WorldRenderer {
  constructor(seed = 7) {
    this.seed = seed;
    const props = scatterProps(seed);
    this.trees = props.trees;
    this.houses = props.houses;
    this.clouds = cloudField(seed);
    this.mesh = null;
  }

  draw(ctx, state) {
    const { view, cam, time } = state;
    this.drawSky(ctx, state);
    this.drawTerrain(ctx, state);
    this.drawRunway(ctx, state);
    this.drawProps(ctx, state);
    if (state.bays) for (let i = 0; i < state.bays.length; i++) this.drawBay(ctx, state, state.bays[i], i === state.activeBay);
    if (state.rings) state.rings.forEach((ring, i) => this.drawRing(ctx, state, ring, i));
    if (state.crates) for (const crate of state.crates) this.drawCrate(ctx, state, crate);
    this.drawPlaneShadow(ctx, state);
    this.drawClouds(ctx, state);
    if (state.storm) this.drawRain(ctx, state);
    void time; void view; void cam;
  }

  drawSky(ctx, { view, cam, time, storm }) {
    const { w, h } = view;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    if (storm) {
      g.addColorStop(0, '#35305c'); g.addColorStop(0.45, '#6a4a72');
      g.addColorStop(0.72, '#a86a72'); g.addColorStop(1, '#dd8a58');
    } else {
      g.addColorStop(0, PALETTE.skyTop); g.addColorStop(0.38, PALETTE.skyMid);
      g.addColorStop(0.66, PALETTE.skyLow); g.addColorStop(0.82, PALETTE.horizon);
      g.addColorStop(1, '#e88a52');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Early stars up top, fixed to the sky so they wheel as you turn.
    ctx.fillStyle = 'rgba(255,240,220,0.8)';
    for (let i = 0; i < 90; i++) {
      const az = hash2(i, 71, this.seed) * Math.PI * 2;
      const el = 0.35 + hash2(i, 73, this.seed) * 0.9;
      const p = project(cam, view, {
        x: cam.x + Math.sin(az) * Math.cos(el) * 6000,
        y: cam.y + Math.sin(el) * 6000,
        z: cam.z - Math.cos(az) * Math.cos(el) * 6000,
      });
      if (p && p.y < h * 0.42) {
        ctx.globalAlpha = 0.25 + hash2(i, 79, this.seed) * 0.6;
        ctx.fillRect(p.x, p.y, 1.8, 1.8);
      }
    }
    ctx.globalAlpha = 1;

    // The sun, low over the water, with a warm halo and banded clouds.
    const az = deg2rad(WORLD.sunAzimuthDeg), el = deg2rad(WORLD.sunElevationDeg);
    const sun = project(cam, view, {
      x: cam.x + Math.sin(az) * Math.cos(el) * 6000,
      y: cam.y + Math.sin(el) * 6000 - 60,
      z: cam.z - Math.cos(az) * Math.cos(el) * 6000,
    });
    if (sun) {
      const glow = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, h * 0.55);
      glow.addColorStop(0, storm ? 'rgba(255,190,130,0.55)' : 'rgba(255,205,140,0.85)');
      glow.addColorStop(0.25, 'rgba(255,150,90,0.35)');
      glow.addColorStop(1, 'rgba(255,130,80,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.beginPath();
      ctx.arc(sun.x, sun.y, h * 0.038, 0, Math.PI * 2);
      ctx.fillStyle = storm ? '#e8b08a' : '#ffe3ae';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sun.x, sun.y, h * 0.029, 0, Math.PI * 2);
      ctx.fillStyle = '#fff6dd';
      ctx.fill();
    }
    void time;
  }

  // Heightfield mesh, rebuilt only when the camera crosses into a new cell.
  buildMesh(cam, step) {
    const N = 76;
    const ox = Math.round(cam.x / step) * step - (N / 2) * step;
    const oz = Math.round(cam.z / step) * step - (N / 2) * step;
    if (this.mesh && this.mesh.ox === ox && this.mesh.oz === oz && this.mesh.step === step) return this.mesh;
    const heights = new Float32Array((N + 1) * (N + 1));
    for (let j = 0; j <= N; j++)
      for (let i = 0; i <= N; i++)
        heights[j * (N + 1) + i] = heightAt(ox + i * step, oz + j * step, this.seed);
    const quads = [];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const h00 = heights[j * (N + 1) + i], h10 = heights[j * (N + 1) + i + 1];
        const h01 = heights[(j + 1) * (N + 1) + i], h11 = heights[(j + 1) * (N + 1) + i + 1];
        const avg = (h00 + h10 + h01 + h11) / 4;
        const cx = ox + (i + 0.5) * step, cz = oz + (j + 0.5) * step;
        quads.push({
          i, j, cx, cz, avg,
          slope: Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step,
          light: clamp(0.82 + ((h00 - h11) / step) * 0.55, 0.55, 1.22),
          sparkle: hash2(cx / step, cz / step, this.seed + 21),
        });
      }
    }
    this.mesh = { ox, oz, step, N, heights, quads };
    return this.mesh;
  }

  quadColour(q, cam) {
    let base;
    if (q.avg < 1.5) {
      // Sea: deep teal, shallow near shore, sunset glints scattered on top.
      base = mix(PALETTE.seaDeep, PALETTE.seaShallow, clamp((q.avg + 14) / 16, 0, 1));
      if (q.sparkle > 0.92) base = mix(base, PALETTE.seaGlint, (q.sparkle - 0.92) * 4.2);
      else if (q.sparkle < 0.08) base = mix(base, [16, 54, 76], 0.32);
    } else if (q.avg < 5.5) base = PALETTE.sand;
    else if (q.avg < 62) base = mix(mix(PALETTE.sand, PALETTE.grass, clamp((q.avg - 5.5) / 9, 0, 1)), PALETTE.forest, clamp((q.avg - 14) / 72, 0, 1) + (q.sparkle - 0.5) * 0.13);
    else if (q.avg < 150) base = mix(PALETTE.forest, PALETTE.rock, clamp((q.avg - 62) / 110, 0, 1));
    else base = mix(PALETTE.rock, PALETTE.peak, clamp((q.avg - 150) / 170, 0, 1));
    if (q.slope > 0.55 && q.avg >= 1.5) base = mix(base, PALETTE.rock, clamp((q.slope - 0.55) * 0.9, 0, 0.75));
    const lit = [base[0] * q.light, base[1] * q.light, base[2] * q.light];
    const dist = Math.hypot(q.cx - cam.x, q.cz - cam.z);
    const fogT = clamp((dist - 900) / 3400, 0, 0.86);
    return rgb(mix(lit, PALETTE.fog, fogT));
  }

  drawTerrain(ctx, { view, cam, plane }) {
    const step = plane.y > 420 ? 118 : plane.y > 240 ? 74 : 46;
    const mesh = this.buildMesh(cam, step);
    const { N, heights, ox, oz } = mesh;
    const sorted = mesh.quads
      .map((q) => ({ q, d: (q.cx - cam.x) ** 2 + (q.cz - cam.z) ** 2 }))
      .sort((a, b) => b.d - a.d);
    for (const { q } of sorted) {
      const corners = [
        [q.i, q.j], [q.i + 1, q.j], [q.i + 1, q.j + 1], [q.i, q.j + 1],
      ].map(([i, j]) => project(cam, view, {
        x: ox + i * step,
        y: Math.max(heights[j * (N + 1) + i], 0),
        z: oz + j * step,
      }));
      if (corners.some((c) => !c)) continue;
      if (corners.every((c) => c.x < -80 || c.x > view.w + 80 || c.y < -80 || c.y > view.h + 80)) continue;
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (let k = 1; k < 4; k++) ctx.lineTo(corners[k].x, corners[k].y);
      ctx.closePath();
      ctx.fillStyle = this.quadColour(q, cam);
      ctx.fill();
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  polygon(ctx, cam, view, points, fill, stroke) {
    const pts = points.map((p) => project(cam, view, p));
    if (pts.some((p) => !p)) return null;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
    return pts;
  }

  drawRunway(ctx, { view, cam, time }) {
    const r = WORLD.runway, hw = r.width / 2, hl = r.length / 2, y = r.elevation + 0.35;
    // Apron of pale gravel, then the dark strip.
    this.polygon(ctx, cam, view, [
      { x: -hw - 16, y: y - 0.2, z: -hl - 26 }, { x: hw + 16, y: y - 0.2, z: -hl - 26 },
      { x: hw + 16, y: y - 0.2, z: hl + 26 }, { x: -hw - 16, y: y - 0.2, z: hl + 26 },
    ], '#c99a72');
    this.polygon(ctx, cam, view, [
      { x: -hw, y, z: -hl }, { x: hw, y, z: -hl }, { x: hw, y, z: hl }, { x: -hw, y, z: hl },
    ], '#3a3648');
    // Threshold piano keys at both ends.
    for (const end of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const x0 = -hw + 3 + i * ((r.width - 6) / 6);
        this.polygon(ctx, cam, view, [
          { x: x0, y: y + 0.1, z: end * (hl - 4) }, { x: x0 + 3.4, y: y + 0.1, z: end * (hl - 4) },
          { x: x0 + 3.4, y: y + 0.1, z: end * (hl - 34) }, { x: x0, y: y + 0.1, z: end * (hl - 34) },
        ], '#f5ead2');
      }
    }
    // Centreline dashes and edge lines.
    for (let z = -hl + 52; z < hl - 40; z += 44) {
      this.polygon(ctx, cam, view, [
        { x: -1.1, y: y + 0.1, z }, { x: 1.1, y: y + 0.1, z },
        { x: 1.1, y: y + 0.1, z: z + 24 }, { x: -1.1, y: y + 0.1, z: z + 24 },
      ], '#ffe9bd');
    }
    for (const side of [-1, 1]) {
      this.polygon(ctx, cam, view, [
        { x: side * (hw - 1.6), y: y + 0.1, z: -hl }, { x: side * (hw - 0.4), y: y + 0.1, z: -hl },
        { x: side * (hw - 0.4), y: y + 0.1, z: hl }, { x: side * (hw - 1.6), y: y + 0.1, z: hl },
      ], '#f5ead2');
      // Amber edge lights, lit for the dusk.
      for (let z = -hl; z <= hl; z += 40) {
        const p = project(cam, view, { x: side * (hw + 3.5), y: y + 1.2, z });
        if (!p) continue;
        const s = clamp(p.scale * 1.5, 1.2, 7);
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, s * 3.2);
        glow.addColorStop(0, 'rgba(255,190,90,0.95)');
        glow.addColorStop(1, 'rgba(255,160,60,0)');
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(p.x, p.y, s * 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffe2a8';
        ctx.beginPath(); ctx.arc(p.x, p.y, s * 0.55, 0, Math.PI * 2); ctx.fill();
      }
    }
    // PAPI glidepath lights beside the south threshold.
    for (let i = 0; i < 4; i++) {
      const p = project(cam, view, { x: -hw - 12 - i * 5, y: y + 1.4, z: hl - 60 });
      if (!p) continue;
      const s = clamp(p.scale * 1.7, 1.5, 8);
      ctx.fillStyle = i < 2 ? '#ff5d5d' : '#fff6dd';
      ctx.beginPath(); ctx.arc(p.x, p.y, s * 0.6, 0, Math.PI * 2); ctx.fill();
    }
    void time;
  }

  drawProps(ctx, state) {
    const { view, cam, time } = state;
    const items = [];
    for (const t of this.trees) {
      const d2 = (t.x - cam.x) ** 2 + (t.z - cam.z) ** 2;
      if (d2 < 2600 ** 2) items.push({ kind: 'tree', o: t, d2 });
    }
    for (const hse of this.houses) {
      const d2 = (hse.x - cam.x) ** 2 + (hse.z - cam.z) ** 2;
      if (d2 < 3200 ** 2) items.push({ kind: 'house', o: hse, d2 });
    }
    items.push({ kind: 'lighthouse', o: WORLD.lighthouse, d2: (WORLD.lighthouse.x - cam.x) ** 2 + (WORLD.lighthouse.z - cam.z) ** 2 });
    items.sort((a, b) => b.d2 - a.d2);
    let treesDrawn = 0;
    for (const item of items) {
      if (item.kind === 'tree') {
        if (++treesDrawn > 500) continue;
        const t = item.o;
        const base = project(cam, view, { x: t.x, y: t.y, z: t.z });
        const top = project(cam, view, { x: t.x, y: t.y + 17 * t.scale, z: t.z });
        if (!base || !top) continue;
        const wdt = clamp(base.scale * 6.5 * t.scale, 1, 46);
        const fogT = clamp((Math.sqrt(item.d2) - 900) / 3400, 0, 0.8);
        ctx.fillStyle = rgb(mix(t.hue > 0.5 ? [38, 74, 48] : [52, 92, 52], PALETTE.fog, fogT));
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(base.x - wdt, base.y);
        ctx.lineTo(base.x + wdt, base.y);
        ctx.closePath(); ctx.fill();
        // Warm rim light on the sunward edge.
        ctx.strokeStyle = `rgba(255,170,100,${0.5 * (1 - fogT)})`;
        ctx.lineWidth = clamp(wdt * 0.14, 0.6, 3);
        ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(base.x - wdt, base.y); ctx.stroke();
      } else if (item.kind === 'house') {
        this.drawHouse(ctx, state, item.o);
      } else {
        this.drawLighthouse(ctx, state, time);
      }
    }
  }

  drawHouse(ctx, { view, cam }, hse) {
    const w = 10.5 * hse.scale, d = 9 * hse.scale, hgt = 6.2 * hse.scale;
    const cos = Math.cos(hse.rot), sin = Math.sin(hse.rot);
    const corner = (lx, ly, lz) => ({
      x: hse.x + lx * cos - lz * sin, y: hse.y + ly, z: hse.z + lx * sin + lz * cos,
    });
    const b = [corner(-w / 2, 0, -d / 2), corner(w / 2, 0, -d / 2), corner(w / 2, 0, d / 2), corner(-w / 2, 0, d / 2)];
    const t = b.map((p) => ({ ...p, y: p.y + hgt }));
    const ridgeL = corner(-w / 2 - 1, hgt + 4.4 * hse.scale, 0);
    const ridgeR = corner(w / 2 + 1, hgt + 4.4 * hse.scale, 0);
    this.polygon(ctx, cam, view, [b[1], b[2], t[2], t[1]], '#d9c3a5');
    this.polygon(ctx, cam, view, [b[2], b[3], t[3], t[2]], '#f2e3c8');
    this.polygon(ctx, cam, view, [b[0], b[1], t[1], t[0]], '#e8d5b5');
    this.polygon(ctx, cam, view, [t[0], t[1], ridgeR, ridgeL], '#b5502f');
    this.polygon(ctx, cam, view, [t[3], t[2], ridgeR, ridgeL], '#cf6a3d');
    // Lit windows: someone is home, waiting for the supply run.
    const win = project(cam, view, corner(0, hgt * 0.55, d / 2 + 0.2));
    if (win && win.depth < 1500) {
      const s = clamp(win.scale * 1.6, 1, 6);
      ctx.fillStyle = '#ffd98a';
      ctx.fillRect(win.x - s / 2, win.y - s / 2, s, s * 1.2);
    }
  }

  drawLighthouse(ctx, { view, cam }, time) {
    const { x, z } = WORLD.lighthouse;
    const baseY = heightAt(x, z, this.seed);
    const H = 52;
    const base = project(cam, view, { x, y: baseY, z });
    if (!base || base.depth > 5200) return;
    const bands = ['#f2e3c8', '#c2452d', '#f2e3c8', '#c2452d', '#f2e3c8'];
    for (let i = 0; i < bands.length; i++) {
      const y0 = baseY + (H / bands.length) * i, y1 = baseY + (H / bands.length) * (i + 1);
      const w0 = 7.5 - i * 0.85, w1 = 7.5 - (i + 1) * 0.85;
      const right = rightOf(cam.heading);
      this.polygon(ctx, cam, view, [
        { x: x - right.x * w0, y: y0, z: z - right.z * w0 },
        { x: x + right.x * w0, y: y0, z: z + right.z * w0 },
        { x: x + right.x * w1, y: y1, z: z + right.z * w1 },
        { x: x - right.x * w1, y: y1, z: z - right.z * w1 },
      ], bands[i]);
    }
    const lamp = project(cam, view, { x, y: baseY + H + 4, z });
    if (!lamp) return;
    // Rotating beam sweeping the dusk.
    const beamAngle = time * 0.55;
    const beamEnd = {
      x: x + Math.sin(beamAngle) * 620, y: baseY + H - 26, z: z - Math.cos(beamAngle) * 620,
    };
    const end = project(cam, view, beamEnd);
    if (end) {
      const grad = ctx.createLinearGradient(lamp.x, lamp.y, end.x, end.y);
      grad.addColorStop(0, 'rgba(255,230,160,0.5)');
      grad.addColorStop(1, 'rgba(255,230,160,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(lamp.x, lamp.y);
      ctx.lineTo(end.x, end.y - clamp(end.scale * 26, 2, 60));
      ctx.lineTo(end.x, end.y + clamp(end.scale * 26, 2, 60));
      ctx.closePath(); ctx.fill();
    }
    const s = clamp(lamp.scale * 3.4, 2, 16);
    const glow = ctx.createRadialGradient(lamp.x, lamp.y, 0, lamp.x, lamp.y, s * 4);
    glow.addColorStop(0, 'rgba(255,240,190,0.95)');
    glow.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(lamp.x, lamp.y, s * 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff6dd';
    ctx.beginPath(); ctx.arc(lamp.x, lamp.y, s * 0.7, 0, Math.PI * 2); ctx.fill();
  }

  drawRing(ctx, { view, cam, time, activeRing, ringsDone }, ring, index) {
    const centre = project(cam, view, ring);
    if (!centre || centre.depth > 4600) return;
    const done = index < (ringsDone ?? 0);
    const active = index === activeRing;
    const colour = done ? '110,255,170' : active ? '255,209,102' : '79,227,193';
    const alpha = done ? 0.35 : active ? 1 : 0.55;
    const right = rightOf(ring.heading);
    const pts = [];
    const SEG = 40;
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const p = project(cam, view, {
        x: ring.x + right.x * Math.cos(a) * ring.radius,
        y: ring.y + Math.sin(a) * ring.radius,
        z: ring.z + right.z * Math.cos(a) * ring.radius,
      });
      if (!p) return;
      pts.push(p);
    }
    // Light column down to the sea so the gate reads from far off.
    if (active) {
      const foot = project(cam, view, { x: ring.x, y: surfaceAt(ring.x, ring.z, this.seed), z: ring.z });
      if (foot) {
        const grad = ctx.createLinearGradient(centre.x, centre.y, foot.x, foot.y);
        grad.addColorStop(0, 'rgba(255,209,102,0.34)');
        grad.addColorStop(1, 'rgba(255,209,102,0.02)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = clamp(centre.scale * 7, 2, 26);
        ctx.beginPath(); ctx.moveTo(centre.x, centre.y); ctx.lineTo(foot.x, foot.y); ctx.stroke();
      }
    }
    const pulse = active ? 1 + Math.sin(time * 4) * 0.14 : 1;
    for (const [width, a] of [[13, 0.16], [7, 0.4], [3.2, 0.95]]) {
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = `rgba(${colour},${a * alpha})`;
      ctx.lineWidth = clamp(centre.scale * width * pulse, 1, 30);
      ctx.stroke();
    }
    // Orbiting chevrons on the active ring point the way through.
    if (active) {
      ctx.fillStyle = `rgba(255,243,224,0.95)`;
      for (let k = 0; k < 4; k++) {
        const a = time * 1.6 + (k * Math.PI) / 2;
        const idx = Math.floor(((a % (Math.PI * 2)) / (Math.PI * 2)) * SEG);
        const p = pts[(idx + SEG) % SEG];
        const s = clamp(centre.scale * 5, 2, 15);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s);
        ctx.lineTo(p.x + s * 0.8, p.y + s * 0.7);
        ctx.lineTo(p.x - s * 0.8, p.y + s * 0.7);
        ctx.closePath(); ctx.fill();
      }
    }
  }

  drawBay(ctx, { view, cam, time }, bay, active) {
    const centre = project(cam, view, { x: bay.x, y: 1, z: bay.z });
    if (!centre || centre.depth > 4600) return;
    // Target circle on the water.
    const pts = [];
    for (let i = 0; i <= 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const p = project(cam, view, { x: bay.x + Math.cos(a) * bay.radius, y: 1.2, z: bay.z + Math.sin(a) * bay.radius });
      if (!p) return;
      pts.push(p);
    }
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = active ? 'rgba(255,209,102,0.16)' : 'rgba(79,227,193,0.10)';
    ctx.fill();
    ctx.strokeStyle = active ? 'rgba(255,209,102,0.95)' : 'rgba(79,227,193,0.6)';
    ctx.lineWidth = clamp(centre.scale * 3, 1, 9);
    ctx.setLineDash([clamp(centre.scale * 14, 4, 40), clamp(centre.scale * 9, 3, 26)]);
    ctx.lineDashOffset = -time * 30;
    ctx.stroke();
    ctx.setLineDash([]);
    if (active) {
      const top = project(cam, view, { x: bay.x, y: 210, z: bay.z });
      if (top) {
        const grad = ctx.createLinearGradient(centre.x, centre.y, top.x, top.y);
        grad.addColorStop(0, 'rgba(255,209,102,0.30)');
        grad.addColorStop(1, 'rgba(255,209,102,0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = clamp(centre.scale * 9, 2, 30);
        ctx.beginPath(); ctx.moveTo(centre.x, centre.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      }
    }
    // The waiting fishing boat, bobbing, lantern lit.
    const bob = Math.sin(time * 1.4 + bay.x) * 0.8;
    const boat = { x: bay.x + 26, y: 2 + bob, z: bay.z + 14 };
    const bp = project(cam, view, boat);
    if (bp && bp.depth < 2600) {
      const s = clamp(bp.scale, 0.02, 2.4);
      ctx.fillStyle = '#7a3b2a';
      ctx.beginPath();
      ctx.moveTo(bp.x - 22 * s, bp.y);
      ctx.lineTo(bp.x + 22 * s, bp.y);
      ctx.lineTo(bp.x + 14 * s, bp.y + 8 * s);
      ctx.lineTo(bp.x - 14 * s, bp.y + 8 * s);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#4a3226';
      ctx.lineWidth = clamp(2 * s, 1, 4);
      ctx.beginPath(); ctx.moveTo(bp.x, bp.y); ctx.lineTo(bp.x, bp.y - 30 * s); ctx.stroke();
      ctx.fillStyle = '#f2e3c8';
      ctx.beginPath();
      ctx.moveTo(bp.x, bp.y - 30 * s);
      ctx.lineTo(bp.x, bp.y - 3 * s);
      ctx.lineTo(bp.x + 17 * s, bp.y - 3 * s);
      ctx.closePath(); ctx.fill();
      const lamp = ctx.createRadialGradient(bp.x, bp.y - 32 * s, 0, bp.x, bp.y - 32 * s, 16 * s + 4);
      lamp.addColorStop(0, 'rgba(255,220,150,0.9)');
      lamp.addColorStop(1, 'rgba(255,220,150,0)');
      ctx.fillStyle = lamp;
      ctx.beginPath(); ctx.arc(bp.x, bp.y - 32 * s, 16 * s + 4, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawCrate(ctx, { view, cam }, crate) {
    const p = project(cam, view, crate);
    if (!p) return;
    const s = clamp(p.scale * 5.2, 2, 54);
    if (!crate.landed) {
      // Parachute canopy and shroud lines.
      ctx.fillStyle = '#e2703a';
      ctx.beginPath();
      ctx.arc(p.x, p.y - s * 2.6, s * 1.9, Math.PI, 0);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f2e3c8';
      ctx.beginPath();
      ctx.arc(p.x, p.y - s * 2.6, s * 1.15, Math.PI, 0);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,243,224,0.85)';
      ctx.lineWidth = clamp(s * 0.14, 0.7, 2.5);
      for (const side of [-1.8, -0.6, 0.6, 1.8]) {
        ctx.beginPath();
        ctx.moveTo(p.x + side * s, p.y - s * 2.6);
        ctx.lineTo(p.x, p.y - s * 0.5);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#a9743f';
    ctx.fillRect(p.x - s * 0.85, p.y - s * 0.6, s * 1.7, s * 1.5);
    ctx.strokeStyle = '#7c5228';
    ctx.lineWidth = clamp(s * 0.16, 0.8, 3);
    ctx.strokeRect(p.x - s * 0.85, p.y - s * 0.6, s * 1.7, s * 1.5);
    ctx.beginPath();
    ctx.moveTo(p.x - s * 0.85, p.y + s * 0.15);
    ctx.lineTo(p.x + s * 0.85, p.y + s * 0.15);
    ctx.stroke();
  }

  drawPlaneShadow(ctx, { view, cam, plane }) {
    if (!plane) return;
    const surface = surfaceAt(plane.x, plane.z, this.seed);
    const p = project(cam, view, { x: plane.x, y: surface + 0.6, z: plane.z });
    if (!p) return;
    const agl = plane.y - surface;
    const s = clamp(p.scale * 8, 2, 90) * clamp(1 - agl / 700, 0.25, 1);
    ctx.fillStyle = `rgba(20,16,40,${clamp(0.42 - agl / 900, 0.05, 0.42)})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, s * 1.7, s * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  cloudSprite(storm) {
    if (this._cloudSprite && this._cloudStorm === storm) return this._cloudSprite;
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    for (let i = 0; i < 7; i++) {
      const ox = 40 + hash2(i, 3, this.seed) * 176;
      const oy = 52 + hash2(3, i, this.seed) * 30;
      const r = 30 + hash2(i, 7, this.seed) * 34;
      const grad = g.createRadialGradient(ox, oy - r * 0.35, 0, ox, oy, r);
      if (storm) {
        grad.addColorStop(0, 'rgba(125,105,145,0.6)');
        grad.addColorStop(1, 'rgba(90,75,120,0)');
      } else {
        grad.addColorStop(0, 'rgba(255,210,185,0.62)');
        grad.addColorStop(0.55, 'rgba(242,155,145,0.34)');
        grad.addColorStop(1, 'rgba(220,120,140,0)');
      }
      g.fillStyle = grad;
      g.beginPath();
      g.ellipse(ox, oy, r * 1.5, r * 0.55, 0, 0, Math.PI * 2);
      g.fill();
    }
    this._cloudSprite = c;
    this._cloudStorm = storm;
    return c;
  }

  drawClouds(ctx, { view, cam, time, storm }) {
    const sprite = this.cloudSprite(storm);
    const sorted = this.clouds
      .map((c) => ({ c, d: (c.x - cam.x) ** 2 + (c.z - cam.z) ** 2 }))
      .sort((a, b) => b.d - a.d);
    for (const { c } of sorted) {
      const drift = ((time * 4 + c.seed * 30) % 400) - 200;
      const centre = project(cam, view, { x: c.x + drift, y: c.y, z: c.z });
      if (!centre || centre.depth > 7000) continue;
      const wdt = centre.scale * c.scale * 2.6;
      if (wdt < 14 || centre.x < -wdt || centre.x > view.w + wdt) continue;
      ctx.globalAlpha = clamp(1.15 - centre.depth / 6500, 0.35, 1);
      ctx.drawImage(sprite, centre.x - wdt / 2, centre.y - wdt / 4, wdt, wdt / 2);
    }
    ctx.globalAlpha = 1;
  }

  drawRain(ctx, { view, time, plane }) {
    ctx.strokeStyle = 'rgba(200,215,255,0.4)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    const speed = plane ? plane.speed : 60;
    for (let i = 0; i < 150; i++) {
      const x = (hash2(i, Math.floor(time * 9), this.seed) * (view.w + 240)) - 120;
      const y = hash2(Math.floor(time * 9), i, this.seed + 2) * view.h;
      ctx.moveTo(x, y);
      ctx.lineTo(x - speed * 0.16, y + 17);
    }
    ctx.stroke();
    // Occasional lightning wash over the squall.
    const flash = Math.sin(time * 0.7) > 0.995 || Math.sin(time * 1.31 + 4) > 0.997;
    if (flash) {
      ctx.fillStyle = 'rgba(220,225,255,0.22)';
      ctx.fillRect(0, 0, view.w, view.h);
    }
  }
}

export { onRunway };
