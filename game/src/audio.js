// Synthesized sound: no audio files. A WebAudio engine hum tied to speed,
// filtered-noise skid, countdown beeps, a lap chime and a finish fanfare.
// All original, generated at run time.

export function makeAudio() {
  const audio = {
    ctx: null,
    muted: false,
    engine: null,
    skid: null,
    started: false,
  };

  // Must be called from a user gesture (click / keypress) — browsers block
  // audio before that. Safe to call repeatedly.
  audio.ensure = function ensure() {
    if (audio.ctx) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    audio.ctx = ctx;

    // Engine: two detuned saw oscillators through a low-pass filter.
    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    const osc2 = ctx.createOscillator();
    osc2.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 2;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc1.start();
    osc2.start();
    audio.engine = { osc1, osc2, filter, gain };

    // Skid: looped white noise through a band-pass filter.
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 950;
    bp.Q.value = 0.8;
    const skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    noise.connect(bp);
    bp.connect(skidGain);
    skidGain.connect(ctx.destination);
    noise.start();
    audio.skid = { gain: skidGain };
    audio.started = true;
  };

  // Call every frame while racing: speedRatio 0..1, throttle 0..1.
  audio.engineUpdate = function engineUpdate(speedRatio, throttle, drifting, offTrack) {
    if (!audio.ctx || !audio.engine) return;
    const { osc1, osc2, filter, gain } = audio.engine;
    const rpm = 55 + speedRatio * 165 + throttle * 18;
    osc1.frequency.setTargetAtTime(rpm, audio.ctx.currentTime, 0.06);
    osc2.frequency.setTargetAtTime(rpm * 1.494, audio.ctx.currentTime, 0.06);
    filter.frequency.setTargetAtTime(320 + speedRatio * 1500, audio.ctx.currentTime, 0.08);
    const target = audio.muted ? 0 : 0.028 + throttle * 0.05;
    gain.gain.setTargetAtTime(target, audio.ctx.currentTime, 0.09);
    if (audio.skid) {
      const skidLevel = !audio.muted && (drifting || offTrack) && speedRatio > 0.25 ? 0.05 : 0;
      audio.skid.gain.gain.setTargetAtTime(skidLevel, audio.ctx.currentTime, 0.05);
    }
  };

  audio.engineOff = function engineOff() {
    if (!audio.ctx || !audio.engine) return;
    audio.engine.gain.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.1);
    if (audio.skid) audio.skid.gain.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.05);
  };

  function beep(freq, when, dur, vol, type = 'sine') {
    if (!audio.ctx || audio.muted) return;
    const t = audio.ctx.currentTime + when;
    const osc = audio.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = audio.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(audio.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  audio.countdownBeep = function countdownBeep(final) {
    audio.ensure();
    beep(final ? 880 : 440, 0, final ? 0.5 : 0.16, 0.22, final ? 'triangle' : 'sine');
  };

  audio.lapChime = function lapChime() {
    audio.ensure();
    beep(660, 0, 0.14, 0.2);
    beep(880, 0.12, 0.22, 0.2);
  };

  audio.finishFanfare = function finishFanfare() {
    audio.ensure();
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => beep(f, i * 0.13, 0.3, 0.2, 'triangle'));
  };

  audio.toggleMute = function toggleMute() {
    audio.muted = !audio.muted;
    if (audio.muted) audio.engineOff();
    return audio.muted;
  };

  return audio;
}
