// Seeded archipelago heightfield. Pure and deterministic: the same seed always
// grows the same islands, so screenshots, tests and replays agree.
// Coordinates are metres: x east, z south, y up. Heading 0 is north (-z).

import { WORLD, clamp, lerp } from './config.js';

// Authored island seeds (the "Ember Coast"): home cay with the runway, then a
// ring of larger islands the sorties thread between.
export const ISLANDS = [
  { name: 'Ember Cay', x: 0, z: 40, radius: 650, height: 108 },
  { name: 'Lantern Isle', x: -1500, z: -1250, radius: 820, height: 185 },
  { name: 'Gullspire', x: 1450, z: -1650, radius: 920, height: 245 },
  { name: 'West Shoal', x: -2350, z: 650, radius: 760, height: 150 },
  { name: 'Cinder Bay Isle', x: 2050, z: 950, radius: 880, height: 205 },
  { name: 'Mount Sable', x: 350, z: -3100, radius: 1150, height: 315 },
  { name: 'Palm Hollow', x: -950, z: 2300, radius: 820, height: 165 },
  { name: 'Far Ember', x: 1700, z: 2700, radius: 980, height: 225 },
  { name: 'North Reef', x: -300, z: -5300, radius: 1250, height: 290 },
  { name: 'Eastwatch', x: 3600, z: -900, radius: 900, height: 210 },
  { name: 'Southwatch', x: -3400, z: -2400, radius: 950, height: 230 },
];

// Small deterministic hash -> [0,1). Used for noise, sparkle and scatter.
export function hash2(x, z, seed = 7) {
  let h = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

function valueNoise(x, z, seed) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

function fbm(x, z, seed) {
  return (
    valueNoise(x, z, seed) * 0.55 +
    valueNoise(x * 2.3, z * 2.3, seed + 3) * 0.3 +
    valueNoise(x * 5.1, z * 5.1, seed + 9) * 0.15
  );
}

// Raw island height before the runway flattening.
function islandHeight(x, z, seed) {
  let h = -14; // seabed
  for (const isle of ISLANDS) {
    const dx = x - isle.x, dz = z - isle.z;
    const d2 = (dx * dx + dz * dz) / (isle.radius * isle.radius);
    if (d2 > 4) continue;
    const fall = Math.exp(-d2 * 1.65);
    const ridge = 0.72 + 0.55 * fbm(x / 340, z / 340, seed);
    h += isle.height * fall * ridge;
  }
  return h;
}

// Distance from a point to the runway centreline segment, plus along-track t.
export function runwayFrame(x, z) {
  const r = WORLD.runway;
  const half = r.length / 2;
  const along = clamp(z - r.z, -half, half); // runway runs north-south
  const dx = x - r.x, dz = z - (r.z + along);
  return { lateral: dx, along: z - r.z, dist: Math.hypot(dx, dz), half };
}

export function onRunway(x, z, margin = 0) {
  const r = WORLD.runway;
  return Math.abs(x - r.x) <= r.width / 2 + margin && Math.abs(z - r.z) <= r.length / 2 + margin;
}

// Terrain height in metres. The runway plateau is carved flat at its elevation
// with a smooth apron so the strip sits in the island instead of floating.
export function heightAt(x, z, seed = 7) {
  let h = islandHeight(x, z, seed);
  const f = runwayFrame(x, z);
  const apron = 190;
  if (f.dist < apron) {
    const t = clamp(f.dist / apron, 0, 1);
    const smooth = t * t * (3 - 2 * t);
    h = lerp(WORLD.runway.elevation, h, smooth);
  }
  // Approach corridors north and south of the strip are carved into a
  // gentle valley, so a normal glidepath clears the island shoulder.
  if (Math.abs(z) < 1250 && Math.abs(x) < 340) {
    const lateral = clamp((Math.abs(x) - 150) / 190, 0, 1);
    const smooth = lateral * lateral * (3 - 2 * lateral);
    const glide = WORLD.runway.elevation + clamp(Math.abs(z) - 220, 0, 950) * 0.052;
    h = Math.min(h, lerp(glide, h, smooth));
  }
  // Lighthouse point gets a small rocky knoll.
  const lx = x - WORLD.lighthouse.x, lz = z - WORLD.lighthouse.z;
  const ld = Math.hypot(lx, lz);
  if (ld < 220) h = Math.max(h, lerp(26, h, clamp(ld / 220, 0, 1)));
  return h;
}

// Surface height the aircraft can touch: sea, runway plateau or terrain.
export function surfaceAt(x, z, seed = 7) {
  if (onRunway(x, z, 6)) return WORLD.runway.elevation;
  return Math.max(WORLD.seaLevel, heightAt(x, z, seed));
}

export function slopeAt(x, z, seed = 7) {
  const e = 26;
  const dx = heightAt(x + e, z, seed) - heightAt(x - e, z, seed);
  const dz = heightAt(x, z + e, seed) - heightAt(x, z - e, seed);
  return Math.hypot(dx, dz) / (2 * e);
}

// Deterministic scatter of trees / houses: candidates on a jittered grid,
// kept only where the ground suits them. Returned once, reused every frame.
export function scatterProps(seed = 7) {
  const trees = [], houses = [];
  for (let gx = -4200; gx <= 4200; gx += 95) {
    for (let gz = -5800; gz <= 3600; gz += 95) {
      const x = gx + (hash2(gx, gz, seed) - 0.5) * 80;
      const z = gz + (hash2(gz, gx, seed + 1) - 0.5) * 80;
      const h = heightAt(x, z, seed);
      if (h < 16 || h > 150) continue;
      if (onRunway(x, z, 90)) continue;
      if (Math.abs(x) < 150 && z > 200 && z < 1050) continue; // final-approach corridor
      const roll = hash2(x, z, seed + 5);
      if (h < 46 && roll > 0.965 && slopeAt(x, z, seed) < 0.35) {
        houses.push({ x, z, y: h, rot: hash2(z, x, seed) * Math.PI, scale: 0.85 + roll });
      } else if (roll > 0.42 && slopeAt(x, z, seed) < 0.85) {
        trees.push({ x, z, y: h, scale: 0.8 + hash2(x * 3, z, seed) * 0.9, hue: hash2(z * 3, x, seed) });
      }
    }
  }
  // A little harbour village beside the strip, so home reads as inhabited.
  const village = [[150, 300], [205, 210], [170, 90], [230, -40], [-180, 260], [-215, 120], [195, -180]];
  for (const [x, z] of village) houses.push({ x, z, y: heightAt(x, z, seed), rot: hash2(x, z, seed) * 0.8 - 0.4, scale: 1.05 });
  return { trees, houses };
}

export function cloudField(seed = 7, count = 46) {
  const clouds = [];
  for (let i = 0; i < count; i++) {
    const a = hash2(i, 11, seed) * Math.PI * 2;
    const dist = 900 + hash2(i, 23, seed) * 5200;
    clouds.push({
      x: Math.cos(a) * dist,
      z: Math.sin(a) * dist - 800,
      y: 400 + hash2(i, 37, seed) * 340,
      scale: 110 + hash2(i, 41, seed) * 210,
      puffs: 4 + Math.floor(hash2(i, 53, seed) * 4),
      seed: i * 17 + seed,
    });
  }
  return clouds;
}
