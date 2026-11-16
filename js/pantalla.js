/* Pantalla pública del cruce */
(async function () {
  const W = 1920, H = 1080;
  const AREA = { x: 70, y: 344, w: 1780, h: 634 };
  const NAME_H = 26;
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

  /* ---------- Escalado a la ventana ---------- */
  function fit() {
    const s = Math.min(innerWidth / W, innerHeight / H);
    stage.style.transform = `translate(${(innerWidth - W * s) / 2}px, ${(innerHeight - H * s) / 2}px) scale(${s})`;
  }
  addEventListener('resize', fit);
  fit();

  /* ---------- Sonido / pantalla completa ---------- */
  const hint = $('#hint');
  addEventListener('pointerdown', () => { Sound.unlock(); hint.classList.add('gone'); });
  addEventListener('keydown', e => {
    Sound.unlock();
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
            g = { mode: 'full', x: boxX, y: top, w: boxW, h: ch + NAME_H, card, font: Math.max(13, Math.min(22, cw / 6.5)) };
          } else {
            const h = Math.min(cellH - 6, 130);
            const tw = (h - 6) * 0.75;
            const card = side === 'L'
              ? { x: boxX + 3, y: cy - h / 2 + 3, w: tw, h: h - 6 }
              : { x: boxX + boxW - 3 - tw, y: cy - h / 2 + 3, w: tw, h: h - 6 };
            g = { mode: 'compact', x: boxX, y: cy - h / 2, w: boxW, h, card, font: Math.max(12, Math.min(22, h * 0.3, (boxW - tw - 22) / 6)) };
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
    const finalist = (side, s) => {
      const x = side === 'L' ? cx - chw / 2 - G2 - fw : cx + chw / 2 + G2;
      const card = { x, y: cy - fh / 2 - NAME_H / 2, w: fw, h: fh };
      return {
        mode: 'full', side, r: k - 1, s, card, font: fFont,
        x: x - 20, y: card.y, w: fw + 40, h: fh + NAME_H,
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
      x: champCard.x - 40, y: champCard.y, w: chw + 80, h: chh + 80,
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
    const { p, status } = slotState(st, g.r, g.s);
    const cls = ['slot', g.mode, g.side];
    if (status) cls.push(status);
    if (!p) cls.push('tbd');
    if (g.champ) cls.push('champ');
    if (opts.hide === key) cls.push('hidden');
    const style = `left:${g.x}px;top:${g.y}px;width:${g.w}px;${g.mode === 'compact' ? `height:${g.h}px;` : ''}font-size:${g.font}px`;
    const cardStyle = `width:${g.card.w}px;height:${g.card.h}px;`;
    const card = (p && status === 'out')
      ? Cards.torn(p, false, g.card.w, cardStyle)
      : Cards.cromo(p, g.card.w, cardStyle);
    const name = (st.showNames || !p || !p.img) && p ? `<div class="name">${esc(p.name)}</div>` : '';
    const extra = g.champ ? `<div class="plate" style="font-size:${g.font}px">${p ? esc(p.name) : 'CAMPEÓN'}</div>` : name;
    return `<div class="${cls.join(' ')}" data-key="${key}" style="${style}">${card}${extra}</div>`;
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

  // Franja de promotores: solo se reconstruye si cambia el texto o la velocidad (así no da saltos)
  let tickerKey = '';
  function renderTicker(st) {
    const speed = st.tickerSpeed || 90;
    const items = String(st.info.promo || '').split('\n').map(s => s.trim()).filter(Boolean);
    const key = items.join('|') + '#' + speed;
    if (key === tickerKey) return;
    tickerKey = key;
    const ticker = $('#ticker'), track = $('#tickerTrack');
    ticker.classList.toggle('empty', !items.length);
    if (!items.length) { track.innerHTML = ''; return; }
    const unit = items.map(t => `<span class="ti">${esc(t)}</span><span class="ts">✶</span>`).join('');
    track.innerHTML = `<div class="group">${unit}</div>`;
    const g = track.firstElementChild;
    const reps = Math.max(1, Math.ceil(W / Math.max(1, g.offsetWidth)));
    g.innerHTML = unit.repeat(reps);
    const gw = g.offsetWidth;
    track.innerHTML = g.outerHTML + g.outerHTML;
    track.style.animationDuration = (gw / speed).toFixed(2) + 's';
  }

  function render(st, opts = {}) {
    geo = geometry(st.size);
    Sound.enabled = st.sound && !PREVIEW;
    const i = st.info;
    $('#ml').textContent = i.ml; $('#mr').textContent = i.mr;
    $('#bl').textContent = i.bl; $('#br').textContent = i.br; $('#bc').textContent = i.bc;
    const t = $('#title span');
    if (t.textContent !== i.title) t.textContent = i.title;
    fitTitle();
    renderTicker(st);

    const k = geo.k;
    const champ = CB.champion(st);
    const cur = CB.currentRound(st);
    $('#status').textContent = champ
      ? '✶ CAMPEÓN: ' + (CB.person(st, champ) || {}).name + ' ✶'
      : 'EN JUEGO · ' + (cur === k - 1 ? 'LA FINAL' : CB.ROUND_NAMES[st.size >> cur]);

    labelsEl.innerHTML = geo.labels.map(l =>
      `<div class="${l.center ? 'center' : ''}" style="left:${l.x}px;top:${l.y || AREA.y - 34}px">${esc(l.text)}</div>`).join('');
    wiresEl.innerHTML = wiresHTML(st, opts);
    slotsEl.innerHTML = Object.keys(geo.slots).map(key => slotHTML(st, geo.slots[key], key, opts)).join('');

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

  function shake(power = 7, ms = 300) {
    const frames = [];
    for (let i = 0; i <= 8; i++) {
      const k = (1 - i / 8) * power;
      frames.push({ transform: i === 8 ? 'none' : `translate(${rand(-k, k).toFixed(1)}px, ${rand(-k, k).toFixed(1)}px)` });
    }
    poster.animate(frames, { duration: ms });
    fx.animate(frames, { duration: ms });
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
  async function cutEffect(st, key, onLanded) {
    const g = geo.slots[key];
    const id = CB.entrant(st, g.r, g.s);
    const p = id && CB.person(st, id);
    const slotEl = slotsEl.querySelector(`[data-key="${key}"]`);
    if (!g || !p || !slotEl) { onLanded(); return; }
    const cardEl = slotEl.querySelector('.cromo');
    const r = g.card;

    // el cromo se levanta a un tamaño que se vea bien
    const TW = r.w < 200 ? 260 : Math.min(r.w * 1.15, 340);
    const TH = TW / 0.75;
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    const X = clamp(cx - TW / 2, 50, W - 70 - TW), Y = clamp(cy - TH / 2, 110, H - 140 - TH);
    const sc = TW / 260;
    const home = `translate(${cx - (X + TW / 2)}px, ${cy - (Y + TH / 2)}px) scale(${r.w / TW})`;

    const dim = el('dim');
    dim.style.setProperty('--fx', X + TW / 2 + 'px');
    dim.style.setProperty('--fy', Y + TH / 2 + 'px');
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
    setTimeout(() => Sound.thud(), 450);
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
    await cutEffect(pre, loseKey, () => render(st, { hide: targetKey, drawWire: r + '-' + winS }));
    await wait(650);
    await paint(targetKey);
    if (r + 1 === k) {
      const p = CB.person(st, CB.champion(st));
      if (p) { await wait(500); await celebrate(p); }
    }
  }

  /* ---------- Cola de señales del editor ---------- */
  const queue = [];
  let busy = false;
  CB.listen(msg => { queue.push(msg); if (!busy) pump(); });

  async function pump() {
    busy = true;
    while (queue.length) {
      const msg = queue.shift();
      let st;
      try { st = await CB.load(); } catch (e) { continue; }
      const ev = msg.event;
      const valid = ev && st.size === ev.size && st.results[CB.rkey(ev.r, ev.m)] === ev.w;
      if (valid) {
        try {
          await playEvent(st, ev);
        } catch (e) {
          console.error(e);
          fx.innerHTML = '';
        }
        const fresh = await CB.load();
        if (!queue.some(q => q.event)) render(fresh);
      } else if (!queue.length) {
        render(st);
      }
    }
    busy = false;
  }

  /* ---------- Arranque ---------- */
  try { await document.fonts.load('italic 900 100px Archivo'); await document.fonts.load('800 30px Archivo'); } catch (e) { /* sin fuentes */ }
  render(await CB.load());
})();
