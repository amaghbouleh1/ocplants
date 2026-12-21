// Site media (photos, Instagram files, ad images) lives in R2 (PHOTOS bucket) under site/<path>,
// not in GitHub. URLs stay the same: /photos/..., /ig/..., /ads-media/... are served from R2 here.
// Add new files at /admin/media (upload), or by key with the R2 dashboard.
import { html } from 'hono/html';
import MANIFEST from './media-manifest.js';

export const MEDIA_DIRS = ['photos', 'ig', 'ads-media'];
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml', mp4: 'video/mp4', mov: 'video/quicktime', json: 'application/json' };
export const typeOf = (k) => TYPES[(k.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
const keyOf = (path) => 'site/' + path.replace(/^\/+/, '');

// GET/HEAD /photos/*, /ig/*, /ads-media/* — with byte ranges for video (Instagram fetches Reels this way).
export async function serveMedia(c) {
  const path = decodeURIComponent(new URL(c.req.url).pathname);
  if (path.includes('..')) return c.notFound();
  const key = keyOf(path);
  const range = c.req.header('range');
  const obj = c.req.method === 'HEAD' ? await c.env.PHOTOS.head(key) : await c.env.PHOTOS.get(key, range ? { range: c.req.raw.headers } : undefined);
  if (!obj) return c.notFound();
  const h = new Headers({
    'Content-Type': obj.httpMetadata?.contentType || typeOf(key),
    'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
    ETag: obj.httpEtag, 'Accept-Ranges': 'bytes',
  });
  if (path.startsWith('/ads-media/')) { h.set('Access-Control-Allow-Origin', '*'); h.set('X-Robots-Tag', 'noindex'); }
  if (c.req.method === 'HEAD') { h.set('Content-Length', String(obj.size)); return new Response(null, { headers: h }); }
  if (range && obj.range) {
    const off = obj.range.offset ?? (obj.size - obj.range.suffix), len = obj.range.length ?? (obj.size - off);
    h.set('Content-Range', `bytes ${off}-${off + len - 1}/${obj.size}`); h.set('Content-Length', String(len));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set('Content-Length', String(obj.size));
  return new Response(obj.body, { headers: h });
}

export function registerMedia(admin, shell) {
  admin.get('/media', async (c) => {
    const listed = await c.env.PHOTOS.list({ prefix: 'site/', limit: 1000 });
    const count = listed.objects.length + (listed.truncated ? '+' : '');
    return shell(c, 'Media', html`
<div class="a-head"><h1>Media</h1></div>
<section class="a-card"><h2>Upload</h2>
  <p class="a-muted">Files are stored in Cloudflare R2 and served at the same address on the site, e.g. folder <b>ig</b> → ocplants.com/ig/name.jpg. Uploading a file with an existing name replaces it.</p>
  <form class="a-form" method="post" action="/admin/media/upload" enctype="multipart/form-data">
    <label>Folder <input name="folder" value="ig" required pattern="(photos|ig|ads-media)(/[a-z0-9._-]+)*"></label>
    <label>Files <input type="file" name="files" multiple required></label>
    <button class="a-btn" type="submit">Upload</button>
  </form>
</section>
<section class="a-card"><h2>Stored in Cloudflare</h2><p class="a-muted">${count} files under site/ in the R2 bucket.</p>
  <button class="a-btn ghost" type="button" id="mig">Copy any missing files from the last build</button><p class="a-muted" id="migmsg" role="status" aria-live="polite"></p>
</section>
<script>
document.getElementById('mig').addEventListener('click', async (e) => {
  e.target.disabled = true; const m = document.getElementById('migmsg'); let off = 0, copied = 0, missing = 0;
  for (;;) { const r = await fetch('/admin/media/migrate?offset=' + off, { method: 'POST' }); const j = await r.json();
    copied += j.copied; missing += j.missing; m.textContent = 'Checked ' + j.next + ' of ' + j.total + ' · copied ' + copied + (missing ? ' · not in build ' + missing : '');
    if (j.next >= j.total) break; off = j.next; }
  m.textContent += ' · done';
});
</script>`);
  });

  admin.post('/media/upload', async (c) => {
    const f = await c.req.formData();
    const folder = String(f.get('folder') || '').replace(/^\/+|\/+$/g, '');
    if (!/^(photos|ig|ads-media)(\/[a-z0-9._-]+)*$/i.test(folder)) return c.text('Bad folder', 400);
    const done = [];
    for (const file of f.getAll('files')) {
      if (!file || typeof file === 'string' || !file.name) continue;
      const name = file.name.replace(/[^A-Za-z0-9._ -]/g, '').trim();
      const key = `site/${folder}/${name}`;
      await c.env.PHOTOS.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type || typeOf(name) } });
      done.push(`/${folder}/${name}`);
    }
    return shell(c, 'Uploaded', html`<div class="a-head"><h1>Uploaded ${done.length}</h1></div><section class="a-card"><ul class="p-rows">${done.map((u) => html`<li><a href="${u}" target="_blank">${u}</a></li>`)}</ul><p><a class="a-btn ghost" href="/admin/media">Upload more</a></p></section>`);
  });

  // One-time move: copy the files from the deployed static build into R2, 15 per request.
  admin.post('/media/migrate', async (c) => {
    const offset = Math.max(0, parseInt(c.req.query('offset') || '0', 10) || 0);
    const slice = MANIFEST.slice(offset, offset + 15);
    let copied = 0, missing = 0;
    for (const p of slice) {
      const key = keyOf(p);
      if (await c.env.PHOTOS.head(key)) continue;
      const res = c.env.ASSETS ? await c.env.ASSETS.fetch(new URL('/' + p, c.req.url)) : null;
      if (!res || !res.ok) { missing++; continue; }
      await c.env.PHOTOS.put(key, await res.arrayBuffer(), { httpMetadata: { contentType: typeOf(p) } });
      copied++;
    }
    return c.json({ total: MANIFEST.length, next: offset + slice.length, copied, missing });
  });
}
