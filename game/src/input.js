// Keyboard + mouse controls. Arrows fly the plane, W/S (or Shift/Ctrl) work
// the throttle, and the mouse steers gently toward wherever it rests.
// One-shot keys (drop, pause, mute, confirm) are queued as actions for main.

import { clamp } from './config.js';

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.actions = [];
    this.mouse = { x: 0.5, y: 0.5, active: false, lastMove: -10 };
    this.clicks = [];
    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(key);
      if (key === ' ' || key === 'b') this.actions.push('drop');
      if (key === 'p' || key === 'escape') this.actions.push('pause');
      if (key === 'm') this.actions.push('mute');
      if (key === 'r') this.actions.push('restart');
      if (key === 'enter') this.actions.push('confirm');
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - rect.left) / rect.width;
      this.mouse.y = (e.clientY - rect.top) / rect.height;
      this.mouse.active = true;
      this.mouse.lastMove = performance.now() / 1000;
    });
    canvas.addEventListener('pointerdown', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.clicks.push({
        x: (e.clientX - rect.left) * (canvas.width / rect.width),
        y: (e.clientY - rect.top) * (canvas.height / rect.height),
      });
      this.actions.push('click');
    });
  }

  // Continuous flight controls for this frame. Keyboard wins; a recently
  // moved mouse blends in as a gentle stick.
  controls(now) {
    const k = this.keys;
    let pitch = 0, roll = 0, throttleDelta = 0;
    if (k.has('arrowup')) pitch += 1;
    if (k.has('arrowdown')) pitch -= 1;
    if (k.has('arrowleft')) roll -= 1;
    if (k.has('arrowright')) roll += 1;
    if (k.has('a')) roll -= 1;
    if (k.has('d')) roll += 1;
    if (k.has('w') || k.has('shift')) throttleDelta += 0.55;
    if (k.has('s') || k.has('control')) throttleDelta -= 0.55;
    const mouseFresh = this.mouse.active && now - this.mouse.lastMove < 4;
    if (mouseFresh && pitch === 0 && roll === 0) {
      roll = clamp((this.mouse.x - 0.5) * 2.6, -1, 1);
      pitch = clamp((0.5 - this.mouse.y) * 2.2, -1, 1);
      if (Math.abs(roll) < 0.08) roll = 0;
      if (Math.abs(pitch) < 0.08) pitch = 0;
    }
    return { pitch, roll, throttleDelta };
  }

  takeActions() {
    const out = this.actions;
    this.actions = [];
    return out;
  }

  takeClicks() {
    const out = this.clicks;
    this.clicks = [];
    return out;
  }
}
