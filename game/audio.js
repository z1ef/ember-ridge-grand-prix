// Sound for Ember Ridge GP — everything synthesised with WebAudio, no
// audio files. The engine is two detuned oscillators through a low-pass
// filter whose pitch follows speed; skids are filtered noise; the countdown,
// lap chime and finish fanfare are short beep sequences. All of it is
// guarded: if the browser has no AudioContext (or the player never
// interacts), the game stays silent instead of throwing.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.skidSrc = null;
    this.skidFilter = null;
    this.skidGain = null;
    this.started = false;
  }

  // Call from a user gesture (click / keypress). Safe to call repeatedly.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.buildEngine();
      this.buildSkid();
      this.started = true;
    } catch {
      this.ctx = null;
    }
  }

  buildEngine() {
    const ctx = this.ctx;
    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 55;
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 28;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 500;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(ctx.destination);
    this.engineOsc1.start();
    this.engineOsc2.start();
  }

  buildSkid() {
    const ctx = this.ctx;
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06; // brown-ish noise, less harsh
      data[i] = last * 2.2;
    }
    this.skidSrc = ctx.createBufferSource();
    this.skidSrc.buffer = buf;
    this.skidSrc.loop = true;
    this.skidFilter = ctx.createBiquadFilter();
    this.skidFilter.type = 'bandpass';
    this.skidFilter.frequency.value = 900;
    this.skidFilter.Q.value = 0.8;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skidSrc.connect(this.skidFilter);
    this.skidFilter.connect(this.skidGain);
    this.skidGain.connect(ctx.destination);
    this.skidSrc.start();
  }

  // Called every frame while racing: speed01 is 0..1 of top speed.
  update(speed01, drifting, racing) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const engineLevel = racing ? 0.05 + speed01 * 0.05 : 0;
    this.engineGain.gain.setTargetAtTime(engineLevel, t, 0.08);
    const freq = 52 + speed01 * 165 + (drifting ? 18 : 0);
    this.engineOsc1.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(freq * 0.5 + 3, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(420 + speed01 * 1600, t, 0.1);
    this.skidGain.gain.setTargetAtTime(drifting && racing ? 0.11 : 0, t, 0.05);
  }

  beep(freq, dur, type, vol, when = 0) {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime + when;
      const osc = this.ctx.createOscillator();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(vol || 0.16, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    } catch {
      // Sound is decoration; never let it break the game.
    }
  }

  countdown(final) {
    if (final) this.beep(880, 0.45, 'sine', 0.22);
    else this.beep(440, 0.16, 'sine', 0.18);
  }

  lapChime() {
    this.beep(660, 0.12, 'triangle', 0.16);
    this.beep(990, 0.2, 'triangle', 0.16, 0.11);
  }

  finishFanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.28, 'triangle', 0.18, i * 0.13));
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx && this.engineGain) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      this.skidGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }
}
