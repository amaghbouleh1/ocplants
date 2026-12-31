(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // Confirm destructive actions
  $$('form[data-confirm]').forEach((f) => f.addEventListener('submit', (e) => { if (!confirm(f.dataset.confirm)) e.preventDefault(); }));

  // "Saved" toast
  if (new URLSearchParams(location.search).get('saved')) {
    const t = document.createElement('div'); t.className = 'a-toast'; t.textContent = 'Saved'; document.body.append(t);
    setTimeout(() => t.remove(), 2200); history.replaceState(null, '', location.pathname);
  }

  // Character counters
  $$('.a-count').forEach((el) => {
    const input = document.getElementById(el.dataset.for); const max = +el.dataset.max;
    const upd = () => { const n = input.value.length; el.textContent = `${n}/${max}`; el.classList.toggle('over', n > max); };
    input.addEventListener('input', upd); upd();
  });

  // ---------- Photos ----------
  const box = $('#photos'); if (!box) return;
  const field = $('#photos-field'); const form = $('#plant-form');
  let photos = JSON.parse(box.dataset.photos || '[]'); let pending = 0;
  const thumb = (k) => (k.startsWith('photos/') ? '/' : '/img/') + k.replace(/\.jpg$/, '-sm.jpg');
  function render() {
    field.value = JSON.stringify(photos);
    box.innerHTML = '';
    photos.forEach((k, i) => {
      const d = document.createElement('div'); d.className = 'a-ph';
      d.innerHTML = `<img src="${thumb(k)}" alt="">${i === 0 ? '<span class="a-cover">Cover</span>' : ''}
        <div class="a-ph-ctl"><button type="button" data-a="l" aria-label="Move left">‹</button><button type="button" data-a="x" aria-label="Remove">✕</button><button type="button" data-a="r" aria-label="Move right">›</button></div>`;
      d.addEventListener('click', (e) => {
        const a = e.target.dataset.a; if (!a) return;
        if (a === 'x') photos.splice(i, 1);
        if (a === 'l' && i > 0) [photos[i - 1], photos[i]] = [photos[i], photos[i - 1]];
        if (a === 'r' && i < photos.length - 1) [photos[i + 1], photos[i]] = [photos[i], photos[i + 1]];
        render();
      });
      box.append(d);
    });
    for (let j = 0; j < pending; j++) { const d = document.createElement('div'); d.className = 'a-ph loading'; d.textContent = 'Uploading…'; box.append(d); }
  }
  render();

  async function loadImage(file) {
    if ('createImageBitmap' in window) { try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {} }
    return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); });
  }
  function resize(src, max, q) {
    const w = src.width, h = src.height, s = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
    return new Promise((r) => c.toBlob(r, 'image/jpeg', q));
  }
  const up = (key, blob) => fetch('/admin/api/upload?key=' + encodeURIComponent(key), { method: 'POST', body: blob, headers: { 'Content-Type': 'image/jpeg' } })
    .then((r) => { if (!r.ok) throw new Error('Upload failed'); });

  $('#photo-input').addEventListener('change', async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    pending += files.length; render();
    for (const f of files) {
      try {
        const im = await loadImage(f);
        const id = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2)).toLowerCase();
        const key = `plants/${id}.jpg`;
        const [lg, md, sm] = await Promise.all([resize(im, 1800, 0.84), resize(im, 1200, 0.8), resize(im, 700, 0.8)]);
        await Promise.all([up(key, lg), up(key.replace('.jpg', '-md.jpg'), md), up(key.replace('.jpg', '-sm.jpg'), sm)]);
        photos.push(key);
      } catch (err) { alert('One photo could not be uploaded: ' + err.message); }
      pending--; render();
    }
  });
  form.addEventListener('submit', (e) => { if (pending) { e.preventDefault(); alert('Please wait for photos to finish uploading.'); } });

  // ---------- AI description ----------
  const btn = $('#ai-btn'); const status = $('#ai-status');
  btn.addEventListener('click', async () => {
    const fd = new FormData(form);
    const data = Object.fromEntries([...fd.entries()].filter(([k]) => k !== 'tags' && k !== 'photos'));
    data.tags = fd.getAll('tags');
    if (!data.name && !data.source) { status.textContent = 'Add the plant name or paste a listing first.'; return; }
    btn.disabled = true; status.textContent = 'Writing…';
    try {
      const r = await fetch('/admin/api/describe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Failed');
      if (j.description) $('#description').value = j.description;
      if (j.seo_title) $('#seo_title').value = j.seo_title;
      if (j.meta_description) $('#meta_description').value = j.meta_description;
      if (j.botanical && !form.botanical.value) form.botanical.value = j.botanical;
      const fl = j.fields || {};
      ['name', 'price', 'height_in', 'width_in', 'pot_diameter_in', 'pot_height_in', 'vessel', 'light', 'care', 'placement'].forEach((k) => {
        const el = form.elements[k];
        if (el && !el.value && fl[k] != null && fl[k] !== '') el.value = fl[k];
      });
      if (fl.sold === true && form.elements.status) form.elements.status.value = 'sold';
      (j.tags || []).forEach((t) => { const cb = form.querySelector(`input[name=tags][value="${t}"]`); if (cb) cb.checked = true; });
      $$('.a-count').forEach((el) => document.getElementById(el.dataset.for).dispatchEvent(new Event('input')));
      form.querySelector('details')?.setAttribute('open', '');
      status.textContent = 'Done — review and edit before publishing.';
    } catch (err) { status.textContent = err.message; }
    btn.disabled = false;
  });
})();

// Crosspost kit: copy buttons
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('[data-copy]');
  if (!b) return;
  var el = document.getElementById(b.getAttribute('data-copy'));
  if (!el) return;
  var done = function () { var t = b.textContent; b.textContent = 'Copied'; setTimeout(function () { b.textContent = t; }, 1200); };
  if (navigator.clipboard) navigator.clipboard.writeText(el.value).then(done, function () { el.select(); document.execCommand('copy'); done(); });
  else { el.select(); document.execCommand('copy'); done(); }
});
