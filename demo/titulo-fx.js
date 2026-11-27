/* DEMO — tres animaciones para el título. Solo la carga demo-titulo.html; la pantalla real no la usa.
   ?op=1|2|3 elige la opción (o las teclas 1, 2 y 3).
   ?t=segundos la congela en ese instante (para sacar capturas). */
(function () {
  'use strict';
  const q = new URLSearchParams(location.search);
  const OP = [1, 2, 3].includes(+q.get('op')) ? +q.get('op') : 1;
  const FREEZE = q.has('t') ? Math.max(0, parseFloat(q.get('t')) || 0) : null;
  const W = 1920, RED = '#e6261c', CREAM = '#ece4d4';
  const NAMES = { 1: 'Pintado con espray', 2: 'Golpe de bombo', 3: 'Sellazo de imprenta' };

  const stage = document.getElementById('stage');
  const poster = document.querySelector('.poster');
  const header = document.querySelector('header');
  const h1 = document.getElementById('title');
  const span = h1.querySelector('span');

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  // Azar con semilla: la animación sale igual cada vez (y las capturas son repetibles)
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  const css = document.createElement('style');
  css.textContent = `
    /* las letras sueltas heredan del título (la regla "h1 span" les pondría tamaño y relleno propios) */
    h1 span span { font-size: inherit; padding-right: 0; color: inherit; }
    h1 .w, h1 .l { display: inline-block; }
    .tfx-layer { position: absolute; inset: 0; pointer-events: none; z-index: 2; }
    .tfx-canvas { position: absolute; left: 0; top: 0; width: 1920px; height: 420px; pointer-events: none; }
    .tfx-glow { position: absolute; pointer-events: none; opacity: 0;
      background: radial-gradient(ellipse closest-side, rgba(230,38,28,.75), rgba(230,38,28,0)); }
    .tfx-flash { position: absolute; inset: 0; opacity: 0;
      background: radial-gradient(ellipse 62% 75% at 50% 6%, rgba(255,96,72,.6), rgba(230,38,28,.18) 45%, rgba(230,38,28,0) 72%); }
    .tfx-ring { position: absolute; width: 2200px; height: 2200px; margin: -1100px 0 0 -1100px; border-radius: 50%; opacity: 0;
      background: radial-gradient(circle closest-side, rgba(236,228,212,0) 92.5%, rgba(236,228,212,.9) 95%, rgba(236,228,212,0) 97.5%); }
    .tfx-puff { position: absolute; border-radius: 50%; opacity: 0;
      background: radial-gradient(ellipse closest-side, rgba(236,228,212,0) 52%, rgba(236,228,212,.6) 80%, rgba(236,228,212,0) 100%); }
    .tfx-dust { position: absolute; border-radius: 50%; background: ${CREAM}; opacity: 0; }
    .tfx-shine { pointer-events: none; opacity: .95;
      -webkit-mask-image: linear-gradient(105deg, transparent 48.2%, #000 49.6%, #000 50.4%, transparent 51.8%);
              mask-image: linear-gradient(105deg, transparent 48.2%, #000 49.6%, #000 50.4%, transparent 51.8%);
      -webkit-mask-size: 300% 100%; mask-size: 300% 100%;
      -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat;
      -webkit-mask-position: 100% 0; mask-position: 100% 0; }
    .tfx-shine span { color: #fff6e8; text-shadow: none; }
    .tfx-cap { position: fixed; left: 14px; top: 12px; z-index: 6; display: flex; flex-direction: column; gap: 4px;
      font: 600 13px/1.2 Arial, sans-serif; color: ${CREAM}; background: rgba(0,0,0,.78);
      border: 1px solid rgba(236,228,212,.25); border-radius: 6px; padding: 6px 8px; }
    .tfx-cap a { color: ${CREAM}; text-decoration: none; padding: 4px 8px; border-radius: 4px; opacity: .65; }
    .tfx-cap a.on { background: ${RED}; opacity: 1; }
  `;
  document.head.appendChild(css);

  const layer = document.createElement('div');
  layer.className = 'tfx-layer';
  stage.appendChild(layer);

  /* ---------- Título en letras sueltas + medidas (en px del escenario) ---------- */
  function split() {
    const text = span.textContent;
    span.textContent = '';
    const letters = [];
    text.split(/(\s+)/).forEach(part => {
      if (!part) return;
      if (/^\s+$/.test(part)) { span.appendChild(document.createTextNode(part)); return; }
      const w = document.createElement('span'); w.className = 'w';
      for (const ch of part) {
        const l = document.createElement('span'); l.className = 'l'; l.textContent = ch;
        w.appendChild(l); letters.push(l);
      }
      span.appendChild(w);
    });
    return letters;
  }

  function geom(els) {
    const sr = stage.getBoundingClientRect(), s = sr.width / W;
    const R = el => { const r = el.getBoundingClientRect(); return { x: (r.left - sr.left) / s, y: (r.top - sr.top) / s, w: r.width / s, h: r.height / s }; };
    // línea base: un inline-block vacío se apoya justo en ella
    const probe = document.createElement('i');
    probe.style.cssText = 'display:inline-block;width:0;height:0';
    span.appendChild(probe);
    const base = R(probe).y;
    probe.remove();
    const cs = getComputedStyle(span), fs = parseFloat(cs.fontSize);
    const font = `${fs}px ${cs.fontFamily}`;
    const mc = document.createElement('canvas').getContext('2d');
    mc.font = font;
    const capH = mc.measureText('H').actualBoundingBoxAscent;
    const letters = els.map(el => Object.assign(R(el), { el, ch: el.textContent.toUpperCase() }));
    const left = letters[0].x, last = letters[letters.length - 1], right = last.x + last.w;
    return { s, font, fs, base, capH, capTop: base - capH, left, right, cx: (left + right) / 2, letters };
  }

  /* ================= 1 · Pintado con espray ================= */
  function optSpray(g) {
    span.style.visibility = 'hidden';
    const CH = 420, T0 = .3, DUR = 1.9, CYCLE = 9.5, RC = 52;
    const k = clamp(g.s * (window.devicePixelRatio || 1), 1, 2);
    const mk = () => {
      const c = document.createElement('canvas');
      c.width = Math.round(W * k); c.height = Math.round(CH * k);
      const x = c.getContext('2d'); x.setTransform(k, 0, 0, k, 0, 0);
      return [c, x];
    };
    const [out, o] = mk(), [maskC, m] = mk(), [mistC, mi] = mk(), [textC, tx] = mk(), [tmpC, tp] = mk();
    out.className = 'tfx-canvas';
    header.appendChild(out);
    const blit = (ctx, c) => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(c, 0, 0); ctx.restore(); };
    const wipe = ctx => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, out.width, out.height); ctx.restore(); };

    // el título, letra a letra en el mismo sitio que en la página
    tx.font = g.font; tx.fillStyle = RED; tx.textBaseline = 'alphabetic';
    for (const L of g.letters) tx.fillText(L.ch, L.x, g.base);

    const soft = stops => {
      const r = 64, c = document.createElement('canvas'); c.width = c.height = r * 2;
      const x = c.getContext('2d'), gr = x.createRadialGradient(r, r, 0, r, r, r);
      stops.forEach(([p, col]) => gr.addColorStop(p, col));
      x.fillStyle = gr; x.fillRect(0, 0, r * 2, r * 2);
      return c;
    };
    const core = soft([[0, 'rgba(255,255,255,1)'], [.45, 'rgba(255,255,255,.75)'], [1, 'rgba(255,255,255,0)']]);
    const haze = soft([[0, 'rgba(230,38,28,1)'], [1, 'rgba(230,38,28,0)']]);

    const rnd = rng(7);
    const gauss = () => { let u = 0; for (let i = 0; i < 4; i++) u += rnd(); return (u - 2) / .577; };

    // recorrido de la boquilla: zigzag de abajo arriba mientras avanza hacia la derecha
    const xa = g.left - 34, xb = g.right + 34, yt = g.capTop + 26, yb = g.base - 26, STEP = 44;
    const nSeg = Math.ceil((xb - xa) / STEP), pts = [];
    for (let i = 0; i <= nSeg; i++) pts.push([xa + i * STEP + (rnd() - .5) * 10, (i % 2 ? yt : yb) + (rnd() - .5) * 14]);
    const segLen = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
    const total = segLen.reduce((a, b) => a + b, 0);
    function at(u) {
      let d = clamp(u, 0, 1) * total;
      for (let i = 0; i < segLen.length; i++) {
        if (d <= segLen[i] || i === segLen.length - 1) {
          const f = segLen[i] ? clamp(d / segLen[i], 0, 1) : 0;
          return [lerp(pts[i][0], pts[i + 1][0], f), lerp(pts[i][1], pts[i + 1][1], f)];
        }
        d -= segLen[i];
      }
    }

    // cada "toque" del bote: mancha suave + gotitas (rellenan la letra) + niebla (se queda fuera)
    const nDab = Math.round(total / 5), dabs = [];
    for (let j = 0; j <= nDab; j++) {
      const u = j / nDab, [x, y] = at(u), dots = [], specks = [];
      for (let n = 0; n < 26; n++) dots.push([gauss() * 34, gauss() * 34, .8 + rnd() * 1.9, .5 + rnd() * .5]);
      for (let n = 0; n < 11; n++) specks.push([gauss() * 44, gauss() * 50, .5 + rnd() * 1.2, .3 + rnd() * .5]);
      dabs.push({ t: T0 + DUR * u, x, y, dots, specks });
    }
    function stamp(d) {
      m.globalAlpha = .22; m.drawImage(core, d.x - RC, d.y - RC, RC * 2, RC * 2);
      m.fillStyle = '#fff';
      for (const p of d.dots) { m.globalAlpha = p[3]; m.beginPath(); m.arc(d.x + p[0], d.y + p[1], p[2], 0, 6.2832); m.fill(); }
      mi.globalAlpha = .0022; mi.drawImage(haze, d.x - 90, d.y - 90, 180, 180);
      mi.fillStyle = RED;
      for (const p of d.specks) { mi.globalAlpha = p[3]; mi.beginPath(); mi.arc(d.x + p[0], d.y + p[1], p[2], 0, 6.2832); mi.fill(); }
    }

    // goterones: bajan desde el pie de algunas letras cuando ya ha pasado el bote
    const STEM = { R: .22, P: .22, B: .22, L: .2, E: .2, F: .2, H: .2, K: .2, D: .2, N: .2, M: .14, U: .2, T: .5, I: .5, Y: .5, V: .5, A: .16 };
    const dripList = [];
    g.letters.forEach((L, i) => {
      if (i % 3) return;
      const x = L.x + L.w * (STEM[L.ch] || .25);
      dripList.push({
        x, w: 8 + rnd() * 4, len: 38 + rnd() * 58,
        t0: T0 + DUR * (x - xa) / (xb - xa) + .3 + rnd() * .5, dur: 2.3 + rnd() * 1.1
      });
    });
    function drawDrips(t) {
      o.fillStyle = RED;
      for (const d of dripList) {
        const p = clamp((t - d.t0) / d.dur, 0, 1);
        if (p <= 0) continue;
        const len = d.len * (1 - Math.pow(1 - p, 2.6)), top = g.base - 3, bw = d.w * .62, tipY = top + 8 + len;
        o.beginPath();                                  // charquito bajo la letra que se estrecha hacia el hilo
        o.moveTo(d.x - d.w * 1.15, top);
        o.quadraticCurveTo(d.x - bw / 2, top + 2, d.x - bw / 2, top + 13);
        o.lineTo(d.x + bw / 2, top + 13);
        o.quadraticCurveTo(d.x + bw / 2, top + 2, d.x + d.w * 1.15, top);
        o.fill();
        o.fillRect(d.x - bw / 2, top + 12, bw, tipY - top - 12);
        o.beginPath(); o.arc(d.x, tipY, d.w * .56, 0, 6.2832); o.fill();   // gota
      }
    }

    let last = -1, di = 0;
    function reset() { wipe(m); wipe(mi); di = 0; }
    function seek(t) {
      if (t < last) reset();
      while (di < dabs.length && dabs[di].t <= t) stamp(dabs[di++]);
      last = t;
      const full = clamp((t - (T0 + DUR)) / .35, 0, 1);
      wipe(o); blit(o, mistC);
      wipe(tp); tp.globalCompositeOperation = 'source-over'; blit(tp, maskC);
      if (full > 0) { tp.globalAlpha = full; tp.fillStyle = '#fff'; tp.fillRect(0, 0, W, CH); tp.globalAlpha = 1; }
      tp.globalCompositeOperation = 'source-in'; blit(tp, textC);
      blit(o, tmpC);
      drawDrips(t);
      if (t > T0 && t < T0 + DUR) {                      // destello donde está pintando el bote
        const [x, y] = at((t - T0) / DUR), gr = o.createRadialGradient(x, y, 0, x, y, 46);
        gr.addColorStop(0, 'rgba(255,220,204,.7)'); gr.addColorStop(.35, 'rgba(240,70,50,.32)'); gr.addColorStop(1, 'rgba(230,38,28,0)');
        o.fillStyle = gr; o.fillRect(x - 46, y - 46, 92, 92);
      }
      out.style.opacity = t > CYCLE - .5 ? (CYCLE - t) / .5 : 1;   // solo en la demo: se borra y vuelve a empezar
    }
    return { cycle: CYCLE, seek, frame: true };
  }

  /* ================= 2 · Golpe de bombo ================= */
  function optBeat(g) {
    const SLOT = .3, N = 16, CYC = SLOT * N, ms = CYC * 1000;   // 100 pulsos por minuto, ciclo de 8 pulsos
    const rnd = rng(11), anims = [];
    const off = sec => sec / CYC;

    // cada letra es una barra de ecualizador que se estira hacia abajo desde su borde superior
    g.letters.forEach((L, i) => {
      L.el.style.transformOrigin = `50% ${(g.capTop - L.y).toFixed(1)}px`;
      const kf = [];
      for (let k = 0; k < N; k++) {
        const wave = .55 + .45 * (.5 + .5 * Math.sin(i * 1.15 + k * 1.9));
        let a, col = RED;
        if (k === 0) { a = .36; col = '#ffe2d2'; }                       // el golpe fuerte
        else if (k === 8) { a = .28 + rnd() * .06; col = '#ff6a52'; }     // bombo
        else if (k % 4 === 0) a = (.16 + rnd() * .14) * wave + .04;      // caja
        else if (k % 2 === 0) a = (.08 + rnd() * .2) * wave;
        else a = rnd() < .5 ? rnd() * .13 * wave : 0;                    // contratiempos sueltos
        if (a < .012) continue;
        kf.push({ offset: k / N, transform: 'scaleY(1)', color: RED, easing: 'cubic-bezier(.15,.85,.3,1)' });
        kf.push({ offset: (k + .17) / N, transform: `scaleY(${(1 + a).toFixed(3)})`, color: col, easing: 'cubic-bezier(.35,0,.6,1)' });
        kf.push({ offset: (k + .93) / N, transform: 'scaleY(1)', color: RED });
      }
      kf.push({ offset: 1, transform: 'scaleY(1)', color: RED });
      anims.push(L.el.animate(kf, { duration: ms, iterations: Infinity }));
    });

    // el título entero salta en el golpe fuerte (y un poco en el bombo)
    h1.style.transformOrigin = '50% 0';
    anims.push(h1.animate([
      { offset: 0, transform: 'scale(1)', easing: 'cubic-bezier(.1,.9,.2,1)' },
      { offset: off(.05), transform: 'scale(1.16)', easing: 'cubic-bezier(.3,0,.4,1)' },
      { offset: off(.55), transform: 'scale(1)' },
      { offset: off(2.4), transform: 'scale(1)', easing: 'cubic-bezier(.1,.9,.2,1)' },
      { offset: off(2.45), transform: 'scale(1.05)', easing: 'cubic-bezier(.3,0,.4,1)' },
      { offset: off(2.75), transform: 'scale(1)' },
      { offset: 1, transform: 'scale(1)' }
    ], { duration: ms, iterations: Infinity }));

    // sacudida de todo el cartel
    const shake = [[0, 0, 0], [.03, -9, 5], [.07, 8, -4], [.11, -6, -3], [.16, 5, 3], [.21, -3, 2], [.27, 2, -1], [.34, 0, 0]];
    anims.push(poster.animate(
      shake.map(([t, x, y]) => ({ offset: off(t), transform: `translate(${x}px, ${y}px)` })).concat({ offset: 1, transform: 'translate(0, 0)' }),
      { duration: ms, iterations: Infinity }));

    // resplandor rojo detrás del título, al ritmo
    const glow = document.createElement('div');
    glow.className = 'tfx-glow';
    const gw = (g.right - g.left) + 420;
    Object.assign(glow.style, { left: g.cx - gw / 2 + 'px', top: g.capTop - 110 + 'px', width: gw + 'px', height: g.capH + 220 + 'px' });
    header.insertBefore(glow, h1);
    const gk = [];
    for (let k = 0; k < N; k += 4) {
      const peak = k === 0 ? 1 : k === 8 ? .7 : .35;
      gk.push({ offset: k / N, opacity: 0, easing: 'cubic-bezier(.15,.85,.3,1)' },
        { offset: (k + .2) / N, opacity: peak, easing: 'cubic-bezier(.3,0,.6,1)' },
        { offset: (k + 2.6) / N, opacity: 0 });
    }
    gk.push({ offset: 1, opacity: 0 });
    anims.push(glow.animate(gk, { duration: ms, iterations: Infinity }));

    // fogonazo y onda expansiva del golpe fuerte
    const flash = document.createElement('div'); flash.className = 'tfx-flash'; layer.appendChild(flash);
    anims.push(flash.animate([
      { offset: 0, opacity: 0 }, { offset: off(.035), opacity: 1, easing: 'cubic-bezier(.2,.6,.4,1)' },
      { offset: off(.5), opacity: 0 }, { offset: 1, opacity: 0 }
    ], { duration: ms, iterations: Infinity }));
    const ring = document.createElement('div'); ring.className = 'tfx-ring';
    Object.assign(ring.style, { left: g.cx + 'px', top: g.capTop + g.capH / 2 + 'px' });
    layer.appendChild(ring);
    anims.push(ring.animate([
      { offset: 0, opacity: 0, transform: 'scale(.07)' },
      { offset: off(.02), opacity: .95, transform: 'scale(.09)', easing: 'cubic-bezier(.15,.7,.3,1)' },
      { offset: off(.8), opacity: 0, transform: 'scale(1)' },
      { offset: 1, opacity: 0, transform: 'scale(1)' }
    ], { duration: ms, iterations: Infinity }));

    return { cycle: CYC, seek: t => anims.forEach(a => { a.pause(); a.currentTime = t * 1000; }) };
  }

  /* ================= 3 · Sellazo de imprenta ================= */
  function optStamp(g) {
    const CYCLE = 7.5, T0 = .3, GAP = .11, WORD = .13, LEN = .46, HIT = .32;   // HIT: fracción en la que la letra toca
    const rnd = rng(23), anims = [], impacts = [];
    const add = (el, kf, opt) => anims.push(el.animate(kf, Object.assign({ fill: 'both' }, opt)));
    const ghost = (x, y, a) => `${x}px ${y}px 0 rgba(236,228,212,${a})`;

    let t = T0, prevWord = null;
    g.letters.forEach((L, i) => {
      const word = L.el.parentNode;
      if (prevWord && word !== prevWord) t += WORD;
      prevWord = word;
      const lastOne = i === g.letters.length - 1;
      const rot = (rnd() - .5) * 16, dx = (rnd() - .5) * 46;
      L.el.style.transformOrigin = `50% ${(g.capTop + g.capH / 2 - L.y).toFixed(1)}px`;
      add(L.el, [
        { offset: 0, opacity: 0, transform: `translate(${dx.toFixed(1)}px, -46px) scale(3.1) rotate(${rot.toFixed(1)}deg)`, textShadow: ghost(0, 0, 0), easing: 'cubic-bezier(.6,0,.9,.35)' },
        { offset: .1, opacity: 1 },
        { offset: HIT - .01, textShadow: ghost(0, 0, 0) },
        // al tocar, la tinta crema sale muy desplazada y se va asentando: registro de imprenta que encaja
        { offset: HIT, transform: 'translate(0, 0) scale(.9) rotate(0deg)', textShadow: ghost(19, 15, .95), easing: 'cubic-bezier(.2,.8,.3,1)' },
        { offset: .58, transform: 'translate(0, 0) scale(1.06) rotate(0deg)' },
        { offset: 1, opacity: 1, transform: 'translate(0, 0) scale(1) rotate(0deg)', textShadow: ghost(5, 5, .95) }
      ], { duration: LEN * 1000, delay: t * 1000 });

      const hit = t + LEN * HIT, cx = L.x + L.w / 2, cy = g.capTop + g.capH / 2;
      impacts.push({ t: hit, power: lastOne ? 9 : 3.5 });

      // aro de polvo alrededor de la letra
      const puff = document.createElement('div'); puff.className = 'tfx-puff';
      const pw = L.w * 1.15, ph = g.capH * 1.05;
      Object.assign(puff.style, { left: cx - pw / 2 + 'px', top: cy - ph / 2 + 'px', width: pw + 'px', height: ph + 'px' });
      layer.appendChild(puff);
      add(puff, [
        { opacity: 0, transform: 'scale(.75)' },
        { offset: .15, opacity: .8 },
        { opacity: 0, transform: `scale(${lastOne ? 2.1 : 1.6})` }
      ], { duration: lastOne ? 420 : 300, delay: hit * 1000, easing: 'cubic-bezier(.2,.7,.3,1)' });

      // motas que saltan desde el pie de la letra
      for (let n = 0; n < (lastOne ? 12 : 6); n++) {
        const d = document.createElement('div'); d.className = 'tfx-dust';
        const sz = 3 + rnd() * 5, ang = Math.PI * (.05 + rnd() * .9), dist = 40 + rnd() * (lastOne ? 120 : 70);
        const sx = cx + (rnd() - .5) * L.w * .8, sy = g.base - 6 - rnd() * g.capH * .5;
        Object.assign(d.style, { left: sx - sz / 2 + 'px', top: sy - sz / 2 + 'px', width: sz + 'px', height: sz + 'px' });
        layer.appendChild(d);
        add(d, [
          { opacity: 0, transform: 'translate(0, 0)' },
          { offset: .1, opacity: .9 },
          { opacity: 0, transform: `translate(${(Math.cos(ang) * dist * (rnd() < .5 ? -1 : 1)).toFixed(1)}px, ${(Math.sin(ang) * dist * .7).toFixed(1)}px)` }
        ], { duration: 340 + rnd() * 160, delay: hit * 1000, easing: 'cubic-bezier(.15,.7,.3,1)' });
      }
      t += GAP;
    });

    // temblor del cartel en cada golpe (más fuerte en la última letra)
    const end = impacts[impacts.length - 1].t + .2, sk = [{ offset: 0, transform: 'translate(0, 0)' }];
    impacts.forEach(im => {
      const x = (rnd() < .5 ? -1 : 1) * im.power, y = im.power * .8;
      sk.push({ offset: im.t / end, transform: 'translate(0, 0)' },
        { offset: (im.t + .02) / end, transform: `translate(${x}px, ${y}px)` },
        { offset: (im.t + .06) / end, transform: `translate(${-x * .5}px, ${-y * .4}px)` },
        { offset: (im.t + .1) / end, transform: 'translate(0, 0)' });
    });
    sk.push({ offset: 1, transform: 'translate(0, 0)' });
    add(poster, sk, { duration: end * 1000 });

    // brillo que recorre las letras: copia del título en crema, visible solo a través de una franja inclinada
    const shine = h1.cloneNode(true);
    shine.removeAttribute('id'); shine.classList.add('tfx-shine'); shine.setAttribute('aria-hidden', 'true');
    header.appendChild(shine);
    add(shine, [
      { maskPosition: '100% 0', webkitMaskPosition: '100% 0' },
      { maskPosition: '0% 0', webkitMaskPosition: '0% 0' }
    ], { duration: 1500, delay: (end + .55) * 1000, easing: 'linear' });

    return {
      cycle: CYCLE,
      seek: t => anims.forEach(a => { a.pause(); a.currentTime = t * 1000; }),
      replay: () => anims.forEach(a => { a.currentTime = 0; a.play(); })
    };
  }

  /* ---------- Arranque ---------- */
  function caption() {
    const cap = document.createElement('div');
    cap.className = 'tfx-cap';
    cap.innerHTML = 'Demo del título' + [1, 2, 3].map(n =>
      `<a href="?op=${n}"${n === OP ? ' class="on"' : ''}>${n} · ${NAMES[n]}</a>`).join('');
    document.body.appendChild(cap);
    addEventListener('keydown', e => { if (['1', '2', '3'].includes(e.key) && +e.key !== OP) location.search = '?op=' + e.key; });
  }

  function start() {
    const g = geom(split());
    const fx = OP === 1 ? optSpray(g) : OP === 2 ? optBeat(g) : optStamp(g);
    let frozen = false;
    const t0 = performance.now();
    if (fx.frame) {
      (function loop() {
        if (frozen) return;
        fx.seek(((performance.now() - t0) / 1000) % fx.cycle);
        requestAnimationFrame(loop);
      })();
    } else if (fx.replay) {
      setInterval(() => { if (!frozen) fx.replay(); }, fx.cycle * 1000);
    }
    const seek = t => { frozen = true; fx.seek(t); };
    window.__tfx = { seek, cycle: fx.cycle, geom: g, isReady: true };
    if (FREEZE != null) seek(FREEZE); else caption();
  }

  // espera a que la pantalla haya escrito el título (y a sus tipografías)
  (function wait() {
    if (span.textContent.trim()) document.fonts.ready.then(() => requestAnimationFrame(start));
    else setTimeout(wait, 50);
  })();
})();
