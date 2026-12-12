// audio.js — every sound is synthesised with WebAudio: soft swim
// strokes, a coral bump, pearl chimes, the gate chord and a finish
// fanfare. No audio files, nothing fetched. Browsers only allow
// sound after a gesture, so the bank wakes on the first input.

export function createAudioBank() {
  let ctx = null;
  let master = null;
  let muted = false;

  function wake() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    return true;
  }

  function tone(freq, startIn, length, type, volume, glideTo) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + startIn;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t0 + length);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + length + 0.05);
  }

  // Filtered noise puff: water pushed aside by a fin stroke or a bump.
  function puff(startIn, length, volume, cutoff) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + startIn;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * length));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(master);
    source.start(t0);
  }

  return {
    wake,
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    swim() {
      puff(0, 0.09, 0.05, 700);
    },
    bump() {
      tone(96, 0, 0.14, 'sine', 0.16, 62);
      puff(0, 0.08, 0.08, 380);
    },
    locked() {
      tone(196, 0, 0.22, 'triangle', 0.14);
      tone(147, 0.1, 0.3, 'triangle', 0.14);
    },
    pearl() {
      tone(1318, 0, 0.35, 'sine', 0.16);
      tone(1760, 0.07, 0.4, 'sine', 0.14);
      tone(2349, 0.14, 0.5, 'sine', 0.1);
    },
    lantern() {
      tone(659, 0, 0.3, 'triangle', 0.14);
      tone(988, 0.09, 0.42, 'triangle', 0.12);
    },
    gateOpen() {
      for (const [i, f] of [392, 523, 659, 784].entries()) {
        tone(f, i * 0.11, 0.7, 'triangle', 0.15);
      }
      puff(0.1, 0.5, 0.05, 1200);
    },
    finish() {
      for (const [i, f] of [523, 659, 784, 1046, 1318].entries()) {
        tone(f, i * 0.13, 0.8, 'triangle', 0.16);
      }
      tone(262, 0, 1.1, 'sine', 0.1);
      puff(0.5, 0.7, 0.06, 1600);
    },
    click() {
      tone(880, 0, 0.08, 'sine', 0.08);
    },
  };
}
