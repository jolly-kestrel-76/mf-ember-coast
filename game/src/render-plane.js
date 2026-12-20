// The aircraft herself: a hand-drawn little high-wing rescue plane in chase
// view — cream and ember livery, spinning prop blur, lit nav lights, fixed
// gear, struts, panel lines and a registration on the wing. Drawn in screen
// space at the projected position, banked and pitched with the flight model.

import { clamp } from './config.js';
import { project } from './render-world.js';

export function drawPlane(ctx, { view, cam, plane, time }) {
  const at = project(cam, view, plane);
  if (!at) return;
  // Pixels per metre at the plane's depth; wingspan is 11 m.
  const s = clamp(at.scale, 4, 60);
  const bank = plane.roll * 0.46;              // camera already rolls the rest
  const pitchSquash = 1 - Math.abs(plane.pitch) * 0.22;
  const noseLift = -plane.pitch * s * 1.1;     // nose rises in frame when climbing
  const skid = -plane.roll * s * 0.35;         // slight yaw into the turn

  ctx.save();
  ctx.translate(at.x, at.y + noseLift);
  ctx.rotate(bank);
  ctx.scale(s / 10, (s / 10) * 0.58 * pitchSquash); // foreshortened chase view
  ctx.lineJoin = 'round';

  drawVapour(ctx, plane, time);
  drawTailplane(ctx);
  drawFuselage(ctx, skid);
  drawGear(ctx);
  drawWing(ctx, time);
  drawFin(ctx);
  drawCanopy(ctx, skid);
  drawPropeller(ctx, plane, time, skid);
  drawNavLights(ctx, time);
  ctx.restore();
}

// Wingtip vapour ribbons in a hard turn: the air itself showing the load.
function drawVapour(ctx, plane, time) {
  const load = Math.abs(plane.roll);
  if (load < 0.62 || plane.grounded) return;
  ctx.strokeStyle = `rgba(255,240,230,${clamp((load - 0.62) * 0.9, 0, 0.4)})`;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(side * 54, -6);
    ctx.quadraticCurveTo(side * (58 + Math.sin(time * 9 + side) * 3), 26, side * 62, 58);
    ctx.stroke();
  }
}

function drawTailplane(ctx) {
  // Horizontal stabiliser, closest to the camera, with ember tips.
  const grad = ctx.createLinearGradient(0, 66, 0, 92);
  grad.addColorStop(0, '#f7ead0');
  grad.addColorStop(1, '#d9bd96');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-38, 74);
  ctx.lineTo(-7, 68);
  ctx.lineTo(7, 68);
  ctx.lineTo(38, 74);
  ctx.lineTo(36, 86);
  ctx.lineTo(6, 84);
  ctx.lineTo(-6, 84);
  ctx.lineTo(-36, 86);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d95f33';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 38, 74);
    ctx.lineTo(side * 30, 72.6);
    ctx.lineTo(side * 29, 85.4);
    ctx.lineTo(side * 36, 86);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(90,60,40,0.45)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-34, 80.5); ctx.lineTo(-7, 78.5);
  ctx.moveTo(34, 80.5); ctx.lineTo(7, 78.5);
  ctx.stroke();
}

function drawFuselage(ctx, skid) {
  // Tapered body from tail (near, wide) to cowling (far, narrow).
  const grad = ctx.createLinearGradient(-13, 0, 13, 0);
  grad.addColorStop(0, '#c9a87e');
  grad.addColorStop(0.28, '#f2e3c8');
  grad.addColorStop(0.5, '#fdf3dc');
  grad.addColorStop(0.72, '#f2e3c8');
  grad.addColorStop(1, '#bd9a72');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-6.5, 88);
  ctx.quadraticCurveTo(-12.5, 40, -11.5, 2);
  ctx.quadraticCurveTo(-10.5, -38, -8 + skid * 0.4, -66);
  ctx.quadraticCurveTo(-7 + skid * 0.4, -84, skid * 0.4, -86);
  ctx.quadraticCurveTo(7 + skid * 0.4, -84, 8 + skid * 0.4, -66);
  ctx.quadraticCurveTo(10.5, -38, 11.5, 2);
  ctx.quadraticCurveTo(12.5, 40, 6.5, 88);
  ctx.quadraticCurveTo(0, 93, -6.5, 88);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,40,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Ember cheatline sweeping along both flanks.
  ctx.fillStyle = '#d95f33';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 6.2, 86);
    ctx.quadraticCurveTo(side * 12, 38, side * 11.2, 4);
    ctx.quadraticCurveTo(side * 10.4, -30, side * 8.6, -58);
    ctx.lineTo(side * 6.4, -56);
    ctx.quadraticCurveTo(side * 8, -26, side * 8.4, 6);
    ctx.quadraticCurveTo(side * 9, 40, side * 4.4, 84);
    ctx.closePath();
    ctx.fill();
  }
  // Cowling intakes and exhaust stubs.
  ctx.fillStyle = '#4a3a34';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * 5 + skid * 0.4, -80, 2.6, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(side * 10.6 - 1, -52, 2.2, 7);
  }
  // Door outline and step.
  ctx.strokeStyle = 'rgba(90,60,40,0.55)';
  ctx.lineWidth = 0.9;
  ctx.strokeRect(-11.2, -16, 5.4, 30);
  ctx.strokeRect(5.8, -16, 5.4, 30);
  ctx.fillStyle = '#8a6a4a';
  ctx.fillRect(-14.5, 18, 4.5, 1.8);
  ctx.fillRect(10, 18, 4.5, 1.8);
}

