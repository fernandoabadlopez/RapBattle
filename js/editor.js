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
        ${p.img ? '' : `<div class="add" style="opacity:1;background:none;color:var(--muted)">+ Cromo</div>`}
        ${p.img ? `<div class="add">Cambiar cromo</div>` : ''}
        <input type="file" accept="image/*" hidden data-file="${i}">
      </label>
      <input type="text" value="${esc(p.name)}" data-name="${i}" maxlength="28" aria-label="Nombre del participante ${i + 1}">
      <div class="prow">
        <button type="button" data-move="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''} title="Mover antes" aria-label="Mover antes">←</button>
        <button type="button" data-clear="${i}" ${p.img ? '' : 'disabled'} title="Quitar cromo">Quitar</button>
        <button type="button" data-move="${i}" data-d="1" ${i === n - 1 ? 'disabled' : ''} title="Mover después" aria-label="Mover después">→</button>
      </div>
    </div>`;
  }

  function renderParticipants() {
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
      state.results = {};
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
  // arrastrar imagen sobre un cromo
  grid.addEventListener('dragover', e => {
    const d = e.target.closest('.drop');
    if (!d) return;
    e.preventDefault();
    grid.querySelectorAll('.drop.over').forEach(x => x !== d && x.classList.remove('over'));
    d.classList.add('over');
  });
  grid.addEventListener('dragleave', e => {
    const d = e.target.closest('.drop');
    if (d && !d.contains(e.relatedTarget)) d.classList.remove('over');
  });
  grid.addEventListener('drop', e => {
    const d = e.target.closest('.drop');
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

  $('#shuffle').addEventListener('click', () => {
    if (!confirmReset('¿Hacer un sorteo aleatorio del cuadro?')) return;
    const P = state.participants;
    for (let i = P.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [P[i], P[j]] = [P[j], P[i]];
    }
    state.results = {};
    renderParticipants(); renderRounds();
    commit({ now: true });
    toast('Sorteo hecho');
  });

  /* ---------- Escenas: el cuadro o el show de un artista ---------- */
  const BRACKET_ICON = `<svg viewBox="0 0 60 60" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M6 10H18V24H6M6 36H18V50H6M18 17H27V43H18M54 10H42V24H54M54 36H42V50H54M42 17H33V43H42M27 30H33"/></svg>`;
  function renderScenes() {
    const cur = CB.showById(state.show);
    const btn = (id, label, thumb, on, kind) =>
      `<button type="button" class="scene${on ? ' on' : ''}" data-scene="${id}" aria-pressed="${on}">
        <span class="th">${thumb}</span><b>${esc(label)}</b><small>${on ? 'En pantalla' : kind}</small>
      </button>`;
    $('#scenes').innerHTML = btn('', 'Cuadro', BRACKET_ICON, !cur, 'Torneo') +
      CB.SHOWS.map(s => btn(s.id, s.name, `<img src="${esc(s.img)}" alt="">`, cur === s, 'Show')).join('');
  }
  $('#scenes').addEventListener('click', e => {
    const b = e.target.closest('[data-scene]');
    if (!b) return;
    const id = b.dataset.scene || null;
    if (id === (state.show || null)) return;
    state.show = id;
    renderScenes();
    commit({ now: true });
  });
  // marcar un ganador (o repetir su efecto) devuelve la pantalla al cuadro: el efecto se ve ahí
  function backToBracket() {
    if (!state.show) return;
    state.show = null;
    renderScenes();
  }

  /* ---------- Cruces ---------- */
  function rowHTML(p, r, m, side, mt) {
    if (!p) return `<div class="mrow tbd"><div class="thumb">${Cards.cromo(null, 30)}</div><div class="nm">Esperando ganador…</div></div>`;
    let cls = '', btn = '';
    if (mt.w !== null) cls = mt.w === side ? 'win' : 'lose';
    else if (mt.a && mt.b) btn = `<button type="button" class="gana" data-r="${r}" data-m="${m}" data-w="${side}">GANA</button>`;
    return `<div class="mrow ${cls}"><div class="thumb">${Cards.cromo(p, 30)}</div><div class="nm">${esc(p.name)}</div>${btn}</div>`;
  }

  function renderRounds() {
    const k = CB.rounds(state.size);
    const cur = CB.currentRound(state);
    let html = '';
    for (let r = 0; r < k; r++) {
      const n = state.size >> (r + 1);
      let done = 0, body = '';
      for (let m = 0; m < n; m++) {
        const mt = CB.match(state, r, m);
        if (mt.w !== null) done++;
        const A = mt.a ? CB.person(state, mt.a) : null, B = mt.b ? CB.person(state, mt.b) : null;
        const ready = mt.a && mt.b && mt.w === null;
        body += `<div class="match ${ready ? 'ready' : ''}">
          ${rowHTML(A, r, m, 0, mt)}${rowHTML(B, r, m, 1, mt)}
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
  }

  $('#rounds').addEventListener('click', e => {
    const g = e.target.closest('.gana');
    if (g) {
      const r = +g.dataset.r, m = +g.dataset.m, w = +g.dataset.w;
      CB.setResult(state, r, m, w);
      renderRounds();
      backToBracket();
      commit({ event: { r, m, w, size: state.size } });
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
    state.results = {};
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
