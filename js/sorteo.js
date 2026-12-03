/* Sorteo en pantalla: la caja de cartón (en 3D) y los papelitos con los nombres escritos a boli.

   Aquí solo está la caja y cómo se mueve: aparecer, llenarse de papeles, cerrarse, agitarse, abrirse,
   sacar un papel y llevarlo a un sitio del escenario, e irse. Cuándo pasa cada cosa (y cómo se forma
   el cuadro con los cromos) lo decide js/pantalla.js.

   Cómo está hecha: es una caja de verdad en CSS 3D. Las caras, las cuatro solapas y los papeles van
   dentro de .caja y comparten el mismo espacio 3D, así que el navegador tapa solo con la pared de
   delante a los papeles que caen dentro. Las medidas van en px del escenario (1920×1080) con la caja a
   escala 1. Las cuentas de posición usan DOMMatrix: lo que se ve en pantalla en (x, y) del escenario
   está en el plano z = 0 del "mundo"; toLocal() lo pasa a coordenadas de la caja. */
const Caja = (() => {
  // ---- Medidas y punto de vista ----
  const BW = 520, BD = 380, BH = 270;   // ancho, fondo y alto de la caja
  const FL = BD / 2;                    // largo de las solapas (las de delante y detrás se tocan en el centro al cerrar)
  const RX = -26, RY = -30;             // la caja se ve un poco desde arriba y girada (se ve el frente y el lado derecho)
  const TILT = `rotateX(${RX}deg) rotateY(${RY}deg)`;
  const FACE = [-RY, -RX];              // giro (Y, X) que pone un papel de dentro de la caja de cara al público
  const PERSP = 1700, PO = [960, 470];  // perspectiva de #sorteo y desde dónde se mira (px del escenario)
  const PW = 300, PH = 112;             // papelito
  const PS = .62;                       // escala de los papeles dentro de la caja
  const BED = 100;                      // a qué profundidad, bajo el borde, está la cama de papel arrugado
  // Cuánto se abren las solapas hacia fuera (grados). OJO: ninguna puede quedarse DE CANTO (con su plano
  // pasando por el ojo) en reposo, ni con el vaivén (±5°) ni en los sitios a los que va la caja: Chrome
  // con la tarjeta gráfica pinta entonces la solapa estirada como un bloque marrón hasta el borde de la
  // pantalla. De canto quedan más o menos a: izquierda -41/-57, derecha -25/-40, fondo -57/-65 y
  // delante -52/-58 (al cerrarse/abrirse pasan por ahí un instante, eso no se puede evitar).
  const OPEN = 38;                      // izquierda y fondo: se ve su cara de dentro
  const RIGHT = -12;                    // derecha: casi de pie (nunca cruza la zona de canto, tampoco al abrir/cerrar)
  const FRONT = -66;                    // delante: pasada del canto, en una tira fina que no tapa la boca ni el rótulo

  const wait = ms => new Promise(r => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  const snd = name => { try { if (typeof Sound !== 'undefined' && Sound[name]) Sound[name](); } catch (e) { /* sin sonido */ } };

  // la letra de boli tiene que estar cargada antes de medir los nombres
  const ready = (document.fonts ? document.fonts.load("60px 'Boli'").catch(() => {}) : Promise.resolve()).then(() => {});

  let root = null, el = {};
  let place = { x: 960, y: 600, s: 1 };   // dónde está la caja (centro, en px del escenario) y su escala
  const papers = new Map();               // id del participante → { el, st } (st = posición dentro de la caja)
  const flapAngle = {};

  /* ---------- Montaje ---------- */
  // Solapas: bisagra en el borde de arriba de cada pared. Ángulo 0 = de pie (siguiendo la pared);
  // `open` = abiertas hacia fuera; `shut` = cerradas (las de delante y detrás quedan encima de las otras)
  const FLAPS = {
    izq:    { w: BD, at: [-BW / 2, -BH / 2, 0], ry: 90, open: OPEN,  shut: -90, ext: 'b' },
    dcha:   { w: BD, at: [BW / 2, -BH / 2, 0],  ry: 90, open: RIGHT, shut: 90,  ext: 'a' },
    fondo:  { w: BW, at: [0, -BH / 2, -BD / 2], ry: 0,  open: OPEN,  shut: -87, ext: 'b' },
    frente: { w: BW, at: [0, -BH / 2, BD / 2],  ry: 0,  open: FRONT, shut: 87,  ext: 'a' }
  };
  const flapTf = (k, a) => {
    const f = FLAPS[k];
    return `translate3d(${f.at[0]}px, ${f.at[1]}px, ${f.at[2]}px) rotateY(${f.ry}deg) rotateX(${a}deg)`;
  };
  const posTf = p => `translate3d(${p.x}px, ${p.y}px, 0px) scale3d(${p.s}, ${p.s}, ${p.s})`;

  // una cara de la caja, centrada en el centro de la caja y colocada con `tf`
  const face = (cls, w, h, tf, inner = '') =>
    `<div class="cara ${cls}" style="left:${-w / 2}px;top:${-h / 2}px;width:${w}px;height:${h}px;transform:${tf}">${inner}</div>`;

  const ICONOS = {
    arriba: '<svg viewBox="0 0 48 48"><path d="M15 40V9M8 16l7-7 7 7M33 40V9M26 16l7-7 7 7M6 45h36"/></svg>',
    fragil: '<svg viewBox="0 0 48 48"><path d="M14 5h20l-2 15a8 8 0 0 1-16 0zM24 28v12M16 43h16M23 7l-3 6 4 3-2 4"/></svg>',
    seco: '<svg viewBox="0 0 48 48"><path d="M5 25a19 19 0 0 1 38 0zM24 25v13a4 4 0 0 1-8 0"/><path d="M12 6l-2 4M38 6l-2 4M25 2l-1 4"/></svg>'
  };

  function mount(host) {
    root = host;
    root.style.perspective = PERSP + 'px';
    root.style.perspectiveOrigin = `${PO[0]}px ${PO[1]}px`;
    const front = `<div class="cinta"></div><div class="rotulo">SORTEO</div><div class="rotulo-sub">no tocar · rap battle</div>`;
    const side = `<div class="marcas">${ICONOS.arriba}${ICONOS.fragil}${ICONOS.seco}</div>
      <div class="etiqueta">Papeletas: <span class="n">0</span><br><span class="d"></span><i></i></div><div class="estarcido"></div>`;
    const flaps = Object.keys(FLAPS).map(k => {
      const f = FLAPS[k];
      const a = f.ext === 'a' ? 'kraft' : 'kraft-in', b = f.ext === 'a' ? 'kraft-in' : 'kraft';
      return `<div class="solapa s-${k}" style="left:${-f.w / 2}px;top:${-FL}px;width:${f.w}px;height:${FL}px;transform-origin:50% 100%">
        <div class="cara ${a}" style="inset:0"></div><div class="cara ${b}" style="inset:0;transform:rotateY(180deg)"></div></div>`;
    }).join('');
    root.innerHTML = `<div class="mundo"><div class="c-pos"><div class="c-sway"><div class="c-shk"><div class="caja" style="transform:${TILT}">
      ${face('sombra', BW * 1.9, BD * 2.2, `rotateX(90deg) translateZ(${-BH / 2 - 2}px)`)}
      ${face('kraft-in suelo', BW, BD, `rotateX(90deg) translateZ(${-BH / 2}px)`)}
      ${face('relleno', BW - 4, BD - 4, `rotateX(90deg) translateZ(${BH / 2 - BED}px)`)}
      ${face('kraft-in fondo-in', BW, BH, `translateZ(${-BD / 2}px)`)}
      ${face('kraft-in izq-in', BD, BH, `rotateY(90deg) translateZ(${-BW / 2}px)`)}
      ${face('kraft frente', BW, BH, `translateZ(${BD / 2}px)`, front)}
      ${face('kraft dcha', BD, BH, `rotateY(90deg) translateZ(${BW / 2}px)`, side)}
      ${flaps}
    </div></div></div></div></div>`;
    const q = s => root.querySelector(s);
    el = { pos: q('.c-pos'), sway: q('.c-sway'), shk: q('.c-shk'), caja: q('.caja'), n: q('.etiqueta .n'), d: q('.etiqueta .d') };
    for (const k of Object.keys(FLAPS)) el[k] = q('.s-' + k);
  }

  function setFlaps(which) {   // 'open' | 'shut' | 0 (de pie)
    for (const k of Object.keys(FLAPS)) {
      const a = which === 'open' ? FLAPS[k].open : which === 'shut' ? FLAPS[k].shut : 0;
      flapAngle[k] = a;
      el[k].getAnimations().forEach(x => x.cancel());
      el[k].style.transform = flapTf(k, a);
    }
  }
  function flapTo(k, a, ms, easing = 'cubic-bezier(.5, 0, .3, 1)') {
    const from = flapTf(k, flapAngle[k]), to = flapTf(k, a);
    flapAngle[k] = a;
    el[k].style.transform = to;
    return el[k].animate([{ transform: from }, { transform: to }], { duration: ms, easing }).finished.catch(() => {});
  }

  /* ---------- Papelitos ---------- */
  // Cada participante tiene siempre el mismo papel (sale de su id): hoja de libreta, cuadrícula o
  // papel reciclado; boli azul casi siempre, a veces negro o rojo; y su propio borde rasgado.
  function look(p) {
    const rnd = CB.seeded('papel:' + p.id);
    const tipo = ['p-rayas', 'p-rayas', 'p-cuadros', 'p-liso'][Math.floor(rnd() * 4)];
    const r = rnd();
    const tinta = r < .68 ? '' : r < .92 ? 't-negra' : 't-roja';
    const giro = (rnd() * 6 - 3).toFixed(1);
    // borde: arriba cortado a tijera (casi recto), la derecha rasgada a mano, abajo un poco torcido
    const pts = [[rnd() * 3, rnd() * 3], [PW * .5, rnd() * 2], [PW - 6 - rnd() * 4, rnd() * 3]];
    const teeth = 10;
    for (let i = 1; i < teeth; i++) pts.push([PW - 3 - rnd() * 10 - (i % 2) * 4, PH * i / teeth + (rnd() - .5) * 4]);
    pts.push([PW - 4 - rnd() * 8, PH - rnd() * 3]);
    for (let i = 1; i < 4; i++) pts.push([PW * (1 - i / 4) + (rnd() - .5) * 10, PH - rnd() * 5]);
    pts.push([rnd() * 3, PH - rnd() * 3], [rnd() * 2.5, PH * .5]);
    const clip = 'polygon(' + pts.map(([x, y]) => `${(x / PW * 100).toFixed(2)}% ${(y / PH * 100).toFixed(2)}%`).join(',') + ')';
    return { tipo, tinta, giro, clip };
  }

  // El nombre llena el papel: en una línea o, si es largo y así sale más grande, en dos
  const mctx = document.createElement('canvas').getContext('2d');
  function fitName(name) {
    const t = String(name || '').trim().toUpperCase().replace(/\s+/g, ' ') || '?';
    mctx.font = "100px 'Boli'";
    const w = s => Math.max(1, mctx.measureText(s).width);
    const AW = PW - 62, AH = PH - 16, MAX = 66;
    let best = { lines: [t], fs: Math.min(MAX, 100 * AW / w(t), AH / .95) };
    const words = t.split(' ');
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
      const fs = Math.min(MAX, 100 * AW / Math.max(w(a), w(b)), AH / 1.85);
      if (fs > best.fs * 1.12) best = { lines: [a, b], fs };
    }
    return best;
  }

  function makePaper(p) {
    const lk = look(p), fit = fitName(p.name);
    const d = document.createElement('div');
    d.className = `papel ${lk.tipo} ${lk.tinta}`;
    d.style.cssText = `left:${-PW / 2}px;top:${-PH / 2}px;width:${PW}px;height:${PH}px;clip-path:${lk.clip};--giro:${lk.giro}deg;`;
    d.innerHTML = `<div class="tx">${fit.lines.map(l => `<b style="font-size:${fit.fs.toFixed(1)}px">${CB.esc(l)}</b>`).join('')}</div>`;
    return d;
  }

  const f1 = v => v.toFixed(1);
  // posición de un papel dentro de la caja: L = punto (x, y, z); ry, rx, rz = giros; k = escala
  const ptf = s => `translate3d(${f1(s.L[0])}px, ${f1(s.L[1])}px, ${f1(s.L[2])}px) rotateY(${f1(s.ry)}deg) rotateX(${f1(s.rx)}deg) rotateZ(${f1(s.rz)}deg) scale3d(${s.k.toFixed(4)}, ${s.k.toFixed(4)}, ${s.k.toFixed(4)})`;

  // un sitio en el montón: tumbado sobre la cama de papel, cada uno un pelo más alto que el anterior
  function pileSpot(i) {
    const tilt = rand(0, 20);
    return {
      L: [rand(-1, 1) * (BW / 2 - 108), -BH / 2 + BED - 8 - i * 1.5 - tilt * .9, rand(-1, 1) * (BD / 2 - 100)],
      ry: rand(-8, 8), rx: 90 - tilt, rz: rand(-180, 180), k: PS
    };
  }

  function addPaper(p, st) {
    const d = makePaper(p);
    el.caja.appendChild(d);
    const item = { el: d, st, name: p.name };
    papers.set(p.id, item);
    if (st) { d.style.transform = ptf(st); d.style.setProperty('--sombra', .22); }
    return item;
  }
  function clearPapers() {
    papers.forEach(x => x.el.remove());
    papers.clear();
  }

  /* ---------- Coordenadas ---------- */
  const boxM = () => new DOMMatrix(`${posTf(place)} ${TILT}`);
  const toLocal = (x, y, z = 0) => { const p = boxM().inverse().transformPoint(new DOMPoint(x, y, z)); return [p.x, p.y, p.z]; };
  const toWorld = (x, y, z = 0) => { const p = boxM().transformPoint(new DOMPoint(x, y, z)); return [p.x, p.y, p.z]; };
  // de un punto del mundo a dónde se ve en el escenario (con la perspectiva)
  const project = ([x, y, z]) => { const k = PERSP / (PERSP - z); return [PO[0] + (x - PO[0]) * k, PO[1] + (y - PO[1]) * k]; };
  // puntos del borde de abajo que se ve (el de delante y el de la derecha), en px del escenario: para el polvo del golpe
  function bottomEdge(n = 24) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const t = i / n * 2, f = t % 1;
      const [x, z] = t < 1 ? [-BW / 2 + BW * f, BD / 2] : [BW / 2, BD / 2 - BD * f];
      pts.push(project(toWorld(x, BH / 2, z)));
    }
    return pts;
  }

  // el balanceo suave de la caja en reposo; se para (sin salto) cuando hay que moverla con precisión
  function quiet(on) {
    if (!root || on === root.classList.contains('quieta')) return;
    const cur = getComputedStyle(el.sway).transform;
    root.classList.toggle('quieta', on);
    if (on && cur && cur !== 'none') el.sway.animate([{ transform: cur }, { transform: 'none' }], { duration: 450, easing: 'ease-out' });
  }

  /* ---------- Lo que se ve ---------- */
  // Saca la caja: abierta y vacía (para llenarla después con fill) o ya llena (filled).
  // fecha = lo que va en la etiqueta de la caja, debajo del número de papeletas
  async function show(host, people, { at = place, filled = false, flaps = 'open', hidden = false, fecha = '' } = {}) {
    await ready;
    if (!root || root !== host) mount(host);
    root.hidden = false;
    root.getAnimations({ subtree: false }).forEach(a => a.cancel());
    root.style.opacity = '';
    place = { ...at };
    el.pos.getAnimations().forEach(a => a.cancel());
    el.shk.getAnimations().forEach(a => a.cancel());
    el.pos.style.transform = posTf(place);
    el.pos.style.visibility = hidden ? 'hidden' : '';
    setFlaps(flaps);
    quiet(false);
    clearPapers();
    if (filled) people.forEach((p, i) => addPaper(p, pileSpot(i)));
    el.n.textContent = people.length;
    el.d.textContent = fecha;
  }

  function hide() {
    if (!root) return;
    clearPapers();
    root.hidden = true;
  }

  // ¿están en la caja justo estos participantes, con estos nombres?
  function holds(people) {
    if (!root || root.hidden || papers.size !== people.length) return false;
    return people.every(p => papers.has(p.id) && papers.get(p.id).name === p.name);
  }

  // La caja cae desde arriba con las solapas de pie, da contra el suelo y se abre de golpe.
  // onImpact: lo que hace la pantalla al golpe (temblor, polvo)
  async function dropIn(onImpact) {
    quiet(true);
    setFlaps(0);
    el.pos.style.visibility = '';
    const fall = { duration: 560, easing: 'cubic-bezier(.55, 0, 1, .45)' };
    el.shk.animate([{ transform: 'translate3d(0px, 0px, 0px) rotateZ(-9deg) rotateX(8deg)' }, { transform: 'translate3d(0px, 0px, 0px) rotateZ(0deg) rotateX(0deg)' }], fall);
    await el.pos.animate([{ transform: posTf({ ...place, y: place.y - 1000 }) }, { transform: posTf(place) }], fall).finished;
    snd('boxDrop');
    if (onImpact) try { onImpact(); } catch (e) { console.error(e); }
    // se aplasta un poco al tocar el suelo y rebota
    el.shk.animate([
      { transform: 'translate3d(0px, 16px, 0px) scale3d(1.05, .88, 1.05)' },
      { transform: 'translate3d(0px, -6px, 0px) scale3d(.98, 1.04, .98)', offset: .45 },
      { transform: 'translate3d(0px, 0px, 0px) scale3d(1, 1, 1)' }
    ], { duration: 420, easing: 'ease-out' });
    setTimeout(() => snd('flap'), 60);
    await Promise.all(Object.keys(FLAPS).map((k, i) =>
      wait(i * 35).then(() => flapTo(k, FLAPS[k].open, 700, 'cubic-bezier(.2, 1.7, .45, 1)'))));
    quiet(false);
  }

  // Los papeles van cayendo dentro, uno detrás de otro, desde fuera de la pantalla
  async function fill(people) {
    const n = people.length;
    const gap = n > 16 ? 170 : n > 8 ? 250 : 360;
    await Promise.all(people.map((p, i) => wait(i * gap).then(() => throwIn(p, i))));
  }
  async function throwIn(p, i) {
    const end = pileSpot(i);
    const item = addPaper(p, null);
    const d = item.el;
    const side = i % 2 ? 1 : -1;
    // sale de arriba, cerca del público (z > 0: se ve más grande) y por un lado
    const L0 = toLocal(960 + side * rand(300, 820), rand(-420, -300), 320);
    const mouth = toWorld(0, -BH / 2, 0);
    const L1 = toLocal(mouth[0] + side * rand(90, 220), mouth[1] - rand(230, 300), 150);
    const L2 = [end.L[0] * .6, -BH / 2 - 70, end.L[2] * .6];
    const rz0 = rand(-28, 28);
    const kf = (s, extra = {}) => ({ transform: ptf(s), ...extra });
    d.style.transform = ptf(end);
    item.st = end;
    if (i % 2 === 0) snd('paperFly');
    await d.animate([
      kf({ L: L0, ry: FACE[0], rx: FACE[1], rz: rz0, k: 1.1 / place.s }, { easing: 'cubic-bezier(.25, .1, .45, 1)' }),
      kf({ L: L1, ry: FACE[0] + side * 14, rx: FACE[1] + 16, rz: rz0 + side * 26, k: .95 / place.s }, { offset: .5, easing: 'cubic-bezier(.45, 0, .8, .55)' }),
      kf({ L: L2, ry: side * 12, rx: 64, rz: end.rz - side * 50, k: PS }, { offset: .8, easing: 'cubic-bezier(.5, 0, 1, 1)' }),
      kf(end)
    ], { duration: 1450, fill: 'backwards' }).finished.catch(() => {});
    d.style.setProperty('--sombra', .22);
  }

  // Cierra las cuatro solapas: primero las de los lados y encima las de delante y detrás
  async function close(ms = 300) {
    quiet(true);
    snd('flap');
    flapTo('izq', FLAPS.izq.shut, ms);
    await wait(90);
    flapTo('dcha', FLAPS.dcha.shut, ms);
    await wait(ms + 60);
    snd('flap');
    flapTo('fondo', FLAPS.fondo.shut, ms);
    await wait(100);
    await flapTo('frente', FLAPS.frente.shut, ms);
  }

  async function open(ms = 520) {
    snd('flap');
    await Promise.all(['frente', 'fondo', 'dcha', 'izq'].map((k, i) =>
      wait(i < 2 ? i * 50 : 140 + (i - 2) * 50).then(() => flapTo(k, FLAPS[k].open, ms, 'cubic-bezier(.2, 1.5, .45, 1)'))));
  }

  // Agitar la caja cerrada: arriba, a un lado y a otro, y un golpe seco al dejarla. Los papeles de
  // dentro quedan revueltos (no se ve: está cerrada). onThump: lo que hace la pantalla con el golpe.
  async function shake(onThump) {
    quiet(true);
    let i = 0;
    papers.forEach(item => { item.st = pileSpot(i++); item.el.style.transform = ptf(item.st); });
    snd('boxShake');
    // [x, y, giro Z, giro X]
    const seq = [[0, 0, 0, 0], [0, -80, -5, 5], [-34, -112, 13, -6], [32, -96, -14, 7], [-30, -118, 12, -5], [28, -94, -13, 6],
      [-24, -114, 11, -5], [22, -92, -10, 4], [-14, -104, 8, -3], [10, -84, -5, 2], [0, 10, 0, 0], [0, 0, 0, 0]];
    const T = 2200;
    const frames = seq.map(([x, y, z, rx], j) => ({
      transform: `translate3d(${x}px, ${y}px, 0px) rotateZ(${z}deg) rotateX(${rx}deg)`,
      offset: j === seq.length - 1 ? 1 : j === seq.length - 2 ? .93 : j / (seq.length - 2) * .9,
      easing: j === seq.length - 3 ? 'cubic-bezier(.6, 0, 1, .6)' : 'ease-in-out'
    }));
    const a = el.shk.animate(frames, { duration: T });
    await wait(T * .93);
    snd('boxDrop');
    if (onThump) try { onThump(); } catch (e) { console.error(e); }
    await a.finished.catch(() => {});
  }

  // Lleva la caja a otro sitio / tamaño
  async function moveTo(at, ms = 700) {
    const from = posTf(place);
    place = { ...at };
    el.pos.style.transform = posTf(place);
    await el.pos.animate([{ transform: from }, { transform: posTf(place) }], { duration: ms, easing: 'cubic-bezier(.65, 0, .25, 1)' }).finished.catch(() => {});
  }

  /* Saca el papel de `id`: sube por la boca de la caja, se enseña de cara al público un momento
     (side = -1 / 1: a la izquierda o a la derecha de la boca) y vuela hasta `to` = { x, y, w }
     (centro y ancho que debe tener al llegar, en px del escenario). Se cumple al llegar; el papel se
     queda allí hasta que se llama a drop(id). */
  async function drawOut(id, to, side = 0, { hold = 420 } = {}) {
    const item = papers.get(id);
    if (!item) return;
    const d = item.el, s0 = item.st || pileSpot(0);
    d.style.setProperty('--sombra', 0);
    const mouth = toWorld(0, -BH / 2, 0);
    const kShow = 1.02 / place.s;
    const showW = [mouth[0] + side * 175, mouth[1] - 175 * place.s - 50, 170];
    const rzShow = side * rand(2, 6);
    const up = { L: [s0.L[0] * .4 + side * 40, -BH / 2 - 60, s0.L[2] * .4], ry: FACE[0] * .5, rx: 40, rz: (s0.rz + rzShow) / 2, k: (PS + kShow) / 2 };
    const pres = { L: toLocal(...showW), ry: FACE[0], rx: FACE[1], rz: rzShow, k: kShow };
    const pres2 = { ...pres, L: toLocal(showW[0], showW[1] - 14, showW[2]) };
    const kEnd = (to.w / PW) / place.s;
    const mid = toLocal((showW[0] + to.x) / 2, Math.min(showW[1], to.y) - 110, 130);
    const fly = { L: mid, ry: FACE[0], rx: FACE[1], rz: rzShow * .5 - side * 4, k: (kShow + kEnd) / 2 * 1.1 };
    const end = { L: toLocal(to.x, to.y, 0), ry: FACE[0], rx: FACE[1], rz: 0, k: kEnd };
    const RISE = 430, FLY = 780, T = RISE + hold + FLY;
    snd('paperFly');
    d.style.transform = ptf(end);
    item.st = null;
    await d.animate([
      { transform: ptf(s0), easing: 'cubic-bezier(.3, .6, .4, 1)' },
      { transform: ptf(up), offset: RISE * .45 / T, easing: 'cubic-bezier(.2, .6, .3, 1)' },
      { transform: ptf(pres), offset: RISE / T, easing: 'ease-in-out' },
      { transform: ptf(pres2), offset: (RISE + hold) / T, easing: 'cubic-bezier(.45, 0, .7, .4)' },
      { transform: ptf(fly), offset: (RISE + hold + FLY * .5) / T, easing: 'cubic-bezier(.25, .5, .35, 1)' },
      { transform: ptf(end) }
    ], { duration: T }).finished.catch(() => {});
  }

  // el papel que ya ha llegado a su sitio se va (se encoge y desaparece)
  function drop(id) {
    const item = papers.get(id);
    if (!item) return;
    papers.delete(id);
    item.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-in', fill: 'forwards' })
      .finished.catch(() => {}).then(() => item.el.remove());
  }

  // La caja se va: se cierra y cae por debajo de la pantalla
  async function leave() {
    if (!root || root.hidden) return;
    quiet(true);
    await close(200);
    snd('whoosh');
    await el.pos.animate([{ transform: posTf(place) }, { transform: posTf({ ...place, y: place.y + 1000 }) }],
      { duration: 620, easing: 'cubic-bezier(.55, 0, .95, .45)', fill: 'forwards' }).finished.catch(() => {});
    hide();
  }

  return {
    ready, show, hide, holds, dropIn, fill, close, open, shake, moveTo, drawOut, drop, leave, quiet, bottomEdge,
    get visible() { return !!root && !root.hidden; },
    get count() { return papers.size; }
  };
})();
