/* Título pintado con espray.
   El título de verdad (<h1 id="title"><span>) sigue en la página, invisible, para medirlo; lo que
   se ve es un lienzo encima donde un "bote" lo va pintando en zigzag, deja niebla de pintura
   alrededor y al final caen goterones del pie de algunas letras.

   Uso (desde pantalla.js):
     TitleSpray.sync()   tras escribir o encajar el título: lo mide y prepara el lienzo
     TitleSpray.play()   lo pinta desde cero ({ instant: true } = ya pintado, sin animación)

   Si el título no se puede pintar (vacío, o el equipo no tiene la tipografía Impact), no hace
   nada y se queda el título normal de la página. */
const TitleSpray = (function () {
  'use strict';
  const W = 1920, CH = 420;                // el lienzo cubre la franja de arriba del escenario
  const RED = '#e6261c';
  const T0 = .3, DUR = 2.3, FADE = .25;    // espera inicial, lo que tarda en pintar y fundido al repintar
  // El chorro: un disco que deja la pintura MACIZA al instante (SOLID) con un borde corto que se
  // deshace en gotitas (hasta RC). La mano avanza hacia la derecha con un vaivén suave (SWAY)
  // y cada media oscilación recorre STEP px. El disco es más alto que las letras incluso con el
  // vaivén, así que por donde pasa la boquilla la letra queda pintada entera, sin huecos.
  const SOLID = 80, RC = 87, SWAY = 12, STEP = 70;
  const PUFF = .26;                        // lo que dura en el aire la nube que suelta el bote

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  // Azar con semilla: el título se pinta igual cada vez
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  let stage, header, h1, span, out, o, mc;
  let quick = null;     // texto + letra con los que se midió por última vez
  let geo = null;       // medidas del título (null = no se pinta: se ve el título normal)
  let scene = null;     // lienzos y trazos de la pintura en curso; se sueltan al acabar
  let painted = false;  // ya se ha pintado alguna vez
  let t0 = 0, raf = 0, timer = 0;

  function init() {
    if (out) return true;
    stage = document.getElementById('stage');
    h1 = document.getElementById('title');
    span = h1 && h1.querySelector('span');
    header = h1 && h1.parentNode;
    if (!stage || !span) return false;
    out = document.createElement('canvas');
    out.className = 'title-spray';
    out.setAttribute('aria-hidden', 'true');
    header.appendChild(out);
    o = out.getContext('2d');
    mc = document.createElement('canvas').getContext('2d');
    addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(onResize, 180); });
    return true;
  }

  // resolución del lienzo: la de la pantalla, para que las letras salgan nítidas también en 4K
  function wantK() {
    const s = stage.getBoundingClientRect().width / W;
    return clamp(s * (window.devicePixelRatio || 1), 1, 2);
  }

  /* ---------- Medidas del título, en px del escenario ---------- */
  function measure() {
    const text = span.textContent.trim().replace(/\s+/g, ' ');
    const sr = stage.getBoundingClientRect(), s = sr.width / W;
    if (!text || !(s > 0)) return null;
    const cs = getComputedStyle(span), fs = parseFloat(cs.fontSize);
    const font = `${cs.fontStyle} ${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
    const spacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
    const setFont = ctx => { ctx.font = font; if ('letterSpacing' in ctx) ctx.letterSpacing = spacing; };
    const up = cs.textTransform === 'uppercase' ? text.toUpperCase() : text;
    setFont(mc);
    // Sin Impact el título cae en Archivo estrechada con ejes variables, que un lienzo no sabe
    // aplicar: saldría otra letra. En ese caso se deja el título normal.
    const mine = mc.measureText(up).width;
    mc.font = `400 ${fs}px Archivo`;
    if (Math.abs(mc.measureText(up).width - mine) < 1) return null;
    setFont(mc);

    // línea base: un inline-block vacío se apoya justo en ella
    const probe = document.createElement('i');
    probe.style.cssText = 'display:inline-block;width:0;height:0';
    span.appendChild(probe);
    const base = (probe.getBoundingClientRect().top - sr.top) / s;
    probe.remove();

    const capH = mc.measureText('H').actualBoundingBoxAscent;
    const gap = mc.measureText(' ').width + (parseFloat(cs.wordSpacing) || 0);
    let x = (span.getBoundingClientRect().left - sr.left) / s;
    const left = x, words = [], letters = [];
    up.split(' ').forEach((word, n) => {
      if (n) x += gap;
      words.push({ text: word, x });
      let prev = 0;
      for (let i = 1; i <= word.length; i++) {
        const w = mc.measureText(word.slice(0, i)).width;
        letters.push({ ch: word[i - 1], x: x + prev, w: w - prev });
        prev = w;
      }
      x += prev;
    });
    return { setFont, base, capH, capTop: base - capH, left, right: x, words, letters };
  }

  /* ---------- Una pintura: todo lo necesario para dibujar cualquier instante ---------- */
  function makeScene(g, k) {
    const size = c => { c.width = Math.round(W * k); c.height = Math.round(CH * k); };
    const mk = () => {
      const c = document.createElement('canvas'); size(c);
      const x = c.getContext('2d'); x.setTransform(k, 0, 0, k, 0, 0);
      return [c, x];
    };
    size(out); o.setTransform(k, 0, 0, k, 0, 0);
    const [maskC, m] = mk(), [mistC, mi] = mk(), [textC, tx] = mk(), [tmpC, tp] = mk();
    const blit = (ctx, c) => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(c, 0, 0); ctx.restore(); };
    const wipe = ctx => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, out.width, out.height); ctx.restore(); };

    // el título entero, en el mismo sitio que en la página
    g.setFont(tx); tx.fillStyle = RED; tx.textBaseline = 'alphabetic';
    for (const w of g.words) tx.fillText(w.text, w.x, g.base);

    const soft = stops => {
      const r = 64, c = document.createElement('canvas'); c.width = c.height = r * 2;
      const x = c.getContext('2d'), gr = x.createRadialGradient(r, r, 0, r, r, r);
      stops.forEach(([p, col]) => gr.addColorStop(p, col));
      x.fillStyle = gr; x.fillRect(0, 0, r * 2, r * 2);
      return c;
    };
    // el disco del chorro: opaco del todo hasta SOLID y luego se apaga en pocos px
    const core = soft([[0, 'rgba(255,255,255,1)'], [SOLID / RC, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);
    const haze = soft([[0, 'rgba(230,38,28,1)'], [1, 'rgba(230,38,28,0)']]);

    const rnd = rng(7);
    const gauss = () => { let u = 0; for (let i = 0; i < 4; i++) u += rnd(); return (u - 2) / .577; };

    // recorrido de la boquilla: avanza hacia la derecha por el centro de las letras con el vaivén
    // de la mano (más lento en los extremos de cada vaivén, como al pintar de verdad)
    const xa = g.left - 40, xb = g.right + 40, mid = (g.capTop + g.base) / 2;
    const waves = Math.max(2, Math.round((xb - xa) / STEP));
    const ph1 = rnd() * 6.2832, ph2 = rnd() * 6.2832;
    const at = u => [
      lerp(xa, xb, u) + 5 * Math.sin(u * 13 + ph1),
      mid + (SWAY + 4 * Math.sin(u * 21 + ph2)) * Math.cos(Math.PI * waves * u)
    ];
    let total = 0;
    for (let i = 1, a = at(0); i <= 400; i++) { const b = at(i / 400); total += Math.hypot(b[0] - a[0], b[1] - a[1]); a = b; }

    // cada "toque" del bote: el disco macizo, gotitas en su borde, niebla que se queda en la pared
    // y una nube de partículas que flota un momento alrededor de la boquilla
    const nDab = Math.max(1, Math.ceil(total / 3.5)), dabs = [];
    for (let j = 0; j <= nDab; j++) {
      const u = j / nDab, [x, y] = at(u), dots = [], specks = [], puff = [];
      // gotitas por delante del disco (hacia donde avanza): muchas pegadas al borde y cada vez
      // menos al alejarse, así el frente de pintura es granulado y no un arco limpio
      for (let n = 0; n < 60; n++) {
        const a = clamp(gauss() * .8, -1.5, 1.5), r = SOLID - 4 + Math.abs(gauss()) * 26;
        dots.push([Math.cos(a) * r, Math.sin(a) * r, .9 + rnd() * 1.7, .7 + rnd() * .3]);
      }
      for (let n = 0; n < 13; n++) specks.push([gauss() * 46, gauss() * 60, .5 + rnd() * 1.2, .3 + rnd() * .5]);
      for (let n = 0; n < 8; n++) puff.push([gauss() * 38, gauss() * 38, .5 + rnd() * 1.1, .3 + rnd() * .45]);
      dabs.push({ t: T0 + DUR * u, x, y, dots, specks, puff });
    }
    function stamp(d) {
      m.globalAlpha = 1; m.drawImage(core, d.x - RC, d.y - RC, RC * 2, RC * 2);
      m.fillStyle = '#fff';
      for (const p of d.dots) { m.globalAlpha = p[3]; m.beginPath(); m.arc(d.x + p[0], d.y + p[1], p[2], 0, 6.2832); m.fill(); }
      mi.globalAlpha = .0026; mi.drawImage(haze, d.x - 90, d.y - 90, 180, 180);
      mi.fillStyle = RED;
      for (const p of d.specks) { mi.globalAlpha = p[3]; mi.beginPath(); mi.arc(d.x + p[0], d.y + p[1], p[2], 0, 6.2832); mi.fill(); }
    }

    // goterones: bajan desde el pie de una de cada tres letras cuando ya ha pasado el bote
    // Los pies de cada letra: los tramos con tinta justo sobre la línea base, leídos del propio
    // dibujo del título. De ahí cuelga la pintura, y así nunca se sale del ancho real del pie.
    const feetRow = tx.getImageData(0, Math.round((g.base - 2) * k), textC.width, 1).data;
    function feet(L) {
      const runs = [], i0 = Math.max(0, Math.round(L.x * k)), i1 = Math.min(textC.width - 1, Math.round((L.x + L.w) * k));
      for (let i = i0, a = -1; i <= i1 + 1; i++) {
        const ink = i <= i1 && feetRow[i * 4 + 3] > 128;
        if (ink && a < 0) a = i;
        if (!ink && a >= 0) { if ((i - a) / k >= 10) runs.push({ a: a / k, b: i / k }); a = -1; }
      }
      return runs;
    }

    // Goterones largos en una de cada tres letras y, en algunas de las demás, una gotita corta
    // que se queda colgando. Empiezan cuando ya ha pasado el bote por esa letra.
    const rd = rng(19), rs = rng(41), drips = [];
    g.letters.forEach((L, i) => {
      const runs = feet(L), long = i % 3 === 0;
      if (!runs.length || (!long && rs() > .55)) return;
      const run = long ? runs[0] : runs[Math.floor(rs() * runs.length)], rw = run.b - run.a;
      const w = long ? 8 + rd() * 4 : 4.5 + rs() * 2.5;
      // dónde cuelga: en un pie estrecho, del centro; en uno ancho, hacia donde está el palo de la letra
      const x = rw <= 46 ? (run.a + run.b) / 2 + (rs() - .5) * rw * .2
        : long ? run.a + 15 + rs() * 8 : run.a + 12 + rs() * (rw - 24);
      const len = long ? 38 + rd() * 58 : 0, sag = w * (long ? 2.6 : 2.2);
      drips.push({
        x, long,
        t0: T0 + DUR * clamp((x - xa) / (xb - xa), 0, 1) + (long ? .3 + rd() * .5 : .5 + rs() * 1.4),
        dur: long ? 2.3 + rd() * 1.1 : 1.3 + rs() * 1.2,
        L: long ? 8 + len + w * .56 : 6 + rs() * 12,                          // largo final, de la letra a la punta
        rb: w * .6,                                                            // radio de la gota
        ht: w * .42, hn: w * .19,                                              // medio ancho del hilo: arriba y junto a la gota
        // cuánto se abre a cada lado al nacer (distinto a izquierda y derecha), sin pasarse del pie
        wl: Math.max(0, Math.min(sag * (.8 + rs() * .4), x - run.a - 1.5)),
        wr: Math.max(0, Math.min(sag * (.8 + rs() * .4), run.b - x - 1.5)),
        fl: long ? 30 + rs() * 10 : 12 + rs() * 5,                             // hasta dónde baja ese embudo
        amp: .5 + rs() * .8, lam: 24 + rs() * 20, ph: rs() * 6.2832,           // no baja del todo recto
        bead: long && rs() < .6 ? .9 + rs() * .8 : 0, beadAt: 30 + rs() * 20   // bultito de pintura que se queda en el hilo
      });
    });
    // Cada goterón es una sola forma con la letra: la pintura del pie se descuelga en un embudo
    // que sale TANGENTE al borde inferior de la letra (sin esquina), se afina en un hilo y se abre
    // poco a poco en una lágrima. Se dibuja por su ancho a cada altura (s = distancia a la letra).
    function drawDrips(t) {
      for (const d of drips) {
        const p = clamp((t - d.t0) / d.dur, 0, 1);
        if (p <= 0) continue;
        const L = d.L * (1 - Math.pow(1 - p, 2.6));
        if (L < 1) continue;
        const top = g.base - .5;                                    // medio px dentro de la letra: sin costura
        const rb = Math.min(d.rb, L * .55 + 1), rv = rb * 1.22;   // la gota va engordando al asomar
        const sc = L - rv;                                          // centro de la gota
        const neck = Math.min(rb * 3.8, Math.max(0, sc));           // tramo en que el hilo se abre hacia la gota
        const trail = s => d.hn + (d.ht - d.hn) * Math.pow(1 - s / L, 1.5);
        const left = clamp((sc - neck - d.beadAt) / 12, 0, 1);      // el bultito aparece cuando la gota ya lo ha dejado atrás
        const half = s => {                                         // medio ancho del hilo y la gota
          if (s >= sc) return rb * Math.sqrt(Math.max(0, 1 - Math.pow((s - sc) / rv, 2)));
          let h = trail(s);
          if (s > sc - neck) {
            const u = clamp((s - (sc - neck)) / neck, 0, 1);
            h += (rb - trail(sc)) * Math.pow(u * u * (3 - 2 * u), 1.5);
          }
          if (d.bead && left) h += d.bead * left * Math.exp(-Math.pow((s - d.beadAt) / 5, 2));
          return h;
        };
        // el embudo: ancho arriba y se cierra enseguida; la raíz cuadrada hace que arranque
        // tangente a la letra. Se va formando según cuelga más pintura.
        const fl = Math.min(d.fl, L * .85), grow = Math.pow(clamp(L / 26, 0, 1), .7);
        const sag = s => s < fl ? Math.pow(1 - Math.sqrt(s / fl), 2) * grow : 0;
        const cx = s => d.x + d.amp * Math.sin(s / d.lam + d.ph) * clamp(s / 22, 0, 1);
        // alturas del contorno: muy juntas en el arranque, cada ~1 px en el hilo y el casquete de la gota por ángulo
        const ss = [0, .1, .25, .5, .9, 1.4, 2];
        for (let s = 2.8; s < sc; s += 1.2) ss.push(s);
        for (let i = 0; i <= 12; i++) { const s = sc + rv * Math.sin(Math.PI / 2 * i / 12); if (s > 0) ss.push(s); }
        const pts = ss.filter(s => s <= L).sort((a, b) => a - b).map(s => { const h = half(s), f = sag(s); return [s, h + d.wl * f, h + d.wr * f]; });
        o.fillStyle = RED;
        o.beginPath();
        pts.forEach(([s, l], i) => { const x = cx(s) - l, y = top + s; if (i) o.lineTo(x, y); else o.moveTo(x, y); });
        for (let i = pts.length - 1; i >= 0; i--) o.lineTo(cx(pts[i][0]) + pts[i][2], top + pts[i][0]);
        o.closePath();
        o.fill();
        if (d.long && rb > 3.2 && sc > 0) {                         // brillo de pintura fresca en la gota
          o.fillStyle = 'rgba(255, 190, 172, .5)';
          o.beginPath();
          o.ellipse(cx(sc) - rb * .36, top + sc - rb * .12, rb * .15, rb * .32, .3, 0, 6.2832);
          o.fill();
        }
      }
    }

    let last = -1, di = 0;
    function seek(t) {
      if (t < last) { wipe(m); wipe(mi); di = 0; }
      while (di < dabs.length && dabs[di].t <= t) stamp(dabs[di++]);
      last = t;
      const full = clamp((t - (T0 + DUR)) / .35, 0, 1);   // red de seguridad: al acabar, todo macizo
      const nozzle = t > T0 && t < T0 + DUR ? at((t - T0) / DUR) : null;
      wipe(o); blit(o, mistC);
      if (nozzle) {                                       // vaho de pintura en el aire, por detrás de las letras
        const [x, y] = nozzle, gr = o.createRadialGradient(x, y, 0, x, y, 100);
        gr.addColorStop(0, 'rgba(230,38,28,.2)'); gr.addColorStop(1, 'rgba(230,38,28,0)');
        o.fillStyle = gr; o.fillRect(x - 100, y - 100, 200, 200);
      }
      wipe(tp); tp.globalCompositeOperation = 'source-over'; blit(tp, maskC);
      if (full > 0) { tp.globalAlpha = full; tp.fillStyle = '#fff'; tp.fillRect(0, 0, W, CH); tp.globalAlpha = 1; }
      tp.globalCompositeOperation = 'source-in'; blit(tp, textC);
      if (nozzle) {                                       // la pintura recién echada brilla, todavía mojada
        const [x, y] = nozzle, gr = tp.createRadialGradient(x, y, 0, x, y, 58);
        gr.addColorStop(0, 'rgba(255,118,96,.38)'); gr.addColorStop(1, 'rgba(255,118,96,0)');
        tp.globalCompositeOperation = 'source-atop';      // solo tiñe lo que ya está pintado
        tp.fillStyle = gr; tp.fillRect(x - 58, y - 58, 116, 116);
      }
      tp.globalCompositeOperation = 'source-over';
      blit(o, tmpC);
      drawDrips(t);
      // la nube alrededor de la boquilla: partículas que se abren y se apagan en un instante
      o.fillStyle = RED;
      for (let i = di - 1; i >= 0; i--) {
        const d = dabs[i], age = t - d.t;
        if (age >= PUFF) break;
        const f = 1 - age / PUFF, spread = 1 + age * 2.2;
        for (const p of d.puff) { o.globalAlpha = p[3] * f; o.beginPath(); o.arc(d.x + p[0] * spread, d.y + p[1] * spread, p[2], 0, 6.2832); o.fill(); }
      }
      o.globalAlpha = 1;
    }
    const end = drips.reduce((e, d) => Math.max(e, d.t0 + d.dur), T0 + DUR + .35);
    const free = () => [maskC, mistC, textC, tmpC].forEach(c => { c.width = c.height = 0; });
    return { seek, end, free };
  }

  /* ---------- Reproducción ---------- */
  function stop() {
    cancelAnimationFrame(raf); raf = 0;
    if (scene) { scene.free(); scene = null; }
  }
  function frame(now) {
    raf = 0;
    const t = (now - t0) / 1000;
    if (t < 0) {                                    // se va lo que había antes de repintar
      out.style.opacity = clamp(-t / FADE, 0, 1);
      raf = requestAnimationFrame(frame);
      return;
    }
    if (!scene) scene = makeScene(geo, wantK());
    out.style.opacity = 1;
    scene.seek(Math.min(t, scene.end));
    if (t < scene.end) raf = requestAnimationFrame(frame);
    else { scene.free(); scene = null; }
  }
  // deja el título ya pintado, sin animación
  function finish() {
    stop();
    const sc = makeScene(geo, wantK());
    out.style.opacity = 1;
    sc.seek(sc.end);
    sc.free();
    painted = true;
  }
  function clear() { out.width = out.width; }

  function play(opts = {}) {
    if (!init() || !geo) return;
    if (opts.instant) { finish(); return; }
    stop();
    t0 = performance.now() + (painted ? FADE * 1000 : 0);
    painted = true;
    raf = requestAnimationFrame(frame);
  }

  // Para pruebas y capturas: congela la pintura en el segundo t
  function seek(t) {
    if (!init() || !geo) return;
    cancelAnimationFrame(raf); raf = 0;
    if (!scene) scene = makeScene(geo, wantK());
    out.style.opacity = 1;
    scene.seek(clamp(t, 0, scene.end));
    painted = true;
  }

  function sync() {
    if (!init()) return;
    const cs = getComputedStyle(span);
    const q = span.textContent + '|' + cs.fontSize + '|' + cs.fontFamily;
    if (q === quick) return;
    quick = q;
    stop();
    try { geo = measure(); } catch (e) { console.error(e); geo = null; }
    h1.classList.toggle('sprayed', !!geo);
    if (geo && painted) finish(); else clear();     // si ya estaba pintado, el texto nuevo sale terminado
  }

  // Al cambiar de tamaño la ventana (pantalla completa), se rehace el lienzo a la resolución nueva
  function onResize() {
    if (!geo || !painted) return;
    if (Math.abs(wantK() * W - out.width) < 60) return;
    if (scene) { scene.free(); scene = null; }      // en plena pintura: sigue por donde iba, ya a la resolución nueva
    else if (!raf) finish();
  }

  return { sync, play, seek };
})();
