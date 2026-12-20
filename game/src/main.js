// Ember Coast Rescue — game state and main loop.
// Modes: title -> briefing -> flying (three sorties) -> debrief, with pause.
// Screenshot states (?shot=cover|title|mission|landing) freeze a composed
// moment of the real game so the cover shows exactly what flying looks like.

import { clamp, deg2rad } from './config.js';
import { createCrate, createPlane, stepCrate, stepPlane, ringPass } from './physics.js';
import { SORTIES, finalGrade, landingPoints, ringPoints, scoreDrop } from './missions.js';
import { WorldRenderer, makeCamera, orbitCamera } from './render-world.js';
import { drawParticles, drawPlane } from './render-plane.js';
import { drawBriefing, drawDebrief, drawHud, drawPause, drawTitle, startButtonRect } from './hud.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';

const params = new URLSearchParams(location.search);
const SEED = Number(params.get('seed') || 7);
const SHOT = params.get('shot');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const input = new Input(canvas);
const sound = new SoundBank();
const world = new WorldRenderer(SEED);

const view = { w: 1280, h: 800, focal: 736, horizonY: 368 };
let dpr = 1;
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  view.w = window.innerWidth;
  view.h = window.innerHeight;
  view.focal = view.h * 0.94;
  view.horizonY = view.h * 0.465;
  canvas.width = Math.round(view.w * dpr);
  canvas.height = Math.round(view.h * dpr);
}
window.addEventListener('resize', resize);
resize();

const game = {
  mode: 'title',
  time: 0,
  plane: createPlane(),
  sortieIndex: 0,
  score: 0,
  elapsed: 0,
  ringsDone: 0,
  baysDone: 0,
  crates: [],
  cratesLeft: 0,
  particles: [],
  message: null,
  result: null,
  cam: null,
  hornTimer: 0,
  exhaustTimer: 0,
  boundaryWarned: 0,
};

const sortie = () => SORTIES[game.sortieIndex];
const isStorm = () => sortie().id === 'storm';

function toast(text, colour = '#ffd166', seconds = 2.6) {
  game.message = { text, colour, until: game.time + seconds };
  statusEl.textContent = text;
}

function resetRun() {
  game.plane = createPlane();
  game.sortieIndex = 0;
  game.score = 0;
  game.elapsed = 0;
  game.particles = [];
  game.result = null;
  setupSortie(true);
}

function setupSortie(first = false) {
  game.ringsDone = 0;
  game.baysDone = 0;
  game.crates = [];
  game.cratesLeft = sortie().crates || 0;
  if (!first) {
    // Ground crew between sorties: fuel topped up, hull patched.
    game.plane.fuel = Math.max(game.plane.fuel, 82);
    game.plane.hull = Math.min(100, game.plane.hull + 38);
  }
}

function progress() {
  const s = sortie();
  if (s.id === 'rings') return { done: game.ringsDone, total: s.rings.length };
  if (s.id === 'drops') return { done: game.baysDone, total: s.bays.length };
  return { done: 0, total: 1 };
}

function currentTarget() {
  const s = sortie();
  if (s.id === 'rings' && game.ringsDone < s.rings.length) {
    const ring = s.rings[game.ringsDone];
    return { x: ring.x, y: ring.y, z: ring.z, label: `RING ${game.ringsDone + 1}` };
  }
  if (s.id === 'drops' && game.baysDone < s.bays.length) {
    const bay = s.bays[game.baysDone];
    return { x: bay.x, y: 60, z: bay.z, label: bay.name.toUpperCase() };
  }
  if (s.id === 'storm') return { x: 0, y: 40, z: 220, label: 'EMBER CAY STRIP' };
  return null;
}

function startFlying() {
  sound.ensure();
  game.mode = 'flying';
  toast(sortie().objective, '#4fe3c1', 3.2);
}

function nextSortie() {
  game.sortieIndex += 1;
  setupSortie();
  game.mode = 'briefing';
  sound.fanfare();
}

function endRun(won, title, subtitle) {
  const plane = game.plane;
  const mins = Math.floor(game.elapsed / 60);
  const secs = Math.floor(game.elapsed % 60);
  game.result = {
    won,
    title,
    subtitle,
    grade: won ? finalGrade(game.score, plane.hull, plane.fuel) : 'The coast will keep your lantern lit.',
    rows: [
      ['Final score', String(game.score)],
      ['Sorties completed', `${game.sortieIndex + (won ? 1 : 0)} of 3`],
      ['Hull remaining', `${Math.max(0, Math.round(plane.hull))}%`],
      ['Fuel remaining', `${Math.round(plane.fuel)}%`],
      ['Time aloft', `${mins}:${String(secs).padStart(2, '0')}`],
    ],
  };
  game.mode = 'debrief';
  if (won) sound.fanfare();
}

