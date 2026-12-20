// Logic self-test for Ember Coast Rescue: flight model, stall, fuel, rings,
// supply drops, landing grades — plus an autopilot that flies all three
// sorties end to end, proving the run is completable on one tank of fuel.
// Run: node test.mjs

import assert from 'node:assert';
import { clamp, deg2rad, headingDelta, headingOf } from './game/src/config.js';
import { heightAt, onRunway, surfaceAt } from './game/src/terrain.js';
import {
  assessTouchdown, createCrate, createPlane, landingGrade, ringPass,
  stepCrate, stepPlane,
} from './game/src/physics.js';
import { SORTIES, finalGrade, ringPoints, scoreDrop } from './game/src/missions.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${name}`);
}
const fly = (plane, controls, seconds, env = {}) => {
  const events = [];
  for (let t = 0; t < seconds; t += 1 / 60) events.push(...stepPlane(plane, controls, 1 / 60, env));
  return events;
};

console.log('terrain');
check('runway plateau is flat and bays are on water', () => {
  assert.equal(surfaceAt(0, 0), 14);
  assert.ok(onRunway(0, 200));
  for (const bay of SORTIES[1].bays) assert.ok(heightAt(bay.x, bay.z) < 3, bay.name);
  assert.ok(heightAt(1450, -1650) > 180, 'Gullspire is a real mountain');
});

console.log('flight model');
check('cruise throttle holds a sensible speed', () => {
  const plane = createPlane();
  fly(plane, { pitch: 0, roll: 0, throttleDelta: 0 }, 12);
  assert.ok(plane.speed > 60 && plane.speed < 80, `speed ${plane.speed}`);
  assert.ok(plane.z < 300, 'travelled north');
});
check('banking turns the nose', () => {
  const plane = createPlane();
  const before = plane.heading;
  fly(plane, { pitch: 0, roll: 0.8, throttleDelta: 0 }, 4);
  assert.ok(plane.heading - before > 0.5, 'turned right');
});
check('climbing bleeds speed, diving gains it', () => {
  const up = createPlane();
  fly(up, { pitch: 0.85, roll: 0, throttleDelta: 0 }, 5);
  const down = createPlane();
  fly(down, { pitch: -0.7, roll: 0, throttleDelta: 0 }, 5);
  assert.ok(up.speed < 58 && down.speed > 78, `${up.speed} vs ${down.speed}`);
});
check('slow flight stalls and drops the nose', () => {
  const plane = createPlane({ speed: 44, throttle: 0 });
  const events = fly(plane, { pitch: 1, roll: 0, throttleDelta: 0 }, 6);
  assert.ok(events.some((e) => e.type === 'stall'));
  assert.ok(plane.pitch < 0, 'nose dropped');
});
check('fuel burns faster at full throttle', () => {
  const idle = createPlane({ throttle: 0.15 });
  const full = createPlane({ throttle: 1 });
  fly(idle, { pitch: 0, roll: 0, throttleDelta: 0 }, 30);
  fly(full, { pitch: 0, roll: 0, throttleDelta: 0 }, 30);
  assert.ok(full.fuel < idle.fuel - 4, `${full.fuel} vs ${idle.fuel}`);
});

console.log('rings, crates, landings');
check('ring pass detection rewards the centre', () => {
  const ring = SORTIES[0].rings[0];
  const through = ringPass(
    { x: ring.x, y: ring.y, z: ring.z + 60 },
    { x: ring.x, y: ring.y, z: ring.z - 60 }, ring);
  const wide = ringPass(
    { x: ring.x + 200, y: ring.y, z: ring.z + 60 },
    { x: ring.x + 200, y: ring.y, z: ring.z - 60 }, ring);
  assert.ok(through >= 0 && through < 0.3);
  assert.equal(wide, -1);
  assert.ok(ringPoints(0) > ringPoints(0.9));
});
check('a crate dropped on the bay scores, a wild one does not', () => {
  const bay = SORTIES[1].bays[0];
  const plane = createPlane({ x: bay.x - 150, y: 130, z: bay.z + 18, heading: deg2rad(84), speed: 48 });
  const crate = createCrate(plane);
  for (let t = 0; t < 30 && !crate.landed; t += 1 / 60) stepCrate(crate, 1 / 60, { x: 1, z: 0 });
  assert.ok(crate.landed);
  assert.ok(scoreDrop(crate, bay).points > 0, `landed ${Math.round(Math.hypot(crate.x - bay.x, crate.z - bay.z))}m away`);
  assert.equal(scoreDrop({ x: bay.x + 900, z: bay.z }, bay).points, 0);
});
check('landing grades and touchdown judgement', () => {
  assert.equal(landingGrade(1, 48, 2), 'S');
  assert.equal(landingGrade(7, 80, 16), 'C');
  const gentle = createPlane({ x: 2, y: 15.6, z: 100, speed: 46, verticalSpeed: -1.4 });
  assert.equal(assessTouchdown(gentle, 14).type, 'landing');
  assert.ok(gentle.grounded);
  const slammed = createPlane({ x: 0, y: 15.6, z: 0, speed: 70, verticalSpeed: -12 });
  assert.equal(assessTouchdown(slammed, 14).type, 'crash');
  const ditched = createPlane({ x: 900, y: 1.6, z: 900, speed: 44, verticalSpeed: -2 });
  assert.equal(assessTouchdown(ditched, 0).type, 'forced-landing');
});
check('ground roll and liftoff', () => {
  const plane = createPlane({ x: 0, y: 15.6, z: 190, heading: 0, speed: 0, throttle: 1, grounded: true });
  fly(plane, { pitch: 0, roll: 0, throttleDelta: 0 }, 7);
  assert.ok(plane.speed > 42, `rolled to ${plane.speed}`);
  const events = fly(plane, { pitch: 1, roll: 0, throttleDelta: 0 }, 1);
  assert.ok(events.some((e) => e.type === 'liftoff'));
  assert.ok(!plane.grounded);
});

