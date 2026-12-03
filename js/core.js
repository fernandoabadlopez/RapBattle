/* Núcleo compartido: estado, persistencia (IndexedDB), sincronización entre pantallas y lógica del cuadro */
const CB = (() => {
  const DB_NAME = 'cruce-barberos';
  const STORE = 'kv';
  const KEY = 'state';
  const SIZES = [2, 4, 8, 16, 32];
  const ROUND_NAMES = { 32: 'DIECISEISAVOS', 16: 'OCTAVOS', 8: 'CUARTOS', 4: 'SEMIFINAL', 2: 'FINAL', 1: 'CAMPEÓN' };

  /* Shows de los artistas que actúan entre batallas. Van fijos aquí (no se tocan el día del evento):
     cada uno sale como un botón en el editor y, al pulsarlo, la pantalla cambia el cuadro por su show.
     Los carteles están en shows_images/, con el nombre de cada artista.
     El fondo animado es el mismo en todos (el nombre pasando en filas, en Impact estrecha y recta);
     solo cambia el nombre. `tema` y `letra` describen cómo es su cartel ('noche' = negro con arco
     rojo, 'rojo' = papel rojo; letra del nombre ancha, 'estrecha' o 'estrecha-cursiva'), pero ya
     no cambian nada en pantalla: antes el fondo imitaba la letra de cada cartel.
     Para añadir, quitar o reordenar shows basta con tocar esta lista. */
  const SHOWS = [
    { id: 'wanted-on-block', name: 'WANTED ON BLOCK', tema: 'noche', letra: 'estrecha-cursiva', img: 'shows_images/wanted-on-block.jpeg' },
    { id: 'fevah',           name: 'FEVAH',           tema: 'noche', img: 'shows_images/fevah.jpeg' },
    { id: 'elantialante',    name: 'ELANTIALANTE',    tema: 'noche', letra: 'estrecha', img: 'shows_images/elantialante.jpeg' },
    { id: 'rawel',           name: 'RAWEL',           tema: 'noche', img: 'shows_images/rawel.jpeg' },
    { id: 'owen',            name: 'OWEN',            tema: 'noche', img: 'shows_images/owen.jpeg' },
    { id: 'santos',          name: 'SANTOS',          tema: 'rojo',  img: 'shows_images/santos.jpeg' },
    { id: 'antidoto-verbal', name: 'ANTÍDOTO VERBAL', tema: 'noche', letra: 'estrecha', img: 'shows_images/antidoto-verbal.jpeg' },
    { id: 'emby',            name: 'EMBY',            tema: 'noche', img: 'shows_images/emby.jpeg' },
    { id: 'bala50',          name: 'BALA50',          tema: 'noche', img: 'shows_images/bala50.jpeg' },
    { id: 'uzi',             name: 'UZI',             tema: 'noche', img: 'shows_images/uzi.jpeg' },
  ];
  const showById = id => SHOWS.find(s => s.id === id) || null;

  const uid = () => Math.random().toString(36).slice(2, 10);
  const pad = n => String(n).padStart(2, '0');
  const defaultName = i => `BARBERO ${pad(i + 1)}`;

  function defaultState() {
    return {
      version: 1,
      size: 16,
      tickerSpeed: 90,
      info: {
        title: 'RAP BATTLE',
        promo: 'EMPIRE BARBER\nEPICENTRO VOL 2',
        ml: '5 DE DICIEMBRE',
        mr: 'APERTURA PUERTAS 14H',
        bl: 'HIP HOP KULTURA',
        bc: 'CALLE ARQUITECTO SEGURA\nDEL LAGO 1 BAJO IZQUIERDA',
        br: 'ZONA MC'
      },
      showNames: true,
      sound: true,
      show: null,   // id del show que está en pantalla (null = el cuadro)
      vs: null,     // batalla que se está presentando en pantalla, como 'ronda-cruce' (null = ninguna)
      vsTurn: null, // quién rapea ahora en esa batalla: 0 = el de la izquierda, 1 = el de la derecha, null = nadie
      draw: false,  // true = en pantalla está la caja del sorteo con los papeles dentro, esperando a sortear
      drawn: null,  // id del último sorteo hecho (la pantalla lo usa para saber que tiene que animarlo)
      participants: Array.from({ length: 16 }, (_, i) => ({ id: uid(), name: defaultName(i), img: null })),
      results: {}
    };
  }

  function normalize(s) {
    const d = defaultState();
    const out = Object.assign({}, d, s);
    out.info = Object.assign({}, d.info, s.info || {});
    // versiones anteriores tenían dos textos fijos arriba (tl / tr)
    if (s.info && s.info.promo === undefined && (s.info.tl || s.info.tr)) {
      out.info.promo = [s.info.tl, s.info.tr].filter(Boolean).join('\n');
    }
    // el título antiguo por defecto pasa a ser el nuevo (si no se había personalizado)
    if (out.info.title === 'CRUCE DE BARBEROS') out.info.title = d.info.title;
    if (!(out.tickerSpeed > 0)) out.tickerSpeed = d.tickerSpeed;
    if (!SIZES.includes(out.size)) out.size = 16;
    out.show = showById(s.show) ? s.show : null;
    // en pantalla solo hay una cosa a la vez: un show, una batalla presentada o el cuadro
    out.vs = !out.show && typeof s.vs === 'string' && /^\d+-\d+$/.test(s.vs) ? s.vs : null;
    out.vsTurn = out.vs && (s.vsTurn === 0 || s.vsTurn === 1) ? s.vsTurn : null;
    out.draw = !out.show && !out.vs && s.draw === true;
    out.drawn = typeof s.drawn === 'string' ? s.drawn : null;
    out.participants = Array.isArray(s.participants) ? s.participants.slice() : d.participants;
    resizeParticipants(out, out.size);
    out.results = s.results || {};
    return out;
  }

  function resizeParticipants(state, size) {
    const p = state.participants;
    state.reserve = state.reserve || [];
    // los que sobran se guardan aparte para no perder cromos al volver a ampliar
    if (p.length > size) state.reserve = p.splice(size).concat(state.reserve);
    while (p.length < size && state.reserve.length) p.push(state.reserve.shift());
    while (p.length < size) p.push({ id: uid(), name: defaultName(p.length), img: null });
  }

  function setSize(state, size) {
    resizeParticipants(state, size);
    state.size = size;
    state.results = {};
    state.vs = null;
    state.vsTurn = null;
  }

  /* ---------- IndexedDB ---------- */
  let dbp = null;
  function db() {
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        const rq = indexedDB.open(DB_NAME, 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore(STORE);
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => rej(rq.error);
      });
    }
    return dbp;
  }
  async function load() {
    const d = await db();
    return new Promise((res, rej) => {
      const rq = d.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
      rq.onsuccess = () => res(rq.result ? normalize(rq.result) : defaultState());
      rq.onerror = () => rej(rq.error);
    });
  }
  async function save(state) {
    const d = await db();
    return new Promise((res, rej) => {
      const tx = d.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(JSON.parse(JSON.stringify(state)), KEY);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  }

  /* ---------- Señales entre pantallas ---------- */
  const chan = 'BroadcastChannel' in window ? new BroadcastChannel('cruce-barberos') : null;
  const seen = new Set();
  function signal(msg = {}) {
    msg.id = Date.now() + '-' + uid();
    seen.add(msg.id);   // el aviso propio no se atiende aquí (la red de seguridad de listen lo vería)
    if (chan) chan.postMessage(msg);
    try { localStorage.setItem('cb-signal', JSON.stringify(msg)); } catch (e) { /* sin localStorage */ }
  }
  function listen(fn) {
    const handle = msg => {
      if (!msg || !msg.id || seen.has(msg.id)) return;
      seen.add(msg.id);
      fn(msg);
    };
    const stored = () => {
      try { return JSON.parse(localStorage.getItem('cb-signal') || 'null'); } catch (e) { return null; }
    };
    // el último aviso guardado es de antes de abrir esta página: no se repite al cargar
    const last = stored();
    if (last && last.id) seen.add(last.id);
    if (chan) chan.onmessage = e => handle(e.data);
    window.addEventListener('storage', e => {
      if (e.key === 'cb-signal' && e.newValue) {
        try { handle(JSON.parse(e.newValue)); } catch (err) { /* ignorar */ }
      }
    });
    // Red de seguridad: si el aviso directo no llega (pasa en algunos navegadores y al abrir los
    // archivos sin servidor), se mira el último aviso guardado dos veces por segundo
    setInterval(() => handle(stored()), 500);
  }

  /* ---------- Lógica del cuadro ---------- */
  const rounds = size => Math.round(Math.log2(size));
  const rkey = (r, m) => r + '-' + m;

  function entrant(state, r, s) {
    if (r === 0) return state.participants[s] ? state.participants[s].id : null;
    const w = state.results[rkey(r - 1, s)];
    if (w !== 0 && w !== 1) return null;
    return entrant(state, r - 1, 2 * s + w);
  }
  const person = (state, id) => state.participants.find(p => p.id === id) || null;

  function match(state, r, m) {
    const w = state.results[rkey(r, m)];
    return { a: entrant(state, r, 2 * m), b: entrant(state, r, 2 * m + 1), w: (w === 0 || w === 1) ? w : null };
  }

  function setResult(state, r, m, w) {
    const prev = state.results[rkey(r, m)];
    if (prev === w) return false;
    // si cambia el ganador, se invalidan los cruces posteriores por los que pasaba
    const k = rounds(state.size);
    let rr = r + 1, mm = m >> 1;
    while (rr < k) { delete state.results[rkey(rr, mm)]; rr++; mm >>= 1; }
    if (w === null || w === undefined) delete state.results[rkey(r, m)];
    else state.results[rkey(r, m)] = w;
    return true;
  }

  function champion(state) {
    return entrant(state, rounds(state.size), 0);
  }

  // Ronda en juego = la primera con cruces pendientes
  function currentRound(state) {
    const k = rounds(state.size);
    for (let r = 0; r < k; r++) {
      const n = state.size >> (r + 1);
      for (let m = 0; m < n; m++) if (match(state, r, m).w === null) return r;
    }
    return k;
  }

  function roundName(state, r) {
    return ROUND_NAMES[state.size >> r] || '';
  }

  /* Escena que toca en pantalla según el estado (null = el cuadro):
       { kind: 'show', show }             → el show de un artista
       { kind: 'vs', r, m, a, b, turn }   → la presentación de una batalla (a y b son los dos participantes;
                                            turn = quién rapea ahora: 0 = a, 1 = b, null = nadie)
       { kind: 'draw' }                   → la caja del sorteo, con un papel por participante dentro
     key identifica la escena: si cambia, la pantalla hace la transición (el turno no forma parte: cambiar
     de turno no vuelve a presentar la batalla). */
  function scene(state) {
    const show = showById(state.show);
    if (show) return { kind: 'show', key: 'show:' + show.id, show };
    if (typeof state.vs === 'string') {
      const [r, m] = state.vs.split('-').map(Number);
      if (r >= 0 && r < rounds(state.size) && m >= 0 && m < (state.size >> (r + 1))) {
        const mt = match(state, r, m);
        const a = mt.a && person(state, mt.a), b = mt.b && person(state, mt.b);
        const turn = state.vsTurn === 0 || state.vsTurn === 1 ? state.vsTurn : null;
        if (a && b) return { kind: 'vs', key: `vs:${r}-${m}:${a.id}:${b.id}`, r, m, a, b, turn };
      }
    }
    if (state.draw) return { kind: 'draw', key: 'draw' };
    return null;
  }

  /* RNG con semilla para que el rasgado de cada cromo sea siempre igual */
  function seeded(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return () => {
      h += 0x6D2B79F5;
      let t = h;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Línea de corte dentada en coordenadas 0..1 de la tarjeta (de izquierda a derecha)
  function tearLine(seed) {
    const rnd = seeded(seed || 'x');
    const y0 = 0.30 + rnd() * 0.12;
    const y1 = 0.58 + rnd() * 0.12;
    const n = 16;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      let x = t, y = y0 + (y1 - y0) * t;
      if (i > 0 && i < n) {
        const j = (i % 2 ? 1 : -1) * (0.012 + rnd() * 0.03);
        x += (rnd() - 0.5) * 0.025;
        y += j;
      }
      pts.push([x, y]);
    }
    return pts;
  }
  // a / b = las dos mitades del cromo; ea / eb = el papel blanco que asoma por el borde rasgado
  function tearClips(seed) {
    const pts = tearLine(seed);
    const rnd = seeded((seed || 'x') + ':fibra');
    const P = ([x, y]) => `${(x * 100).toFixed(2)}% ${(y * 100).toFixed(2)}%`;
    const dense = [];
    const M = 60;
    for (let i = 0; i <= M; i++) {
      const t = (i / M) * (pts.length - 1);
      const j = Math.min(pts.length - 2, Math.floor(t)), f = t - j;
      dense.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f]);
    }
    const fiber = sign => dense.map(([x, y]) => [x, y + sign * (0.006 + rnd() * rnd() * 0.04)]);
    const ea = fiber(1), eb = fiber(-1);
    const poly = list => `polygon(${list.join(',')})`;
    return {
      a: poly(['0% 0%', '100% 0%'].concat(pts.slice().reverse().map(P))),
      b: poly(pts.map(P).concat(['100% 100%', '0% 100%'])),
      ea: poly(['0% 0%', '100% 0%'].concat(ea.slice().reverse().map(P))),
      eb: poly(eb.map(P).concat(['100% 100%', '0% 100%'])),
      pts
    };
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  return {
    SIZES, ROUND_NAMES, SHOWS, showById, uid, defaultName, defaultState, normalize, setSize,
    load, save, signal, listen,
    rounds, rkey, entrant, person, match, setResult, champion, currentRound, roundName, scene,
    tearLine, tearClips, seeded, esc
  };
})();
