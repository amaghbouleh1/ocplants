// New site photos and videos live in Cloudflare R2 (the PHOTOS bucket), not in the code folder.
//   ig/<name>          Instagram/Facebook queue media   → served at /img/ig/<name>
//   interiors/<name>   interior + homepage photos       → served at /img/interiors/<name>(-sm).jpg
//   covers/<slug>__<name>-md.jpg   800 px thumbnails of the photos bundled in public/photos/<slug>/<name>.jpg
//   models/<name>      3D plant models for /ar pages    → served at /img/models/<name>.glb, .usdz, .jpg
// Upload at /admin/media (same storage and same /img/ address as plant photos).
// Images already in public/ (photos/, ig/, ads-media/) stay where they are and keep working.
import { html } from 'hono/html';

const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4',
  usdz: 'model/vnd.usdz+zip', glb: 'model/gltf-binary' }; // 3D plant models (models/), see src/ar.js. iPhone AR needs exactly this usdz type.
export const typeOf = (k) => TYPES[(k.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
export const MEDIA_KEY = /^(ig|interiors)\/[a-z0-9][a-z0-9-]*\.(jpg|jpeg|png|webp|mp4)$/;

// GET/HEAD /img/<folder>/<file> from R2, with byte ranges (Instagram and Facebook fetch Reels videos this way).
export async function serveImg(c) {
  let key = `${c.req.param('folder')}/${c.req.param('file')}`;
  const range = c.req.header('range');
  const read = (k) => (c.req.method === 'HEAD' ? c.env.PHOTOS.head(k) : c.env.PHOTOS.get(k, range ? { range: c.req.raw.headers } : undefined));
  let obj = await read(key), standIn = false;
  // A plant photo added without its 800 px copy shows the full photo instead, cached briefly so the copy takes over once it exists.
  if (!obj && /^plants\/.+-md\.jpg$/.test(key)) { key = key.replace('-md.jpg', '.jpg'); obj = await read(key); standIn = true; }
  if (!obj && /^covers\/.+__.+-md\.jpg$/.test(key)) {
    const r = await c.env.ASSETS.fetch(new URL('/photos/' + key.slice(7).replace('__', '/').replace('-md.jpg', '.jpg'), c.req.url));
    if (r.ok) return new Response(r.body, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=300' } });
  }
  if (!obj) return c.notFound();
  const h = new Headers({
    'Content-Type': obj.httpMetadata?.contentType || typeOf(key),
    // Social queue media (ig/) can be replaced under the same name, so it is cached for a day unless the upload set its own value.
    'Cache-Control': standIn ? 'public, max-age=300' : obj.httpMetadata?.cacheControl || (key.startsWith('ig/') ? 'public, max-age=86400' : 'public, max-age=31536000, immutable'),
    ETag: obj.httpEtag, 'Accept-Ranges': 'bytes',
  });
  if (/^(estimates|models)\//.test(key)) h.set('X-Robots-Tag', 'noindex'); // client renders and plans, 3D models
  if (c.req.method === 'HEAD') { h.set('Content-Length', String(obj.size)); return new Response(null, { headers: h }); }
  if (range && obj.range) {
    const off = obj.range.offset ?? obj.size - obj.range.suffix, len = obj.range.length ?? obj.size - off;
    h.set('Content-Range', `bytes ${off}-${off + len - 1}/${obj.size}`); h.set('Content-Length', String(len));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set('Content-Length', String(obj.size));
  return new Response(obj.body, { headers: h });
}

export function registerMedia(admin, shell) {
  admin.get('/media', async (c) => {
    const [ig, int] = await Promise.all(['ig/', 'interiors/'].map((prefix) => c.env.PHOTOS.list({ prefix, limit: 500 })));
    const files = (l) => l.objects.filter((o) => !/-sm\.jpg$/.test(o.key)).sort((a, b) => (a.uploaded < b.uploaded ? 1 : -1));
    const row = (o) => html`<li><a href="/img/${o.key}" target="_blank">${/\.mp4$/.test(o.key) ? html`<span class="a-noimg">video</span>` : html`<img src="/img/${o.key.replace(/\.jpg$/, '') + (o.key.startsWith('interiors/') ? '-sm.jpg' : o.key.endsWith('.jpg') ? '.jpg' : '')}" alt="" loading="lazy">`}
      <span><strong>/img/${o.key}</strong><small>${(o.size / 1048576).toFixed(1)} MB · ${String(o.uploaded).slice(0, 10)}</small></span></a></li>`;
    return shell(c, 'Media', html`
<div class="a-head"><h1>Media</h1></div>
<section class="a-card"><h2>Upload</h2>
  <p class="a-muted">New photos and videos are stored in Cloudflare (same storage as plant photos), never in the code. Instagram files keep their size and format; interior photos are resized here to 1200 px and a 600 px thumbnail.</p>
  <form class="a-form" id="mup">
    <label>Folder <select name="folder"><option value="ig">Instagram queue (ig)</option><option value="interiors">Interiors &amp; homepage (interiors)</option></select></label>
    <label>Files <input type="file" name="files" multiple required accept="image/jpeg,image/png,image/webp,video/mp4"></label>
    <button class="a-btn" type="submit">Upload</button>
  </form>
  <ul class="p-rows" id="mout"></ul>
</section>
<section class="a-card"><h2>Instagram queue (${ig.objects.length})</h2><ul class="p-rows">${files(ig).map(row)}</ul></section>
<section class="a-card"><h2>Interiors (${files(int).length})</h2><ul class="p-rows">${files(int).map(row)}</ul></section>
<script>
(() => {
  const f = document.getElementById('mup'), out = document.getElementById('mout');
  const slug = (n) => n.toLowerCase().replace(/\\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'file';
  const ext = (n) => (n.split('.').pop() || 'jpg').toLowerCase().replace('jpeg', 'jpg');
  async function resize(file, w) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const s = Math.min(1, w / bmp.width), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  }
  const put = async (key, blob) => { const r = await fetch('/admin/api/media?key=' + encodeURIComponent(key), { method: 'POST', body: blob }); const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status); return j.key; };
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const folder = f.folder.value, btn = f.querySelector('button'); btn.disabled = true;
    for (const file of f.files.files) {
      const li = document.createElement('li'); li.textContent = file.name + '…'; out.prepend(li);
      try {
        if (folder === 'interiors') {
          const base = 'interiors/' + slug(file.name);
          await put(base + '.jpg', await resize(file, 1200)); await put(base + '-sm.jpg', await resize(file, 600));
          li.textContent = '✓ /img/' + base + '.jpg (+ -sm)';
        } else { const k = await put('ig/' + slug(file.name) + '.' + ext(file.name), file); li.textContent = '✓ /img/' + k; }
      } catch (err) { li.textContent = '✗ ' + file.name + ': ' + err.message; }
    }
    btn.disabled = false;
  });
})();
</script>`);
  });

  admin.post('/api/media', async (c) => {
    const key = (c.req.query('key') || '').toLowerCase().replace(/\.jpeg$/, '.jpg');
    const k2 = key.replace(/-sm\.jpg$/, '.jpg');
    if (!MEDIA_KEY.test(k2)) return c.json({ error: 'bad key' }, 400);
    const body = await c.req.arrayBuffer();
    if (body.byteLength > 95 * 1024 * 1024) return c.json({ error: 'too large' }, 413);
    await c.env.PHOTOS.put(key, body, { httpMetadata: { contentType: typeOf(key), cacheControl: 'public, max-age=86400' } });
    return c.json({ ok: true, key });
  });
}
