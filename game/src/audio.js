// CINDER LOOP — sound.
// audio.js: everything is synthesized with WebAudio, no sound files.
// An engine hum that follows speed, a filtered-noise skid, and short
// beeps/chimes for the countdown, checkpoints and the finish. The context
// is created on the first user gesture, so autoplay rules never block it.

import { AUDIO } from './config.js';

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let skidSrc = null;
  let skidGain = null;
  let skidFilter = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
    } catch {
      return false;
    }
    // Engine: two detuned sawtooth oscillators through a low-pass filter.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = AUDIO.engineBase;
    const engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = AUDIO.engineBase * 0.5;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    engineOsc2.start();
    // Skid: looped white noise through a band-pass filter.
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    skidSrc = ctx.createBufferSource();
    skidSrc.buffer = buf;
    skidSrc.loop = true;
    skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 900;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    skidSrc.connect(skidFilter);
    skidFilter.connect(skidGain);
    skidGain.connect(ctx.destination);
    skidSrc.start();
    return true;
  }

  /** Short beep: `freq` Hz for `seconds`, at `volume`. */
  function beep(freq, seconds, volume = 0.12, type = 'sine') {
    if (!ensure() || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  return {
    ensure,
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (skidGain) skidGain.gain.value = 0;
      return muted;
    },
    get muted() {
      return muted;
    },
    /** Call every frame with the player car's speed and skid amount. */
    update(speed, topSpeed, skid, racing) {
      if (!ensure() || muted) return;
      const frac = Math.min(1, Math.abs(speed) / Math.max(1, topSpeed));
      const target = racing ? 0.05 + frac * 0.06 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      const freq = AUDIO.engineBase + frac * (AUDIO.engineTop - AUDIO.engineBase);
      engineOsc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.05);
      const skidTarget = skid > 0.25 && Math.abs(speed) > AUDIO.skidCutoff ? skid * 0.09 : 0;
      skidGain.gain.setTargetAtTime(skidTarget, ctx.currentTime, 0.05);
    },
    countdown(final) {
      beep(final ? 880 : 440, final ? 0.45 : 0.22, 0.14, 'square');
    },
    checkpoint() {
      beep(660, 0.12, 0.1);
      setTimeout(() => beep(880, 0.14, 0.1), 90);
    },
    nitro() {
      beep(220, 0.35, 0.1, 'sawtooth');
    },
    finish() {
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.3, 0.13), i * 130));
    },
  };
}
