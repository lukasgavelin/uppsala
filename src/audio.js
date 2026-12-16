import { distanceToRiverEdge } from './world.js';

// 100% Procedural Web Audio soundscape:
// - Fyrisån flowing & lapping water (volume scales with distance to river)
// - Surface-aware footsteps on cobble, bridge/granite, and wood terrace
// - High-summer empty city ambience: blackbird (koltrast), swift (tornseglare), linden breeze,
//   muffled positional summer radio on Saluhallen's empty terrace, rare bell toll & phone buzz

export function createAudioEngine(settings) {
  let ctx = null;
  let masterGain = null;
  let waterGain = null;
  let ambienceGain = null;
  let radioGain = null;
  let started = false;

  let nextBirdTime = 3.0;
  let nextSwiftTime = 9.0;
  let nextBellTime = 24.0;
  let nextBuzzTime = 14.0;

  function makeNoiseBuffer(audioCtx, seconds = 4.0) {
    const sr = audioCtx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = audioCtx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.06) * 0.5;
    }
    // Crossfade end to start for seamless looping
    const fade = Math.floor(sr * 0.15);
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * t + data[len - fade + i] * (1 - t);
    }
    return buf;
  }

  function init() {
    if (started || settings.isShotMode) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    ctx = new AudioCtx();
    started = true;

    masterGain = ctx.createGain();
    masterGain.gain.value = settings.masterVolume;
    masterGain.connect(ctx.destination);

    const noiseBuf = makeNoiseBuffer(ctx, 4.0);

    // 1. Fyrisån Flowing & Bubbling Water
    waterGain = ctx.createGain();
    waterGain.gain.value = 0.18 * settings.waterVolume;
    waterGain.connect(masterGain);

    const waterSrc = ctx.createBufferSource();
    waterSrc.buffer = noiseBuf;
    waterSrc.loop = true;

    const waterLow = ctx.createBiquadFilter();
    waterLow.type = 'bandpass';
    waterLow.frequency.value = 420;
    waterLow.Q.value = 0.7;

    const waterHigh = ctx.createBiquadFilter();
    waterHigh.type = 'bandpass';
    waterHigh.frequency.value = 1450;
    waterHigh.Q.value = 1.4;

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.22;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 280;
    lfo.connect(lfoGain);
    lfoGain.connect(waterHigh.frequency);
    lfo.start();

    waterSrc.connect(waterLow);
    waterSrc.connect(waterHigh);
    waterLow.connect(waterGain);
    waterHigh.connect(waterGain);
    waterSrc.start();

    // 2. Soft Summer Linden Breeze (background ambience)
    ambienceGain = ctx.createGain();
    ambienceGain.gain.value = 0.08 * settings.ambienceVolume;
    ambienceGain.connect(masterGain);

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 340;
    windSrc.connect(windFilter);
    windFilter.connect(ambienceGain);
    windSrc.start();

    // 3. Muffled Positional Summer Café Radio (playing to empty terrace!)
    radioGain = ctx.createGain();
    radioGain.gain.value = 0.0;
    radioGain.connect(masterGain);

    const radioFilter = ctx.createBiquadFilter();
    radioFilter.type = 'lowpass';
    radioFilter.frequency.value = 460;
    radioFilter.connect(radioGain);

    // Gentle warm electric-piano chord pad
    const freqs = [220.0, 277.18, 329.63, 415.3];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0.015;
      osc.connect(g);
      g.connect(radioFilter);
      osc.start();
    });
  }

  function playFootstep(surface = 'cobble', isRunning = false, isLanding = false) {
    if (!ctx || settings.footstepVolume <= 0.01) return;
    const now = ctx.currentTime;
    const vol = settings.footstepVolume * settings.masterVolume * (isLanding ? 0.36 : isRunning ? 0.24 : 0.16);

    // Stone/wood crisp tap noise burst
    const len = Math.floor(ctx.sampleRate * 0.07);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    const pitchJitter = 0.9 + Math.random() * 0.22;
    bp.frequency.value =
      (surface === 'wood' ? 320 : surface === 'bridge' || surface === 'granite' ? 880 : 1240) * pitchJitter;
    bp.Q.value = surface === 'wood' ? 1.8 : 1.1;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(masterGain);
    src.start(now);

    // Low heel thump
    const thump = ctx.createOscillator();
    thump.frequency.setValueAtTime(surface === 'wood' ? 135 : 105 * pitchJitter, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.055);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(vol * 0.7, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    thump.connect(tg);
    tg.connect(masterGain);
    thump.start(now);
    thump.stop(now + 0.065);
  }

  function triggerBlackbird() {
    if (!ctx || settings.ambienceVolume <= 0.01) return;
    const now = ctx.currentTime;
    const notes = [1850, 2240, 2040, 2480, 1740];
    let t = now;
    const count = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const f = notes[Math.floor(Math.random() * notes.length)] * (0.95 + Math.random() * 0.1);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * 0.92, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.07);
      osc.frequency.exponentialRampToValueAtTime(f * 0.96, t + 0.18);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.025 * settings.ambienceVolume, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.21);

      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.22);
      t += 0.21 + Math.random() * 0.08;
    }
  }

  function triggerSwift() {
    if (!ctx || settings.ambienceVolume <= 0.01) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(3600, now);
    osc.frequency.exponentialRampToValueAtTime(2450, now + 0.26);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.012 * settings.ambienceVolume, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.29);
  }

  function triggerCathedralBell() {
    if (!ctx || settings.ambienceVolume <= 0.01) return;
    const now = ctx.currentTime;
    [220, 330, 523].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime((0.022 / (idx + 1)) * settings.ambienceVolume, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 4.2);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + 4.3);
    });
  }

  function triggerPhoneBuzz(dist) {
    if (!ctx || dist > 8.5 || settings.ambienceVolume <= 0.01) return;
    const now = ctx.currentTime;
    const att = Math.max(0, 1 - dist / 8.5) * 0.018 * settings.ambienceVolume;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 138;
    const g = ctx.createGain();
    g.gain.setValueAtTime(att, now);
    g.gain.setValueAtTime(0.0001, now + 0.25);
    g.gain.setValueAtTime(att, now + 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  function update(elapsed, listenerPos, radioPos, phonePos) {
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    masterGain.gain.setTargetAtTime(settings.masterVolume, ctx.currentTime, 0.08);

    const distRiver = distanceToRiverEdge(listenerPos.x, listenerPos.z);
    const riverProx = 1.0 / (1.0 + 0.14 * distRiver);
    waterGain.gain.setTargetAtTime(0.32 * riverProx * settings.waterVolume, ctx.currentTime, 0.12);

    ambienceGain.gain.setTargetAtTime(0.09 * settings.ambienceVolume, ctx.currentTime, 0.12);

    if (radioPos) {
      const distRadio = listenerPos.distanceTo(radioPos);
      const rGain = Math.max(0, 1 - distRadio / 22) * 0.22 * settings.ambienceVolume;
      radioGain.gain.setTargetAtTime(rGain, ctx.currentTime, 0.15);
    }

    if (elapsed > nextBirdTime) {
      triggerBlackbird();
      nextBirdTime = elapsed + 6.5 + Math.random() * 8.5;
    }
    if (elapsed > nextSwiftTime) {
      triggerSwift();
      nextSwiftTime = elapsed + 8.0 + Math.random() * 11.0;
    }
    if (elapsed > nextBellTime) {
      triggerCathedralBell();
      nextBellTime = elapsed + 38.0 + Math.random() * 25.0;
    }
    if (elapsed > nextBuzzTime && phonePos) {
      triggerPhoneBuzz(listenerPos.distanceTo(phonePos));
      nextBuzzTime = elapsed + 14.0 + Math.random() * 12.0;
    }
  }

  return { init, playFootstep, update };
}