function drawGear(ctx) {
  // Fixed tricycle gear with wheel fairings — she lands on rough strips.
  ctx.strokeStyle = '#6a5138';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 8, 16);
    ctx.lineTo(side * 17, 40);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 9, 30);
    ctx.lineTo(side * 17, 40);
    ctx.stroke();
    // Fairing + wheel.
    ctx.fillStyle = '#e8d5b5';
    ctx.beginPath();
    ctx.ellipse(side * 17.5, 44, 4.6, 8.5, side * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2c2733';
    ctx.beginPath();
    ctx.ellipse(side * 17.5, 49, 3.6, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c9c2b4';
    ctx.beginPath();
    ctx.arc(side * 17.5, 49, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWing(ctx, time) {
  // High wing with dihedral, ember tips, aileron lines and registration.
  for (const side of [-1, 1]) {
    const grad = ctx.createLinearGradient(0, -26, 0, 12);
    grad.addColorStop(0, '#fdf3dc');
    grad.addColorStop(0.7, '#f2e3c8');
    grad.addColorStop(1, '#d9bd96');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(side * 6, -24);          // root leading edge
    ctx.lineTo(side * 55, -17);         // tip leading edge (dihedral lifts it)
    ctx.quadraticCurveTo(side * 57.5, -12, side * 55, -6);
    ctx.lineTo(side * 6, 10);           // root trailing edge
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,60,40,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Ember tip.
    ctx.fillStyle = '#d95f33';
    ctx.beginPath();
    ctx.moveTo(side * 44, -18.6);
    ctx.lineTo(side * 55, -17);
    ctx.quadraticCurveTo(side * 57.5, -12, side * 55, -6);
    ctx.lineTo(side * 44, -3.4);
    ctx.closePath();
    ctx.fill();
    // Aileron hinge line and flap split.
    ctx.strokeStyle = 'rgba(90,60,40,0.5)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(side * 24, -1.5);
    ctx.lineTo(side * 53, -7.4);
    ctx.moveTo(side * 24, -1.5);
    ctx.lineTo(side * 24, 6.4);
    ctx.stroke();
    // Wing strut down to the lower longeron.
    ctx.strokeStyle = '#a8835c';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(side * 27, -2);
    ctx.lineTo(side * 10, 30);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,220,180,0.7)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(side * 27, -2.8);
    ctx.lineTo(side * 10, 29.2);
    ctx.stroke();
  }
  // Registration across the right wing, and a rescue cross on the left.
  ctx.fillStyle = 'rgba(58,44,40,0.85)';
  ctx.font = 'bold 8.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.save();
  ctx.translate(33, -9.5);
  ctx.rotate(-0.045);
  ctx.fillText('EC-7', 0, 0);
  ctx.restore();
  ctx.fillStyle = '#c2452d';
  ctx.fillRect(-35.5, -15.5, 3.4, 10);
  ctx.fillRect(-38.8, -12.2, 10, 3.4);
  void time;
}

function drawFin(ctx) {
  // Vertical fin and rudder, ember flash, antenna wire to the cabin roof.
  const grad = ctx.createLinearGradient(-4, 0, 5, 0);
  grad.addColorStop(0, '#d9bd96');
  grad.addColorStop(0.5, '#fdf3dc');
  grad.addColorStop(1, '#c9a87e');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-3.4, 88);
  ctx.quadraticCurveTo(-3.8, 52, -2.2, 30);
  ctx.quadraticCurveTo(-1, 22, 2.6, 24);
  ctx.quadraticCurveTo(4.6, 48, 4.8, 88);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,40,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#d95f33';
  ctx.beginPath();
  ctx.moveTo(-3, 62);
  ctx.quadraticCurveTo(0.6, 54, 4.4, 62);
  ctx.lineTo(4.7, 80);
  ctx.quadraticCurveTo(0.8, 73, -3.3, 80);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,45,40,0.7)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(0, 26);
  ctx.lineTo(0, -34); // antenna wire
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.lineTo(0, -40);
  ctx.stroke();
}