function burst(x, y, z, colour, count = 26, speed = 16) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.8);
    game.particles.push({
      x, y, z,
      vx: Math.cos(a) * v, vy: Math.random() * v * 0.7, vz: Math.sin(a) * v,
      size: 1.6 + Math.random() * 2.4,
      life: 1, decay: 0.7 + Math.random() * 0.7,
      colour, alpha: 0.85,
    });
  }
}

function handleEvents(events) {
  const plane = game.plane;
  for (const event of events) {
    if (event.type === 'stall') {
      toast('STALL! Nose down, add power', '#ff5d5d', 1.8);
    } else if (event.type === 'liftoff') {
      toast('Airborne — climb away gently', '#4fe3c1');
    } else if (event.type === 'landing') {
      sound.thud(event.sink > 4.5);
      burst(plane.x, plane.y + 1, plane.z, 'rgba(232,205,170,A)', 30, 11);
      if (isStorm()) {
        const points = landingPoints(event.grade);
        game.score += points + Math.round(plane.fuel * 2);
        toast(`Touchdown! Grade ${event.grade} landing +${points}`, '#4fe3c1', 4);
        endRun(true, 'HOME SAFE', `Grade ${event.grade} landing in the squall — the harbour lanterns stay lit tonight.`);
      } else {
        plane.fuel = 100;
        plane.hull = Math.min(100, plane.hull + 42);
        toast(`Grade ${event.grade} landing — refuelled & patched. Roll, then pull up to fly`, '#4fe3c1', 4.2);
      }
    } else if (event.type === 'forced-landing') {
      sound.thud(true);
      burst(plane.x, plane.y + 1, plane.z, event.water ? 'rgba(190,230,240,A)' : 'rgba(200,170,140,A)', 44, 15);
      endRun(false, event.water ? 'DITCHED' : 'FORCED LANDING',
        `You put her down ${event.water ? 'in the sea' : 'on the island'} and walked away. The rescue run ends here.`);
    } else if (event.type === 'crash') {
      sound.thud(true);
      burst(plane.x, plane.y + 2, plane.z, 'rgba(255,150,90,A)', 60, 20);
      endRun(false, 'CRASHED', `${event.reason}. The Ember Coast keeps its secrets — and your score.`);
    }
  }
  if (plane.hull <= 0 && game.mode === 'flying') {
    endRun(false, 'AIRFRAME LOST', 'The hull gave out. She held together as long as she could.');
  }
}

function updateFlying(dt) {
  const plane = game.plane;
  const controls = input.controls(performance.now() / 1000);
  const prev = { x: plane.x, y: plane.y, z: plane.z };
  const env = {
    seed: SEED,
    time: game.time,
    wind: isStorm() ? sortie().wind : { x: 1.2, z: 0.6 },
    gust: isStorm() ? 1 : 0,
  };
  const events = stepPlane(plane, controls, dt, env);
  game.elapsed += dt;
  handleEvents(events);
  if (game.mode !== 'flying') return;

  // Ring threading.
  const s = sortie();
  if (s.id === 'rings' && game.ringsDone < s.rings.length) {
    const ring = s.rings[game.ringsDone];
    const fraction = ringPass(prev, plane, ring);
    if (fraction >= 0) {
      const points = ringPoints(fraction);
      game.score += points;
      game.ringsDone += 1;
      sound.ring(fraction < 0.35);
      burst(ring.x, ring.y, ring.z, 'rgba(255,209,102,A)', 34, 19);
      toast(fraction < 0.35 ? `Dead centre! +${points}` : `Ring ${game.ringsDone} threaded +${points}`, '#ffd166');
      if (game.ringsDone >= s.rings.length) nextSortie();
    }
  }

  // Supply crates.
  for (const crate of game.crates) {
    const wasFalling = !crate.landed;
    stepCrate(crate, dt, env.wind, SEED);
    if (wasFalling && crate.landed && !crate.scored) {
      crate.scored = true;
      const bay = s.bays[game.baysDone];
      if (bay) {
        const scored = scoreDrop(crate, bay);
        game.score += scored.points;
        sound.delivered(scored.points > 0);
        burst(crate.x, crate.y + 3, crate.z, crate.splash ? 'rgba(190,230,240,A)' : 'rgba(255,209,102,A)', 30, 13);
        toast(`${scored.label} at ${bay.name}${scored.points ? ` +${scored.points}` : ''}`,
          scored.points ? '#4fe3c1' : '#ff8a7a', 3.2);
        if (scored.points > 0) {
          game.baysDone += 1;
          if (game.baysDone >= s.bays.length) {
            nextSortie();
            return;
          }
        } else if (game.cratesLeft <= 0 && game.crates.every((c) => c.landed)) {
          endRun(false, 'OUT OF CRATES', `A crew at ${bay.name} is still waiting, and the hold is empty.`);
          return;
        }
      }
    }
  }

  // Exhaust puffs and the stall horn.
  game.exhaustTimer -= dt;
  if (!plane.grounded && plane.throttle > 0.12 && game.exhaustTimer <= 0) {
    game.exhaustTimer = 0.09;
    game.particles.push({
      x: plane.x, y: plane.y - 1, z: plane.z,
      vx: (Math.random() - 0.5) * 2, vy: -1.5, vz: (Math.random() - 0.5) * 2,
      size: 1.1, life: 0.8, decay: 1.6,
      colour: 'rgba(240,220,205,A)', alpha: 0.28,
    });
  }
  if (plane.stalled && !plane.grounded) {
    game.hornTimer -= dt;
    if (game.hornTimer <= 0) {
      game.hornTimer = 0.55;
      sound.stallHorn();
    }
  }

  // Out of fuel on the ground, or wandering off the chart.
  if (plane.fuel <= 0 && plane.grounded && plane.speed < 1) {
    endRun(false, 'OUT OF FUEL', 'The tanks are dry and the strip is elsewhere. So close, so quiet.');
  }
  const range = Math.hypot(plane.x, plane.z);
  if (range > 6400 && game.time - game.boundaryWarned > 8) {
    game.boundaryWarned = game.time;
    toast('Edge of the chart — turn back to the Ember Coast', '#ffb454', 3.4);
  }
}

