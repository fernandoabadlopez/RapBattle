/* Sonidos de la pantalla.

   QUÉ SUENA: grabaciones reales de dominio público (carpeta sonidos/, ver sonidos/CREDITOS.txt):
   celo, tijera, papel rasgado, espray, golpe, scratch, campana, bocina, público y, para el sorteo,
   la caja de cartón y los papelitos. Si un archivo
   no carga, suena en su lugar el sonido sintetizado de antes, así que nunca se queda mudo por eso.

   PARA QUE SUENE SIEMPRE: el navegador no deja sonar a una página hasta que alguien hace clic en
   ella, y eso se pierde cada vez que la pantalla se recarga. Por eso, cuando la pantalla no tiene
   el audio desbloqueado, le pide al editor que reproduzca el sonido por ella (canal 'cruce-sonido').
   El editor siempre lo tiene, porque es donde se pulsan los botones, y sale por los mismos altavoces. */
const Sound = (() => {
  let ctx = null, master = null;
  let enabled = true;
  let noiseBuf = null;
  let role = 'pantalla';   // 'pantalla' = decide qué suena · 'editor' = reproduce lo que le pide la pantalla

  /* ---------- Muestras ---------- */
  const DIR = 'sonidos/';
  const FILES = {
    celo: 'celo.wav',
    tijera1: 'tijera-1.wav', tijera2: 'tijera-2.wav', tijera3: 'tijera-3.wav', tijera4: 'tijera-4.wav',
    rasgado: 'rasgado.wav',
    espray: 'espray.wav', agitar: 'espray-agitar.wav',
    scratch: 'scratch.wav',
    golpe: 'golpe.wav',
    campana: 'campana.wav',
    dj: 'scratch-dj.wav',
    bocina: 'bocina.wav',
    publico: 'publico.wav',
    // botonera de ambiente
    disparo: 'pad-disparo.wav', cargar: 'pad-cargar.wav',
    ohh: 'pad-ohh.wav', abucheo: 'pad-abucheo.wav',
    rewind: 'pad-rewind.wav', sirena: 'pad-sirena.wav',
    explosion: 'pad-explosion.wav', bajo: 'pad-bajo.wav',
    // sorteo: la caja de cartón y los papelitos
    cajaGolpe: 'caja-golpe.wav', solapa: 'caja-solapa.wav', cajaAgitar: 'caja-agitar.wav',
    papelVuelo: 'papel-vuelo.wav', papelGolpe: 'papel-golpe.wav'
  };
  const buffers = {};
  // se descodifican al cargar la página, sin necesitar el audio desbloqueado
  (function load() {
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Off || !window.fetch) return;
    let dec;
    try { dec = new Off(1, 1, 44100); } catch (e) { return; }
    for (const [name, file] of Object.entries(FILES)) {
      fetch(DIR + file)
        .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then(ab => new Promise((res, rej) => dec.decodeAudioData(ab, res, rej)))
        .then(buf => { buffers[name] = buf; })
        .catch(() => { /* sin archivo: ese sonido usará el sintetizado */ });
    }
  })();

  /* ---------- Motor ---------- */
  function unlock() {
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        master = ctx.createGain();
        master.gain.value = 0.9;
        master.connect(ctx.destination);
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch (e) { ctx = null; }
  }
  const running = () => !!ctx && ctx.state === 'running';

  function noise() {
    if (noiseBuf) return noiseBuf;
    const len = ctx.sampleRate * 1;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);

  // reproduce una muestra; devuelve false si no está cargada (y entonces toca el sintetizado)
  // at = segundos de espera antes de arrancar
  const live = new Set();   // lo que está sonando ahora mismo (para stopAll)
  function sample(name, { gain = 1, rate = 1, offset = 0, dur, at = 0 } = {}) {
    const buf = buffers[name];
    if (!buf) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(master);
    const item = { src, g };
    live.add(item);
    src.onended = () => live.delete(item);
    const t = ctx.currentTime + at;
    if (dur) {   // solo un trozo, con un fundido corto al final para que no chasquee
      g.gain.setValueAtTime(gain, t + Math.max(0, dur - 0.06));
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      src.start(t, offset, dur + 0.02);
    } else {
      src.start(t, offset);
    }
    return true;
  }

  /* ---------- Sintetizados (reserva) ---------- */
  function synthSnip() {
    const t = ctx.currentTime;
    // roce metálico
    const n = ctx.createBufferSource(); n.buffer = noise();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 5200; bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.55, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    n.connect(bp).connect(g).connect(master);
    n.start(t, Math.random() * 0.5); n.stop(t + 0.09);
    // "clic" de las hojas al cerrarse
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(3100, t + 0.05);
    o.frequency.exponentialRampToValueAtTime(1800, t + 0.09);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t + 0.05);
    og.gain.exponentialRampToValueAtTime(0.18, t + 0.053);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(og).connect(master);
    o.start(t + 0.05); o.stop(t + 0.11);
  }

  function synthRip() {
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
    n.connect(bp).connect(g).connect(master);
    n.start(t); n.stop(t + dur + 0.1);
  }

  // golpe grave; k = volumen (se usa entero como reserva y más bajo para dar cuerpo a la muestra)
  function synthThud(k = 1) {
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9 * k, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + 0.4);
    const n = ctx.createBufferSource(); n.buffer = noise();
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.5 * k, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    n.connect(lp).connect(ng).connect(master);
    n.start(t); n.stop(t + 0.15);
  }

  function synthSpray(dur) {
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
    n.connect(hp).connect(pk).connect(g).connect(master);
    n.start(t); n.stop(t + dur + 0.15);
  }

  function synthWhoosh() {
    const t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = noise();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2;
    bp.frequency.setValueAtTime(400, t);
    bp.frequency.exponentialRampToValueAtTime(2200, t + 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    n.connect(bp).connect(g).connect(master);
    n.start(t); n.stop(t + 0.75);
  }

  // campana sencilla: dos parciales que se apagan
  function synthBell() {
    const t = ctx.currentTime;
    for (const [f, k] of [[880, .5], [1318, .3], [2210, .15]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(k, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 1.7);
    }
  }

  /* ---------- Los sonidos ---------- */
  const PLAY = {
    // tijeretazo al cortar el cromo del eliminado (cuatro cortes distintos, al azar)
    snip() { sample('tijera' + (1 + Math.floor(Math.random() * 4)), { gain: .95, rate: rnd(.94, 1.08) }) || synthSnip(); },
    // el cromo se rasga
    rip() { sample('rasgado', { gain: 1 }) || synthRip(); },
    // golpe (un cartel o un cromo contra la pared, el campeón): la muestra da el chasquido y el grave, el cuerpo
    thud() { if (sample('golpe', { gain: 1 })) synthThud(.55); else synthThud(1); },
    // siseo de espray durante `dur` segundos: se repite el tramo central de la muestra lo que haga falta
    spray(dur = 1) {
      const buf = buffers.espray;
      if (!buf) { synthSpray(dur); return; }
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true; src.loopStart = 0.16; src.loopEnd = Math.min(0.6, buf.duration - 0.05);
      src.playbackRate.value = rnd(.97, 1.04);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.8, t + 0.03);
      g.gain.setValueAtTime(0.8, t + dur);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.14);
      src.connect(g).connect(master);
      src.start(t); src.stop(t + dur + 0.16);
    },
    // el bote de espray agitándose (la bolita), antes de pintar
    shake(dur = .7) { sample('agitar', { gain: .9, offset: .05, dur }); },
    // paso de carta / movimiento rápido
    whoosh() { synthWhoosh(); },
    // un celo que se despega
    peel() { sample('celo', { gain: .9, rate: rnd(.9, 1.16) }) || synthSnip(); },
    // un celo que se vuelve a pegar: un toque seco y corto
    stick() { sample('golpe', { gain: .32, rate: rnd(1.7, 2.1) }) || synthSnip(); },
    // scratch de vinilo en los cambios de escena
    scratch() { sample('scratch', { gain: .8 }) || synthWhoosh(); },
    // campana de combate al presentar una batalla
    bell() { sample('campana', { gain: .9 }) || synthBell(); },
    // scratch de DJ que acompaña a la campana al empezar una batalla
    dj() { sample('dj', { gain: .85 }); },
    // bocina y público, con el campeón
    horn() { sample('bocina', { gain: .8 }); },
    crowd() { sample('publico', { gain: .6 }); },

    /* --- sorteo (js/sorteo.js) --- */
    // la caja de cartón cae al suelo (o se deja de golpe tras agitarla)
    boxDrop() { sample('cajaGolpe', { gain: .95, rate: rnd(.95, 1.05) }) || synthThud(.8); },
    // una solapa de la caja que se abre o se cierra
    flap() { sample('solapa', { gain: .75, rate: rnd(.9, 1.15) }) || synthSnip(); },
    // agitar la caja cerrada con los papeles dentro
    boxShake() { sample('cajaAgitar', { gain: .95 }) || synthWhoosh(); },
    // un papelito que vuela (entra en la caja o sale hacia su cruce)
    paperFly() { sample('papelVuelo', { gain: .4, rate: rnd(.9, 1.25) }) || synthWhoosh(); },
    // el papel llega a su sitio del cuadro
    paperSlap() { sample('papelGolpe', { gain: .7, rate: rnd(.92, 1.1) }) || synthSnip(); },

    /* --- solo de la botonera de ambiente --- */
    // tres disparos seguidos de pistola (el mismo tiro, con un pelín de variación)
    shots() { [0, .15, .31].forEach(at => sample('disparo', { gain: .9, rate: rnd(.96, 1.05), at })); },
    // corredera de la pistola
    cock() { sample('cargar', { gain: .95 }); },
    // el "¡uuuuh!" del público cuando un MC suelta una punchline (tecla 6)
    ooh() { sample('ohh', { gain: .9 }); },
    boo() { sample('abucheo', { gain: .8 }); },
    // rebobinado de vinilo ("pull up")
    rewind() { sample('rewind', { gain: .9 }); },
    siren() { sample('sirena', { gain: .75 }); },
    // bombazo: explosión con caída de bajo por debajo
    boom() { sample('explosion', { gain: 1 }); sample('bajo', { gain: .8 }); }
  };

  /* ---------- Botonera de ambiente ----------
     Efectos para lanzar a mano durante las batallas. Cada uno va en una tecla de número (fila de
     arriba o teclado numérico); el editor pinta un botón por cada uno. La tecla 0 no es un efecto:
     corta todo lo que esté sonando (stop: true). Para cambiar un efecto de tecla o de nombre, basta
     con tocar esta lista. (La ovación del público, fn: 'crowd', ya no tiene tecla: suena sola al coronar al campeón.)
     `icon` es el nombre del dibujo del botón; los dibujos están en js/editor.js (PAD_ICONS). */
  const PADS = [
    { key: '1', label: 'Bocina',   icon: 'horn',   fn: 'horn' },
    { key: '2', label: 'Disparos', icon: 'shots',  fn: 'shots' },
    { key: '3', label: 'Cargar',   icon: 'cock',   fn: 'cock' },
    { key: '4', label: 'Campana',  icon: 'bell',   fn: 'bell' },
    { key: '5', label: 'Abucheo',  icon: 'boo',    fn: 'boo' },
    { key: '6', label: '¡Uuuh!',   icon: 'ooh',    fn: 'ooh' },
    { key: '7', label: 'Rewind',   icon: 'rewind', fn: 'rewind' },
    { key: '8', label: 'Sirena',   icon: 'siren',  fn: 'siren' },
    { key: '9', label: 'Bombazo',  icon: 'boom',   fn: 'boom' },
    { key: '0', label: 'Parar',    icon: 'stop',   stop: true }
  ];
  // corta en seco (con un fundido cortísimo) todo lo que esté sonando en esta página…
  function stopAll() {
    // …y, si es la pantalla, también lo que el editor esté reproduciendo por ella
    if (role === 'pantalla' && relay) relay.postMessage({ stop: true });
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const { src, g } of live) {
      try {
        g.gain.cancelScheduledValues(t);
        g.gain.setTargetAtTime(0, t, .03);
        src.stop(t + .15);
      } catch (e) { /* ya había terminado */ }
    }
  }

  /* ---------- Quién lo reproduce ---------- */
  const relay = 'BroadcastChannel' in window ? new BroadcastChannel('cruce-sonido') : null;

  function fire(name, args) {
    if (!enabled) return;
    const play = () => { try { PLAY[name](...args); } catch (e) { console.error(e); } };
    if (!ctx) unlock();              // por si el navegador ya deja sonar sin clic
    if (running()) { play(); return; }
    unlock();                        // se intenta reanudar para el siguiente
    // esta página no puede sonar ahora mismo: que lo haga el editor…
    if (role === 'pantalla' && relay) { relay.postMessage({ name, args }); return; }
    // …o, si esto es el editor (la tecla o el clic acaban de desbloquear el audio), en cuanto arranque
    if (ctx) ctx.resume().then(() => { if (running()) play(); }).catch(() => {});
  }

  // El editor llama a esto: reproduce los sonidos que la pantalla no puede dar
  function listenRelay() {
    role = 'editor';
    if (!relay) return;
    relay.onmessage = e => {
      const m = e.data || {};
      if (m.stop) { stopAll(); return; }
      if (!PLAY[m.name]) return;
      if (!ctx) unlock();
      if (running()) { try { PLAY[m.name](...(m.args || [])); } catch (err) { console.error(err); } }
      else unlock();
    };
  }

  const api = {
    unlock, listenRelay, stopAll, PADS,
    // lanza el efecto de la tecla `key` de la botonera ('1'…'9', '0'); devuelve si existe
    pad(key) {
      const p = PADS.find(x => x.key === String(key));
      if (!p) return false;
      if (p.stop) stopAll(); else fire(p.fn, []);
      return true;
    },
    set enabled(v) { enabled = !!v; },
    get enabled() { return enabled; },
    get unlocked() { return running(); },
    get loaded() { return Object.keys(buffers).length; }   // cuántas muestras hay cargadas (de 27)
  };
  for (const name of Object.keys(PLAY)) api[name] = (...args) => fire(name, args);
  return api;
})();
