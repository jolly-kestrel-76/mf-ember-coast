// Ember Coast Rescue — shared constants: palette, aircraft limits, world layout anchors.
// Everything tunable lives here so the other modules stay about behaviour, not magic numbers.

export const WORLD = {
  seaLevel: 0,
  runway: { x: 0, z: 0, length: 440, width: 36, elevation: 14, headingDeg: 360 },
  lighthouse: { x: -470, z: -560 },
  sunAzimuthDeg: 318, // low in the north-west: ahead-left on the opening heading
  sunElevationDeg: 7,
};

export const PLANE = {
  maxRoll: 1.05,          // radians of bank at full stick
  maxPitch: 0.52,         // radians of climb / dive at full stick
  stallSpeed: 30,         // m/s — below this the wing stops flying
  warnSpeed: 38,          // m/s — stall horn territory
  cruiseSpeed: 66,        // m/s at ~65% throttle
  maxSpeed: 96,
  startSpeed: 64,
  startThrottle: 0.66,
  fuelCapacity: 100,
  hullMax: 100,
};

export const SCORE = {
  ring: 300,
  ringCentreBonus: 150,
  dropBullseye: 500,
  dropGood: 300,
  dropNear: 120,
  landingBase: 600,
};

export const PALETTE = {
  skyTop: '#2b2a55',
  skyMid: '#8a4a72',
  skyLow: '#e2703a',
  horizon: '#f7b267',
  fog: [242, 165, 107],
  seaDeep: [23, 74, 94],
  seaShallow: [38, 122, 128],
  seaGlint: [247, 178, 103],
  sand: [232, 176, 125],
  grass: [110, 148, 74],
  forest: [51, 84, 58],
  rock: [122, 90, 82],
  peak: [203, 179, 164],
  ink: '#1d1a2e',
  paper: '#fff3e0',
  amber: '#ffb454',
  gold: '#ffd166',
  teal: '#4fe3c1',
  danger: '#ff5d5d',
  panel: 'rgba(24,20,40,0.82)',
  panelEdge: 'rgba(255,180,84,0.55)',
};

export const CONTROLS_TEXT = [
  ['W / S or Shift / Ctrl', 'Throttle up / down'],
  ['Arrow keys', 'Pitch and roll (bank to turn)'],
  ['Mouse', 'Move to steer gently'],
  ['Space or B', 'Drop supply crate (Sortie 2)'],
  ['P or Esc', 'Pause'],
  ['M', 'Mute'],
  ['R', 'Restart sortie run'],
];

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const deg2rad = (d) => (d * Math.PI) / 180;
export const rad2deg = (r) => (r * 180) / Math.PI;
// Shortest signed difference between two headings, in degrees (-180..180).
export const headingDelta = (fromDeg, toDeg) => ((toDeg - fromDeg + 540) % 360) - 180;
export const headingOf = (dx, dz) => (rad2deg(Math.atan2(dx, -dz)) + 360) % 360;
export const dirOf = (headingRad) => ({ x: Math.sin(headingRad), z: -Math.cos(headingRad) });
export const rightOf = (headingRad) => ({ x: Math.cos(headingRad), z: Math.sin(headingRad) });
