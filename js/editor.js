/* Editor del cruce */
(async function () {
  const $ = s => document.querySelector(s);
  const esc = CB.esc;
  let state = await CB.load();

  /* ---------- Guardar + avisar a la pantalla ---------- */
  let saveTimer = null;
  function commit({ event = null, now = false } = {}) {
    clearTimeout(saveTimer);
    const go = async () => {
      try {
        await CB.save(state);
        CB.signal({ event });
      } catch (e) {
        console.error(e);
        toast('No se pudo guardar (¿imágenes demasiado grandes?)');
      }
    };
    if (now || event) go(); else saveTimer = setTimeout(go, 250);
  }

  let toastT;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('on'), 2200);
  }

  const hasResults = () => Object.keys(state.results).length > 0;
  // El cuadro empieza de cero: fuera resultados y, si se estaba presentando una batalla, vuelve el cuadro
  function resetBracket() {
    state.results = {};
    state.vs = null;
    state.vsTurn = null;
    renderScenes();
  }
  function confirmReset(msg) {
    return !hasResults() || confirm(msg + '\n\nSe borrarán los resultados ya marcados.');
  }

  /* ---------- Torneo ---------- */
  const SIZE_LABEL = { 2: 'FINAL', 4: 'SEMIS', 8: 'CUARTOS', 16: 'OCTAVOS', 32: '16AVOS' };
  function renderTorneo() {
    $('#sizeSeg').innerHTML = CB.SIZES.map(n =>
      `<button type="button" data-size="${n}" class="${n === state.size ? 'on' : ''}" aria-pressed="${n === state.size}"><b>${n}</b><small>${SIZE_LABEL[n]}</small></button>`).join('');
    const names = [];
    for (let n = state.size; n >= 2; n >>= 1) names.push(CB.ROUND_NAMES[n].toLowerCase());
    $('#sizeHelp').textContent = 'Rondas: ' + names.join(' → ') + '.';
    document.querySelectorAll('[data-info]').forEach(el => { el.value = state.info[el.dataset.info] || ''; });
    $('#showNames').checked = !!state.showNames;
    $('#sound').checked = !!state.sound;
    $('#tickerSpeed').value = state.tickerSpeed;
    $('#speedVal').textContent = speedLabel(state.tickerSpeed);
  }
  const speedLabel = v => '· ' + (v < 70 ? 'lenta' : v < 140 ? 'media' : 'rápida');

  $('#tickerSpeed').addEventListener('input', e => {
    state.tickerSpeed = +e.target.value;
    $('#speedVal').textContent = speedLabel(state.tickerSpeed);
    commit();
  });

  $('#sizeSeg').addEventListener('click', e => {
    const b = e.target.closest('button[data-size]');
    if (!b) return;
    const n = +b.dataset.size;
    if (n === state.size) return;
    if (!confirmReset(`¿Cambiar a ${n} participantes?`)) return;
    CB.setSize(state, n);
    renderAll();
    commit({ now: true });
  });

  document.querySelectorAll('[data-info]').forEach(el => {
    el.addEventListener('input', () => {
      state.info[el.dataset.info] = el.value.toUpperCase();
      commit();
    });
  });
  $('#showNames').addEventListener('change', e => { state.showNames = e.target.checked; commit({ now: true }); });
  $('#sound').addEventListener('change', e => { state.sound = e.target.checked; commit({ now: true }); });

  /* ---------- Imágenes ---------- */
  async function fileToDataURL(file, max = 1000) {
    let src;
    try {
      src = await createImageBitmap(file);
    } catch (e) {
      // respaldo para navegadores sin createImageBitmap del formato
      src = await new Promise((res, rej) => {
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = rej;
        img.src = URL.createObjectURL(file);
      });
    }
    const w = src.width, h = src.height;
    const sc = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * sc); c.height = Math.round(h * sc);
    const x = c.getContext('2d');
    x.fillStyle = '#0b0a0a';
    x.fillRect(0, 0, c.width, c.height);
    x.imageSmoothingQuality = 'high';
    x.drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.88);
  }
  const nameFromFile = f => f.name.replace(/\.[^.]+$/, '').replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 28);
  const isDefaultName = (p, i) => !p.name || /^BARBERO \d+$/.test(p.name);

  async function setImage(i, file) {
    if (!file || !file.type.startsWith('image/')) return;
    const p = state.participants[i];
    p.img = await fileToDataURL(file);
    if (isDefaultName(p, i)) p.name = nameFromFile(file);
    renderParticipants();
    renderRounds();
    commit({ now: true });
  }

  /* ---------- Participantes ---------- */
  function pcardHTML(p, i) {
    const n = state.participants.length;
    return `<div class="pcard" data-i="${i}">
      <label class="drop" data-i="${i}" title="Haz clic o arrastra una imagen">
        ${Cards.cromo(p.img ? p : null, 0)}
        ${p.img ? '' : `<div class="add" style="opacity:1;background:none;color:var(--muted)">+ Foto</div>`}
        ${p.img ? `<div class="add">Cambiar foto</div>` : ''}
        <input type="file" accept="image/*" hidden data-file="${i}">
      </label>
      <input type="text" value="${esc(p.name)}" data-name="${i}" maxlength="28" aria-label="Nombre del participante ${i + 1}">
      <div class="prow">
        <button type="button" data-move="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''} title="Mover antes" aria-label="Mover antes">←</button>
        <button type="button" data-clear="${i}" ${p.img ? '' : 'disabled'} title="Quitar foto">Quitar</button>
        <button type="button" data-move="${i}" data-d="1" ${i === n - 1 ? 'disabled' : ''} title="Mover después" aria-label="Mover después">→</button>
      </div>
    </div>`;
  }

  function renderParticipants() {
    Cards.setContext(state);   // número y rótulos que van impresos en cada tarjeta
    const P = state.participants;
    $('#pCount').textContent = `(${P.length})`;
    let html = '';
    for (let m = 0; m < P.length / 2; m++) {
      html += `<div class="pair">
        <div class="pair-head"><span>Cruce ${m + 1}</span><span>${CB.ROUND_NAMES[state.size]}</span></div>
        <div class="pair-body">${pcardHTML(P[2 * m], 2 * m)}<div class="pair-vs">VS</div>${pcardHTML(P[2 * m + 1], 2 * m + 1)}</div>
      </div>`;
    }
    $('#pGrid').innerHTML = html;
  }

  const grid = $('#pGrid');
  grid.addEventListener('input', e => {
    const i = e.target.dataset.name;
    if (i === undefined) return;
    state.participants[+i].name = e.target.value.toUpperCase();
    // la tarjeta lleva el nombre impreso: se rehace para que se vea según se escribe (sin tocar el campo)
    const p = state.participants[+i], old = grid.querySelector(`.drop[data-i="${i}"] .cromo`);
    if (old && p.img) old.outerHTML = Cards.cromo(p, 0);
    renderRounds();
    commit();
  });
  grid.addEventListener('change', e => {
    const i = e.target.dataset.file;
    if (i !== undefined && e.target.files[0]) setImage(+i, e.target.files[0]);
  });
  grid.addEventListener('click', e => {
    const mv = e.target.closest('[data-move]');
    if (mv) {
      const i = +mv.dataset.move, j = i + +mv.dataset.d;
      if (j < 0 || j >= state.participants.length) return;
      if (!confirmReset('¿Cambiar el orden del cuadro?')) return;
      const P = state.participants;
      [P[i], P[j]] = [P[j], P[i]];
      resetBracket();
      renderParticipants(); renderRounds();
      commit({ now: true });
      return;
    }
    const cl = e.target.closest('[data-clear]');
    if (cl) {
      state.participants[+cl.dataset.clear].img = null;
      renderParticipants(); renderRounds();
      commit({ now: true });
    }
  });
  // arrastrar una imagen sobre un participante: vale soltarla en cualquier punto de su fila
  // (la miniatura es pequeña), y se marca la miniatura donde va a caer
  const cardOf = e => e.target.closest('.pcard');
  const dropOf = e => { const c = cardOf(e); return c ? c.querySelector('.drop') : null; };
  grid.addEventListener('dragover', e => {
    const d = dropOf(e);
    if (!d) return;
    e.preventDefault();
    grid.querySelectorAll('.drop.over').forEach(x => x !== d && x.classList.remove('over'));
    d.classList.add('over');
  });
  grid.addEventListener('dragleave', e => {
    const c = cardOf(e);
    if (c && !c.contains(e.relatedTarget)) c.querySelector('.drop').classList.remove('over');
  });
  grid.addEventListener('drop', e => {
    const d = dropOf(e);
    if (!d) return;
    e.preventDefault();
    d.classList.remove('over');
    const f = e.dataTransfer.files[0];
    if (f) setImage(+d.dataset.i, f);
  });
  // evita que soltar una imagen fuera de un cromo abra el archivo en la pestaña
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => e.preventDefault());

  $('#bulkFiles').addEventListener('change', async e => {
    const files = [...e.target.files].filter(f => f.type.startsWith('image/'));
    e.target.value = '';
    if (!files.length) return;
    const P = state.participants;
    let placed = 0;
    for (let i = 0; i < P.length && files.length; i++) {
      if (P[i].img) continue;
      const f = files.shift();
      P[i].img = await fileToDataURL(f);
      if (isDefaultName(P[i], i)) P[i].name = nameFromFile(f);
      placed++;
    }
    renderParticipants(); renderRounds();
    commit({ now: true });
    toast(files.length ? `${placed} cromos cargados · ${files.length} no cabían (no quedan huecos)` : `${placed} cromos cargados`);
  });

  /* Listas de participantes en JSON: la de la batalla (participantes/participantes.json) y la demo
     (demo/participantes/demo.json: 32 raperos inventados con fotos de stock, para enseñar la pantalla
     llena). Cada entrada es { aka, foto }: "foto" es el nombre del archivo dentro de la carpeta de la
     lista (vacío = sin foto). Cargar una lista solo cambia los participantes y borra los resultados;
     los textos y ajustes del torneo se quedan como estén. El cuadro coge el primer tamaño en el que
     cabe la lista y los huecos que sobren salen como BARBERO NN. */
  async function loadList({ url, fotos, aviso, hecho }) {
    const copia = 'Si quieres conservar lo que hay ahora, cancela y pulsa antes "Exportar copia".';
    // la pregunta (última línea del aviso) va al final, después del consejo de la copia
    if (!confirm(aviso.slice(0, -1).concat(copia, aviso.slice(-1)).join(String.fromCharCode(10, 10)))) return;
    let lista;
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      lista = (await r.json()).participantes;
    } catch (e) {
      console.error(e);
      toast('No se pudo leer ' + url);
      return;
    }
    const size = Array.isArray(lista) && lista.length ? CB.SIZES.find(n => n >= lista.length) : null;
    if (!size) { toast('La lista tiene que tener entre 1 y 32 participantes'); return; }
    // una foto puesta a mano en el editor se conserva si la lista no trae foto para ese AKA
    const antes = new Map(state.participants.concat(state.reserve || []).filter(p => p.img).map(p => [p.name, p.img]));
    state.participants = lista.map((p, i) => {
      const name = String(p.aka || '').trim().toUpperCase().slice(0, 28) || CB.defaultName(i);
      return { id: CB.uid(), name, img: p.foto ? fotos + p.foto : antes.get(name) || null };
    });
    state.reserve = [];   // los participantes de antes no se guardan en la reserva
    CB.setSize(state, size);   // rellena los huecos que falten y borra los resultados
    state.show = null; state.vs = null; state.vsTurn = null;
    renderAll();
    commit({ now: true });
    toast(hecho + ': ' + lista.length + ' participantes');
  }

  $('#loadReal').addEventListener('click', () => loadList({
    url: 'participantes/participantes.json',
    fotos: 'participantes/fotos/',
    aviso: [
      'Esto sustituye a los participantes actuales por los inscritos de la batalla (participantes/participantes.json) y borra los resultados. Los textos y ajustes del torneo no cambian.',
      'Las fotos que hayas puesto desde el editor se conservan si el AKA coincide y el JSON no trae otra.',
      '¿Cargar los participantes?'
    ],
    hecho: 'Inscritos cargados'
  }));

  $('#loadDemo').addEventListener('click', () => loadList({
    url: 'demo/participantes/demo.json',
    fotos: 'demo/participantes/',
    aviso: [
      'Esto sustituye a los participantes actuales por 32 raperos de ejemplo (fotos de stock y nombres inventados) y borra los resultados. Los textos y ajustes del torneo no cambian.',
      '¿Cargar la demo?'
    ],
    hecho: 'Demo cargada'
  }));

  /* Sorteo en dos pasos, para hacerlo delante del público:
       1) "Sorteo" saca en la pantalla una caja de cartón y dentro van cayendo papelitos con los nombres.
       2) "¡Sortear!" (aquí mismo o en el mando "En pantalla") baraja el cuadro: en la pantalla la caja se
          cierra, se agita y va sacando los papeles, que forman los cruces con cada cromo.
     "Quitar" (o "Cuadro" en Shows) quita la caja sin sortear y el cuadro queda como estaba. */
  $('#shuffle').addEventListener('click', () => {
    if (state.draw) { doDraw(); return; }
    if (hasResults() && !confirm('¿Sacar la caja del sorteo?' + String.fromCharCode(10, 10) + 'Al sortear se hace un cuadro nuevo y se borrarán los resultados ya marcados.')) return;
    state.show = null;
    state.vs = null;
    state.vsTurn = null;
    state.draw = true;
    renderScenes(); renderRounds();
    commit({ now: true });
    toast('Caja en pantalla: pulsa ¡Sortear! cuando quieras');
  });
  function doDraw() {
    const P = state.participants;
    for (let i = P.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [P[i], P[j]] = [P[j], P[i]];
    }
    resetBracket();
    state.draw = false;
    state.drawn = CB.uid();   // la pantalla anima este sorteo (y solo este)
    renderParticipants(); renderRounds();
    commit({ event: { draw: state.drawn, size: state.size } });
    toast('¡Sorteo hecho!');
  }
  function cancelDraw() {
    if (!state.draw) return;
    state.draw = false;
    renderScenes(); renderRounds();
    commit({ now: true });
  }
  // el botón de Participantes hace de "¡Sortear!" mientras la caja está en pantalla
  function renderShuffle() {
    const b = $('#shuffle');
    b.textContent = state.draw ? '¡Sortear!' : 'Sorteo';
    b.classList.toggle('primary', !!state.draw);
  }

  /* ---------- Escenas: el cuadro o el show de un artista ---------- */
  const BRACKET_ICON = `<svg viewBox="0 0 60 60" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M6 10H18V24H6M6 36H18V50H6M18 17H27V43H18M54 10H42V24H54M54 36H42V50H54M42 17H33V43H42M27 30H33"/></svg>`;
  function renderScenes() {
    const sc = CB.scene(state);   // lo que hay en pantalla: un show, una batalla presentada o nada (el cuadro)
    const btn = (id, label, thumb, on, kind) =>
      `<button type="button" class="scene${on ? ' on' : ''}" data-scene="${id}" aria-pressed="${on}">
        <span class="th">${thumb}</span><b>${esc(label)}</b><small>${on ? 'En pantalla' : kind}</small>
      </button>`;
    $('#scenes').innerHTML = btn('', 'Cuadro', BRACKET_ICON, !sc, 'Torneo') +
      CB.SHOWS.map(s => btn(s.id, s.name, `<img src="${esc(s.img)}" alt="">`, !!sc && sc.show === s, 'Show')).join('');
  }
  $('#scenes').addEventListener('click', e => {
    const b = e.target.closest('[data-scene]');
    if (!b) return;
    const id = b.dataset.scene || null;
    const sc = CB.scene(state);
    if (id ? (sc && sc.kind === 'show' && sc.show.id === id) : !sc) return;   // ya está en pantalla
    state.show = id;
    state.vs = null;
    state.vsTurn = null;
    state.draw = false;   // (si estaba la caja del sorteo, se quita sin sortear)
    renderScenes();
    renderRounds();
    commit({ now: true });
  });
  // marcar un ganador (o repetir su efecto) devuelve la pantalla al cuadro: el efecto se ve ahí
  function backToBracket() {
    if (!state.show && !state.vs && !state.draw) return;
    state.show = null;
    state.vs = null;
    state.vsTurn = null;
    state.draw = false;
    renderScenes();
  }

  /* ---------- Turno: quién rapea en la batalla presentada ---------- */
  // En la pantalla, al que tiene el turno se le despegan los celos, su cromo se endereza y se adelanta
  // y sale el rótulo "AL MICRO"; el rival se queda pegado y apagado. turn: 0 = izquierda, 1 = derecha, null = nadie
  function setTurn(turn) {
    const sc = CB.scene(state);
    if (!sc || sc.kind !== 'vs' || sc.turn === turn) return;
    state.vsTurn = turn;
    renderRounds();
    commit({ now: true });
  }
  // Atajos mientras hay una batalla presentada: ← y → dan el turno a uno u otro, ↓ lo quita.
  // No actúan mientras se escribe en un campo.
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const turn = { ArrowLeft: 0, ArrowRight: 1, ArrowDown: null }[e.key];
    if (turn === undefined) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const sc = CB.scene(state);
    if (!sc || sc.kind !== 'vs') return;
    e.preventDefault();   // que la flecha no desplace la página
    setTurn(turn);
  });

  /* ---------- Cruces ---------- */
  // air = { turn } si esta batalla es la que está presentada en pantalla (sale el botón del turno)
  function rowHTML(p, r, m, side, mt, air) {
    if (!p) return `<div class="mrow tbd"><div class="thumb">${Cards.cromo(null, 30)}</div><div class="nm">Esperando ganador…</div></div>`;
    let cls = '', btn = '';
    if (mt.w !== null) cls = mt.w === side ? 'win' : 'lose';
    else if (mt.a && mt.b) {
      const on = !!air && air.turn === side;
      if (air) btn = `<button type="button" class="rapea${on ? ' on' : ''}" data-turn="${side}" aria-pressed="${on}" title="Marca en la pantalla quién está rapeando (atajo: flecha ${side ? 'derecha' : 'izquierda'})">🎤 ${on ? 'Rapeando' : 'Rapea'}</button>`;
      btn += `<button type="button" class="gana" data-r="${r}" data-m="${m}" data-w="${side}">GANA</button>`;
    }
    return `<div class="mrow ${cls}"><div class="thumb">${Cards.cromo(p, 30)}</div><div class="nm">${esc(p.name)}</div>${btn}</div>`;
  }

  function renderRounds() {
    Cards.setContext(state);
    const k = CB.rounds(state.size);
    const cur = CB.currentRound(state);
    const sc = CB.scene(state);
    let html = '';
    for (let r = 0; r < k; r++) {
      const n = state.size >> (r + 1);
      let done = 0, body = '';
      for (let m = 0; m < n; m++) {
        const mt = CB.match(state, r, m);
        if (mt.w !== null) done++;
        const A = mt.a ? CB.person(state, mt.a) : null, B = mt.b ? CB.person(state, mt.b) : null;
        const ready = mt.a && mt.b && mt.w === null;
        // batalla lista para empezar: se puede presentar en pantalla (los dos cromos cara a cara)
        const onAir = !!sc && sc.kind === 'vs' && sc.r === r && sc.m === m;
        const vsBtn = ready
          ? `<div class="mfoot"><button type="button" class="vs${onAir ? ' on' : ''}" data-vs="${r}-${m}" aria-pressed="${onAir}">${onAir ? '● En pantalla · quitar' : '▶ Presentar batalla'}</button></div>`
          : '';
        body += `<div class="match ${ready ? 'ready' : ''}${onAir ? ' onair' : ''}">
          ${rowHTML(A, r, m, 0, mt, onAir ? sc : null)}${rowHTML(B, r, m, 1, mt, onAir ? sc : null)}
          ${vsBtn}
          ${mt.w !== null ? `<div class="mfoot"><button type="button" data-undo="${r}-${m}">Deshacer</button><button type="button" data-replay="${r}-${m}">↻ Repetir efecto</button></div>` : ''}
        </div>`;
      }
      html += `<div class="round ${r === cur ? 'current' : ''}">
        <div class="round-head"><b>${CB.ROUND_NAMES[state.size >> r]}</b><i></i><span>${done}/${n}</span></div>
        ${body}
      </div>`;
    }
    const champ = CB.champion(state);
    if (champ) html += `<div class="champ-box"><small>✶ CAMPEÓN ✶</small><b>${esc(CB.person(state, champ).name)}</b></div>`;
    $('#rounds').innerHTML = html;
    renderNow(sc);
  }

  /* ---------- En pantalla: mando de lo que se está viendo ----------
     Con una batalla presentada, los dos raperos con botones grandes: quién rapea y quién gana (los
     mismos que hay en su cruce, pero siempre a mano junto a la vista previa). Si no, dice qué hay. */
  function renderNow(sc) {
    let html;
    if (sc && sc.kind === 'vs') {
      const last = sc.r === CB.rounds(state.size) - 1;
      const titulo = last ? 'La final' : `${CB.roundName(state, sc.r)} — batalla ${sc.m + 1}`;
      const mc = (p, side) => {
        const on = sc.turn === side;
        return `<div class="now-mc${on ? ' on' : ''}">
          <div class="now-name"><div class="thumb">${Cards.cromo(p, 30)}</div><span>${esc(p.name)}</span></div>
          <button type="button" class="rapea${on ? ' on' : ''}" data-turn="${side}" aria-pressed="${on}">🎤 ${on ? 'Rapeando' : 'Rapea'}</button>
          <button type="button" class="gana" data-r="${sc.r}" data-m="${sc.m}" data-w="${side}">GANA</button>
        </div>`;
      };
      html = `<div class="now-head"><b>${esc(titulo)}</b><button type="button" data-vs="${sc.r}-${sc.m}" title="Quita la batalla de la pantalla y vuelve al cuadro">Quitar</button></div>
        <div class="now-duo">${mc(sc.a, 0)}${mc(sc.b, 1)}</div>
        <p class="now-keys">Flechas <b>←</b> <b>→</b> dan el turno · <b>↓</b> lo quita</p>`;
    } else if (sc && sc.kind === 'show') {
      html = `<p class="now-idle">Show de <b>${esc(sc.show.name)}</b>. Pulsa <b>Cuadro</b> para volver al torneo.</p>`;
    } else if (sc && sc.kind === 'draw') {
      html = `<div class="now-head"><b>Sorteo</b><button type="button" data-draw-cancel title="Quita la caja de la pantalla sin sortear: el cuadro se queda como estaba">Quitar</button></div>
        <p class="now-idle">La caja está en pantalla con los <b>${state.participants.length}</b> papeles dentro. Al pulsar, se cierra, se agita y salen los cruces.</p>
        <button type="button" class="sortear" data-draw>¡Sortear!</button>`;
    } else {
      html = `<p class="now-idle">El <b>cuadro</b> del torneo. Para sacar a dos raperos cara a cara, pulsa <b>Presentar batalla</b> en su cruce.</p>`;
    }
    $('#now').innerHTML = html;
    renderShuffle();
  }

  // los botones de un cruce funcionan igual en la lista de cruces y en el mando "En pantalla"
  $('#rounds').addEventListener('click', onMatchClick);
  $('#now').addEventListener('click', onMatchClick);
  function onMatchClick(e) {
    if (e.target.closest('[data-draw]')) { doDraw(); return; }
    if (e.target.closest('[data-draw-cancel]')) { cancelDraw(); return; }
    const g = e.target.closest('.gana');
    if (g) {
      const r = +g.dataset.r, m = +g.dataset.m, w = +g.dataset.w;
      CB.setResult(state, r, m, w);
      backToBracket();
      renderRounds();
      commit({ event: { r, m, w, size: state.size } });
      return;
    }
    // presentar una batalla en pantalla (o quitarla si ya es la que se está viendo)
    const v = e.target.closest('[data-vs]');
    if (v) {
      const sc = CB.scene(state);
      const key = v.dataset.vs;
      const onAir = !!sc && sc.kind === 'vs' && CB.rkey(sc.r, sc.m) === key;
      state.vs = onAir ? null : key;
      state.vsTurn = null;
      state.show = null;
      state.draw = false;
      renderScenes();
      renderRounds();
      commit({ now: true });
      return;
    }
    // dar el turno a un rapero de la batalla presentada (o quitárselo si ya lo tiene)
    const tn = e.target.closest('[data-turn]');
    if (tn) {
      const side = +tn.dataset.turn;
      setTurn(state.vsTurn === side ? null : side);
      return;
    }
    const u = e.target.closest('[data-undo]');
    if (u) {
      const [r, m] = u.dataset.undo.split('-').map(Number);
      const k = CB.rounds(state.size);
      const nextPlayed = r + 1 < k && CB.match(state, r + 1, m >> 1).w !== null;
      if (nextPlayed && !confirm('Este ganador ya jugó la ronda siguiente. Al deshacer se borrarán también esos resultados. ¿Seguir?')) return;
      CB.setResult(state, r, m, null);
      renderRounds();
      commit({ now: true });
      return;
    }
    const rp = e.target.closest('[data-replay]');
    if (rp) {
      const [r, m] = rp.dataset.replay.split('-').map(Number);
      const w = CB.match(state, r, m).w;
      if (w !== null) { backToBracket(); commit({ event: { r, m, w, size: state.size } }); }
    }
  }

  /* ---------- Sonido ----------
     La pantalla no puede sonar hasta que alguien hace clic en ella (y lo pierde cada vez que se
     recarga). Para que los sonidos salgan siempre, cuando ella no puede los reproduce esta página:
     aquí cualquier clic o tecla deja el audio desbloqueado. Ver js/sound.js. */
  Sound.listenRelay();
  addEventListener('pointerdown', () => Sound.unlock(), true);
  addEventListener('keydown', () => Sound.unlock(), true);

  /* ---------- Botonera de efectos de sonido ----------
     Diez efectos de ambiente (bocina, disparos, público…) para lanzar durante las batallas, con un
     clic o con su tecla de número (fila de arriba o teclado numérico). La lista está en js/sound.js
     (PADS). Suenan desde esta página, por los mismos altavoces que la pantalla. */
  /* Dibujos de los botones: trazo fino de 24×24 en el color del texto; lo que lleva la clase "ac"
     va en rojo (y en negro cuando el botón se enciende). El nombre de cada uno es el campo icon de Sound.PADS. */
  const PAD_ICONS = {
    // bocina de aire: bote + trompeta, con ondas de sonido
    horn: '<rect x="2.5" y="12" width="6" height="9" rx="1.6"/><path d="M5.5 12V9.5h3"/><path d="M8.5 9.5 17 5v10l-8.5-4.2"/><path class="ac" d="M19.5 7.5c.9.8.9 4.2 0 5M21.5 5.5c1.9 1.9 1.9 7.1 0 9"/>',
    // pistola de perfil con fogonazo
    shots: '<path d="M2.5 7.5h14.5v4H11l-1 2.2H7.8l-1.3 5.8H3.3l1.6-7.9H2.5z"/><path d="M9.6 11.5v1.6"/><path class="ac" d="M19.5 9.5h3M19 6.5l2.4-1.6M19 12.5l2.4 1.6"/>',
    // tres balas
    cock: '<path d="M4 20v-7.5c0-2.2 1-4.3 2-5.2 1 .9 2 3 2 5.2V20z"/><path d="M10 20v-9.5c0-2.4 1-4.6 2-5.5 1 .9 2 3.1 2 5.5V20z"/><path d="M16 20v-7.5c0-2.2 1-4.3 2-5.2 1 .9 2 3 2 5.2V20z"/><path class="ac" d="M3.5 17h5M9.5 17h5M15.5 17h5"/>',
    // campana con su badajo, sonando
    bell: '<path d="M12 3.5V5"/><path d="M6.5 16.5v-5a5.5 5.5 0 0 1 11 0v5l1.8 2H4.7z"/><path d="M10 21a2 2 0 0 0 4 0"/><path class="ac" d="M2.8 9.5c.3-2 1.2-3.6 2.6-4.8M21.2 9.5c-.3-2-1.2-3.6-2.6-4.8"/>',
    // pulgar hacia abajo
    boo: '<path d="M16.5 3.5v10"/><path d="M16.5 13.5h3a1.5 1.5 0 0 0 1.5-1.5V5a1.5 1.5 0 0 0-1.5-1.5h-3"/><path d="M16.5 3.5H7.3a2 2 0 0 0-1.95 1.55l-1.6 7A2 2 0 0 0 5.7 14.5H10l-.8 3.6A2.3 2.3 0 0 0 11.5 21l5-7.5"/>',
    // bocadillo con la boca abierta del «¡uuuh!»
    ooh: '<path d="M12 3.5c5 0 9 3.1 9 7s-4 7-9 7c-1 0-2-.1-2.9-.4L4.5 19.5l1.2-3.7C4 14.5 3 12.6 3 10.5c0-3.9 4-7 9-7z"/><ellipse class="ac" cx="12" cy="10.5" rx="2.4" ry="3.2"/>',
    // rebobinar
    rewind: '<path d="M11.5 6.5v11L3.5 12z"/><path d="M20.5 6.5v11l-8-5.5z"/><path class="ac" d="M2 20.5h20"/>',
    // sirena de policía con destellos
    siren: '<path d="M7 18v-5.5a5 5 0 0 1 10 0V18"/><rect x="4.5" y="18" width="15" height="3" rx="1"/><path d="M10 13.5a2 2 0 0 1 2-2"/><path class="ac" d="M12 2.5v2.5M4.3 5.3l1.8 1.8M19.7 5.3l-1.8 1.8M2 12.5h2.5M19.5 12.5H22"/>',
    // bomba con la mecha encendida
    boom: '<circle cx="10" cy="14" r="6.5"/><path d="M14.6 9.4l2-2"/><path d="M15.4 6.4l1.9 1.9"/><path d="M7.2 12.2a3 3 0 0 1 2.6-1.9"/><path class="ac" d="M19.5 4.5l1.8-1.8M19.8 7.2h2.5M17.2 3.6V1.5"/>',
    // parar
    stop: '<rect class="acf" x="6" y="6" width="12" height="12" rx="2.5"/>'
  };
  $('#pads').innerHTML = Sound.PADS.map(p =>
    `<button type="button" class="pad${p.stop ? ' stop' : ''}" data-pad="${p.key}" title="${esc(p.stop ? 'Corta todos los sonidos' : p.label)} · tecla ${p.key}"><kbd>${p.key}</kbd><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${PAD_ICONS[p.icon] || ''}</svg><b>${esc(p.label)}</b></button>`).join('');
  function playPad(key) {
    if (!Sound.pad(key)) return;
    const b = $(`#pads [data-pad="${key}"]`);
    if (!b) return;
    b.classList.add('hit');
    setTimeout(() => b.classList.remove('hit'), 160);
  }
  $('#pads').addEventListener('click', e => {
    const b = e.target.closest('[data-pad]');
    if (b) playPad(b.dataset.pad);
  });
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;   // no mientras se escribe
    const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (m) { e.preventDefault(); playPad(m[1]); return; }
    if (e.key === 'Escape') Sound.stopAll();
  });

  /* ---------- Barra superior ---------- */
  $('#openScreen').addEventListener('click', () => {
    window.open('pantalla.html', 'cruce-pantalla', 'popup=yes,width=1280,height=720');
  });

  // Recarga la pantalla a distancia (por si se queda rara): vuelve tal como esté el torneo o el show
  $('#reloadScreen').addEventListener('click', () => {
    CB.signal({ reload: true });
    toast('Pantalla recargada');
  });

  $('#resetResults').addEventListener('click', () => {
    if (!hasResults()) { toast('No hay resultados que borrar'); return; }
    if (!confirm('¿Borrar todos los resultados y empezar el cuadro de cero? Los participantes y cromos se mantienen.')) return;
    resetBracket();
    renderRounds();
    commit({ now: true });
  });

  $('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    a.download = `cruce-barberos-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });

  $('#importFile').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data || !Array.isArray(data.participants)) throw new Error('formato');
      if (!confirm('Esto sustituye el torneo actual por el de la copia. ¿Seguir?')) return;
      state = CB.normalize(data);
      state.show = null; state.vs = null; state.vsTurn = null;   // una copia importada arranca con el cuadro en pantalla
      renderAll();
      commit({ now: true });
      toast('Copia importada');
    } catch (err) {
      toast('El archivo no es una copia válida');
    }
  });

  // Si se edita desde otra pestaña del editor, nos mantenemos al día
  CB.listen(async () => {
    state = await CB.load();
    renderAll();
  });

  function renderAll() {
    renderTorneo();
    renderParticipants();
    renderScenes();
    renderRounds();
  }
  renderAll();
})();
