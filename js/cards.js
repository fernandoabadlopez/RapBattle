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

  // size = ancho en px del cromo (para escalar las iniciales); style = estilos extra del contenedor
  function cromo(p, size = 0, style = '') {
    const fs = size ? `font-size:${(size * 0.22).toFixed(1)}px;` : '';
    if (!p) return `<div class="cromo empty" style="${fs}${style}"></div>`;
    const inner = p.img
      ? `<img src="${src(p.img)}" alt="" draggable="false">`
      : `<div class="ph"><span>${CB.esc(initials(p.name))}</span></div>`;
    return `<div class="cromo" style="${fs}${style}">${inner}<div class="grain"></div></div>`;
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

  return { initials, cromo, torn, src };
})();
