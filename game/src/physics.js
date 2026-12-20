// Flight model: an arcade-but-honest prop plane. Throttle buys speed, pitch
// trades speed for height, bank turns the nose, and slow flight stalls.
// Pure functions over a plain state object so test.mjs can fly it headlessly.

import { PLANE, clamp, deg2rad, dirOf, headingDelta, rad2deg } from './config.js';
import { onRunway, surfaceAt } from './terrain.js';

export function createPlane(overrides = {}) {
  return {
    x: 0, y: 175, z: 950,          // airborne south of Ember Cay, heading north
    heading: deg2rad(358),
    pitch: 0.02, roll: 0,
    speed: PLANE.startSpeed,
    throttle: PLANE.startThrottle,
    fuel: PLANE.fuelCapacity,
    hull: PLANE.hullMax,
    grounded: false,
    verticalSpeed: 0,
    stalled: false,
    ...overrides,
  };
}

export const headingDeg = (plane) => (rad2deg(plane.heading) + 360) % 360;
export const speedKnots = (plane) => plane.speed * 1.944;
export const altitudeFeet = (plane) => Math.max(0, plane.y) * 3.281;

// One physics step. controls: {pitch -1..1 (up positive), roll -1..1,
// throttleDelta per second}. env: {seed, wind: {x,z} m/s, gust 0..1, time}.
// Returns events that happened this step: 'stall', 'touchdown', 'crash', ...
export function stepPlane(plane, controls, dt, env = {}) {
  const events = [];
  const seed = env.seed ?? 7;
  dt = Math.min(dt, 0.05);

  // Throttle lever.
  if (plane.fuel > 0) plane.throttle = clamp(plane.throttle + (controls.throttleDelta || 0) * dt, 0, 1);
  else plane.throttle = Math.max(0, plane.throttle - dt * 0.4);
  const burn = plane.grounded && plane.speed < 2 ? 0.012 : 0.09 + 0.27 * plane.throttle;
  plane.fuel = Math.max(0, plane.fuel - burn * dt);

  if (plane.grounded) return stepGround(plane, controls, dt, events);

  // Attitude chases the stick; a stalled wing drops the nose by itself.
  const wasStalled = plane.stalled;
  plane.stalled = plane.speed < PLANE.stallSpeed;
  if (plane.stalled && !wasStalled) events.push({ type: 'stall' });
  const pitchTarget = plane.stalled ? -0.34 : controls.pitch * PLANE.maxPitch;
  const rollTarget = controls.roll * PLANE.maxRoll;
  plane.pitch += clamp(pitchTarget - plane.pitch, -1.5 * dt, 1.5 * dt);
  plane.roll += clamp(rollTarget - plane.roll, -2.4 * dt, 2.4 * dt);
  if (env.gust) {
    plane.roll += Math.sin(env.time * 2.7 + plane.x * 0.01) * 0.16 * env.gust * dt * 3;
    plane.pitch += Math.sin(env.time * 3.9) * 0.05 * env.gust * dt * 3;
  }

  // Bank turns the aircraft; faster flight turns wider, like the real thing.
  const turnRate = (Math.tan(clamp(plane.roll, -1.2, 1.2)) * 9.81) / Math.max(plane.speed, 26) * 1.45;
  plane.heading += turnRate * dt;

  // Energy: engine thrust vs drag vs gravity along the flight path.
  const thrust = plane.fuel > 0 ? plane.throttle * 16.5 : 0;
  const drag = 0.00215 * plane.speed * plane.speed + Math.abs(plane.roll) * 1.1;
  const gravity = Math.sin(plane.pitch) * 14.5;
  plane.speed = clamp(plane.speed + (thrust - drag - gravity) * dt, 12, PLANE.maxSpeed + 14);

  const dir = dirOf(plane.heading);
  const horizontal = Math.cos(plane.pitch) * plane.speed;
  const liftSink = plane.stalled ? (PLANE.stallSpeed - plane.speed) * 0.55 + 3.5 : 0;
  plane.verticalSpeed = Math.sin(plane.pitch) * plane.speed - liftSink;
  plane.x += (dir.x * horizontal + (env.wind?.x || 0)) * dt;
  plane.z += (dir.z * horizontal + (env.wind?.z || 0)) * dt;
  plane.y += plane.verticalSpeed * dt;
  plane.y = Math.min(plane.y, 950);

  // Ground contact.
  const surface = surfaceAt(plane.x, plane.z, seed);
  if (plane.y <= surface + 1.6) {
    plane.y = surface + 1.6;
    events.push(assessTouchdown(plane, surface));
  }
  return events;
}