function dropCrate() {
  const plane = game.plane;
  if (game.mode !== 'flying' || sortie().id !== 'drops') return;
  if (plane.grounded) {
    toast('You are on the ground — take off first', '#ffb454');
    return;
  }
  if (game.cratesLeft <= 0) {
    toast('No crates left in the hold', '#ff8a7a');
    return;
  }
  game.cratesLeft -= 1;
  game.crates.push(createCrate(plane));
  sound.drop();
  toast('Crate away!', '#ffd166', 1.6);
}

function updateParticles(dt) {
  for (const p of game.particles) {
    p.life -= p.decay * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vy -= 3.5 * dt;
    p.size += dt * 2.2;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
}

// Title-screen flying: she circles Ember Cay while the menu waits.
function titlePlane(time) {
  const a = time * 0.055 + 2.4;
  const radius = 780;
  return createPlane({
    x: Math.sin(a) * radius,
    y: 205 + Math.sin(time * 0.4) * 12,
    z: Math.cos(a) * radius - 150,
    heading: a + Math.PI, // tangent to the circle, island on the left
    pitch: 0.03,
    roll: -0.34,
    speed: 63,
    throttle: 0.68,
    fuel: 88,
  });
}

function smoothCamera(target, dt, snap = false) {
  if (!game.cam || snap) {
    game.cam = target;
    return target;
  }
  const k = 1 - Math.exp(-dt * 7);
  const cam = game.cam;
  cam.x += (target.x - cam.x) * k;
  cam.y += (target.y - cam.y) * k;
  cam.z += (target.z - cam.z) * k;
  let dh = target.heading - cam.heading;
  dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  cam.heading += dh * k;
  cam.pitch += (target.pitch - cam.pitch) * k;
  cam.roll += (target.roll - cam.roll) * k;
  // Rebuild basis vectors from the smoothed pose.
  const rebuilt = makeCamera(
    { x: cam.x, y: cam.y - 8.5, z: cam.z, heading: cam.heading, pitch: 0, roll: cam.roll / 0.55 },
    { dist: 0, height: 8.5, pitch: cam.pitch },
  );
  rebuilt.x = cam.x; rebuilt.y = cam.y; rebuilt.z = cam.z;
  game.cam = rebuilt;
  return rebuilt;
}

function render() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const plane = game.mode === 'title' && !SHOT ? titlePlane(game.time) : game.plane;
  let cam;
  if (game.mode === 'debrief') {
    cam = orbitCamera({ x: plane.x, y: plane.y, z: plane.z }, game.time * 0.14, 85, 34);
  } else {
    cam = smoothCamera(makeCamera(plane, SHOT === 'cover' ? { dist: 26.5, height: 8.6 } : {}),
      1 / 60, Boolean(SHOT));
  }
  const s = sortie();
  const state = {
    view, cam, plane, time: game.time, seed: SEED,
    sortie: s,
    sortieIndex: game.sortieIndex,
    progress: progress(),
    score: game.score,
    elapsed: game.elapsed,
    cratesLeft: s.id === 'drops' ? game.cratesLeft : null,
    rings: s.id === 'rings' ? s.rings : null,
    activeRing: game.ringsDone,
    ringsDone: game.ringsDone,
    bays: s.id === 'drops' ? s.bays : null,
    activeBay: game.baysDone,
    crates: game.crates,
    storm: isStorm() && game.mode !== 'title',
    target: currentTarget(),
    message: game.message,
    result: game.result,
  };
  world.draw(ctx, state);
  drawParticles(ctx, state, game.particles);
  drawPlane(ctx, state);
  if (game.mode === 'title') drawTitle(ctx, state);
  else if (game.mode === 'briefing') {
    drawHud(ctx, state);
    drawBriefing(ctx, state);
  } else if (game.mode === 'debrief') drawDebrief(ctx, state);
  else if (game.mode === 'paused') {
    drawHud(ctx, state);
    drawPause(ctx, state);
  } else drawHud(ctx, state);
}

