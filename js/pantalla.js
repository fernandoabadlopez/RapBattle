/* Pantalla pública del cruce */
(async function () {
  const W = 1920, H = 1080;
  const AREA = { x: 70, y: 286, w: 1780, h: 600 };   // centrado entre la cabecera y el pie
  const NAME_H = 0;   // el nombre ya va dentro de la tarjeta (plantilla "cartel"): no se reserva franja debajo
  const PREVIEW = new URLSearchParams(location.search).has('preview');
  if (PREVIEW) document.body.classList.add('preview');

  const $ = s => document.querySelector(s);
  const stage = $('#stage'), poster = $('.poster');
  const slotsEl = $('#slots'), wiresEl = $('#wires'), labelsEl = $('#labels');
  const fx = $('#fx'), glow = $('#glow');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const esc = CB.esc;
  // Título pintado con espray (js/titulo.js). Si ese archivo no cargara, se queda el título normal.
  const Title = typeof TitleSpray !== 'undefined' ? TitleSpray : { sync() {}, play() {} };

  /* ---------- Escalado a la ventana ---------- */
  let lastState = null;
  let scale = 1;        // escala del escenario en la ventana
  let sceneId = null;   // escena que tapa el cuadro: un show o una batalla presentada (null = el cuadro)
  let sceneShow = null; // el show en pantalla, si la escena es un show
  function fit() {
    const s = scale = Math.min(innerWidth / W, innerHeight / H);
    // El escenario se centra, pero empezando en un píxel entero de la pantalla (no en medio píxel):
    // si no, todo sale un punto borroso y las cosas que se mueven vibran. El hueco que sobra a la
    // derecha / abajo puede ser un píxel mayor que el de la izquierda / arriba.
    const dpr = window.devicePixelRatio || 1;
    const freeX = innerWidth - W * s, freeY = innerHeight - H * s;
    const ox = Math.floor(freeX / 2 * dpr) / dpr, oy = Math.floor(freeY / 2 * dpr) / dpr;
    stage.style.transform = `translate(${ox}px, ${oy}px) scale(${s})`;
    // margen de la ventana alrededor del escenario (en px del escenario): lo usan la escena
    // de show y la cortinilla para llegar hasta los bordes reales aunque la ventana no sea 16:9
    stage.style.setProperty('--ox', ox / s + 'px');
    stage.style.setProperty('--oy', oy / s + 'px');
    // la cinta sobresale del escenario hasta los bordes de la ventana (en px del escenario)
    const t = $('#ticker');
    t.style.left = -ox / s + 'px';
    t.style.right = -(freeX - ox) / s + 'px';
    t.style.bottom = -(freeY - oy) / s + 'px';
    if (lastState) renderTicker(lastState);   // más ancha → puede necesitar más logos
    if (sceneShow) layoutRows(sceneShow);   // las filas del show se recalculan para el ancho nuevo
  }
  addEventListener('resize', fit);
  fit();

  /* ---------- Movimiento sin vibración: píxeles enteros por fotograma ----------
     La cinta de patrocinadores y las filas de los shows las mueve la gráfica a la frecuencia de la
     pantalla. Si en cada fotograma avanzan una fracción de píxel (p. ej. 0,65), la gráfica tiene que
     recalcular la imagen "entre píxeles" cada vez y los detalles finos (logos, contornos de letras)
     vibran: parece que va a tirones aunque no se pierda ni un fotograma. La solución es que avancen
     un número entero de píxeles por fotograma, y para eso hay que saber cuántos fotogramas por
     segundo da la pantalla (60, 75, 120, 144…). Se mide sola, con unos cuantos fotogramas. */
  let hz = 60;
  const HZ_USUALES = [24, 25, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 240];
  function measureHz() {
    return new Promise(res => {
      const gaps = [];
      let last = 0, done = false;
      const end = v => { if (!done) { done = true; res(v); } };
      const step = now => {
        if (done) return;
        if (last) gaps.push(now - last);
        last = now;
        if (gaps.length < 90) return requestAnimationFrame(step);
        // Solo vale si la pantalla marca un ritmo claro: casi todos los intervalos iguales a la mediana
        // y la mediana pegada a una frecuencia de las habituales. Si no (equipo ocupado, ventana sin
        // pantalla real…), no se toca nada: una medida mala cambiaría la velocidad de la cinta.
        gaps.sort((a, b) => a - b);
        const med = gaps[gaps.length >> 1], f = 1000 / med;
        const steady = gaps.filter(g => Math.abs(g - med) < med * .12).length / gaps.length;
        const near = HZ_USUALES.reduce((a, b) => Math.abs(b - f) < Math.abs(a - f) ? b : a);
        end(steady >= .8 && Math.abs(near - f) < near * .04 ? near : null);
      };
      requestAnimationFrame(step);
      setTimeout(() => end(null), 4000);   // ventana oculta: no hay fotogramas que medir
    });
  }
  async function checkHz() {
    const f = await measureHz();
    if (!f || f === hz) return;
    // Un equipo cargado (un cambio de escena, el título pintándose) puede ir un rato a la mitad o a un
    // tercio de fotogramas, muy regular: eso NO es otra pantalla y no debe tocar nada. Y si de verdad lo
    // fuera, con la frecuencia que ya hay los pasos siguen cayendo en píxeles enteros. Así que nunca se
    // baja a una frecuencia que divida a la actual (60 → 30, 120 → 60…).
    const ratio = hz / f;
    if (f < hz && Math.abs(ratio - Math.round(ratio)) < .06) return;
    // una sola medida no basta para cambiar: tiene que repetirse (así un mal rato del equipo no la mueve)
    if (f !== await measureHz()) return;
    hz = f;
    tickerKey = '';                               // con otra frecuencia cambia la velocidad "limpia"
    if (lastState) renderTicker(lastState);
    if (sceneShow) layoutRows(sceneShow);
  }
  // Velocidad "limpia" más cercana a v (px del escenario por segundo): la que avanza un número entero
  // de píxeles de pantalla por fotograma. `along` = parte del avance que va en horizontal (las filas
  // de los shows van giradas). En pantallas de 100 Hz o más se admite medio píxel (= 1 px cada 2).
  function cleanSpeed(v, along = 1) {
    const k = scale * (window.devicePixelRatio || 1) * along;   // px de pantalla por cada px del escenario
    const unit = hz > 95 ? .5 : 1;
    const perFrame = Math.max(unit, Math.round(v * k / hz / unit) * unit);
    const clean = perFrame * hz / k;
    // Si para ser "limpia" tuviera que alejarse mucho de la velocidad pedida (ventanas pequeñas, como la
    // vista previa del editor, donde 1 px por fotograma ya es correr), se deja la pedida tal cual.
    return PREVIEW || clean > v * 1.8 || clean < v * .55 ? v : clean;
  }
  // Redondea un ancho (px del escenario) hacia arriba para que mida un número entero de píxeles de
  // pantalla: así, al dar la vuelta la animación, sigue cayendo en píxeles enteros.
  function cleanWidth(w, along = 1) {
    const k = scale * (window.devicePixelRatio || 1) * along;
    return Math.ceil(w * k) / k;
  }

  /* ---------- Sonido / pantalla completa ---------- */
  const hint = $('#hint');
  addEventListener('pointerdown', () => { Sound.unlock(); hint.classList.add('gone'); });
  addEventListener('keydown', e => {
    Sound.unlock();
    // los efectos de la botonera también se pueden lanzar desde aquí con los números (ver PADS en sound.js)
    const pad = !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (pad) { Sound.pad(pad[1]); return; }
    if (e.key === 'Escape') Sound.stopAll();
    if (e.key === 'f' || e.key === 'F') {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    }
  });
  setTimeout(() => hint.classList.add('gone'), 9000);

  /* ---------- Geometría del cuadro ---------- */
  const LAYOUTS = {
    2: { center: AREA.w, weights: [] },
    4: { center: 760, weights: [1] },
    8: { center: 620, weights: [1, 1] },
    16: { center: 540, weights: [1.2, .9, .9] },
    32: { center: 470, weights: [1.15, 1.15, .85, .85] }
  };

  function geometry(size) {
    const k = CB.rounds(size);
    const L = LAYOUTS[size];
    const sideW = (AREA.w - L.center) / 2;
    const wsum = L.weights.reduce((a, b) => a + b, 0) || 1;
    const GAP = 30;
    const slots = {}, labels = [];

    let offset = 0;
    for (let r = 0; r < k - 1; r++) {
      const colW = sideW * L.weights[r] / wsum;
      const n = size >> r, c = n / 2, cellH = AREA.h / c;
      const boxW = colW - GAP;
      for (const side of ['L', 'R']) {
        const colX = side === 'L' ? AREA.x + offset : AREA.x + AREA.w - offset - colW;
        const boxX = side === 'L' ? colX : colX + GAP;
        labels.push({ x: boxX + boxW / 2, text: CB.ROUND_NAMES[n] });
        for (let i = 0; i < c; i++) {
          const s = side === 'L' ? i : c + i;
          const cy = AREA.y + cellH * (i + 0.5);
          const fullCH = cellH - NAME_H - 10;
          let g;
          if (fullCH >= 200 || (fullCH >= 105 && boxW < 230)) {
            let ch = Math.min(fullCH, 250), cw = ch * 0.75;
            if (cw > boxW) { cw = boxW; ch = cw / 0.75; }
            const top = cy - (ch + NAME_H) / 2;
            const card = { x: boxX + (boxW - cw) / 2, y: top, w: cw, h: ch };
            g = { mode: 'full', x: boxX, y: top, w: boxW, h: ch + NAME_H, card, font: Math.max(13, Math.min(22, cw / 6.5)),
              // alto para el nombre: su franja + el hueco libre hasta la foto de abajo
              nameH: NAME_H - 9 + Math.max(0, cellH - ch - NAME_H - 8) };
          } else {
            // fila "cartel": margen de papel (pad) alrededor, la foto en su recuadro y la banda con el nombre
            // (mismas cuentas que --p y --tw en pantalla.css)
            const h = Math.min(cellH - 6, 130);
            const pad = h * 0.06, tw = (h - 2 * pad) * 0.75;
            const card = side === 'L'
              ? { x: boxX + pad, y: cy - h / 2 + pad, w: tw, h: h - 2 * pad }
              : { x: boxX + boxW - pad - tw, y: cy - h / 2 + pad, w: tw, h: h - 2 * pad };
            // el nombre arranca llenando la banda; fitNames lo encoge (o lo parte en dos) si no cabe
            g = { mode: 'compact', x: boxX, y: cy - h / 2, w: boxW, h, card, font: Math.max(12, h * 0.56), nameH: h - 2 * pad };
          }
          Object.assign(g, { side, r, s, cy: g.card.y + g.card.h / 2 });
          const outerRect = g.mode === 'full' ? g.card : g;
          g.outX = side === 'L' ? outerRect.x + outerRect.w : outerRect.x;
          g.inL = outerRect.x; g.inR = outerRect.x + outerRect.w;
          slots[r + '-' + s] = g;
        }
      }
      offset += colW;
    }

    // Final (centro) y campeón
    const cx = AREA.x + AREA.w / 2, cy = AREA.y + AREA.h / 2 + 4;
    let chw = Math.min(L.center * 0.34, 380);
    const maxChH = AREA.h - 120;
    if (chw / 0.75 > maxChH) chw = maxChH * 0.75;
    const fw = Math.min(L.center * 0.26, 300, chw * 0.8);
    const fh = fw / 0.75, chh = chw / 0.75;
    const free = (L.center - chw - 2 * fw) / 2 - 12;
    const G2 = Math.max(26, Math.min(130, free));
    const fFont = Math.max(15, Math.min(30, fw / 7));
    // cuánto pueden salirse por los lados el nombre del finalista y la placa del campeón
    // sin pisarse entre ellos (en cuadros grandes el hueco G2 es estrecho)
    const room = Math.max(0, G2 - 6);
    const plateExt = Math.min(40, room * 2 / 3), finExt = Math.min(20, room - plateExt);
    const finalist = (side, s) => {
      const x = side === 'L' ? cx - chw / 2 - G2 - fw : cx + chw / 2 + G2;
      const card = { x, y: cy - fh / 2 - NAME_H / 2, w: fw, h: fh };
      return {
        mode: 'full', side, r: k - 1, s, card, font: fFont,
        x: x - finExt, y: card.y, w: fw + 2 * finExt, h: fh + NAME_H,
        nameH: AREA.y + AREA.h - (card.y + fh) - 9,
        cy: card.y + fh / 2,
        outX: side === 'L' ? x + fw : x, inL: x, inR: x + fw
      };
    };
    slots[(k - 1) + '-0'] = finalist('L', 0);
    slots[(k - 1) + '-1'] = finalist('R', 1);
    const champCard = { x: cx - chw / 2, y: cy - chh / 2 - 26, w: chw, h: chh };
    slots[k + '-0'] = {
      mode: 'full', champ: true, side: 'C', r: k, s: 0, card: champCard,
      font: Math.max(18, Math.min(38, chw / 6.5)),
      x: champCard.x - plateExt, y: champCard.y, w: chw + 2 * plateExt, h: chh + 80,
      nameH: AREA.y + AREA.h - (champCard.y + chh) - 26,
      cy: slots[(k - 1) + '-0'].cy, inL: champCard.x, inR: champCard.x + chw
    };
    labels.push({ x: cx, y: champCard.y - 34, text: 'FINAL', center: true });

    const glowD = size === 2 ? 820 : Math.min(L.center * 1.05, 700);
    return { k, slots, labels, glow: { x: cx, y: champCard.y + chh * 0.95, d: glowD } };
  }

  /* ---------- Render ---------- */
  let geo = null;

  function slotState(st, r, s) {
    const k = CB.rounds(st.size);
    const id = CB.entrant(st, r, s);
    const p = id ? CB.person(st, id) : null;
    let status = '';
    if (r < k && p) {
      const w = st.results[CB.rkey(r, s >> 1)];
      if (w === 0 || w === 1) status = w === (s & 1) ? 'win' : 'out';
    }
    return { p, status };
  }

  function slotHTML(st, g, key, opts) {
    // blank: durante el sorteo, la primera ronda sale boca abajo y sin nombres hasta que llega su papel
    const { p, status } = opts.blank && g.r === 0 ? { p: null, status: '' } : slotState(st, g.r, g.s);
    const cls = ['slot', g.mode, g.side];
    if (status) cls.push(status);
    if (!p) cls.push('tbd');
    if (g.champ) cls.push('champ');
    if (opts.hide === key) cls.push('hidden');
    // --d: desfase del destello de cada cromo, para que no brillen todos a la vez
    const sideOff = g.side === 'R' ? 2.1 : g.side === 'C' ? 1.2 : 0;
    const glint = `--d:${((g.s * 3.1 + g.r * 1.7 + sideOff * 2.3) % 14).toFixed(2)}s;`;   // repartido en el ciclo de 14 s
    const style = `left:${g.x}px;top:${g.y}px;width:${g.w}px;${g.mode === 'compact' ? `height:${g.h}px;--h:${g.h}px;` : ''}font-size:${g.font}px;${glint}`;
    const cardStyle = `width:${g.card.w}px;height:${g.card.h}px;`;
    // faceDown: el ganador ya está en su hueco pero la carta sigue boca abajo hasta que flip() la gire
    const faceDown = opts.faceDown === key && p;
    let card = (p && status === 'out')
      ? Cards.torn(p, false, g.card.w, cardStyle)
      : Cards.cromo(p, g.card.w, cardStyle + (faceDown ? 'display:none;' : ''));
    if (faceDown) card = Cards.cromo(null, g.card.w, cardStyle).replace('class="cromo empty"', 'class="cromo empty flip-back"') + card;
    const hideLabel = faceDown ? ' style="opacity:0"' : '';
    // En las tarjetas enteras el nombre va impreso en la propia tarjeta; en las filas va en su banda
    const name = p && g.mode === 'compact' ? `<div class="name"${hideLabel}>${esc(p.name)}</div>` : '';
    // placa del campeón: boca abajo sigue diciendo CAMPEÓN y flip() pone el nombre al girarla
    const extra = g.champ
      ? `<div class="plate" style="font-size:${g.font}px"${faceDown ? ` data-reveal="${esc(p.name)}"` : ''}>${p && !faceDown ? esc(p.name) : 'CAMPEÓN'}</div>`
      : name;
    return `<div class="${cls.join(' ')}" data-key="${key}" data-nh="${Math.round(g.nameH || 0)}" style="${style}">${card}${extra}</div>`;
  }

  function wiresHTML(st, opts) {
    const k = geo.k;
    const out = [[], []];
    for (let r = 0; r < k; r++) {
      const n = st.size >> r;
      for (let s = 0; s < n; s++) {
        const a = geo.slots[r + '-' + s];
        const b = geo.slots[(r + 1) + '-' + (s >> 1)];
        if (!a || !b) continue;
        const inX = a.side === 'L' ? b.inL : b.inR;
        const mid = (a.outX + inX) / 2;
        const d = `M${a.outX},${a.cy} H${mid} V${b.cy} H${inX}`;
        const won = st.results[CB.rkey(r, s >> 1)] === (s & 1);
        const len = Math.abs(mid - a.outX) + Math.abs(b.cy - a.cy) + Math.abs(inX - mid);
        const draw = opts.drawWire === r + '-' + s;
        out[won ? 1 : 0].push(`<path class="w${won ? 1 : 0}${draw ? ' draw' : ''}" style="--len:${len}" d="${d}"/>`);
      }
    }
    return out[0].join('') + out[1].join('');
  }

  function fitTitle() {
    const span = $('#title span');
    span.style.fontSize = '160px';
    const max = 1760;
    const w = span.offsetWidth;
    if (w > max) span.style.fontSize = Math.floor(160 * max / w) + 'px';
  }

  // Franja de patrocinadores: logos que se deslizan. Solo se reconstruye si cambia la velocidad (así no da saltos)
  const LOGO_DIR = 'logos/06_PNG_sin_fondo/03_Logos_patrocinadores/';
  const SPONSORS = [
    { file: 'EmpireBarberCo.png', name: 'Empire Barber Co' },
    { file: 'Epicentro.png',      name: 'Epicentro' },
    { file: 'HipHopKultura.png',  name: 'Hip Hop Kultura', wide: true },
    { file: 'Pesaikoncept.png',   name: 'Pesaikoncept' },
    { file: 'VIRU.png',           name: 'Virú', tall: true },
    { file: 'giga109.png',        name: 'giga109' },
  ];
  // Precarga. De cada logo se guarda su tamaño real: con él, cada <img> reserva su hueco exacto desde
  // el primer momento (atributos width/height) y la cinta mide lo mismo esté o no pintada ya la
  // imagen. Se guarda también la propia imagen, para que el navegador la tenga siempre a mano.
  let logosLoaded = false;
  Promise.all(SPONSORS.map(s => new Promise(res => {
    const img = new Image();
    img.onload = () => { s.w = img.naturalWidth; s.h = img.naturalHeight; s.img = img; res(); };
    img.onerror = res;
    img.src = LOGO_DIR + s.file;
  }))).then(() => { logosLoaded = true; if (lastState) renderTicker(lastState); });

  /* La cinta son dos grupos idénticos de logos, uno tras otro, que se desplazan justo lo que mide un
     grupo y vuelven a empezar. Para que no se descoloque nunca:
       · A los grupos NO se les fija el ancho: miden lo que miden sus logos (más un pelo de relleno al
         final). Así un logo no puede pisar a otro, pase lo que pase con las medidas. (Una versión
         anterior fijaba el ancho y, si se medía en mal momento, un grupo se montaba sobre el otro.)
       · Los logos se crean una sola vez. Cambiar de velocidad, de tamaño de ventana o de pantalla solo
         reajusta el tiempo de la animación; únicamente se añaden o quitan logos al final si hace falta
         otro número de repeticiones para llenar el ancho.
       · Al reajustar, la cinta sigue desde donde iba, sin salto.
       · Un vigilante reajusta el tiempo solo si el ancho real de un grupo llegara a cambiar. */
  let tickerKey = '', tickerSig = '', tickerSpeed = 0, tickerWatch = null;
  // ancho que ocupa un logo con sus márgenes, sacado de sus medidas de estilo (px del escenario): no
  // depende de la escala de la ventana ni de animaciones en marcha
  const boxW = el => { const cs = getComputedStyle(el); return parseFloat(cs.width) + parseFloat(cs.marginLeft) + parseFloat(cs.marginRight); };
  function renderTicker(st) {
    lastState = st;
    if (!logosLoaded) return;                       // se monta en cuanto estén los logos
    const track = $('#tickerTrack'), list = SPONSORS.filter(s => s.w && s.h);
    // El control "Velocidad de la franja" del editor (30–240) marca el ritmo; la velocidad real
    // en px/s es el 65 % de ese valor, para que la cinta pase tranquila. Se ajusta a la velocidad
    // "limpia" más cercana (píxeles enteros por fotograma en esta pantalla) para que no vibre.
    const speed = cleanSpeed((st.tickerSpeed || 90) * .65);
    const width = Math.max(W, $('#ticker').offsetWidth);
    const key = [speed.toFixed(3), width, scale, window.devicePixelRatio || 1, list.length].join('@');
    if (key === tickerKey) return;
    tickerSpeed = speed;
    if (!list.length) { track.innerHTML = ''; tickerKey = key; return; }
    const unit = list.map(s =>
      `<img class="tl${s.tall ? ' tall' : ''}${s.wide ? ' wide' : ''}" src="${LOGO_DIR + s.file}" alt="${esc(s.name)}" width="${s.w}" height="${s.h}">`).join('');
    if (track.children.length !== 2) track.innerHTML = `<div class="group">${unit}</div><div class="group">${unit}</div>`;
    const g = track.firstElementChild, n = list.length;
    let unitW = 0;                                  // lo que mide una tanda de logos
    for (let i = 0; i < n; i++) unitW += boxW(g.children[i]);
    if (!(unitW > 0)) return;                       // cinta oculta: aún sin medidas (se reintenta en la próxima llamada)
    // las tandas justas para llenar el ancho: se añaden o se quitan por el final, sin tocar las que hay
    const reps = Math.max(1, Math.ceil(width / unitW));
    for (const grp of track.children) {
      const have = Math.round(grp.children.length / n);
      if (have < reps) grp.insertAdjacentHTML('beforeend', unit.repeat(reps - have));
      for (let i = grp.children.length; i > reps * n; i--) grp.lastElementChild.remove();
    }
    tickerKey = key;
    syncTicker();
    if (!tickerWatch && 'ResizeObserver' in window) {
      tickerWatch = new ResizeObserver(() => syncTicker());
      tickerWatch.observe(g);
    }
  }
  // Ajusta el tiempo de la animación al ancho real del grupo y a la velocidad, sin tocar los logos
  function syncTicker() {
    const track = $('#tickerTrack'), g = track.firstElementChild;
    if (!g || !g.firstElementChild || !tickerSpeed) return;
    let natural = 0;
    for (const im of g.children) natural += boxW(im);
    if (!(natural > 0)) return;
    // un pelo de relleno al final: el grupo mide píxeles enteros de pantalla y la vuelta cae limpia
    const gw = cleanWidth(natural), pad = gw - natural, dur = gw / tickerSpeed;
    const sig = gw.toFixed(3) + '|' + dur.toFixed(4) + '|' + hz;
    if (sig === tickerSig) return;
    tickerSig = sig;
    const at = -new DOMMatrix(getComputedStyle(track).transform).m41 || 0;   // por dónde va ahora (px del escenario)
    for (const grp of track.children) grp.style.paddingRight = pad.toFixed(4) + 'px';
    track.style.animationDuration = dur.toFixed(4) + 's';
    // sigue desde donde iba, y en un fotograma exacto (para que los pasos sigan cayendo en píxeles enteros)
    const anim = track.getAnimations().find(a => a.animationName === 'tick');
    if (anim) {
      const frame = 1000 / hz;
      anim.currentTime = Math.round(((at % gw + gw) % gw) / tickerSpeed * 1000 / frame) * frame;
    }
  }

  /* Encaja cada nombre en su hueco: si no cabe, encoge la letra en una línea o,
     si es largo y así queda más grande, lo parte en dos líneas equilibradas. */
  const NAME_MIN = 11;
  const measureCtx = document.createElement('canvas').getContext('2d');
  function fitNames(els = slotsEl.querySelectorAll('.slot .name, .slot .plate')) {
    for (const el of els) {
      const slot = el.parentElement;
      const cs = getComputedStyle(el);
      const F = parseFloat(cs.fontSize);
      const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
      const availW = (slot.classList.contains('compact') ? el.clientWidth : slot.clientWidth) - padX;
      const textW = el.scrollWidth - padX;
      if (!availW || textW <= availW) continue;   // ya cabe (o no se ve)

      // 1) una línea, encogiendo
      let size = F * availW / textW, two = false;

      // 2) dos líneas: corte en el espacio que deja las dos mitades más parejas
      const words = el.textContent.trim().toUpperCase().split(/\s+/);
      const maxH = +slot.dataset.nh || 0;
      const lh = parseFloat(cs.lineHeight) / F || 1.15;
      if (words.length > 1 && maxH) {
        measureCtx.font = `${cs.fontStyle} ${cs.fontWeight} 100px ${cs.fontFamily}`;
        const mw = s => measureCtx.measureText(s).width;
        const total = mw(words.join(' '));
        let half = Infinity;
        for (let i = 1; i < words.length; i++) {
          half = Math.min(half, Math.max(mw(words.slice(0, i).join(' ')), mw(words.slice(i).join(' '))));
        }
        const s2w = Math.min(F, F * availW / (textW * half / total));
        const s2 = Math.min(s2w, maxH / (2 * lh));
        if (s2 > size * 1.15) { size = s2; two = true; }
        // último recurso antes de cortar: dos líneas pequeñas usando el margen hasta la foto de abajo
        else if (size < NAME_MIN) { size = Math.min(s2w, (maxH + 8) / (2 * lh)); two = true; }
      }

      size = Math.max(NAME_MIN, Math.floor(size * 2) / 2);
      el.classList.toggle('two', two);
      el.style.fontSize = size + 'px';
      // ajuste fino por si la medida se ha quedado corta: en una línea, que no se salga de ancho;
      // en dos, que no haga falta una tercera (la letra de grafiti siempre sobresale 1-2px de alto, eso no cuenta)
      const overflows = () => el.scrollWidth > el.clientWidth + 1 || (two && el.scrollHeight > el.clientHeight + size * 0.5);
      for (let n = 0; n < 12 && size > NAME_MIN && overflows(); n++) {
        size = Math.max(NAME_MIN, size - 0.5);
        el.style.fontSize = size + 'px';
      }
    }
  }

  /* Tachón de grafiti sobre el nombre del que pierde: un trazo gordo de pintura que serpentea por
     encima de cada línea del nombre. Es un trazo vectorial limpio (sin filtros: no se pixela aunque
     la cámara se acerque) y mate, como pintura en una pared. Todo el trazo cabe dentro de la línea
     del nombre: nunca se corta por arriba, por abajo ni por los lados. */
  function strikeNames(els = slotsEl.querySelectorAll('.slot.out > .name')) {
    for (const el of els) {
      el.querySelectorAll('.strike').forEach(n => n.remove());
      const text = el.firstChild;
      if (!text || text.nodeType !== 3 || !el.offsetWidth) continue;
      const box = el.getBoundingClientRect();
      const k = box.width / el.offsetWidth;                 // escala del escenario en la ventana
      const range = document.createRange();
      range.selectNodeContents(text);
      const lines = [];                                     // un rectángulo por línea de texto
      for (const r of range.getClientRects()) {
        const l = lines.find(q => Math.abs(q.top - r.top) < 3);
        if (l) { l.left = Math.min(l.left, r.left); l.right = Math.max(l.right, r.right); }
        else lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
      }
      // trazo "a mano": cada tachón distinto (depende del nombre y del hueco), pero fijo entre repintados
      const slotKey = el.parentElement.dataset.key || '';
      let seed = [...(slotKey + '|' + el.textContent)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 2147483647, 7) || 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let s = 0; s < 3; s++) rnd();   // descarta los primeros valores (muy parecidos entre semillas cercanas)
      const between = (a, b) => a + rnd() * (b - a);
      const F = v => v.toFixed(1);
      for (const l of lines) {
        const x = (l.left - box.left) / k, y = (l.top - box.top) / k;
        const w = Math.min((l.right - l.left) / k, el.clientWidth - x), h = (l.bottom - l.top) / k;
        if (w < 4 || h < 4) continue;
        // en las filas "cartel" el nombre va en Impact grande: el trazo se afina para que no lo tape entero
        const thin = el.parentElement.classList.contains('compact') ? .5 : 1;
        const sw = Math.max(3, h * between(.22, .3) * thin), A = h * between(.11, .2);
        // límites: el trazo (con su grosor) no puede salirse de la línea ni de la caja del nombre,
        // que es donde se recortaría
        const pad = sw / 2 + 1;
        const X = v => clamp(v, pad - x, el.clientWidth - x - pad), Y = v => clamp(v, pad, h - pad);
        // empieza y acaba en sitios distintos: a veces antes del nombre, a veces se pasa
        const x0 = X(between(-.06, .1) * w), x1 = X(w * between(.9, 1.07));
        const y0 = Y(h * between(.4, .64)), y1 = Y(h * between(.4, .64));    // inclinación
        const n = Math.max(2, Math.round((x1 - x0) / (h * between(.5, .85))));
        // medias ondas de largo desigual
        const lens = Array.from({ length: n }, () => between(.65, 1.35));
        const tot = lens.reduce((a, b) => a + b, 0);
        let dir = rnd() < .5 ? -1 : 1, px = x0, py = y0;
        let d = `M${F(px)} ${F(py)}`;
        lens.forEach((len, i) => {
          const nx = i === n - 1 ? x1 : px + (x1 - x0) * len / tot;
          const base = y0 + (y1 - y0) * (nx - x0) / (x1 - x0);
          const ny = Y(base + (rnd() - .5) * A * .7);
          const amp = A * between(1.2, 2.6) * dir;
          const c1x = px + (nx - px) * between(.15, .45), c2x = px + (nx - px) * between(.55, .85);
          // (una curva nunca se sale del polígono de sus puntos de control: basta con acotarlos)
          d += `C${F(c1x)} ${F(Y(base + amp * between(.7, 1.3)))} ${F(c2x)} ${F(Y(base + amp * between(.7, 1.3)))} ${F(nx)} ${F(ny)}`;
          px = nx; py = ny; dir = -dir;
        });
        // remate: un gancho al final o una segunda pasada de vuelta más corta
        const extra = rnd();
        if (extra < .3) {
          d += `Q${F(X(px + h * .25))} ${F(Y(py + dir * A * 2.2))} ${F(X(px - h * .15))} ${F(Y(py + dir * A * 2.8))}`;
        } else if (extra < .55) {
          const back = X(px - (x1 - x0) * between(.3, .6)), by = Y(py + h * between(-.2, .2));
          d += `C${F(X(px + h * .3))} ${F(Y(py + dir * A * 2))} ${F((px + back) / 2)} ${F(Y(by - dir * A * 2.4))} ${F(back)} ${F(by)}`;
        }
        // motas de pintura sueltas alrededor del trazo, también dentro de la línea
        let dots = '';
        for (let i = 0, nd = Math.round(between(1.6, 3) * Math.max(1, w / (h * 1.8))); i < nd; i++) {
          const r = sw * between(.08, .26);
          dots += `<circle cx="${F(X(between(x0, x1)))}" cy="${F(clamp(h * between(.12, .9), r + 1, h - r - 1))}" r="${F(r)}"/>`;
        }
        el.insertAdjacentHTML('beforeend',
          `<svg class="strike" width="${w.toFixed(1)}" height="${h.toFixed(1)}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px" aria-hidden="true">
            <path class="ink" d="${d}" stroke-width="${sw.toFixed(1)}" pathLength="1"/>
            <g class="dots">${dots}</g>
          </svg>`);
      }
    }
  }

  // El tachón del recién eliminado se pinta en directo, de izquierda a derecha
  async function sprayStrike(key) {
    const nameEl = slotsEl.querySelector(`[data-key="${key}"] > .name`);
    const svgs = nameEl ? [...nameEl.querySelectorAll('.strike')] : [];
    if (!svgs.length) return;
    // todas las líneas empiezan sin pintar; se pintan una tras otra
    for (const s of svgs) {
      s.style.visibility = 'hidden';   // ni siquiera la punta redonda del trazo hasta su turno
      s.querySelectorAll('path').forEach(p => { p.style.strokeDasharray = '1 1'; p.style.strokeDashoffset = '1'; });
      s.querySelector('.dots').style.opacity = '0';
    }
    Sound.spray(.5 * svgs.length);
    for (const s of svgs) {
      s.style.visibility = '';
      await Promise.all([...s.querySelectorAll('path')].map(p => p.animate(
        [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
        { duration: 420, easing: 'cubic-bezier(.4, 0, .3, 1)' }).finished.then(() => { p.style.strokeDasharray = ''; p.style.strokeDashoffset = ''; })));
      s.querySelector('.dots').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, fill: 'forwards' });
    }
  }

  function render(st, opts = {}) {
    geo = geometry(st.size);
    Cards.setContext(st);   // número de cada participante y rótulos que van impresos en las tarjetas
    Sound.enabled = st.sound && !PREVIEW;
    const i = st.info;
    const t = $('#title span');
    if (t.textContent !== i.title) t.textContent = i.title;
    fitTitle();
    Title.sync();
    renderTicker(st);

    labelsEl.innerHTML = geo.labels.map(l =>
      `<div class="${l.center ? 'center' : ''}" style="left:${l.x}px;top:${l.y || AREA.y - 34}px">${esc(l.text)}</div>`).join('');
    wiresEl.innerHTML = wiresHTML(st, opts);
    slotsEl.innerHTML = Object.keys(geo.slots).map(key => slotHTML(st, geo.slots[key], key, opts)).join('');
    fitNames();
    strikeNames();

    const gl = geo.glow;
    Object.assign(glow.style, { left: gl.x - gl.d / 2 + 'px', top: gl.y - gl.d / 2 + 'px', width: gl.d + 'px', height: gl.d + 'px' });
  }

  /* ---------- Utilidades de animación ---------- */
  function tween(ms, fn, ease = t => t) {
    return new Promise(res => {
      const t0 = performance.now();
      const step = now => {
        const p = Math.min(1, (now - t0) / ms);
        fn(ease(p), p);
        if (p < 1) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
  }
  const easeOut = t => 1 - Math.pow(1 - t, 3);

  function measure(pts) {
    const acc = [0];
    for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return acc;
  }
  // puntos de la polilínea hasta la distancia d (y la punta)
  function partial(pts, acc, d) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      if (acc[i] <= d) { out.push(pts[i]); continue; }
      const t = (d - acc[i - 1]) / (acc[i] - acc[i - 1] || 1);
      out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]);
      break;
    }
    return out;
  }
  const ptsAttr = list => list.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');

  function el(cls, parent = fx, tag = 'div') {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    parent.appendChild(e);
    return e;
  }

  // Temblor. Mueve con `translate` (no con `transform`) para sumarse al zoom de la cámara sin deshacerlo.
  function shake(power = 7, ms = 300) {
    const frames = [];
    for (let i = 0; i <= 8; i++) {
      const k = (1 - i / 8) * power;
      frames.push({ translate: i === 8 ? '0px 0px' : `${rand(-k, k).toFixed(1)}px ${rand(-k, k).toFixed(1)}px` });
    }
    poster.animate(frames, { duration: ms });
    fx.animate(frames, { duration: ms });
    $('#show').animate(frames, { duration: ms });
  }

  // trozos de papel con gravedad
  function fragments(points, scale, count, palette = ['#efe7d6', '#efe7d6', '#efe7d6', '#d9cfbb', '#1d1b1a', '#e6261c']) {
    for (let i = 0; i < count; i++) {
      const [x, y] = points[Math.floor(Math.random() * points.length)];
      const b = el('bit');
      const s = rand(5, 15) * scale;
      b.style.width = s + 'px';
      b.style.height = s * rand(.4, 1.1) + 'px';
      b.style.background = palette[Math.floor(Math.random() * palette.length)];
      const poly = [];
      const nv = 3 + Math.floor(Math.random() * 3);
      for (let v = 0; v < nv; v++) {
        const a = (v / nv) * Math.PI * 2 + rand(-.4, .4);
        poly.push(`${(50 + Math.cos(a) * rand(30, 50)).toFixed(0)}% ${(50 + Math.sin(a) * rand(30, 50)).toFixed(0)}%`);
      }
      b.style.clipPath = `polygon(${poly.join(',')})`;
      const vx = rand(-330, 330) * scale, vy = -rand(90, 380) * scale, g = 1250 * scale;
      const T = rand(.8, 1.5), rot = rand(-900, 900);
      const frames = [];
      for (let k = 0; k <= 8; k++) {
        const t = T * k / 8;
        frames.push({
          transform: `translate(${(x + vx * t - s / 2).toFixed(1)}px, ${(y + vy * t + .5 * g * t * t - s / 2).toFixed(1)}px) rotate(${(rot * t).toFixed(0)}deg)`,
          opacity: k < 5 ? 1 : 1 - (k - 4) / 4
        });
      }
      b.animate(frames, { duration: T * 1000, fill: 'forwards' }).finished.then(() => b.remove());
    }
  }

  /* ---------- Efecto 1: el corte del perdedor ---------- */
  // zoom = cuánto está acercada la cámara (1 = vista completa)
  async function cutEffect(st, key, onLanded, zoom = 1) {
    const g = geo.slots[key];
    const id = CB.entrant(st, g.r, g.s);
    const p = id && CB.person(st, id);
    const slotEl = slotsEl.querySelector(`[data-key="${key}"]`);
    if (!g || !p || !slotEl) { onLanded(); return; }
    const cardEl = slotEl.querySelector('.cromo');
    const r = g.card;

    // el cromo se levanta a un tamaño que se vea bien. Con la cámara acercada ya se ve grande:
    // se levanta lo justo (el mismo tamaño en pantalla que antes) y se queda centrado en su hueco
    const want = r.w < 200 ? 260 : Math.min(r.w * 1.15, 340);
    const TW = Math.max(r.w * 1.15, want / zoom);
    const TH = TW / 0.75;
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    const X = zoom > 1 ? cx - TW / 2 : clamp(cx - TW / 2, 50, W - 70 - TW);
    const Y = zoom > 1 ? cy - TH / 2 : clamp(cy - TH / 2, 110, H - 140 - TH);
    const sc = TW / 260;
    const home = `translate(${cx - (X + TW / 2)}px, ${cy - (Y + TH / 2)}px) scale(${r.w / TW})`;

    const dim = el('dim');
    dim.style.setProperty('--fx', X + TW / 2 + 'px');
    dim.style.setProperty('--fy', Y + TH / 2 + 'px');
    dim.style.setProperty('--dz', zoom);
    dim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350, fill: 'forwards' });

    const lift = el('lift');
    Object.assign(lift.style, { left: X + 'px', top: Y + 'px', width: TW + 'px', height: TH + 'px' });
    lift.innerHTML = Cards.cromo(p, TW) +
      `<svg class="cut" width="${TW}" height="${TH}">
        <polyline class="guide" stroke-width="${2.6 * sc}"/>
        <polyline class="glow" stroke-width="${13 * sc}"/>
        <polyline class="edge" stroke-width="${6 * sc}"/>
        <polyline class="gap" stroke-width="${1.8 * sc}"/>
      </svg>`;
    if (cardEl) cardEl.style.visibility = 'hidden';
    await lift.animate([
      { transform: home },
      { transform: 'translateY(-8px) scale(1.05) rotate(-1.5deg)', offset: .7 },
      { transform: 'none' }
    ], { duration: 560, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' }).finished;

    // línea de "recortar por aquí"
    const pts = CB.tearLine(p.id).map(([u, v]) => [u * TW, v * TH]);
    const acc = measure(pts), L = acc[acc.length - 1];
    const svg = lift.querySelector('svg.cut');
    const [guide, glowL, edge, gap] = ['guide', 'glow', 'edge', 'gap'].map(c => svg.querySelector('.' + c));
    await tween(320, e => guide.setAttribute('points', ptsAttr(partial(pts, acc, e * L))), easeOut);
    await wait(160);

    // el corte: cuatro tijeretazos (sin tijera), cada uno abre un tramo de la línea
    const cuts = [0, .26 + rand(-.03, .03), .5 + rand(-.03, .03), .76 + rand(-.03, .03), 1];
    for (let i = 1; i < cuts.length; i++) {
      Sound.snip();
      const a = cuts[i - 1] * L, b = cuts[i] * L;
      await tween(95, e => {
        const pl = ptsAttr(partial(pts, acc, a + (b - a) * e));
        glowL.setAttribute('points', pl); edge.setAttribute('points', pl); gap.setAttribute('points', pl);
      }, easeOut);
      const tip = partial(pts, acc, b).pop();
      const f = el('flash', lift);
      const fs = 90 * sc;
      Object.assign(f.style, { width: fs + 'px', height: fs + 'px', left: tip[0] - fs / 2 + 'px', top: tip[1] - fs / 2 + 'px' });
      f.animate([{ transform: 'scale(.2)', opacity: 1 }, { transform: 'scale(1.4)', opacity: 0 }], { duration: 240, fill: 'forwards' }).finished.then(() => f.remove());
      fragments([[X + tip[0], Y + tip[1]]], sc * .55, 6, ['#efe7d6', '#fffaf0', '#e6261c']);
      const dir = i % 2 ? 1 : -1;
      lift.animate([{ transform: 'none' }, { transform: `translate(${4 * dir}px, 2px) rotate(${1.4 * dir}deg)` }, { transform: 'none' }], { duration: 150, easing: 'ease-out' });
      await wait(i === cuts.length - 1 ? 60 : 125);
    }

    // golpe: parón, destello y temblor
    await wait(90);
    lift.animate([{ filter: 'brightness(2.2) saturate(.6)' }, { filter: 'none' }], { duration: 260 });
    shake(8, 320);
    Sound.rip();

    // se rasga: dos mitades con el papel blanco asomando
    lift.innerHTML = Cards.torn(p, true, TW);
    const torn = lift.firstElementChild;
    const pa = torn.querySelector('.pa'), pb = torn.querySelector('.pb');
    // mientras está levantado las mitades se separan mucho; al volver se asientan en la pose de "roto"
    const PA_OPEN = 'translate(-6%, -10%) rotate(-10deg)', PB_OPEN = 'translate(7%, 13%) rotate(9deg)';
    const PA_REST = 'translate(-4%, -3%) rotate(-5deg)', PB_REST = 'translate(4%, 5%) rotate(4deg)';
    pa.animate([
      { transform: 'none' },
      { transform: 'translate(-2%, -4%) rotate(-3deg)', offset: .12 },
      { transform: 'translate(-7%, -13%) rotate(-12deg)', offset: .45 },
      { transform: PA_OPEN }
    ], { duration: 1100, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'forwards' });
    pb.animate([
      { transform: 'none' },
      { transform: 'translate(4%, 2%) rotate(2deg)', offset: .12 },
      { transform: 'translate(9%, 26%) rotate(14deg)', offset: .5 },
      { transform: 'translate(6.5%, 11%) rotate(8deg)', offset: .78 },
      { transform: PB_OPEN }
    ], { duration: 1300, easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'forwards' });
    fragments(pts.map(([x, y]) => [X + x, Y + y]), sc * 1.15, 44);
    setTimeout(() => fragments(pts.map(([x, y]) => [X + x, Y + y + TH * .08]), sc * .7, 16), 160);
    setTimeout(() => torn.classList.remove('fresh'), 350);
    await wait(1450);

    // vuelve a su hueco, ya roto
    dim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 480, fill: 'forwards' });
    const settle = { duration: 520, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' };
    pa.animate([{ transform: PA_OPEN }, { transform: PA_REST }], settle);
    pb.animate([{ transform: PB_OPEN }, { transform: PB_REST }], settle);
    await lift.animate([{ transform: 'none' }, { transform: home }], settle).finished;
    onLanded();
    lift.remove();
    dim.remove();
  }

  /* ---------- Efecto 2: el ganador se pinta como un grafiti ---------- */
  const HIDE = 'linear-gradient(transparent, transparent)';
  function setMask(e, v) {
    e.style.webkitMaskImage = v;
    e.style.maskImage = v;
  }
  function clearMask(e) { setMask(e, ''); }

  function roughRectPath(x, y, w, h, j) {
    const per = 2 * (w + h);
    const n = Math.max(14, Math.round(per / 16));
    const at = d => {
      d = ((d % per) + per) % per;
      if (d < w) return [x + d, y];
      if (d < w + h) return [x + w, y + d - w];
      if (d < 2 * w + h) return [x + w - (d - w - h), y + h];
      return [x, y + h - (d - 2 * w - h)];
    };
    // empieza un poco antes y se pasa de largo, como un trazo a mano
    const start = -per * .03, end = per * 1.06;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const [px, py] = at(start + (end - start) * i / n);
      pts.push([px + rand(-j, j), py + rand(-j, j)]);
    }
    return 'M' + pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' L');
  }

  function speckle(x, y, R) {
    const n = 2;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, d = R * rand(.5, 1.8);
      const s = Math.max(1.3, R * rand(.035, .1));
      const dot = el('spray-dot');
      Object.assign(dot.style, { width: s + 'px', height: s + 'px' });
      const px = x + Math.cos(a) * d - s / 2, py = y + Math.sin(a) * d - s / 2;
      dot.animate([
        { transform: `translate(${px}px,${py}px) scale(.2)`, opacity: 0 },
        { transform: `translate(${px}px,${py}px) scale(1)`, opacity: .95, offset: .06 },
        { transform: `translate(${px}px,${py}px) scale(1)`, opacity: .9, offset: .6 },
        { transform: `translate(${px}px,${py}px) scale(1)`, opacity: 0 }
      ], { duration: rand(1700, 2600), fill: 'forwards' }).finished.then(() => dot.remove());
    }
  }

  function sprayReveal(target, rect, D) {
    const w = rect.w, h = rect.h;
    const R = clamp(Math.min(w, h) * .34, 9, 74);
    const rows = Math.max(1, Math.ceil(h / (R * .95)));
    const step = R * .62;
    const blobs = [];
    for (let i = 0; i < rows; i++) {
      const yy = (i + .5) * h / rows;
      const n = Math.ceil((w + R) / step);
      for (let j = 0; j <= n; j++) {
        const xx = -R * .3 + j * step;
        blobs.push({ x: (i % 2 ? w - xx : xx) + rand(-.18, .18) * R, y: yy + rand(-.25, .25) * R, r: R * rand(.85, 1.25) });
      }
    }
    const N = blobs.length;
    blobs.forEach((b, i) => { b.t = (i / N) * D * .9; });
    let spawned = 0;
    const total = D + 150;
    return tween(total, (e, p) => {
      const now = p * total;
      while (spawned < N && blobs[spawned].t <= now) {
        const b = blobs[spawned++];
        speckle(rect.x + b.x, rect.y + b.y, R);
      }
      if (!spawned) return;
      const layers = [];
      for (let i = 0; i < spawned; i++) {
        const b = blobs[i];
        const rr = b.r * (.35 + .65 * Math.min(1, (now - b.t) / 130));
        layers.push(`radial-gradient(circle at ${b.x.toFixed(1)}px ${b.y.toFixed(1)}px, #000 ${(rr * .42).toFixed(1)}px, rgba(0,0,0,.55) ${(rr * .72).toFixed(1)}px, transparent ${rr.toFixed(1)}px)`);
      }
      setMask(target, layers.join(','));
    });
  }

  function drips(rect, sw, count) {
    const out = [];
    for (let i = 0; i < count; i++) {
      const d = el('drip');
      const dw = clamp(sw * rand(.8, 1.2), 2, 7);
      const len = clamp(rect.h * rand(.07, .2), 8, 70);
      const x = rect.x + rect.w * rand(.12, .88);
      const y = rect.y + rect.h + sw * .4;
      Object.assign(d.style, { left: x - dw / 2 + 'px', top: y + 'px', width: dw + 'px', height: '0px' });
      const head = el('', d, 'i');
      Object.assign(head.style, { width: dw * 1.7 + 'px', height: dw * 1.7 + 'px' });
      d.animate([{ height: '0px' }, { height: len * .6 + 'px', offset: .35 }, { height: len + 'px' }], { duration: rand(900, 1600), delay: rand(0, 300), easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'forwards' });
      out.push(d);
    }
    return out;
  }

  async function paint(key) {
    const g = geo.slots[key];
    const slotEl = slotsEl.querySelector(`[data-key="${key}"]`);
    if (!g || !slotEl) return;
    const compact = g.mode === 'compact';
    const target = compact ? slotEl : slotEl.querySelector('.cromo');
    const rect = compact ? { x: g.x, y: g.y, w: g.w, h: g.h } : g.card;
    const nameEl = compact ? null : slotEl.querySelector('.name, .plate');
    setMask(target, HIDE);
    if (nameEl) setMask(nameEl, HIDE);
    slotEl.classList.remove('hidden');

    const sw = clamp(rect.w / 45, 2.2, 7);
    const pad = sw * 1.2;
    const D = clamp(650 + rect.h * 1.6, 800, 1350);

    // nube de pintura
    const mist = el('spray-mist');
    const md = Math.max(rect.w, rect.h) * 1.7;
    Object.assign(mist.style, { left: rect.x + rect.w / 2 - md / 2 + 'px', top: rect.y + rect.h / 2 - md / 2 + 'px', width: md + 'px', height: md + 'px' });
    mist.animate([{ opacity: 0 }, { opacity: .7, offset: .3 }, { opacity: .45, offset: .7 }, { opacity: 0 }], { duration: D + 900, fill: 'forwards' }).finished.then(() => mist.remove());

    // contorno a mano alzada (doble trazo)
    const tag = el('tag', fx, 'div');
    tag.innerHTML = `<svg class="tag" width="${W}" height="${H}">
      <path stroke-width="${sw}" d="${roughRectPath(rect.x - pad, rect.y - pad, rect.w + 2 * pad, rect.h + 2 * pad, sw * .5)}"/>
      <path stroke-width="${sw * .55}" opacity=".7" d="${roughRectPath(rect.x - pad * 1.8, rect.y - pad * .6, rect.w + 3 * pad, rect.h + 1.6 * pad, sw * .7)}"/>
    </svg>`;
    const paths = [...tag.querySelectorAll('path')];
    Sound.spray(D / 1000 + .45);
    await Promise.all(paths.map((pth, i) => {
      const len = pth.getTotalLength();
      pth.style.strokeDasharray = len;
      pth.style.strokeDashoffset = len;
      return pth.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 380, delay: i * 120, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished;
    }));

    // relleno con espray en zigzag
    await sprayReveal(target, rect, D);
    clearMask(target);
    const ds = drips({ x: rect.x - pad, y: rect.y - pad, w: rect.w + 2 * pad, h: rect.h + 2 * pad }, sw, compact ? 1 : (rect.w > 120 ? 3 : 2));

    // el nombre se pinta de izquierda a derecha
    if (nameEl) {
      await tween(420, e => {
        const x = -15 + e * 130;
        setMask(nameEl, `linear-gradient(90deg, #000 ${x}%, transparent ${x + 15}%)`);
      });
      clearMask(nameEl);
    }

    // la pintura de apoyo se desvanece y queda el cromo limpio
    setTimeout(() => {
      [tag, ...ds].forEach(n => n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, fill: 'forwards' }).finished.then(() => n.remove()));
    }, 1300);
    await wait(500);
  }

  /* ---------- La carta siguiente se da la vuelta y muestra al ganador ----------
     Gira en dos mitades: el dorso hasta ponerse de canto (90°) y, ya de canto, se cambia por el cromo
     del ganador, que termina el giro con un pequeño rebote. Luego destello y aparece el nombre. */
  async function flip(key) {
    const g = geo.slots[key];
    const slotEl = slotsEl.querySelector(`[data-key="${key}"]`);
    const back = slotEl && slotEl.querySelector(':scope > .flip-back');
    const front = back && back.nextElementSibling;
    if (!g || !back || !front) return;
    const P = `perspective(${Math.round(g.card.w * 4.5)}px)`;
    Sound.whoosh();
    await back.animate([
      { transform: `${P} rotateY(0deg) scale(1)` },
      { transform: `${P} translateY(-4%) rotateY(90deg) scale(1.1)` }
    ], { duration: 320, easing: 'cubic-bezier(.55, 0, .85, .4)', fill: 'forwards' }).finished;
    back.remove();
    front.style.display = '';
    front.classList.add('shine-now');
    await front.animate([
      { transform: `${P} translateY(-4%) rotateY(-90deg) scale(1.1)` },
      { transform: `${P} rotateY(0deg) scale(1)` }
    ], { duration: 520, easing: 'cubic-bezier(.2, .9, .3, 1.25)' }).finished;
    setTimeout(() => front.classList.remove('shine-now'), 1100);

    // nombre (o placa del campeón) tras el giro
    const label = slotEl.querySelector(':scope > .name, :scope > .plate');
    if (label) {
      if (label.dataset.reveal) {
        label.textContent = label.dataset.reveal;
        delete label.dataset.reveal;
        label.style.fontSize = g.font + 'px';
        fitNames([label]);
      }
      await label.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
        { duration: 320, easing: 'ease-out', fill: 'forwards' }).finished;
      label.style.opacity = '';
    }
    await wait(250);
  }

  /* ---------- Campeón ---------- */
  async function celebrate(p) {
    const box = el('champion-fx');
    box.innerHTML = `<div class="backdrop"></div><div class="arc"></div>
      <div class="label">CAMPEÓN</div>
      <div class="card">${Cards.cromo(p, 450)}</div>
      <div class="nm"><span>${esc(p.name)}</span></div>`;
    box.querySelector('.backdrop').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, fill: 'both' });
    box.querySelector('.arc').animate([{ transform: 'translate(-50%,-50%) scale(.2)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }], { duration: 900, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'both' });
    box.querySelector('.label').animate([{ transform: 'scale(2)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 500, delay: 300, easing: 'cubic-bezier(.3,1.4,.5,1)', fill: 'both' });
    box.querySelector('.card').animate([{ transform: 'translateX(-50%) translateY(80px) scale(.7)', opacity: 0 }, { transform: 'translateX(-50%)', opacity: 1 }], { duration: 700, delay: 150, easing: 'cubic-bezier(.2,1.2,.4,1)', fill: 'both' });
    box.querySelector('.nm').animate([{ transform: 'translateY(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 500, delay: 700, fill: 'both' });
    Sound.horn();
    setTimeout(() => { Sound.thud(); Sound.crowd(); }, 450);
    setTimeout(() => {
      const ring = [];
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        ring.push([960 + Math.cos(a) * 240, 550 + Math.sin(a) * 320]);
      }
      fragments(ring, 1.2, 70, ['#e6261c', '#e6261c', '#ece4d4', '#ffffff']);
    }, 600);
    await wait(PREVIEW ? 3000 : 6000);
    await box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, fill: 'forwards' }).finished;
    box.remove();
  }

  /* ---------- Escena de show (un artista entre batallas) ----------
     Tapa el cuadro con el cartel del artista en el centro y, por detrás, un fondo que acompaña sin
     quitarle el sitio: su nombre pasando en filas (una palabra rellena, otra hueca) y unos rayos de
     luz que salen de detrás del cartel y giran despacio. Nada más: ni arco ni adornos alrededor.
     La onda solo sale una vez, con el golpe de la entrada. Los shows están en CB.SHOWS. */
  const showEl = $('#show');
  const ROW_H = 200;
  // carteles cargados y descodificados desde el principio: al sacarlos no hay parpadeo
  const posters = {};
  CB.SHOWS.forEach(s => {
    const im = new Image();
    im.alt = s.name;
    im.src = s.img;
    if (im.decode) im.decode().catch(() => {});
    posters[s.id] = im;
  });

  function buildShow(show) {
    showEl.className = 'tema-' + show.tema + (show.letra ? ' letra-' + show.letra : '');
    showEl.hidden = false;
    showEl.innerHTML = `<div class="show-in">
      <div class="rows"></div>
      <div class="cartel">
        <div class="float"><div class="papel"></div></div>
      </div>
      <div class="directo"><i></i>Show en directo</div>
      <div class="firma">effects by <img src="giga109.svg" alt="giga109"></div>
    </div>`;
    showEl.querySelector('.papel').appendChild(posters[show.id]);
    layoutRows(show);
  }

  // Filas con el nombre pasando, calculadas para el ancho real de la ventana
  function layoutRows(show) {
    const rows = showEl.querySelector('.rows');
    if (!rows || !show) return;
    const vw = Math.max(W, innerWidth / scale), vh = Math.max(H, innerHeight / scale);
    // el bloque va girado 5°: se hace más grande que la ventana para que no asomen las esquinas
    const RW = Math.ceil(vw + vh * .09 + 240), n = Math.ceil((vh + vw * .09 + 60) / ROW_H);
    Object.assign(rows.style, { width: RW + 'px', height: n * ROW_H + 'px' });
    const unit = `<span class="s">${esc(show.name)}</span><span class="o">${esc(show.name)}</span>`;
    rows.innerHTML = Array.from({ length: n }, () =>
      `<div class="row"><div class="track"><div class="g">${unit}</div></div></div>`).join('');
    // Las filas van giradas 5°: lo que cuenta para que no vibren es su avance en horizontal (cos 5°).
    // Cada fila va a la velocidad "limpia" más cercana a la suya (píxeles enteros por fotograma),
    // su grupo mide píxeles enteros y arranca en un fotograma exacto.
    const COS = Math.cos(5 * Math.PI / 180);
    rows.querySelectorAll('.track').forEach((track, i) => {
      const g = track.firstElementChild;
      g.innerHTML = unit.repeat(Math.max(1, Math.ceil(RW / Math.max(1, g.offsetWidth))));
      const gw = cleanWidth(g.offsetWidth + 1, COS);
      // ancho MÍNIMO, no fijo: si el texto llegara a medir más (p. ej. otra letra al cargar), el grupo
      // crece y nunca se monta sobre el siguiente
      g.style.minWidth = gw + 'px';
      const speed = cleanSpeed([64, 96, 52, 82][i % 4], COS);             // px por segundo, distinto en cada fila
      const dur = Math.max(1, gw / speed);
      track.innerHTML = g.outerHTML + g.outerHTML;
      Object.assign(track.style, {
        animationDuration: dur.toFixed(4) + 's',
        animationDirection: i % 2 ? 'reverse' : 'normal',
        animationDelay: (-Math.round(((i * 7.3) % dur) * hz) / hz).toFixed(4) + 's'   // cada fila arranca en un punto distinto
      });
    });
  }

  /* ---------- Presentación de una batalla (muro de grafiti) ----------
     Antes de empezar una batalla el editor la "presenta": en vez del cuadro sale una pared de
     ladrillo con los dos cromos pegados con cinta, el VS a espray y los nombres firmados debajo.
     Usa la misma capa que los shows (#show) con la clase .vs. */
  /* Chorretones de pintura del VS. x, y = de dónde sale cada uno, medido desde el centro del VS (tiene
     que caer dentro de la letra); w = grosor del hilo; len = cuánto baja; gota = radio de la gota del
     final; sway = vaivén del hilo en px (casi recto). */
  const VS_DRIPS = [
    { x: -172, y: 96,  w: 15, len: 226, gota: 12,  sway: 1.2 },
    { x: -148, y: 132, w: 10, len: 72,  gota: 8,   sway: .6 },
    { x: -112, y: 84,  w: 11, len: 150, gota: 9,   sway: 1 },
    { x: 14,   y: 92,  w: 17, len: 304, gota: 14,  sway: 1.5 },
    { x: 64,   y: 100, w: 10, len: 64,  gota: 8,   sway: .4 },
    { x: 120,  y: 78,  w: 12, len: 158, gota: 9.5, sway: 1 },
    { x: 198,  y: 46,  w: 14, len: 212, gota: 11,  sway: 1.3 }
  ];
  // caja de la tinta (letras + chorretones) alrededor del centro del VS; igual que .tinta en pantalla.css
  const VS_BOX = { w: 1040, h: 820, cx: 520, cy: 330 };
  const VS_ROT = { a: -3.5, b: 3 };   // giro de cada cromo pegado (igual que en pantalla.css)
  // Tamaño del VS entero (letras, chorretones y motas a la vez, desde su centro): 1 = el tamaño original
  const VS_SCALE = .85;

  /* Contorno de un chorretón cuando lleva `len` px recorridos: sale ancho de la letra, se estrecha en
     un hilo que adelgaza al bajar y acaba en una gota con forma de lágrima. Mientras es corto es solo
     la gota asomando; el hilo aparece al estirarse. (El filtro #vs-goo lo funde luego con la letra.) */
  function dripPath(sp, len) {
    if (len < 1) return '';
    const cx = VS_BOX.cx + sp.x, top = VS_BOX.cy + sp.y;
    const rb = Math.min(sp.gota, Math.max(sp.w * .6, len * .45));   // la gota crece hasta su tamaño
    const tearLen = rb * 2.7, neck = Math.min(30, len * .45);
    const n = Math.max(10, Math.ceil(len / 3));
    const L = [], R = [];
    for (let i = 0; i <= n; i++) {
      const yy = len * i / n, d = len - yy;
      let hw = (sp.w / 2) * (1 - .32 * yy / len);                          // el hilo adelgaza al bajar
      if (yy < neck) hw += sp.w * .85 * Math.pow(1 - yy / neck, 2.4);      // arriba se abre hacia la letra
      if (d < tearLen) {                                                   // la lágrima del final
        const u = 1 - d / tearLen;                                         // 0 = donde empieza la gota, 1 = la punta
        const tear = rb * Math.pow(Math.sin(Math.PI * Math.pow(u, 1.8)), .6);
        hw = Math.hypot(hw * (1 - Math.pow(u, 4)), tear);
      }
      const off = sp.sway * Math.sin(yy / 55 + sp.x) * Math.min(1, yy / 50);
      L.push((cx + off - hw).toFixed(1) + ' ' + (top + yy).toFixed(1));
      R.push((cx + off + hw).toFixed(1) + ' ' + (top + yy).toFixed(1));
    }
    return 'M' + L.join('L') + 'L' + R.reverse().join('L') + 'Z';
  }
  // cómo baja: primero se forma la gota (casi quieta), luego cae deprisa y se va frenando hasta pararse
  const easeDrip = t => t < .16 ? .07 * Math.pow(t / .16, 2) : .07 + .93 * (1 - Math.pow(1 - (t - .16) / .84, 3));

  function buildVs(st, sc) {
    showEl.className = 'vs';
    showEl.hidden = false;
    const last = sc.r === CB.rounds(st.size) - 1;
    const ronda = last ? 'LA FINAL' : `${CB.roundName(st, sc.r)} — BATALLA ${sc.m + 1}`;
    const cinta = '<i class="t1"></i><i class="t2"></i><i class="t3"></i><i class="t4"></i>';
    // motas de espray alrededor del VS: siempre las mismas (semilla fija)
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let motas = '';
    for (let i = 0; i < 70; i++) {
      const a = rnd() * Math.PI * 2, r = 210 + rnd() * rnd() * 330, s = (3 + rnd() * rnd() * 20).toFixed(1);
      motas += `<i class="mota" style="left:${(Math.cos(a) * r * 1.15).toFixed(0)}px;top:${(Math.sin(a) * r * .8).toFixed(0)}px;width:${s}px;height:${s}px;opacity:${(.35 + rnd() * .6).toFixed(2)}"></i>`;
    }
    // (el 300 de los cromos solo fija el tamaño de las iniciales de quien no tiene foto; el ancho lo pone el CSS)
    const chorros = `<svg class="chorros" width="${VS_BOX.w}" height="${VS_BOX.h}" viewBox="0 0 ${VS_BOX.w} ${VS_BOX.h}" aria-hidden="true">${
      VS_DRIPS.map(sp => `<path d="${dripPath(sp, sp.len)}"/>`).join('')}</svg>`;
    // rótulo del que rapea: un trozo de cinta escrito a mano; solo se ve en el cromo que tiene el turno
    const micro = '<b class="micro"><span class="mic3d"></span>Al micro</b>';
    vsTurn = null;   // la escena se monta sin turno; applyTurn() lo pone después si el estado lo trae
    showEl.innerHTML = `<div class="muro"></div><div class="luz"></div>
      <div class="show-in">
        <div class="foco a"></div><div class="foco b"></div>
        <div class="plantilla">${esc(ronda)}</div>
        <div class="garabato g1">${esc(st.info.title)}</div>
        <div class="pegado a">${Cards.cromo(sc.a, 300)}${cinta}${micro}</div>
        <div class="pegado b">${Cards.cromo(sc.b, 300)}${cinta}${micro}</div>
        <div class="spray" style="transform:scale(${VS_SCALE})"><span class="mist">VS</span><div class="tinta"><span class="ink">VS</span>${chorros}</div>${motas}</div>
        <div class="firmaTag a"><span>${esc(sc.a.name)}</span></div>
        <div class="firmaTag b"><span>${esc(sc.b.name)}</span></div>
        <div class="firma">effects by <img src="giga109.svg" alt="giga109"></div>
      </div>`;
    // los nombres largos encogen hasta caber en su hueco
    showEl.querySelectorAll('.firmaTag').forEach(t => {
      const w = t.firstElementChild.offsetWidth, max = 620;
      if (w > max) t.style.fontSize = Math.max(40, Math.floor(124 * max / w)) + 'px';
    });
  }

  // Entrada de la batalla: los dos cromos se pegan de un manotazo, el VS se pinta a espray con sus
  // chorretones y los nombres se firman debajo. Se lanza con la cortinilla todavía tapando; los
  // tiempos (ms) cuentan desde ese momento.
  async function enterVs() {
    const q = s => showEl.querySelector(s), qa = s => [...showEl.querySelectorAll(s)];
    const root = q('.show-in');
    const alive = () => root.isConnected;   // false si se cambió de escena mientras tanto
    const back = { fill: 'backwards' };
    const t0 = performance.now();
    const at = ms => wait(Math.max(0, ms - (performance.now() - t0)));   // espera hasta ese instante de la entrada
    // barrido de pintura: descubre el elemento de izquierda a derecha
    const sweep = (els, ms, deg = 90, each) => tween(ms, t => {
      const x = -16 + t * 132;
      els.forEach(e => setMask(e, `linear-gradient(${deg}deg, #000 ${x}%, transparent ${x + 16}%)`));
      if (each) each(t);
    }).then(() => els.forEach(clearMask));

    const SLAP = { a: 380, b: 800 }, D = 300;   // cuándo sale cada cromo y lo que tarda en llegar a la pared
    const VS_T = 1320, VS_D = 720;              // cuándo empieza a pintarse el VS y lo que tarda
    const SIGN = { a: 2150, b: 2450 };          // cuándo se firma cada nombre

    // lo pintado empieza sin pintar
    const plantilla = q('.plantilla'), vs = qa('.spray span');
    [plantilla, ...vs, ...qa('.firmaTag')].forEach(e => setMask(e, HIDE));

    // los cromos: llegan girando desde fuera, rebotan un poco al pegarse y luego salta la cinta
    for (const side of ['a', 'b']) {
      const pg = q('.pegado.' + side), dir = side === 'a' ? -1 : 1, rot = VS_ROT[side];
      pg.animate([
        { transform: `translate(${dir * 130}px, -50px) rotate(${rot + dir * 14}deg) scale(1.55)`, opacity: 0, easing: 'cubic-bezier(.6, 0, .9, .5)' },
        { transform: `rotate(${rot - dir * 1.2}deg) scale(.97)`, opacity: 1, offset: .75, easing: 'cubic-bezier(.2, .9, .3, 1)' },
        { transform: `rotate(${rot}deg)`, opacity: 1 }
      ], { duration: D, delay: SLAP[side], ...back });
      pg.querySelectorAll('i').forEach((t, i) => t.animate([{ opacity: 0, scale: '1.6' }, { opacity: 1, scale: '1' }],
        { duration: 130, delay: SLAP[side] + D + 40 + i * 55, easing: 'ease-out', ...back }));
    }
    // motas del VS; los chorretones empiezan sin salir (bajan cuando se pinta el VS, más abajo)
    qa('.mota').forEach((m, i) => m.animate([{ opacity: 0, scale: '.2' }, { opacity: m.style.opacity, scale: '1' }],
      { duration: 150, delay: VS_T + ((i * 37) % 100) / 100 * VS_D, ...back }));
    const chorros = qa('.chorros path');
    chorros.forEach(p => p.setAttribute('d', ''));
    // las firmas sueltas y la firma de giga109, al final
    [...qa('.garabato'), q('.firma')].forEach((g, i) => g.animate([{ opacity: 0 }, { opacity: 1 }],
      { duration: 450, delay: SIGN.b + 350 + i * 120, ...back }));

    wait(VS_T - 640).then(() => { if (alive()) Sound.shake(.62); });   // el bote, agitándose justo antes del VS
    await at(260);                      // la cortinilla empieza a retirarse: sale el rótulo de la ronda
    if (!alive()) return;
    Sound.bell();                       // campana de combate…
    Sound.dj();                         // …y, a la vez, el scratch de DJ
    sweep([plantilla], 420);
    for (const side of ['a', 'b']) {    // golpe de cada cromo al pegarse
      await at(SLAP[side] + D * .75);
      if (!alive()) return;
      Sound.thud();
      shake(side === 'a' ? 6 : 7, 250);
    }
    await at(VS_T);                     // el VS, de un trazo de espray con sus salpicaduras
    if (!alive()) return;
    Sound.spray(VS_D / 1000 + .3);
    // cada chorretón empieza a bajar cuando el trazo de espray pasa por encima de él; los largos tardan más
    chorros.forEach((p, i) => {
      const sp = VS_DRIPS[i];
      wait(VS_D * (.2 + .7 * (sp.x + 330) / 660)).then(() => {
        if (alive()) tween(900 + sp.len * 6.5, e => p.setAttribute('d', dripPath(sp, sp.len * e)), easeDrip);
      });
    });
    let dots = 0;
    await sweep(vs, VS_D, 100, t => {
      while (dots < t * 16) {
        dots++;
        speckle(W / 2 + (-330 + t * 660 + rand(-40, 40)) * VS_SCALE, 410 + rand(-200, 190) * VS_SCALE, 62 * VS_SCALE);
      }
    });
    for (const side of ['a', 'b']) {    // los dos nombres, firmados uno detrás de otro
      await at(SIGN[side]);
      if (!alive()) return;
      Sound.spray(.5);
      sweep([q('.firmaTag.' + side)], 360);
    }
    await at(SIGN.b + 700);
  }

  /* ---------- Turno: quién rapea en la batalla presentada ----------
     El editor marca quién tiene el turno (state.vsTurn). Al que lo coge se le despegan los celos, su
     cromo se endereza y se adelanta con un foco detrás, y se le pega el rótulo "AL MICRO"; el rival se
     queda pegado y apagado. Al soltarlo, el cromo vuelve torcido a la pared y se le pegan otra vez. */
  let vsTurn = null;                              // el turno que muestra ahora la pantalla: 0 (izquierda), 1 (derecha) o null
  const VS_SIDES = ['a', 'b'];
  const VS_ON = 'translateY(-10px) scale(1.1)';   // postura del cromo del que rapea (igual que .pegado.on en pantalla.css)

  // Los celos se levantan de uno en uno y caen; después el cromo se endereza y se le pega el rótulo
  async function peelCard(side) {
    const pg = showEl.querySelector('.pegado.' + side);
    if (!pg) return;
    const rot = VS_ROT[side];
    const tapes = [...pg.querySelectorAll('i')];
    const GAP = 95;                               // ms entre un celo y el siguiente
    tapes.forEach((t, i) => {
      const s = i % 2 ? 1 : -1;                   // hacia qué lado gira al caer
      // con translate / rotate / scale sueltos, el giro propio de cada celo (su transform) se conserva
      t.animate([
        { visibility: 'visible', translate: '0 0', rotate: '0deg', scale: '1', opacity: 1, easing: 'ease-out' },
        { visibility: 'visible', translate: '0 -9px', rotate: `${s * 12}deg`, scale: '1.14', opacity: 1, offset: .2, easing: 'cubic-bezier(.5, 0, .9, .6)' },
        { visibility: 'visible', translate: `${s * 36}px 620px`, rotate: `${s * 110}deg`, scale: '1', opacity: 0 }
      ], { duration: 760, delay: i * GAP, fill: 'backwards' });
      wait(i * GAP).then(() => Sound.peel());
    });
    const T = tapes.length * GAP + 120;           // el cromo espera a que suelten los celos
    pg.animate([
      { transform: `rotate(${rot}deg)`, easing: 'cubic-bezier(.3, 0, .2, 1)' },
      { transform: `translateY(-14px) scale(1.13) rotate(${-rot * .35}deg)`, offset: .7, easing: 'ease-out' },
      { transform: VS_ON }
    ], { duration: 460, delay: T, fill: 'backwards' });
    pg.querySelector('.micro').animate(
      [{ visibility: 'visible', opacity: 0, scale: '1.8' }, { visibility: 'visible', opacity: 1, scale: '1' }],
      { duration: 170, delay: T + 430, easing: 'cubic-bezier(.3, 1.3, .5, 1)', fill: 'backwards' });
    wait(T).then(() => Sound.whoosh());
    wait(T + 430).then(() => Sound.thud());
    await wait(T + 620);
  }

  // El cromo vuelve torcido a la pared y los celos se pegan otra vez de un manotazo
  async function restickCard(side) {
    const pg = showEl.querySelector('.pegado.' + side);
    if (!pg) return;
    const rot = VS_ROT[side];
    pg.animate([
      { transform: VS_ON, easing: 'cubic-bezier(.5, 0, .8, .5)' },
      { transform: `rotate(${rot * 1.35}deg) scale(.985)`, offset: .72, easing: 'ease-out' },
      { transform: `rotate(${rot}deg)` }
    ], { duration: 320 });
    pg.querySelector('.micro').animate(
      [{ visibility: 'visible', opacity: 1 }, { visibility: 'visible', opacity: 0 }], { duration: 140 });
    [...pg.querySelectorAll('i')].forEach((t, i) => {
      t.animate([{ opacity: 0, scale: '1.6' }, { opacity: 1, scale: '1' }],
        { duration: 130, delay: 250 + i * 60, easing: 'ease-out', fill: 'backwards' });
      wait(250 + i * 60).then(() => Sound.stick());
    });
    await wait(250 + 4 * 60 + 150);
  }

  // Deja en pantalla el turno que diga el estado (solo si la escena es una batalla presentada)
  async function applyTurn(st, { instant = false } = {}) {
    const sc = CB.scene(st);
    if (!sc || sc.kind !== 'vs' || sc.key !== sceneId) return;
    const turn = sc.turn, prev = vsTurn;
    if (turn === prev) return;
    vsTurn = turn;
    VS_SIDES.forEach((side, i) => {
      const on = turn === i, off = turn !== null && !on;
      const pg = showEl.querySelector('.pegado.' + side), name = showEl.querySelector('.firmaTag.' + side);
      pg.classList.toggle('on', on);
      pg.classList.toggle('off', off);
      name.classList.toggle('on', on);
      name.classList.toggle('off', off);
      showEl.querySelector('.foco.' + side).classList.toggle('on', on);
    });
    if (instant) return;
    const jobs = [];
    if (prev !== null) jobs.push(restickCard(VS_SIDES[prev]));
    // si hay relevo, el que entra empieza un momento después de que el otro suelte
    if (turn !== null) jobs.push(wait(prev !== null ? 180 : 0).then(() => peelCard(VS_SIDES[turn])));
    await Promise.all(jobs);
  }

  // Cortinilla: una banda cruza la ventana; cuando lo tapa todo se cambia de escena debajo.
  // variant = clase extra ('papel' para la presentación de batalla; sin ella, la roja de los shows)
  async function wipe(onCovered, variant = '') {
    const w = document.createElement('div');
    w.className = 'wipe' + (variant ? ' ' + variant : '');
    stage.insertBefore(w, $('#ticker'));
    const ease = 'cubic-bezier(.7, 0, .3, 1)', SK = 'skewX(-10deg)';
    Sound.scratch();
    await w.animate([{ transform: `translateX(-112%) ${SK}` }, { transform: `translateX(0) ${SK}` }],
      { duration: 430, easing: ease, fill: 'forwards' }).finished;
    try { onCovered(); } catch (e) { console.error(e); }
    await wait(90);
    await w.animate([{ transform: `translateX(0) ${SK}` }, { transform: `translateX(112%) ${SK}` }],
      { duration: 430, easing: ease, fill: 'forwards' }).finished;
    w.remove();
  }

  // Entrada del show: el fondo se despliega y el cartel cae de golpe (temblor, destello y papelitos).
  // Se lanza con la cortinilla todavía tapando; los tiempos cuentan desde ese momento.
  async function enterShow() {
    const q = s => showEl.querySelector(s);
    const cartel = q('.cartel'), papel = q('.papel');
    const back = { fill: 'backwards' };
    Sound.dj();   // scratch de DJ al empezar el show (el mismo de las batallas, aquí sin campana)
    showEl.querySelectorAll('.row').forEach((row, i) => row.animate(
      [{ transform: `translateX(${i % 2 ? 340 : -340}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 700, delay: 160 + i * 60, easing: 'cubic-bezier(.2, .8, .2, 1)', ...back }));

    const T0 = 330, D = 520, HIT = T0 + D * .62;   // HIT = el momento en que el cartel toca
    const base = 'translate(-50%, -50%)';
    cartel.animate([
      { transform: `${base} translateY(-70px) scale(1.75) rotate(-12deg)`, opacity: 0, easing: 'cubic-bezier(.6, 0, .9, .5)' },
      { transform: `${base} scale(.955) rotate(-1deg)`, opacity: 1, offset: .62, easing: 'cubic-bezier(.2, .9, .3, 1)' },
      { transform: `${base} scale(1.02) rotate(-2.4deg)`, opacity: 1, offset: .82 },
      { transform: `${base} rotate(-2deg)`, opacity: 1 }
    ], { duration: D, delay: T0, ...back });
    [q('.directo'), q('.firma')].forEach(n => n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: HIT + 250, ...back }));

    await wait(HIT);
    if (!papel.isConnected) return;   // se cambió de escena mientras tanto
    Sound.thud();
    shake(11, 380);
    papel.animate([{ filter: 'brightness(2.1) saturate(.7)' }, { filter: 'none' }], { duration: 320 });
    // papelitos desde el borde del cartel y una onda que sale del golpe
    const cs = getComputedStyle(showEl);
    const cx = W / 2, cy = parseFloat(cs.getPropertyValue('--cy')) || 502;
    const w = papel.offsetWidth, h = papel.offsetHeight, pts = [];
    for (let i = 0; i < 44; i++) {
      const d = (i / 44) * 2 * (w + h);
      pts.push(d < w ? [cx - w / 2 + d, cy - h / 2]
        : d < w + h ? [cx + w / 2, cy - h / 2 + d - w]
        : d < 2 * w + h ? [cx + w / 2 - (d - w - h), cy + h / 2]
        : [cx - w / 2, cy + h / 2 - (d - 2 * w - h)]);
    }
    fragments(pts, 1.5, 70, ['#e6261c', '#e6261c', '#ece4d4', '#ece4d4', '#0b0a0a']);
    const shock = el('shock');
    const sd = Math.max(w, h) * .9;
    Object.assign(shock.style, { left: cx - sd / 2 + 'px', top: cy - sd / 2 + 'px', width: sd + 'px', height: sd + 'px' });
    shock.animate([{ transform: 'scale(.55)', opacity: .85 }, { transform: 'scale(2.3)', opacity: 0 }],
      { duration: 700, easing: 'cubic-bezier(.2, .7, .3, 1)', fill: 'forwards' }).finished.then(() => shock.remove());
    await wait(700);
  }

  // Pone en pantalla la escena que diga el estado: un show, la presentación de una batalla, la caja del
  // sorteo o el cuadro
  async function applyScene(st, { instant = false } = {}) {
    const next = CB.scene(st);
    const id = next ? next.key : null;
    if (id === sceneId) return;
    const kind = next ? next.kind : null;
    const fromDraw = sceneId === 'draw';
    let entered = null;
    const swap = () => {
      sceneId = id;   // se apunta al cambiar de verdad: si la cortinilla fallara, el siguiente aviso lo reintenta
      sceneShow = kind === 'show' ? next.show : null;
      // la caja del sorteo no tapa el cartel entero: el título y la cinta se quedan detrás
      stage.classList.toggle('en-show', !!next && kind !== 'draw');
      stage.classList.toggle('en-sorteo', kind === 'draw');
      if (kind !== 'draw') Caja.hide();
      if (kind === 'vs') {
        buildVs(st, next);
        if (!instant) entered = enterVs();
      } else if (kind === 'show') {
        buildShow(next.show);
        if (!instant) entered = enterShow();
      } else {
        showEl.hidden = true;
        showEl.innerHTML = '';
        if (kind === 'draw') {
          drawBuilt = buildDraw(st, instant);
          if (!instant) entered = enterDraw(st);
        } else if (!instant && !fromDraw) {
          // el cuadro vuelve a aparecer mientras se retira la cortinilla
          poster.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }],
            { duration: 520, delay: 120, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' });
        }
      }
    };
    if (instant) { swap(); return; }
    // la caja cae sobre el cuadro, sin cortinilla…
    if (kind === 'draw' && !sceneId) { swap(); await entered; return; }
    // …y si se quita sin sortear, se va por abajo y el cuadro vuelve a su sitio
    if (!next && fromDraw) { await Caja.leave(); swap(); return; }
    await wipe(swap, kind === 'vs' ? 'papel' : '');
    if (entered) await entered;
  }

  /* ---------- Sorteo: la caja de cartón (js/sorteo.js) ----------
     Con "Sorteo" en el editor, el cuadro se aparta y cae una caja de cartón; dentro van cayendo
     papelitos con el nombre de cada participante escrito a boli. Con "¡Sortear!" la caja se cierra,
     se agita y, ya con el cuadro detrás (la primera ronda boca abajo y sin nombres), saca los papeles
     de dos en dos, un cruce cada vez: cada papel vuela a su hueco y el cromo se da la vuelta. */
  const drawEl = $('#sorteo');
  const DRAW_AT = { x: 960, y: 600, s: 1 };   // la caja, en grande, esperando el sorteo
  // mientras se sortea, algo más pequeña para que se vea el cuadro alrededor (con 2, encima del campeón)
  const drawSpot = size => size === 2 ? { x: 960, y: 650, s: .56 } : { x: 960, y: 615, s: .84 };
  let drawBuilt = Promise.resolve();

  // Saca la caja: ya llena (al recargar o con la ventana oculta) o vacía y escondida, para enterDraw
  function buildDraw(st, instant) {
    return Caja.show(drawEl, st.participants, { at: DRAW_AT, filled: instant, hidden: !instant, fecha: st.info.ml || '' });
  }
  // Entrada: el cuadro se aparta, la caja cae (temblor y polvo de cartón) y se llena de papeles
  async function enterDraw(st) {
    await drawBuilt;
    await wait(380);
    if (sceneId !== 'draw') return;
    await Caja.dropIn(() => {
      shake(10, 380);
      fragments(Caja.bottomEdge(28), .9, 36, ['#b98a52', '#c99d66', '#8e6539', '#d9cfbb']);
    });
    await wait(150);
    await Caja.fill(st.participants);
  }
  // Si cambian los participantes con la caja en pantalla, los papeles de dentro se cambian (sin animación)
  function syncDraw(st) {
    if (sceneId === 'draw' && !Caja.holds(st.participants)) drawBuilt = buildDraw(st, true);
  }

  // dónde aterriza el papel de un hueco: encima de su fila (o de su carta) y de su ancho
  function slotTarget(key) {
    const g = geo.slots[key];
    if (g.mode === 'compact') return { x: g.x + g.w / 2, y: g.y + g.h / 2, w: g.w * .96 };
    return { x: g.card.x + g.card.w / 2, y: g.card.y + g.card.h / 2, w: Math.min(g.card.w * 1.25, 300) };
  }
  // El papel llega a su hueco: el participante entra boca abajo y su carta se da la vuelta mientras el papel se va
  async function land(st, key, id) {
    const g = geo.slots[key];
    const old = slotsEl.querySelector(`[data-key="${key}"]`);
    if (!g || !old) { Caja.drop(id); return; }
    Sound.paperSlap();
    const tmp = document.createElement('div');
    tmp.innerHTML = slotHTML(st, g, key, { faceDown: key });
    const slot = tmp.firstElementChild;
    old.replaceWith(slot);
    fitNames(slot.querySelectorAll(':scope > .name, :scope > .plate'));
    slot.animate([{ transform: 'scale(1.07)' }, { transform: 'none' }], { duration: 280, easing: 'ease-out' });
    setTimeout(() => Caja.drop(id), 110);
    await flip(key);
  }

  // "¡Sortear!": la caja se cierra, se agita y va formando el cuadro de la primera ronda
  async function playDraw(st) {
    await drawBuilt;
    // si la caja no estaba en pantalla (o tiene otros papeles), aparece ya llena
    if (sceneId !== 'draw' || !Caja.holds(st.participants)) {
      showEl.hidden = true;
      showEl.innerHTML = '';
      stage.classList.remove('en-show');
      stage.classList.add('en-sorteo');
      sceneId = 'draw';
      sceneShow = null;
      await (drawBuilt = buildDraw(st, true));
      await wait(600);
    }
    try {
      await Caja.close();
      await wait(160);
      await Caja.shake(() => shake(8, 320));
      await wait(260);
      // detrás aparece el cuadro, con la primera ronda boca abajo, y la caja se hace a un lado (más pequeña)
      render(st, { blank: true });
      stage.classList.remove('en-sorteo');
      await Caja.moveTo(drawSpot(st.size), 750);
      await Caja.open();
      await wait(220);
      // un cruce cada vez (sus dos papeles a la vez), alternando el lado izquierdo y el derecho;
      // los primeros se enseñan con calma y luego coge ritmo
      const n = st.size >> 1, half = Math.max(1, n >> 1), order = [];
      for (let i = 0; i < half; i++) { order.push(i); if (half + i < n) order.push(half + i); }
      const landings = [];
      for (let i = 0; i < order.length; i++) {
        const m = order[i];
        const gap = Math.max(st.size > 16 ? 520 : 650, 1400 - i * 140);
        const hold = clamp(gap - 480, 140, 750);
        for (const j of [0, 1]) {
          const s = 2 * m + j, key = '0-' + s, p = st.participants[s];
          if (!p) continue;
          landings.push(Caja.drawOut(p.id, slotTarget(key), j ? 1 : -1, { hold }).then(() => land(st, key, p.id)));
        }
        await wait(gap);
      }
      await Promise.all(landings);
      await wait(700);
      await Caja.leave();
    } finally {
      Caja.hide();
      stage.classList.remove('en-sorteo');
      sceneId = null;
    }
  }

  /* ---------- Cámara: acercarse a un cruce ----------
     Al marcar un ganador, el cuadro se acerca al cruce para que se vea bien a quién se elimina y
     quién pasa de ronda; al terminar vuelve a la vista completa. Se mueven a la vez el cuadro y la
     capa de efectos (la franja de patrocinadores se queda quieta). */
  const CAM_REST = { x: 0, y: 0, s: 1 };
  let cam = CAM_REST, camAnims = [];
  const camCss = c => `translate(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px) scale(${c.s.toFixed(4)})`;
  // deja la cámara en un encuadre, sin animación
  function camSet(c) {
    camAnims.forEach(a => a.cancel());
    camAnims = [];
    cam = c;
    for (const e of [poster, fx]) e.style.transform = c === CAM_REST ? '' : camCss(c);
  }
  // lleva la cámara a un encuadre en `ms` milisegundos
  async function camTo(c, ms) {
    const from = camCss(cam);
    camSet(c);   // el encuadre final queda puesto; la animación corre por encima hasta llegar a él
    camAnims = [poster, fx].map(e => e.animate([{ transform: from }, { transform: camCss(c) }],
      { duration: ms, easing: 'cubic-bezier(.65, 0, .25, 1)' }));
    await Promise.all(camAnims.map(a => a.finished.catch(() => {})));
  }
  // Encuadre para ver de cerca un cruce: sus dos cromos y el hueco de la ronda siguiente, centrados
  // en la zona libre de la pantalla (por encima de la franja)
  function matchFrame(r, m) {
    const boxes = [r + '-' + 2 * m, r + '-' + (2 * m + 1), (r + 1) + '-' + m].map(key => geo.slots[key]).filter(Boolean);
    if (!boxes.length) return CAM_REST;
    const x0 = Math.min(...boxes.map(g => g.x)), x1 = Math.max(...boxes.map(g => g.x + g.w));
    const y0 = Math.min(...boxes.map(g => g.y)), y1 = Math.max(...boxes.map(g => g.y + (g.h || g.card.h)));
    const viewH = H - 76;   // sin la franja de abajo
    const s = clamp(Math.min(W * .6 / (x1 - x0), viewH * .68 / (y1 - y0)), 1.25, 2.5);
    // (el cuadro escala desde su centro) el centro del cruce va al centro de la zona libre
    return { s, x: -s * ((x0 + x1) / 2 - W / 2), y: viewH / 2 - H / 2 - s * ((y0 + y1) / 2 - H / 2) };
  }

  /* ---------- Secuencia al marcar un ganador ---------- */
  async function playEvent(st, ev) {
    const { r, m, w } = ev;
    const k = CB.rounds(st.size);
    const loseKey = r + '-' + (2 * m + (1 - w));
    const winS = 2 * m + w;
    const targetKey = (r + 1) + '-' + m;
    // estado "justo antes" del resultado
    const pre = Object.assign({}, st, { results: Object.assign({}, st.results) });
    delete pre.results[CB.rkey(r, m)];
    render(pre);
    await wait(200);
    try {
      // la cámara se acerca al cruce…
      const frame = matchFrame(r, m);
      Sound.whoosh();
      await camTo(frame, 750);
      // …se ve de cerca el corte del eliminado y cómo el ganador pasa a la ronda siguiente…
      await cutEffect(pre, loseKey, () => {
        render(st, { faceDown: targetKey, drawWire: r + '-' + winS });
        sprayStrike(loseKey);
      }, frame.s);
      await wait(650);
      await flip(targetKey);
      await wait(900);
      // …y vuelve a la vista completa del cuadro
      await camTo(CAM_REST, 800);
    } finally {
      camSet(CAM_REST);   // pase lo que pase, el cuadro no se queda ampliado
    }
    if (r + 1 === k) {
      const p = CB.person(st, CB.champion(st));
      if (p) { await wait(500); await celebrate(p); }
    }
  }

  /* ---------- Título pintado con espray ---------- */
  // Se pinta al abrir la pantalla y cada vez que se pasa de ronda. Si en ese momento un show
  // tapa el cuadro, queda pendiente y se pinta cuando el cuadro vuelve. Con campeón no se repinta.
  let titleRound = null, titlePending = true;
  function titleCheck(st) {
    const r = CB.currentRound(st), fin = r >= CB.rounds(st.size);
    if (titleRound !== null && r !== titleRound && !fin) titlePending = true;
    titleRound = r;
    if (titlePending && !sceneId) {
      titlePending = false;
      Title.play({ instant: PREVIEW });   // en la vista previa del editor sale ya pintado
    }
  }

  /* ---------- Cola de señales del editor ---------- */
  const queue = [];
  let busy = false;
  CB.listen(msg => {
    if (msg.reload) { location.reload(); return; }   // botón "Recargar pantalla" del editor
    queue.push(msg);
    if (!busy) pump();
  });

  // Atiende un aviso del editor: pone la escena que toque y, si trae un ganador, hace su efecto
  async function handleSignal(msg) {
    const st = await CB.load();
    Cards.setContext(st);   // por si la escena que toca (batalla, show) pinta tarjetas antes del cuadro
    const ev = msg.event;
    const valid = ev && st.size === ev.size && st.results[CB.rkey(ev.r, ev.m)] === ev.w;
    // Con la ventana oculta (minimizada, tapada del todo o en otra pestaña) el navegador no pinta y
    // las animaciones se quedarían esperando a que alguien la mire: se deja ya el resultado, sin efectos
    const hidden = document.hidden;
    // "¡Sortear!": la caja forma el cuadro (si el sorteo sigue siendo el último y no hay nada marcado aún)
    const drawn = !!ev && !!ev.draw && st.drawn === ev.draw && st.size === ev.size &&
      !Object.keys(st.results).length && !CB.scene(st);
    if (drawn && !hidden) {
      try {
        await playDraw(st);
      } catch (e) {
        console.error(e);
        fx.innerHTML = '';
      }
      const fresh = await CB.load();
      if (!queue.some(q => q.event)) { render(fresh); titleCheck(fresh); }
      return;
    }
    // primero la escena (show ↔ cuadro); el efecto de un ganador solo se ve con el cuadro en pantalla
    try { await applyScene(st, { instant: hidden }); } catch (e) { console.error(e); }
    // y, si hay una batalla presentada, quién tiene el turno
    try { await applyTurn(st, { instant: hidden }); } catch (e) { console.error(e); }
    // con la caja del sorteo en pantalla, que lleve dentro a los participantes de ahora
    try { syncDraw(st); } catch (e) { console.error(e); }
    if (valid && !sceneId && !hidden) {
      try {
        await playEvent(st, ev);
      } catch (e) {
        console.error(e);
        fx.innerHTML = '';
      }
      const fresh = await CB.load();
      if (!queue.some(q => q.event)) { render(fresh); titleCheck(fresh); }
    } else if (!queue.length) {
      render(st);
      titleCheck(st);
    }
  }

  // Un fallo al atender un aviso no puede dejar la cola parada: antes, con un solo error la pantalla
  // dejaba de reaccionar al editor hasta recargarla a mano
  async function pump() {
    busy = true;
    try {
      while (queue.length) {
        try { await handleSignal(queue.shift()); } catch (e) { console.error(e); }
      }
    } finally {
      busy = false;
    }
  }

  /* ---------- Arranque ---------- */
  try {
    await document.fonts.load('italic 900 100px Archivo'); await document.fonts.load('800 30px Archivo');
    await document.fonts.load("22px 'Sedgwick Ave Display'");
    await document.fonts.load("400 26px 'Inter Tight'");   // firma
    await document.fonts.load("800 62px Archivo");
    await document.fonts.load("160px 'Cartel'");   // título
    await document.fonts.load("60px 'Boli'");      // papelitos del sorteo
  } catch (e) { /* sin fuentes */ }
  // cada paso por separado: si uno falla, los demás (y los avisos del editor) siguen funcionando
  const st0 = await CB.load();
  try { render(st0); } catch (e) { console.error(e); }
  // si se recarga en mitad de un show o de una batalla, sigue ahí (y con el turno que hubiera)
  applyScene(st0, { instant: true }).then(() => applyTurn(st0, { instant: true })).catch(e => console.error(e));
  try { titleCheck(st0); } catch (e) { console.error(e); }

  // Frecuencia de la pantalla (para el movimiento sin vibración): se mide al arrancar, al cambiar el
  // tamaño o volver a la ventana (p. ej. al pasarla al proyector) y, por si acaso, cada 20 s.
  setTimeout(checkHz, 1500);
  setInterval(checkHz, 20000);
  let hzTimer = 0;
  addEventListener('resize', () => { clearTimeout(hzTimer); hzTimer = setTimeout(checkHz, 700); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(checkHz, 300); });
})();