function stepGround(plane, controls, dt, events) {
  // Rolling on the strip: throttle accelerates, brakes are idle throttle,
  // pulling back past flying speed lifts off. Steering is gentle.
  const thrust = plane.fuel > 0 ? plane.throttle * 13 : 0;
  plane.speed = clamp(plane.speed + (thrust - 0.0016 * plane.speed * plane.speed - (plane.throttle < 0.08 ? 5.5 : 0)) * dt, 0, PLANE.maxSpeed);
  plane.heading += controls.roll * 0.22 * dt * clamp(plane.speed / 30, 0, 1);
  plane.roll *= Math.max(0, 1 - 6 * dt);
  plane.pitch *= Math.max(0, 1 - 6 * dt);
  const dir = dirOf(plane.heading);
  plane.x += dir.x * plane.speed * dt;
  plane.z += dir.z * plane.speed * dt;
  plane.y = surfaceAt(plane.x, plane.z) + 1.6;
  plane.verticalSpeed = 0;
  if (!onRunway(plane.x, plane.z, 26) && plane.speed > 24) {
    plane.hull -= 14 * dt * 4; // bouncing over rough ground hurts
    events.push({ type: 'rough-ground' });
  }
  if (controls.pitch > 0.45 && plane.speed > 42) {
    plane.grounded = false;
    plane.pitch = 0.16;
    plane.y += 2;
    events.push({ type: 'liftoff' });
  }
  return events;
}

// Judge a touchdown: runway landings are graded, everything else hurts.
export function assessTouchdown(plane, surface) {
  const sink = -plane.verticalSpeed;
  const onStrip = onRunway(plane.x, plane.z, 10);
  const aligned = Math.abs(headingDelta(headingDeg(plane), 360)) < 24 ||
                  Math.abs(headingDelta(headingDeg(plane), 180)) < 24;
  if (onStrip && aligned && Math.abs(plane.roll) < 0.42) {
    if (sink > 8.5 || plane.speed > 98) return crash(plane, 'Slammed onto the strip');
    plane.grounded = true;
    plane.pitch = 0;
    const grade = landingGrade(sink, plane.speed, Math.abs(plane.x));
    const damage = sink > 5 ? Math.round((sink - 5) * 7) : 0;
    plane.hull -= damage;
    return { type: 'landing', grade, sink, damage, speed: plane.speed };
  }
  if (sink > 7.5 || plane.speed > 82 || Math.abs(plane.roll) > 0.85) {
    return crash(plane, surface <= 0.5 ? 'Ditched hard in the sea' : 'Flew into the island');
  }
  // A gentle forced landing: survivable, expensive, sortie over.
  const damage = surface <= 0.5 ? 38 : 46;
  plane.hull -= damage;
  plane.grounded = true;
  plane.speed = 0;
  plane.throttle = 0;
  return { type: 'forced-landing', damage, sink, water: surface <= 0.5 };
}

function crash(plane, reason) {
  plane.hull = Math.min(plane.hull, 0);
  plane.grounded = true;
  plane.speed = 0;
  plane.throttle = 0;
  return { type: 'crash', reason };
}

export function landingGrade(sink, speed, centreOffset) {
  const score = 100 - Math.max(0, sink - 1.2) * 11 - Math.max(0, speed - 52) * 0.9 - centreOffset * 1.1;
  if (score >= 88) return 'S';
  if (score >= 74) return 'A';
  if (score >= 56) return 'B';
  return 'C';
}

// Did the segment prev->now pass through a ring (centre, facing, radius)?
// Returns centre-distance fraction 0..1 on a pass, or -1.
export function ringPass(prev, now, ring) {
  const n = dirOf(ring.heading);
  const side = (p) => (p.x - ring.x) * n.x + (p.z - ring.z) * n.z;
  const s0 = side(prev), s1 = side(now);
  if (!((s0 <= 0 && s1 > 0) || (s0 >= 0 && s1 < 0))) return -1;
  const t = s0 / (s0 - s1);
  const cx = prev.x + (now.x - prev.x) * t;
  const cy = prev.y + (now.y - prev.y) * t;
  const cz = prev.z + (now.z - prev.z) * t;
  const dist = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);
  return dist <= ring.radius ? dist / ring.radius : -1;
}

// A dropped supply crate: inherits the plane's velocity, parachute drags it
// to a gentle fall, wind pushes it. Pure so drop scoring is testable.
export function createCrate(plane) {
  const dir = dirOf(plane.heading);
  return {
    x: plane.x, y: plane.y - 3, z: plane.z,
    vx: dir.x * plane.speed * 0.92, vy: plane.verticalSpeed, vz: dir.z * plane.speed * 0.92,
    landed: false, splash: false,
  };
}

export function stepCrate(crate, dt, wind = { x: 0, z: 0 }, seed = 7) {
  if (crate.landed) return crate;
  const drag = Math.exp(-dt * 0.45);
  crate.vx = crate.vx * drag + wind.x * dt * 0.55;
  crate.vz = crate.vz * drag + wind.z * dt * 0.55;
  crate.vy = Math.max(crate.vy - 9.81 * dt, -8.5); // parachute terminal fall
  crate.x += crate.vx * dt;
  crate.y += crate.vy * dt;
  crate.z += crate.vz * dt;
  const surface = surfaceAt(crate.x, crate.z, seed);
  if (crate.y <= surface + 1) {
    crate.y = surface + 1;
    crate.landed = true;
    crate.splash = surface <= 0.5;
  }
  return crate;
}