function handleActions() {
  for (const action of input.takeActions()) {
    if (action === 'mute') {
      const muted = sound.toggleMute();
      toast(muted ? 'Sound off' : 'Sound on', '#ffcf96', 1.4);
    } else if (action === 'drop') {
      dropCrate();
    } else if (action === 'pause') {
      if (game.mode === 'flying') game.mode = 'paused';
      else if (game.mode === 'paused') game.mode = 'flying';
    } else if (action === 'restart') {
      resetRun();
      game.mode = 'briefing';
      game.cam = null;
    } else if (action === 'confirm') {
      confirm();
    } else if (action === 'click') {
      sound.ensure();
      for (const click of input.takeClicks()) {
        const x = click.x / dpr, y = click.y / dpr;
        if (game.mode === 'title') {
          const btn = startButtonRect(view);
          if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) confirm();
        } else if (game.mode === 'briefing' || game.mode === 'debrief') {
          confirm();
        }
      }
    }
  }
}

function confirm() {
  sound.ensure();
  if (game.mode === 'title') {
    resetRun();
    game.mode = 'briefing';
    game.cam = null;
  } else if (game.mode === 'briefing') {
    startFlying();
  } else if (game.mode === 'debrief') {
    resetRun();
    game.mode = 'briefing';
    game.cam = null;
  }
}

// Composed screenshot moments, frozen from the real simulation state.
function setupShot(name) {
  resetRun();
  game.time = 8.4;
  if (name === 'cover') {
    game.mode = 'flying';
    game.plane = createPlane({
      x: 700, y: 172, z: 560, heading: deg2rad(310), pitch: 0.03, roll: -0.22,
      speed: 66, throttle: 0.72, fuel: 86,
    });
    game.elapsed = 42;
  } else if (name === 'title') {
    game.mode = 'title';
    game.plane = createPlane({
      x: 880, y: 215, z: 800, heading: deg2rad(302), pitch: 0.03, roll: -0.3,
      speed: 63, throttle: 0.68, fuel: 88,
    });
  } else if (name === 'mission') {
    game.mode = 'flying';
    game.sortieIndex = 1;
    setupSortie();
    game.cratesLeft = 2;
    game.score = 1450;
    game.elapsed = 214;
    game.plane = createPlane({
      x: 378, y: 156, z: -78, heading: deg2rad(44), pitch: -0.02, roll: 0.15,
      speed: 52, throttle: 0.5, fuel: 64,
    });
    const crate = createCrate(game.plane);
    crate.x = 600; crate.y = 96; crate.z = -210;
    crate.vx = 6; crate.vy = -7.5; crate.vz = -8;
    game.crates = [crate];
    toast('Crate away!', '#ffd166', 99);
  } else if (name === 'landing') {
    game.mode = 'flying';
    game.sortieIndex = 2;
    setupSortie();
    game.score = 2680;
    game.elapsed = 372;
    game.plane = createPlane({
      x: 16, y: 74, z: 695, heading: deg2rad(358), pitch: -0.07, roll: 0.06,
      speed: 45, throttle: 0.34, fuel: 31, hull: 88,
    });
  }
  game.cam = null;
}

if (SHOT) setupShot(SHOT);

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!SHOT) {
    game.time += dt;
    handleActions();
    if (game.mode === 'flying') updateFlying(dt);
    updateParticles(dt);
    sound.update(game.plane, game.mode === 'flying');
  }
  render();
}
requestAnimationFrame(frame);
