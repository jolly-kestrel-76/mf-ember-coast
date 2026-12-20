// The three rescue sorties of Ember Coast, as data plus small pure helpers.
// main.js owns the moment-to-moment state; this file owns what "done" means.

import { SCORE, deg2rad } from './config.js';

const ring = (x, y, z, headingDeg) => ({ x, y, z, heading: deg2rad(headingDeg), radius: 46 });

export const SORTIES = [
  {
    id: 'rings',
    name: 'Sortie 1 · Lantern Run',
    short: 'SORTIE 1 · LANTERN RUN',
    briefing: 'The harbour lanterns are lit for you. Thread all six golden rings in order — bank, don\'t yank: a hard turn bleeds speed toward the stall.',
    objective: 'Fly through the golden rings',
    rings: [
      ring(120, 140, 260, 340),
      ring(-330, 175, -430, 325),
      ring(-1150, 215, -1050, 300),
      ring(-620, 175, -2050, 35),
      ring(560, 210, -2350, 75),
      ring(920, 185, -880, 25),
    ],
  },
  {
    id: 'drops',
    name: 'Sortie 2 · Supply Drops',
    short: 'SORTIE 2 · SUPPLY DROPS',
    briefing: 'Three fishing crews are waiting in the marked bays. Line up low and slow, press SPACE to drop a crate, and lead the bay by about a hundred metres — the parachute keeps your forward speed.',
    objective: 'Drop a crate into each marked bay',
    crates: 4,
    bays: [
      { name: 'Gullspire Roads', x: 700, z: -420, radius: 95 },
      { name: 'Lantern Bay', x: -780, z: -300, radius: 95 },
      { name: 'Cinder Bay', x: 1080, z: 180, radius: 95 },
    ],
  },
  {
    id: 'storm',
    name: 'Sortie 3 · Storm Return',
    short: 'SORTIE 3 · STORM RETURN',
    briefing: 'A squall is rolling over the coast and the light is going. Bring her home: land on the Ember Cay strip, gentle and centred, before the fuel does.',
    objective: 'Land on the Ember Cay runway',
    wind: { x: 6, z: 3 },
    gust: 1,
  },
];

// Score one landed crate against its bay. Returns {points, label}.
export function scoreDrop(crate, bay) {
  const dist = Math.hypot(crate.x - bay.x, crate.z - bay.z);
  if (dist <= 42) return { points: SCORE.dropBullseye, label: 'Bullseye drop', dist };
  if (dist <= bay.radius) return { points: SCORE.dropGood, label: 'Delivered', dist };
  if (dist <= bay.radius * 1.8) return { points: SCORE.dropNear, label: 'Close — crew rows out', dist };
  return { points: 0, label: 'Lost at sea', dist };
}

export function ringPoints(centreFraction) {
  return SCORE.ring + Math.round(SCORE.ringCentreBonus * (1 - centreFraction));
}

export function landingPoints(grade) {
  return { S: SCORE.landingBase + 400, A: SCORE.landingBase + 250, B: SCORE.landingBase + 100, C: SCORE.landingBase }[grade] ?? SCORE.landingBase;
}

// End-of-run grade from score, hull and fuel kept in hand.
export function finalGrade(score, hull, fuel) {
  const total = score + Math.round(hull * 4) + Math.round(fuel * 3);
  if (total >= 4300) return 'S — Keeper of the Ember Coast';
  if (total >= 3500) return 'A — Harbour Hero';
  if (total >= 2600) return 'B — Steady Hand';
  if (total >= 1600) return 'C — Salt in the Seams';
  return 'D — The Sea Keeps the Change';
}
