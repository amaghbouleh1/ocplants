// "Redraw email pictures" on /admin/outreach: draws every picture the photo version of the outreach email can use and saves
// it in R2 under outreach/. Same design and file names as build_pictures() in tools/outreach/build_email.py: change both together.
(() => {
  const btn = document.getElementById('opic'), msg = document.getElementById('opicmsg');
  if (!btn) return;
  const S = 2, NIGHT = '#08150f', GREEN = '#0e2419', IVORY = '#f1ebdc', SOFT = '#d3d6c6', MUTED = '#aeb8ac', BRASS = '#c9aa6c';
  const CUTS = [[0, 208], [208, 184], [392, 208]];
  const canvas = (w, h, bg) => { const c = document.createElement('canvas'); c.width = w * S; c.height = h * S; const d = c.getContext('2d'); d.scale(S, S); d.imageSmoothingQuality = 'high'; d.fillStyle = bg; d.fillRect(0, 0, w, h); return [c, d]; };
  const image = async (src) => { const r = await fetch(src); if (!r.ok) throw new Error('could not load ' + src); return createImageBitmap(await r.blob(), { imageOrientation: 'from-image' }); };
  // y is the top of the line, as in the Python version
  const text = (d, s, x, y, font, color) => { d.font = font; d.fillStyle = color; d.fillText(s, x, y + d.measureText(s).fontBoundingBoxAscent); };
  const wrap = (d, s, font, width) => { d.font = font; const out = []; let cur = ''; for (const w of s.split(' ')) { const t = cur ? cur + ' ' + w : w; if (!cur || d.measureText(t).width <= width) cur = t; else { out.push(cur); cur = w; } } return [...out, cur]; };
  const save = async (c, name) => {
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
    const r = await fetch('/admin/api/outreach-picture?name=' + encodeURIComponent(name), { method: 'POST', body: blob });
    if (!r.ok) throw new Error('could not save ' + name);
  };
  async function draw() {
    const { pieces, top, row2 } = JSON.parse(btn.dataset.pieces);
    const faces = [['OPSerif', 'bodoni-moda-latin-var', '400'], ['OPSans', 'manrope-latin-400-normal', '400'], ['OPSans', 'manrope-latin-600-normal', '600']];
    for (const [family, file, weight] of faces) document.fonts.add(await new FontFace(family, `url(/fonts/${file}.woff2)`, { weight }).load());
    let n = 0;
    const done = async (c, name) => { await save(c, name); msg.textContent = `Saved ${++n}…`; };

    let [c, d] = canvas(600, 80, NIGHT);
    d.drawImage(await image('/logo.png'), 36, 4, 72, 72); await done(c, 'email-band.jpg');
    [c, d] = canvas(600, 114, GREEN);
    text(d, 'Recent pieces', 32, 32, '28px OPSerif', IVORY);
    text(d, 'Each one is one of a kind. Some shown here have already found their homes.', 32, 73, '14px OPSans', SOFT); await done(c, 'email-head.jpg');
    [c, d] = canvas(600, 84, GREEN);
    const label = "See what's available", f = '600 15px OPSans'; d.font = f;
    const m = d.measureText(label), w = m.width + 56;
    d.fillStyle = BRASS; d.beginPath(); d.roundRect(32, 4, w, 48, 24); d.fill();
    d.fillStyle = NIGHT; d.fillText(label, 60, 28 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2); await done(c, 'email-btn.jpg');

    // Each piece in every column it is used in, once as available and once as collected.
    const tiles = new Set([top, ...Object.values(row2)].flatMap((r) => r.map((slug, i) => slug + ' ' + i)));
    for (const t of tiles) {
      const [slug, i] = [t.split(' ')[0], Number(t.split(' ')[1])], p = pieces[slug], [x0, cw] = CUTS[i], x = 32 + i * 184 - x0;
      const ph = await image(`/photos/${slug}/${p.photo}`), k = Math.min(ph.width / 168, ph.height / 224), sw = 168 * k, sh = 224 * k;
      for (const st of ['available', 'collected']) {
        [c, d] = canvas(cw, 342, GREEN);
        d.drawImage(ph, (ph.width - sw) / 2, (ph.height - sh) * p.crop, sw, sh, x, 0, 168, 224);
        let y = 234;
        for (const ln of wrap(d, p.title, '17px OPSerif', 168).slice(0, 2)) { text(d, ln, x, y, '17px OPSerif', IVORY); y += 22; }
        text(d, p.size, x, y + 1, '13px OPSans', SOFT); y += 20;
        text(d, st === 'collected' ? 'Collected' : p.pickupOnly ? 'Available, pickup only' : 'Available', x, y + 1, '13px OPSans', st === 'available' ? BRASS : MUTED);
        await done(c, `${slug}-c${i + 1}-${st}.jpg`);
      }
    }
    msg.textContent = `Done. ${n} pictures saved.`;
  }
  btn.addEventListener('click', async () => { btn.disabled = true; msg.textContent = 'Drawing…'; try { await draw(); } catch (e) { msg.textContent = 'Stopped: ' + e.message; } btn.disabled = false; });
})();
