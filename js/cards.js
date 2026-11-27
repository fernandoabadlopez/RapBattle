/* Plantillas HTML de los cromos, compartidas por editor y pantalla */
const Cards = (() => {
  function initials(name) {
    const words = String(name || '').trim().toUpperCase().split(/\s+/).filter(Boolean);
    if (!words.length) return '✶';
    return words.map(w => (/^\d+$/.test(w) ? w : w[0])).slice(0, 2).join('');
  }

  // Convierte las imágenes (data URL) en blob URLs cacheadas: el HTML queda ligero y el navegador no re-decodifica
  const cache = new Map();
  function src(img) {
    if (!img || !img.startsWith('data:')) return img;
    const key = img.length + ':' + img.slice(-48) + img.slice(30, 90);
    let url = cache.get(key);
    if (!url) {
      try {
        const [head, b64] = img.split(',');
        const mime = (head.match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        url = URL.createObjectURL(new Blob([bytes], { type: mime }));
      } catch (e) { url = img; }
      cache.set(key, url);
    }
    return url;
  }

  /* ---------- Plantilla "cartel" ----------
     Cada participante sale en la misma tarjeta, como los carteles de la serie: papel rojo, banda
     negra con el nombre, la foto en blanco y negro y un pie con su número. Basta con su foto. */

  // Lo que va impreso en todas: el número de cada participante y los rótulos pequeños del evento.
  // Solo los de la derecha (la edición, arriba, y la zona, bajo el nombre); los de la izquierda
  // (el local y "Hip Hop Kultura") se quitaron de las tarjetas.
  let roster = new Map(), texts = { tr: '', br: '' };
  function setContext(state) {
    roster = new Map((state.participants || []).map((p, i) => [p.id, i + 1]));
    const info = state.info || {};
    const promo = String(info.promo || '').split('\n').map(s => s.trim()).filter(Boolean);
    texts = { tr: promo.slice(1).join(' '), br: info.br || '' };
  }

  // El nombre va en un SVG cuyo lienzo es justo la caja del texto: así se ajusta solo al hueco de
  // la banda a cualquier tamaño de tarjeta, sin tener que medir después. Si el nombre es largo y
  // tiene varias palabras, se parte en dos líneas cuando así las letras quedan más grandes.
  const mctx = document.createElement('canvas').getContext('2d');
  const CAP = 79, GAP = 14;            // alto de una mayúscula de Impact a 100 px y aire entre líneas
  const BOX1 = 5.6, BOX2 = 4.5;        // proporción (ancho/alto) del hueco para una línea y para dos
  function nameSVG(name) {
    const t = String(name || '').trim().toUpperCase().replace(/\s+/g, ' ');
    if (!t) return '';
    mctx.font = "100px Cartel, Impact, 'Arial Narrow', sans-serif";
    const w = s => Math.max(1, mctx.measureText(s).width);
    const W1 = w(t), words = t.split(' ');
    const line = (s, x, y) => `<text x="${x.toFixed(1)}" y="${y}" text-anchor="middle">${CB.esc(s)}</text>`;
    if (words.length > 1) {
      let best = null;
      for (let i = 1; i < words.length; i++) {
        const a = words.slice(0, i).join(' '), b = words.slice(i).join(' '), m = Math.max(w(a), w(b));
        if (!best || m < best.m) best = { a, b, m };
      }
      const H2 = CAP * 2 + GAP;
      const one = Math.min(1, BOX1 / (W1 / CAP)) * .7;                       // alto de letra que sale en una línea…
      const two = Math.min(1, BOX2 / (best.m / H2)) * .88 * CAP / H2;       // …y en dos (en fracción del alto de la banda)
      if (two > one * 1.12) {
        return `<svg class="c-nm two" viewBox="0 0 ${best.m.toFixed(1)} ${H2}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${line(best.a, best.m / 2, CAP)}${line(best.b, best.m / 2, H2)}</svg>`;
      }
    }
    return `<svg class="c-nm" viewBox="0 0 ${W1.toFixed(1)} ${CAP}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${line(t, W1 / 2, CAP)}</svg>`;
  }

  // size = ancho en px del cromo (solo lo usa el dorso vacío); style = estilos extra del contenedor
  function cromo(p, size = 0, style = '') {
    const fs = size ? `font-size:${(size * 0.22).toFixed(1)}px;` : '';
    if (!p) return `<div class="cromo empty" style="${fs}${style}"></div>`;
    const n = roster.get(p.id);
    // rótulo pequeño: la edición va arriba a la izquierda; la zona, bajo el nombre a la derecha
    const small = (t, left) => t ? `<div class="c-mt${left ? ' izq' : ''}"><span>${CB.esc(t)}</span></div>` : '';
    const foto = p.img
      ? `<div class="c-foto"><img src="${src(p.img)}" alt="" draggable="false"></div>`
      : `<div class="c-foto vacia"></div>`;   // sin foto todavía: micro sobre el arco rojo
    return `<div class="cromo c-cartel" style="${style}"><div class="c-in">` +
      small(texts.tr, true) +
      `<div class="c-band">${nameSVG(p.name)}</div>` +
      small(texts.br) +
      foto +
      `<div class="c-foot"><span>Participante</span><span>${n ? 'Nº ' + String(n).padStart(2, '0') : ''}</span></div>` +
      // (las texturas son <div>, no <i>: la escena de batalla da forma de celo a todo <i> del cartel pegado)
      `</div><div class="c-paper"></div><div class="c-worn"></div></div>`;
  }

  // fresh = recién cortado: mitades juntas y a color (la animación las separa después)
  function torn(p, fresh = false, size = 0, style = '') {
    const c = CB.tearClips(p.id);
    const card = cromo(p, size);
    return `<div class="torn${fresh ? ' fresh' : ''}" style="${style}">
      <div class="piece pa"><div class="paper" style="clip-path:${c.ea}"></div><div class="clip" style="clip-path:${c.a}">${card}</div></div>
      <div class="piece pb"><div class="paper" style="clip-path:${c.eb}"></div><div class="clip" style="clip-path:${c.b}">${card}</div></div>
    </div>`;
  }

  return { initials, cromo, torn, src, setContext };
})();