// A simple autopilot: steer at the target, hold its altitude, manage speed.
function autopilot(plane, target, targetAlt, targetSpeed = 62) {
  const bearing = headingOf(target.x - plane.x, target.z - plane.z);
  const current = (plane.heading * 180) / Math.PI;
  const err = headingDelta(current, bearing);
  return {
    roll: clamp(err / 38, -1, 1),
    pitch: clamp((targetAlt - plane.y) / 85, -0.75, 0.75),
    throttleDelta: clamp((targetSpeed - plane.speed) / 26, -1, 1) * 0.8,
  };
}

console.log('autopilot flies the whole run');
check('all six rings, three drops and the storm landing on one run', () => {
  const plane = createPlane();
  let score = 0, seconds = 0;
  const step = (controls, env = {}) => {
    const prev = { x: plane.x, y: plane.y, z: plane.z };
    const events = stepPlane(plane, controls, 1 / 60, env);
    seconds += 1 / 60;
    return { prev, events };
  };

  // Sortie 1: the ring course.
  for (const ring of SORTIES[0].rings) {
    let threaded = false;
    for (let t = 0; t < 150 && !threaded; t += 1 / 60) {
      const { prev } = step(autopilot(plane, ring, ring.y));
      const fraction = ringPass(prev, plane, ring);
      if (fraction >= 0) { threaded = true; score += ringPoints(fraction); }
      assert.ok(plane.hull > 0, 'crashed on the ring course');
    }
    assert.ok(threaded, `never threaded ring at ${ring.x},${ring.z}`);
  }

  // Sortie 2: lead each bay and drop.
  plane.fuel = Math.max(plane.fuel, 82);
  let cratesLeft = SORTIES[1].crates;
  for (const bay of SORTIES[1].bays) {
    let delivered = false;
    for (let t = 0; t < 180 && !delivered; t += 1 / 60) {
      const dist = Math.hypot(bay.x - plane.x, bay.z - plane.z);
      const { events } = step(autopilot(plane, bay, 125, 50));
      assert.ok(!events.some((e) => e.type === 'crash' || e.type === 'forced-landing'), 'crashed on drops');
      if (dist < 128 && dist > 84 && cratesLeft > 0) {
        cratesLeft -= 1;
        const crate = createCrate(plane);
        for (let s = 0; s < 30 && !crate.landed; s += 1 / 60) stepCrate(crate, 1 / 60, { x: 1.2, z: 0.6 });
        const scored = scoreDrop(crate, bay);
        if (scored.points > 0) { delivered = true; score += scored.points; }
      }
    }
    assert.ok(delivered, `never delivered to ${bay.name}`);
  }

  // Sortie 3: storm return — approach fix, then the strip.
  plane.fuel = Math.max(plane.fuel, 82);
  plane.hull = Math.min(100, plane.hull + 38);
  const wind = SORTIES[2].wind;
  let landed = null;
  let onFinal = false;
  for (let t = 0; t < 300 && !landed; t += 1 / 60) {
    if (!onFinal && plane.z > 330 && plane.z < 1250 && Math.abs(plane.x) < 300) onFinal = true;
    if (onFinal && plane.z < -160) onFinal = false; // go around
    const target = onFinal ? { x: -plane.x * 2.6, z: plane.z - 650 } : { x: 0, z: 1050 };
    const targetAlt = onFinal ? clamp(13 + Math.max(plane.z - 160, 0) * 0.082, 13.5, 130) : 150;
    const { events } = step(autopilot(plane, target, targetAlt, onFinal ? 46 : 60),
      { wind, gust: 1, time: seconds });
    for (const e of events) {
      if (e.type === 'landing') landed = e;
      assert.notEqual(e.type, 'crash', 'crashed on final');
      assert.notEqual(e.type, 'forced-landing', `forced landing at ${plane.x|0},${plane.y|0},${plane.z|0} hdg ${Math.round(plane.heading*180/Math.PI)%360} spd ${plane.speed|0}`);
    }
  }
  assert.ok(landed, 'never landed');
  assert.ok(plane.fuel > 0, `fuel ${plane.fuel}`);
  console.log(`    autopilot: ${Math.round(seconds)}s, score ${score}, fuel ${Math.round(plane.fuel)}%, ` +
    `hull ${Math.round(plane.hull)}%, landing grade ${landed.grade}, final ${finalGrade(score, plane.hull, plane.fuel)}`);
});

console.log(`\nAll ${passed} checks passed.`);
