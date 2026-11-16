/* Sonidos sintetizados (sin archivos): chasquido de tijera, rasgado de papel y golpe del sello */
const Sound = (() => {
  let ctx = null;
  let enabled = true;
  let noiseBuf = null;

  function unlock() {
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) { ctx = null; }
  }
  const ready = () => enabled && ctx && ctx.state === 'running';

  function noise() {
    if (noiseBuf) return noiseBuf;
    const len = ctx.sampleRate * 1;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }

  function snip() {
    if (!ready()) return;
    const t = ctx.currentTime;
    // roce metálico
    const n = ctx.createBufferSource(); n.buffer = noise();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 5200; bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.55, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    n.connect(bp).connect(g).connect(ctx.destination);
    n.start(t, Math.random() * 0.5); n.stop(t + 0.09);
    // "clic" de las hojas al cerrarse
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(3100, t + 0.05);
    o.frequency.exponentialRampToValueAtTime(1800, t + 0.09);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t + 0.05);
    og.gain.exponentialRampToValueAtTime(0.18, t + 0.053);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(og).connect(ctx.destination);
    o.start(t + 0.05); o.stop(t + 0.11);
  }

  function rip() {
    if (!ready()) return;
    const t = ctx.currentTime;
    const dur = 0.55;
    const n = ctx.createBufferSource(); n.buffer = noise();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(900, t);
    bp.frequency.exponentialRampToValueAtTime(3800, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    // crujido irregular del papel
    for (let i = 0; i < 26; i++) {
      const tt = t + (i / 26) * dur;
      g.gain.setValueAtTime(0.15 + Math.random() * 0.6, tt);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
    n.connect(bp).connect(g).connect(ctx.destination);
    n.start(t); n.stop(t + dur + 0.1);
  }

  function thud() {
    if (!ready()) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + 0.4);
    const n = ctx.createBufferSource(); n.buffer = noise();
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.5, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    n.connect(lp).connect(ng).connect(ctx.destination);
    n.start(t); n.stop(t + 0.15);
  }

  // siseo de espray (sin bote a la vista, solo el sonido)
  function spray(dur = 1) {
    if (!ready()) return;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = noise(); n.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2600;
    const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 7200; pk.gain.value = 7; pk.Q.value = .8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.34, t + 0.035);
    const steps = Math.floor(dur * 9);
    for (let i = 1; i < steps; i++) g.gain.setValueAtTime(0.2 + Math.random() * 0.16, t + i / 9);
    g.gain.setValueAtTime(0.26, t + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
    n.connect(hp).connect(pk).connect(g).connect(ctx.destination);
    n.start(t); n.stop(t + dur + 0.15);
  }

  function whoosh() {
    if (!ready()) return;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = noise();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2;
    bp.frequency.setValueAtTime(400, t);
    bp.frequency.exponentialRampToValueAtTime(2200, t + 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    n.connect(bp).connect(g).connect(ctx.destination);
    n.start(t); n.stop(t + 0.75);
  }

  return {
    unlock, snip, rip, thud, whoosh, spray,
    set enabled(v) { enabled = !!v; },
    get enabled() { return enabled; },
    get unlocked() { return !!ctx && ctx.state === 'running'; }
  };
})();