function drawCanopy(ctx, skid) {
  // Bubble canopy with sunset glint and a hint of the pilot inside.
  const grad = ctx.createLinearGradient(-8, -40, 8, -6);
  grad.addColorStop(0, '#9fd8dd');
  grad.addColorStop(0.45, '#3d7d8c');
  grad.addColorStop(1, '#274b5e');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-8.6 + skid * 0.3, -4);
  ctx.quadraticCurveTo(-9.4 + skid * 0.3, -30, -4.5 + skid * 0.3, -42);
  ctx.quadraticCurveTo(0 + skid * 0.3, -47, 4.5 + skid * 0.3, -42);
  ctx.quadraticCurveTo(9.4 + skid * 0.3, -30, 8.6 + skid * 0.3, -4);
  ctx.quadraticCurveTo(0, 1.5, -8.6 + skid * 0.3, -4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,35,50,0.8)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Pilot silhouette and headrest.
  ctx.fillStyle = 'rgba(24,22,38,0.85)';
  ctx.beginPath();
  ctx.arc(skid * 0.3, -17, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(skid * 0.3, -7, 5.2, 4.6, 0, Math.PI, 0);
  ctx.fill();
  // Glint streak.
  ctx.strokeStyle = 'rgba(255,225,190,0.9)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-5.5 + skid * 0.3, -38);
  ctx.quadraticCurveTo(-7 + skid * 0.3, -24, -5.8 + skid * 0.3, -13);
  ctx.stroke();
  // Windscreen frame posts.
  ctx.strokeStyle = 'rgba(40,35,50,0.75)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(skid * 0.3, -45.5);
  ctx.lineTo(skid * 0.3, -30);
  ctx.stroke();
}

function drawPropeller(ctx, plane, time, skid) {
  const cx = skid * 0.4, cy = -88;
  const spin = plane.grounded && plane.speed < 1 && plane.throttle < 0.05 ? 0.25 : 1;
  // Translucent blur disc.
  const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 30);
  grad.addColorStop(0, 'rgba(50,42,48,0.10)');
  grad.addColorStop(0.78, 'rgba(50,42,48,0.20)');
  grad.addColorStop(0.97, 'rgba(50,42,48,0.42)');
  grad.addColorStop(1, 'rgba(50,42,48,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 26, 7.4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Two blade ghosts chasing each other around the disc.
  ctx.strokeStyle = `rgba(40,34,42,${0.5 * spin})`;
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  for (let k = 0; k < 2; k++) {
    const a = time * 34 * spin + k * Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(a) * 7, cy - Math.sin(a) * 2);
    ctx.lineTo(cx + Math.cos(a) * 25, cy + Math.sin(a) * 7.1);
    ctx.stroke();
    // Yellow blade tips.
    ctx.strokeStyle = `rgba(255,205,90,${0.75 * spin})`;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 21, cy + Math.sin(a) * 6);
    ctx.lineTo(cx + Math.cos(a) * 25, cy + Math.sin(a) * 7.1);
    ctx.stroke();
    ctx.strokeStyle = `rgba(40,34,42,${0.5 * spin})`;
    ctx.lineWidth = 3.4;
  }
  // Spinner cone.
  const spinGrad = ctx.createLinearGradient(cx - 4, cy, cx + 4, cy);
  spinGrad.addColorStop(0, '#a83f24');
  spinGrad.addColorStop(0.5, '#e2703a');
  spinGrad.addColorStop(1, '#8f341f');
  ctx.fillStyle = spinGrad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 4.4, 5.4, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawNavLights(ctx, time) {
  const blink = (time % 1.4) < 0.12;
  const lights = [
    { x: -56.5, y: -11, colour: '255,70,70' },   // port red
    { x: 56.5, y: -11, colour: '80,255,140' },   // starboard green
  ];
  for (const light of lights) {
    const glow = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, 9);
    glow.addColorStop(0, `rgba(${light.colour},0.95)`);
    glow.addColorStop(1, `rgba(${light.colour},0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(light.x, light.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff6dd';
    ctx.beginPath();
    ctx.arc(light.x, light.y, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
  if (blink) {
    const glow = ctx.createRadialGradient(0, 90, 0, 0, 90, 13);
    glow.addColorStop(0, 'rgba(255,255,255,0.95)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 90, 13, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Exhaust puffs and touchdown dust, owned by main, drawn here for cohesion.
export function drawParticles(ctx, { view, cam }, particles) {
  for (const p of particles) {
    const at = project(cam, view, p);
    if (!at) continue;
    const r = clamp(at.scale * p.size, 1, 60);
    ctx.fillStyle = p.colour.replace('A', String(clamp(p.life, 0, 1) * p.alpha));
    ctx.beginPath();
    ctx.arc(at.x, at.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}
