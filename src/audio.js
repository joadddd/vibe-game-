// Procedural Web Audio API synthesizer for 3D Insect Battle Simulator
// Zero external files, rate-limited per sound category, dynamically pitched by timeScale!

export function createAudioController() {
  let ctx = null;
  let masterGain = null;
  let noiseWhite = null;
  let noisePink = null;
  let muted = false;
  let timeScale = 1;
  const lastPlayed = new Map();

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = 0.28;
        masterGain.connect(ctx.destination);
        noiseWhite = createNoise(ctx, 1.2, false);
        noisePink = createNoise(ctx, 1.2, true);
      } catch {
        return null;
      }
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function createNoise(audioCtx, duration, pink) {
    const length = Math.floor(audioCtx.sampleRate * duration);
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1;
      if (pink) {
        b0 = 0.99886 * b0 + w * 0.0555;
        b1 = 0.99332 * b1 + w * 0.0751;
        b2 = 0.96900 * b2 + w * 0.1538;
        data[i] = (b0 + b1 + b2 + w * 0.536) * 0.16;
      } else {
        data[i] = w;
      }
    }
    return buffer;
  }

  function canTrigger(tag, minGapMs = 65) {
    const now = performance.now();
    const prev = lastPlayed.get(tag) || 0;
    if (now - prev < minGapMs) return false;
    lastPlayed.set(tag, now);
    return true;
  }

  function pitchFactor() {
    // TABS-style slow-motion pitch warp!
    return Math.max(0.45, Math.min(1.25, 0.55 + timeScale * 0.45));
  }

  function playHit(heavy = false) {
    if (!canTrigger(heavy ? "hit-heavy" : "hit", heavy ? 90 : 55)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor() * (0.9 + Math.random() * 0.2);

    // Chitin crunch noise burst
    const n = c.createBufferSource();
    n.buffer = noiseWhite;
    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime((heavy ? 950 : 2100) * p, now);
    filter.Q.value = heavy ? 1.5 : 2.8;
    const ng = c.createGain();
    ng.gain.setValueAtTime(heavy ? 0.36 : 0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.16 : 0.065));
    n.connect(filter);
    filter.connect(ng);
    ng.connect(masterGain);
    n.start(now);
    n.stop(now + (heavy ? 0.17 : 0.075));

    // Organic woody thud / snap
    const osc = c.createOscillator();
    const og = c.createGain();
    osc.type = heavy ? "triangle" : "sine";
    osc.frequency.setValueAtTime((heavy ? 185 : 520) * p, now);
    osc.frequency.exponentialRampToValueAtTime((heavy ? 48 : 130) * p, now + (heavy ? 0.16 : 0.045));
    og.gain.setValueAtTime(heavy ? 0.52 : 0.22, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.17 : 0.05));
    osc.connect(og);
    og.connect(masterGain);
    osc.start(now);
    osc.stop(now + (heavy ? 0.18 : 0.055));
  }

  function playSlash() {
    if (!canTrigger("slash", 80)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();
    const n = c.createBufferSource();
    n.buffer = noiseWhite;
    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(3400 * p, now);
    filter.frequency.exponentialRampToValueAtTime(900 * p, now + 0.11);
    filter.Q.value = 3.2;
    const g = c.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    n.connect(filter);
    filter.connect(g);
    g.connect(masterGain);
    n.start(now);
    n.stop(now + 0.13);
  }

  function playRhinoLaunch() {
    if (!canTrigger("rhino-launch", 130)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(115 * p, now);
    osc.frequency.exponentialRampToValueAtTime(290 * p, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(52 * p, now + 0.28);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 420 * p;
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(lp);
    lp.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.31);
    playHit(true);
  }

  function playBombardierPop() {
    if (!canTrigger("bomb-pop", 120)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();

    // Audible "POP!"
    const osc = c.createOscillator();
    const og = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(420 * p, now);
    osc.frequency.exponentialRampToValueAtTime(75 * p, now + 0.09);
    og.gain.setValueAtTime(0.48, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(og);
    og.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.11);

    // 100C steam hiss
    const n = c.createBufferSource();
    n.buffer = noisePink;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(2600 * p, now);
    f.frequency.linearRampToValueAtTime(4200 * p, now + 0.26);
    f.Q.value = 2.0;
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.01, now);
    ng.gain.linearRampToValueAtTime(0.32, now + 0.03);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    n.connect(f);
    f.connect(ng);
    ng.connect(masterGain);
    n.start(now);
    n.stop(now + 0.3);
  }

  function playAcidSizzle() {
    if (!canTrigger("acid", 95)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();
    const n = c.createBufferSource();
    n.buffer = noisePink;
    const f = c.createBiquadFilter();
    f.type = "highpass";
    f.frequency.setValueAtTime(2800 * p, now);
    const g = c.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.2, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    n.connect(f);
    f.connect(g);
    g.connect(masterGain);
    n.start(now);
    n.stop(now + 0.23);
  }

  function playWebZip() {
    if (!canTrigger("web", 110)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(980 * p, now);
    osc.frequency.exponentialRampToValueAtTime(340 * p, now + 0.14);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  function playSpringJump() {
    if (!canTrigger("jump", 100)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(210 * p, now);
    osc.frequency.exponentialRampToValueAtTime(760 * p, now + 0.13);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  function playKick(blocked = false) {
    if (!canTrigger("kick", 85)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = blocked ? "square" : "triangle";
    osc.frequency.setValueAtTime((blocked ? 680 : 320) * p, now);
    osc.frequency.exponentialRampToValueAtTime((blocked ? 260 : 88) * p, now + 0.1);
    g.gain.setValueAtTime(blocked ? 0.2 : 0.34, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  function playBuzzSting() {
    if (!canTrigger("buzz", 100)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();
    const osc = c.createOscillator();
    const lfo = c.createOscillator();
    const lfoG = c.createGain();
    const g = c.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(240 * p, now);
    lfo.frequency.value = 42 * p;
    lfoG.gain.value = 35;
    lfo.connect(lfoG);
    lfoG.connect(osc.frequency);
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 820 * p;
    bp.Q.value = 2.5;
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(bp);
    bp.connect(g);
    g.connect(masterGain);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.23);
    lfo.stop(now + 0.23);
  }

  function playPinchClamp() {
    if (!canTrigger("pinch", 120)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(480 * p, now);
    osc.frequency.exponentialRampToValueAtTime(140 * p, now + 0.08);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  function playWindGust() {
    if (!canTrigger("wind-gust", 130)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();
    const n = c.createBufferSource();
    n.buffer = noisePink;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(420 * p, now);
    f.frequency.exponentialRampToValueAtTime(1350 * p, now + 0.14);
    f.frequency.exponentialRampToValueAtTime(360 * p, now + 0.42);
    f.Q.value = 1.6;
    const g = c.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.34, now + 0.1);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    n.connect(f);
    f.connect(g);
    g.connect(masterGain);
    n.start(now);
    n.stop(now + 0.46);
  }

  function playArmorClang() {
    if (!canTrigger("armor-clang", 110)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();
    [760, 1180].forEach((freq, idx) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = idx === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq * p, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.62 * p, now + 0.16);
      g.gain.setValueAtTime(idx === 0 ? 0.24 : 0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.19);
    });
  }

  function playWaterSplash(heavy = false) {
    if (!canTrigger(heavy ? "splash-heavy" : "splash", heavy ? 130 : 180)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();
    const n = c.createBufferSource();
    n.buffer = noisePink;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime((heavy ? 950 : 1450) * p, now);
    f.frequency.exponentialRampToValueAtTime(480 * p, now + (heavy ? 0.22 : 0.14));
    f.Q.value = 1.4;
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.01, now);
    ng.gain.linearRampToValueAtTime(heavy ? 0.26 : 0.14, now + 0.025);
    ng.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.24 : 0.15));
    n.connect(f);
    f.connect(ng);
    ng.connect(masterGain);
    n.start(now);
    n.stop(now + (heavy ? 0.25 : 0.16));

    // Tiny droplet plop (plus deeper plunge thump on heavy splash crowns!)
    const osc = c.createOscillator();
    const og = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime((heavy ? 240 : 520) * p, now + 0.015);
    osc.frequency.exponentialRampToValueAtTime((heavy ? 980 : 1120) * p, now + (heavy ? 0.14 : 0.08));
    og.gain.setValueAtTime(heavy ? 0.24 : 0.08, now + 0.015);
    og.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.16 : 0.09));
    osc.connect(og);
    og.connect(masterGain);
    osc.start(now + 0.015);
    osc.stop(now + (heavy ? 0.17 : 0.1));
  }

  function playSteamSizzle() {
    if (!canTrigger("steam-sizzle", 130)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();
    const n = c.createBufferSource();
    n.buffer = noiseWhite;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(4200 * p, now);
    bp.frequency.exponentialRampToValueAtTime(1600 * p, now + 0.55);
    bp.Q.value = 1.4;
    const g = c.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    n.connect(bp);
    bp.connect(g);
    g.connect(masterGain);
    n.start(now);
    n.stop(now + 0.6);
  }

  // Species-size-tailored wading/swimming water SFX: "small", "heavy" (Rhino/Stag), or "swim" (Centipede)
  function playWaterWade(sizeClass = "small") {
    const gap = sizeClass === "heavy" ? 210 : sizeClass === "swim" ? 190 : 170;
    if (!canTrigger("wade-" + sizeClass, gap)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();

    if (sizeClass === "heavy") {
      // Deep churning slosh + muffled underwater bass thump for heavy armored beetles!
      const n = c.createBufferSource();
      n.buffer = noisePink;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(640 * p, now);
      bp.frequency.exponentialRampToValueAtTime(290 * p, now + 0.24);
      bp.Q.value = 1.2;
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.01, now);
      ng.gain.linearRampToValueAtTime(0.26, now + 0.04);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(masterGain);
      n.start(now);
      n.stop(now + 0.28);

      const osc = c.createOscillator();
      const og = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(145 * p, now);
      osc.frequency.exponentialRampToValueAtTime(62 * p, now + 0.16);
      og.gain.setValueAtTime(0.22, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(og);
      og.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.19);
    } else if (sizeClass === "swim") {
      // Smooth fluid gliding swoosh for swimming water-snake Centipede
      const n = c.createBufferSource();
      n.buffer = noisePink;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(920 * p, now);
      bp.frequency.linearRampToValueAtTime(1280 * p, now + 0.12);
      bp.frequency.exponentialRampToValueAtTime(620 * p, now + 0.24);
      bp.Q.value = 1.8;
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.01, now);
      ng.gain.linearRampToValueAtTime(0.16, now + 0.05);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(masterGain);
      n.start(now);
      n.stop(now + 0.26);
    } else {
      // Crisp light paddling splash for smaller insects
      playWaterSplash(false);
    }
  }

  // Bubbling gurgle SFX when a small insect struggles & drowns in deep water!
  function playDrowningGurgle() {
    if (!canTrigger("drown-gurgle", 260)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const p = pitchFactor();
    [0, 0.075, 0.15].forEach((offset, idx) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "sine";
      const base = (270 + idx * 75 + Math.random() * 55) * p;
      osc.frequency.setValueAtTime(base, now + offset);
      osc.frequency.exponentialRampToValueAtTime(base * 2.1, now + offset + 0.065);
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(0.16, now + offset + 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.07);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.075);
    });
  }

  function playUiPlace(remove = false) {
    if (!canTrigger("ui", 35)) return;
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(remove ? 420 : 540, now);
    osc.frequency.exponentialRampToValueAtTime(remove ? 230 : 760, now + 0.065);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  function playVictory(result) {
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime;
    const notes = result === "draw" ? [392, 349.23, 329.63] : [392, 493.88, 587.33, 783.99];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.09;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  function setMuted(flag) {
    muted = Boolean(flag);
    if (masterGain && ctx) {
      masterGain.gain.setValueAtTime(muted ? 0 : 0.28, ctx.currentTime);
    }
  }
  function isMuted() { return muted; }
  function setTimeScale(scale) { timeScale = Math.max(0.1, Number(scale) || 1); }

  return {
    playHit,
    playSlash,
    playRhinoLaunch,
    playBombardierPop,
    playAcidSizzle,
    playWebZip,
    playSpringJump,
    playKick,
    playBuzzSting,
    playPinchClamp,
    playWindGust,
    playArmorClang,
    playWaterSplash,
    playWaterWade,
    playDrowningGurgle,
    playSteamSizzle,
    playUiPlace,
    playVictory,
    setMuted,
    isMuted,
    setTimeScale
  };
}
