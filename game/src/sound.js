// sound.js — all sound is synthesised with WebAudio, no audio files: a
// two-oscillator engine note that follows the throttle, wind noise that
// follows the airspeed, and little chimes for rings, fuel and touchdowns.

export function createSound() {
  let ctx = null;
  let engine = null;
  let engineGain = null;
  let windGain = null;
  let started = false;

  function start() {
    if (started) return;
    started = true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      ctx = null;
      return;
    }
    const master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);

    // Engine: sawtooth + square sub through a lowpass, pitch tracks RPM.
    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    const oscB = ctx.createOscillator();
    oscB.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(master);
    oscA.start();
    oscB.start();
    engine = { oscA, oscB, filter };

    // Wind: looped white noise through a bandpass.
    const len = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 700;
    bp.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(bp);
    bp.connect(windGain);
    windGain.connect(master);
    noise.start();
  }

  function update(p, running) {
    if (!ctx || !engine) return;
    const t = ctx.currentTime;
    const rpm = running && p.engineOn ? 55 + p.throttle * 65 : 0;
    engine.oscA.frequency.setTargetAtTime(rpm, t, 0.08);
    engine.oscB.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    engine.filter.frequency.setTargetAtTime(240 + p.throttle * 500, t, 0.1);
    engineGain.gain.setTargetAtTime(running ? 0.05 + p.throttle * 0.05 : 0, t, 0.1);
    windGain.gain.setTargetAtTime(running ? Math.min(0.12, p.speed * 0.0016) : 0, t, 0.15);
  }

  function tone(freq, at, dur, type = 'sine', gain = 0.16) {
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(gain, ctx.currentTime + at);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(ctx.currentTime + at);
    o.stop(ctx.currentTime + at + dur + 0.05);
  }

  return {
    start,
    update,
    ring() { tone(880, 0, 0.16); tone(1318, 0.07, 0.22); },
    fuel() { tone(523, 0, 0.14); tone(659, 0.08, 0.14); tone(784, 0.16, 0.2); },
    crash() { tone(90, 0, 0.5, 'sawtooth', 0.3); tone(55, 0.05, 0.7, 'square', 0.22); },
    landed() { tone(659, 0, 0.15); tone(880, 0.1, 0.25); },
    get running() { return started && !!ctx; },
  };
}
