// Synthesised sound: a little flat-four engine, slipstream wind, chimes for
// rings and deliveries, a stall horn and the thud of arrival. No audio files;
// everything is oscillators and filtered noise, started on first gesture.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
    this.wind = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.startEngine();
    this.startWind();
  }

  noiseBuffer() {
    const len = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  startEngine() {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const sub = ctx.createOscillator();
    sub.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 2.2;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start();
    sub.start();
    // Exhaust putter: amplitude wobble at firing rate.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 27;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    lfo.start();
    this.engine = { osc, sub, filter, gain, lfo };
  }

  startWind() {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer();
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700;
    filter.Q.value = 0.55;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
    this.wind = { filter, gain };
  }

  // Called every frame while flying; quiet on menus.
  update(plane, flying) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 0.25 + plane.throttle * 0.75 : 0;
    const base = 52 + rpm * 78;
    this.engine.osc.frequency.setTargetAtTime(base, t, 0.08);
    this.engine.sub.frequency.setTargetAtTime(base / 2, t, 0.08);
    this.engine.lfo.frequency.setTargetAtTime(14 + rpm * 30, t, 0.1);
    this.engine.filter.frequency.setTargetAtTime(300 + rpm * 750, t, 0.1);
    this.engine.gain.gain.setTargetAtTime(flying ? 0.028 + plane.throttle * 0.05 : 0, t, 0.12);
    const windAmt = flying ? Math.min(plane.speed / 95, 1) : 0;
    this.wind.gain.gain.setTargetAtTime(windAmt * windAmt * 0.075, t, 0.15);
    this.wind.filter.frequency.setTargetAtTime(450 + windAmt * 950, t, 0.15);
  }

  tone(freq, dur, { type = 'sine', gain = 0.16, delay = 0, slide = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(freq + slide, 30), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise(dur, { gain = 0.2, freq = 500, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    source.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    source.start(t0);
    source.stop(t0 + dur + 0.05);
  }

  ring(centre) {
    this.tone(880, 0.34, { gain: 0.15 });
    this.tone(1318, 0.42, { gain: 0.13, delay: 0.07 });
    if (centre) this.tone(1760, 0.5, { gain: 0.12, delay: 0.15 });
  }

  drop() {
    this.tone(620, 0.5, { type: 'triangle', gain: 0.12, slide: -380 });
  }

  delivered(good) {
    if (good) {
      this.tone(784, 0.3, { gain: 0.15 });
      this.tone(988, 0.34, { gain: 0.14, delay: 0.09 });
      this.tone(1175, 0.46, { gain: 0.14, delay: 0.18 });
    } else {
      this.tone(392, 0.4, { type: 'triangle', gain: 0.12, slide: -90 });
    }
  }

  thud(hard) {
    this.noise(hard ? 0.7 : 0.32, { gain: hard ? 0.4 : 0.2, freq: hard ? 240 : 420 });
    this.tone(hard ? 58 : 84, hard ? 0.7 : 0.35, { type: 'sine', gain: 0.3, slide: -22 });
  }

  stallHorn() {
    this.tone(196, 0.22, { type: 'square', gain: 0.045 });
  }

  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.55, { gain: 0.14, delay: i * 0.13 }));
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }
}
