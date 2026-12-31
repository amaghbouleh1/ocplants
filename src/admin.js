import { pingIndexNow, allPaths } from './indexnow.js';
import { Hono } from 'hono';
import { html, raw } from 'hono/html';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { TAGS, VESSEL_PRESETS } from './config.js';
import { registerCrosspost } from './crosspost.js';
import { registerReceipts } from './receipts.js';
import { registerProfit } from './profit.js';
import { registerSocial } from './social.js';
import { registerInsights, recentTaps, pacificTime } from './insights.js';
import { registerMedia } from './media.js';
import { registerArrange } from './arrange.js';
import { registerSubscribers } from './subscribers.js';
import { registerOutreach } from './outreach.js';
import { registerEstimates } from './estimates.js';
import { registerPlans } from './plans.js';
import { pushAlert } from './push.js';
import { ensureLead, leadFields, readLead, leadLine, listAds, adByTag, tagOf, pacificToUtc, pacificInput, LEAD_COLS } from './leads.js';
import { slugify, money, photosOf, img, parseTags, makeSession, checkSession, safeEqual, today, plantCost } from './lib.js';

const admin = new Hono();
const COOKIE = 'ocp_admin';
// Signing key for the admin cookie. Uses SESSION_SECRET when set; otherwise derives one from the
// admin password, so changing the password also signs out every device.
const sessionKey = (env) => env.SESSION_SECRET || (env.ADMIN_PASSWORD ? 'ocp-session:' + env.ADMIN_PASSWORD : '');

const shell = (c, title, body, { nav = true } = {}) => c.html(html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow"><title>${title} · OC Plants Admin</title>
<link rel="stylesheet" href="/css/admin.css?v=11"><link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#1F2A1E"></head>
<body>
${nav ? html`<header class="a-top"><a class="a-brand" href="/admin">OC Plants</a>
<nav aria-label="Admin"><a href="/admin">Plants</a><a href="/admin/plans">Plan studio</a><a href="/admin/estimates">Estimates</a><a href="/admin/receipts">Receipts</a><a href="/admin/profit">Profit</a><a href="/admin/insights">Insights</a><a href="/admin/crosspost">Crosspost</a><a href="/admin/social">Social</a><a href="/admin/posts">Journal</a><a href="/admin/media">Media</a><a href="/admin/inquiries">Inbox</a><a href="/admin/subscribers">Email list</a><a href="/admin/outreach">Outreach</a><a href="/" target="_blank">Site ↗</a></nav></header>` : ''}
<main class="a-main">${String(body).includes('<h1') ? '' : html`<h1 class="sr-only">${title}</h1>`}${body}</main>
<script src="/js/admin.js?v=3" defer></script>
</body></html>`);

// ---------- Auth ----------
admin.get('/login', (c) => shell(c, 'Sign in', html`
<form class="a-card a-login" method="post" action="/admin/login">
  <h1>OC Plants</h1>
  ${c.env.ADMIN_PASSWORD ? '' : html`<p class="a-err">No admin password is set on the server. In Cloudflare: Workers → ocplants → Settings → Variables and secrets → Add, choose type <b>Secret</b>, name it ADMIN_PASSWORD.</p>`}
  ${c.req.query('e') ? html`<p class="a-err">Incorrect password.</p>` : ''}
  <label>Password<input type="password" name="password" autocomplete="current-password" required autofocus></label>
  <button class="a-btn">Sign in</button>
</form>`, { nav: false }));

admin.post('/login', async (c) => {
  const { password } = await c.req.parseBody();
  await new Promise((r) => setTimeout(r, 400)); // slow down guessing
  if (!c.env.ADMIN_PASSWORD || !safeEqual(password || '', c.env.ADMIN_PASSWORD)) return c.redirect('/admin/login?e=1', 303);
  setCookie(c, COOKIE, await makeSession(sessionKey(c.env)), { path: '/', httpOnly: true, secure: new URL(c.req.url).protocol === 'https:', sameSite: 'Lax', maxAge: 30 * 86400 });
  return c.redirect('/admin', 303);
});

admin.use('*', async (c, next) => {
  if (c.req.path === '/admin/login') return next();
  if (!(await checkSession(sessionKey(c.env), getCookie(c, COOKIE)))) return c.redirect('/admin/login', 303);
  if (c.req.method !== 'GET') {
    const origin = c.req.header('origin');
    if (origin && origin !== new URL(c.req.url).origin) return c.text('Bad origin', 403);
  }
  c.header('Cache-Control', 'no-store');
  return next();
});

admin.post('/logout', (c) => { deleteCookie(c, COOKIE, { path: '/' }); return c.redirect('/admin/login', 303); });

// ---------- Plants list ----------
// Send every page in the sitemap to IndexNow (Bing, ChatGPT search, Copilot). Use after big changes.
admin.post('/indexnow', async (c) => {
  const urls = await allPaths(c.env);
  const r = await pingIndexNow(c.env, urls);
  return c.redirect('/admin?pinged=' + encodeURIComponent(r), 303);
});

admin.get('/', async (c) => {
  const f = c.req.query('s') || 'available';
  const { results } = await c.env.DB.prepare(
    `SELECT id, slug, name, price, status, photos, featured, plant_cost, pot_cost, extra_cost FROM plants ${f === 'all' ? '' : 'WHERE status=?'} ORDER BY updated_at DESC`
  ).bind(...(f === 'all' ? [] : [f])).all();
  const counts = Object.fromEntries((await c.env.DB.prepare('SELECT status, COUNT(*) n FROM plants GROUP BY status').all()).results.map((r) => [r.status, r.n]));
  return shell(c, 'Plants', html`
<div class="a-head"><h1>Plants</h1><span class="a-head-btns"><a class="a-btn ghost" href="/admin/arrange${f === 'sold' ? '?s=sold' : ''}">Reorder</a><a class="a-btn" href="/admin/plants/new">+ New listing</a></span></div>
${c.req.query('pinged') ? html`<p class="a-note">Sent to Bing and other IndexNow search engines: ${c.req.query('pinged')}</p>` : ''}
<nav class="a-tabs" aria-label="Filter plants">${[['available', 'Available'], ['sold', 'Sold'], ['hidden', 'Drafts'], ['all', 'All']].map(([k, l]) => html`<a href="?s=${k}" class="${f === k ? 'on' : ''}">${l}${counts[k] != null ? ` (${counts[k]})` : ''}</a>`)}</nav>
<form method="post" action="/admin/indexnow" class="a-inline"><button class="a-btn sm ghost">Notify search engines of all pages</button></form>
<ul class="a-list">
${results.map((p) => html`<li>
  <a class="a-item" href="/admin/plants/${p.id}">
    ${photosOf(p)[0] ? html`<img src="${img(photosOf(p)[0], 'sm')}" alt="">` : html`<span class="a-noimg">No photo</span>`}
    <span><strong>${p.name}</strong><small>${money(p.price)} · ${p.status}${plantCost(p) != null ? ` · cost ${money(plantCost(p))} · ${(p.price || 0) - plantCost(p) >= 0 ? '+' : '−'}${money(Math.abs((p.price || 0) - plantCost(p)))}` : ''}</small></span>
  </a>
  <form method="post" action="/admin/plants/${p.id}/status"><input type="hidden" name="to" value="${p.status === 'sold' ? 'available' : 'sold'}">
  <button class="a-btn sm ${p.status === 'sold' ? 'ghost' : ''}">${p.status === 'sold' ? 'Relist' : 'Mark sold'}</button></form>
</li>`)}
</ul>
${results.length ? '' : html`<p class="a-muted">Nothing here yet.</p>`}
<form method="post" action="/admin/logout"><button class="a-link">Sign out</button></form>`);
});

// ---------- Plant form ----------
const sel = (name, val, opts) => html`<select name="${name}"><option value="">—</option>${opts.map(([v, l]) => html`<option value="${v}" ${v === val ? raw('selected') : ''}>${l}</option>`)}</select>`;

function plantForm(c, p = {}) {
  const tags = parseTags(p.tags);
  const isNew = !p.id;
  return shell(c, isNew ? 'New listing' : p.name, html`
<div class="a-head"><a class="a-back" href="/admin">← Plants</a><span>${p.id && p.status !== 'hidden' ? html`<a class="a-link" href="/admin/receipts/new?plant=${p.id}">Create receipt</a> &nbsp; <a class="a-link" href="/plants/${p.slug}" target="_blank">View ↗</a>` : ''}</span></div>
<form id="plant-form" class="a-form" method="post" action="${isNew ? '/admin/plants' : '/admin/plants/' + p.id}">
  <section class="a-card">
    <h2>Photos</h2>
    <p class="a-muted">First photo is the cover. Photos are resized on your phone before upload.</p>
    <div id="photos" class="a-photos" data-photos="${p.photos || '[]'}"></div>
    <label class="a-btn ghost a-file">+ Add photos<input id="photo-input" type="file" accept="image/*" multiple hidden></label>
    <input type="hidden" name="photos" id="photos-field" value="${p.photos || '[]'}">
  </section>

  <section class="a-card">
    <h2>Basics</h2>
    <label>Plant name<input name="name" required value="${p.name || ''}" placeholder="Large ZZ Plant"></label>
    <label>Botanical name<input name="botanical" value="${p.botanical || ''}" placeholder="Zamioculcas zamiifolia"></label>
    <div class="a-row">
      <label>Price ($)<input name="price" inputmode="numeric" pattern="[0-9]*" value="${p.price ?? ''}"></label>
      <label>Status${sel('status', p.status || 'available', [['available', 'Available'], ['sold', 'Sold'], ['hidden', 'Draft (hidden)']])}</label>
    </div>
    ${p.featured ? html`<input type="hidden" name="featured" value="${p.featured}">` : ''}
    <p class="a-muted">To move this plant up or down on the shop and home pages, use <a href="/admin/arrange">Reorder</a>, which also has a tab for the scrolling homepage strip. New listings show first until you place them. Sold plants have their own order for the Collected page.</p>
  </section>

  <section class="a-card a-costs">
    <h2>Your costs (private)</h2>
    <p class="a-muted">Only you see these. Used for profit on receipts and the Profit page.</p>
    <div class="a-row">
      <label>Plant cost ($)<input name="plant_cost" inputmode="decimal" value="${p.plant_cost ?? ''}"></label>
      <label>Pot cost ($)<input name="pot_cost" inputmode="decimal" value="${p.pot_cost ?? ''}"></label>
    </div>
    <div class="a-row">
      <label>Other costs ($)<input name="extra_cost" inputmode="decimal" value="${p.extra_cost ?? ''}" placeholder="Soil, stand, gas"></label>
      <label>Date bought<input type="date" name="acquired_at" value="${p.acquired_at || ''}"></label>
    </div>
    <label>Where from / notes<input name="cost_notes" value="${p.cost_notes || ''}" placeholder="e.g. Marketplace seller in Fullerton; pot from HomeGoods"></label>
    <label class="a-check"><input type="checkbox" name="not_a_sale" value="1" ${p.not_a_sale ? 'checked' : ''}> Not a sale (gift or sold at cost): show it in Collected but leave it out of the profit report</label>
    <p class="a-cost-sum" id="cost-sum" aria-live="polite"></p>
  </section>
  <script>
  (() => {
    const f = document.getElementById('plant-form'), out = document.getElementById('cost-sum');
    const v = (n) => parseFloat(f.elements[n].value) || 0, has = (n) => f.elements[n].value.trim() !== '';
    const fmt = (x) => '$' + x.toLocaleString('en-US', { maximumFractionDigits: 2 });
    const calc = () => {
      if (!['plant_cost', 'pot_cost', 'extra_cost'].some(has)) { out.textContent = ''; return; }
      const cost = v('plant_cost') + v('pot_cost') + v('extra_cost'), price = v('price'), profit = price - cost;
      out.textContent = 'Total cost ' + fmt(cost) + (price ? ' · Profit at list price ' + (profit < 0 ? '−' : '') + fmt(Math.abs(profit)) + ' (' + Math.round(profit / price * 100) + '% margin)' : '');
      out.classList.toggle('neg', profit < 0);
    };
    ['plant_cost', 'pot_cost', 'extra_cost', 'price'].forEach((n) => f.elements[n].addEventListener('input', calc)); calc();
  })();
  </script>

  <section class="a-card">
    <h2>Size &amp; vessel</h2>
    <div class="a-row">
      <label>Plant height (in)<input name="height_in" inputmode="decimal" value="${p.height_in ?? ''}"></label>
      <label>Plant width (in)<input name="width_in" inputmode="decimal" value="${p.width_in ?? ''}"></label>
    </div>
    <div class="a-row">
      <label>Pot diameter (in)<input name="pot_diameter_in" inputmode="decimal" value="${p.pot_diameter_in ?? ''}"></label>
      <label>Pot height (in)<input name="pot_height_in" inputmode="decimal" value="${p.pot_height_in ?? ''}"></label>
    </div>
    <label>Vessel<input name="vessel" list="vessels" value="${p.vessel || ''}" placeholder="Handmade ceramic bowl"></label>
    <datalist id="vessels">${VESSEL_PRESETS.map((v) => html`<option value="${v}">`)}</datalist>
  </section>

  <section class="a-card">
    <h2>Care</h2>
    <div class="a-row">
      <label>Light${sel('light', p.light, [['low', 'Low–medium'], ['medium', 'Medium indirect'], ['bright', 'Bright indirect']])}</label>
      <label>Care${sel('care', p.care, [['easy', 'Easy'], ['moderate', 'Moderate'], ['attentive', 'Attentive']])}</label>
    </div>
    <div class="a-row">
      <label>Pets${sel('pet_safety', p.pet_safety, [['safe', 'Pet-safe'], ['toxic', 'Toxic to pets'], ['unknown', 'Not sure']])}</label>
      <label>Placement${sel('placement', p.placement, [['indoor', 'Indoor'], ['indoor-outdoor', 'Indoor / covered outdoor'], ['outdoor', 'Outdoor']])}</label>
    </div>
  </section>

  <section class="a-card">
    <h2>Tags</h2>
    <div class="a-chips">${TAGS.map((t) => html`<label><input type="checkbox" name="tags" value="${t.slug}" ${tags.includes(t.slug) ? raw('checked') : ''}><span>${t.label}</span></label>`)}</div>
  </section>

  <section class="a-card">
    <h2>Description</h2>
    <label>Paste a Marketplace listing (optional)<textarea name="source" rows="4" placeholder="Paste the title, price and description — the AI fills in the template from it"></textarea></label>
    <label>Notes for the AI (optional)<textarea name="notes" rows="2" placeholder="e.g. very full, glossy leaves, vessel is from Bali">${p.notes || ''}</textarea></label>
    <button type="button" id="ai-btn" class="a-btn ghost">✦ Write description with AI</button>
    <p id="ai-status" class="a-muted" aria-live="polite"></p>
    <label>Description<textarea name="description" id="description" rows="9">${p.description || ''}</textarea></label>
    <details ${p.seo_title ? raw('open') : ''}><summary>Search (SEO) settings</summary>
      <label>SEO title <small class="a-count" data-for="seo_title" data-max="58"></small><input name="seo_title" id="seo_title" value="${p.seo_title || ''}"></label>
      <label>Meta description <small class="a-count" data-for="meta_description" data-max="155"></small><textarea name="meta_description" id="meta_description" rows="3">${p.meta_description || ''}</textarea></label>
    </details>
  </section>

  <div class="a-save"><button class="a-btn" type="submit">${isNew ? 'Publish listing' : 'Save changes'}</button></div>
</form>
${p.id ? html`<div class="a-danger">
  <form method="post" action="/admin/plants/${p.id}/duplicate"><button class="a-btn ghost sm">Duplicate as template</button></form>
  <form method="post" action="/admin/plants/${p.id}/delete" data-confirm="Delete this listing and its photos permanently?"><button class="a-btn danger sm">Delete</button></form>
</div>` : ''}`);
}

const num = (v) => (v === '' || v == null || isNaN(+v) ? null : +v);
async function readPlant(c) {
  const f = await c.req.parseBody({ all: true });
  const one = (k) => (Array.isArray(f[k]) ? f[k][0] : f[k] ?? '').toString().trim();
  const tags = [].concat(f.tags || []).map(String).filter((t) => TAGS.some((x) => x.slug === t));
  let photos = [];
  try { photos = JSON.parse(one('photos') || '[]').filter((k) => /^(plants\/[a-z0-9-]+|photos\/[a-z0-9-]+\/[0-9]+)\.jpg$/.test(k)).slice(0, 12); } catch {}
  return {
    name: one('name').slice(0, 140), botanical: one('botanical').slice(0, 140) || null, price: num(one('price')),
    status: ['available', 'sold', 'hidden'].includes(one('status')) ? one('status') : 'available',
    height_in: num(one('height_in')), width_in: num(one('width_in')), pot_diameter_in: num(one('pot_diameter_in')), pot_height_in: num(one('pot_height_in')),
    vessel: one('vessel') || null, light: one('light') || null, care: one('care') || null, pet_safety: one('pet_safety') || null, placement: one('placement') || null,
    tags: tags.join(','), notes: one('notes') || null, description: one('description') || null,
    seo_title: one('seo_title') || null, meta_description: one('meta_description') || null,
    photos: JSON.stringify(photos), featured: one('featured') ? Math.max(1, parseInt(one('featured'), 10) || 1) : 0, // >1 pins a plant first on the homepage
    plant_cost: num(one('plant_cost')), pot_cost: num(one('pot_cost')), extra_cost: num(one('extra_cost')),
    acquired_at: /^\d{4}-\d{2}-\d{2}$/.test(one('acquired_at')) ? one('acquired_at') : null, cost_notes: one('cost_notes').slice(0, 300) || null,
    not_a_sale: one('not_a_sale') ? 1 : 0,
  };
}
const FIELDS = ['name', 'botanical', 'price', 'status', 'height_in', 'width_in', 'pot_diameter_in', 'pot_height_in', 'vessel', 'light', 'care', 'pet_safety', 'placement', 'tags', 'notes', 'description', 'seo_title', 'meta_description', 'photos', 'featured', 'plant_cost', 'pot_cost', 'extra_cost', 'acquired_at', 'cost_notes', 'not_a_sale'];

async function uniqueSlug(db, base, id = 0) {
  let slug = base || 'plant', i = 2;
  while (await db.prepare('SELECT 1 FROM plants WHERE slug=? AND id!=?').bind(slug, id).first()) slug = `${base}-${i++}`;
  return slug;
}
const baseSlug = (p) => slugify([p.name, p.height_in && `${p.height_in}-inch`].filter(Boolean).join(' '));

admin.get('/plants/new', (c) => plantForm(c));
admin.get('/plants/:id', async (c) => {
  const p = await c.env.DB.prepare('SELECT * FROM plants WHERE id=?').bind(c.req.param('id')).first();
  return p ? plantForm(c, p) : c.notFound();
});

admin.post('/plants', async (c) => {
  const d = await readPlant(c);
  if (!d.name) return c.text('Name is required', 400);
  const slug = await uniqueSlug(c.env.DB, baseSlug(d));
  const r = await c.env.DB.prepare(`INSERT INTO plants (slug, ${FIELDS.join(',')}, sold_at) VALUES (?, ${FIELDS.map(() => '?').join(',')}, ?)`)
    .bind(slug, ...FIELDS.map((k) => d[k]), d.status === 'sold' ? today() : null).run();
  if (d.status !== 'hidden') c.executionCtx.waitUntil(pingIndexNow(c.env, ['/plants/' + slug, '/', '/shop', '/collected']));
  return c.redirect(`/admin/plants/${r.meta.last_row_id}?saved=1`, 303);
});

admin.post('/plants/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const old = await c.env.DB.prepare('SELECT * FROM plants WHERE id=?').bind(id).first();
  if (!old) return c.notFound();
  const d = await readPlant(c);
  // Keep the URL stable once published (good for SEO); only re-slug drafts.
  const slug = old.status === 'hidden' ? await uniqueSlug(c.env.DB, baseSlug(d), id) : old.slug;
  const soldAt = d.status === 'sold' ? old.sold_at || today() : null;
  await c.env.DB.prepare(`UPDATE plants SET slug=?, ${FIELDS.map((k) => `${k}=?`).join(',')}, sold_at=?, updated_at=datetime('now') WHERE id=?`)
    .bind(slug, ...FIELDS.map((k) => d[k]), soldAt, id).run();
  const removed = photosOf(old).filter((k) => k.startsWith('plants/') && !JSON.parse(d.photos).includes(k));
  if (removed.length) c.executionCtx.waitUntil(c.env.PHOTOS.delete(removed.flatMap((k) => [k, k.replace('.jpg', '-sm.jpg')])));
  if (d.status !== 'hidden') c.executionCtx.waitUntil(pingIndexNow(c.env, ['/plants/' + slug, '/', '/shop', '/collected']));
  return c.redirect(`/admin/plants/${id}?saved=1`, 303);
});

admin.post('/plants/:id/status', async (c) => {
  const { to } = await c.req.parseBody();
  if (!['available', 'sold'].includes(to)) return c.text('Bad status', 400);
  await c.env.DB.prepare(`UPDATE plants SET status=?, sold_at=?, updated_at=datetime('now') WHERE id=?`).bind(to, to === 'sold' ? today() : null, c.req.param('id')).run();
  const row = await c.env.DB.prepare('SELECT slug FROM plants WHERE id=?').bind(c.req.param('id')).first();
  if (row) c.executionCtx.waitUntil(pingIndexNow(c.env, ['/plants/' + row.slug, '/', '/shop', '/collected']));
  return c.redirect(c.req.header('referer') || '/admin', 303);
});

admin.post('/plants/:id/duplicate', async (c) => {
  const p = await c.env.DB.prepare('SELECT * FROM plants WHERE id=?').bind(c.req.param('id')).first();
  if (!p) return c.notFound();
  const slug = await uniqueSlug(c.env.DB, p.slug + '-copy');
  const copy = { ...p, status: 'hidden', photos: '[]', featured: 0, description: '', seo_title: null, meta_description: null, notes: null, plant_cost: null, pot_cost: null, extra_cost: null, acquired_at: null, cost_notes: null, not_a_sale: 0 };
  const r = await c.env.DB.prepare(`INSERT INTO plants (slug, ${FIELDS.join(',')}) VALUES (?, ${FIELDS.map(() => '?').join(',')})`)
    .bind(slug, ...FIELDS.map((k) => copy[k])).run();
  return c.redirect(`/admin/plants/${r.meta.last_row_id}`, 303);
});

admin.post('/plants/:id/delete', async (c) => {
  const p = await c.env.DB.prepare('SELECT photos FROM plants WHERE id=?').bind(c.req.param('id')).first();
  if (p) {
    const keys = photosOf(p).filter((k) => k.startsWith('plants/')).flatMap((k) => [k, k.replace('.jpg', '-sm.jpg')]);
    if (keys.length) await c.env.PHOTOS.delete(keys);
    await c.env.DB.prepare('DELETE FROM plants WHERE id=?').bind(c.req.param('id')).run();
  }
  return c.redirect('/admin', 303);
});

// ---------- Photo upload (already resized in the browser) ----------
admin.post('/api/upload', async (c) => {
  const key = c.req.query('key') || '';
  if (!/^(plants|posts)\/[a-z0-9-]+(-sm)?\.jpg$/.test(key)) return c.json({ error: 'bad key' }, 400);
  const body = await c.req.arrayBuffer();
  if (body.byteLength > 6 * 1024 * 1024) return c.json({ error: 'too large' }, 413);
  await c.env.PHOTOS.put(key, body, { httpMetadata: { contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable' } });
  return c.json({ ok: true, key });
});

// ---------- AI description ----------
admin.post('/api/describe', async (c) => {
  const p = await c.req.json();
  const allowed = TAGS.map((t) => t.slug).join(', ');
  const facts = Object.entries({
    'Common name': p.name, 'Botanical name': p.botanical, 'Price': p.price && `$${p.price}`,
    'Plant height (in)': p.height_in, 'Plant width (in)': p.width_in, 'Vessel diameter (in)': p.pot_diameter_in, 'Vessel height (in)': p.pot_height_in,
    'Vessel': p.vessel, 'Light': p.light, 'Care level': p.care, 'Pet safety': p.pet_safety, 'Placement': p.placement,
    'Selected tags': (p.tags || []).join(', '), 'Seller notes': p.notes,
    "Seller's original listing text": p.source && String(p.source).slice(0, 3000),
  }).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n');
  const system = `You write product copy for OC Plants, a high-end statement plant studio in North Tustin, Orange County, California. Plants are one-of-a-kind, sold for pickup in North Tustin or hand delivery across Orange County and Southern California (no shipping).
Voice: calm, refined, specific — like a design gallery or luxury real estate listing. No exclamation marks, no emoji, no clichés like "elevate your space" or "breathe life". Never invent facts (origin, age, rarity, health claims, air purification). Only mention pet safety if given. If a botanical name is misspelled, use the correct spelling.
Return ONLY a JSON object with keys:
"description": 110-170 words of markdown, 2-3 short paragraphs, no headings. Paragraph 1: what makes this specific plant and vessel striking. Paragraph 2: where it works in a home or office and one sentence of practical care (light/water). Final sentence: pickup in North Tustin or hand delivery in Orange County. Work in natural search phrases such as the common name, "indoor plant", "statement plant", "Orange County" once each, without stuffing.
"seo_title": max 58 characters, common name first, then the botanical name in parentheses, then size or vessel, e.g. "34-inch ZZ Plant (Zamioculcas zamiifolia), Limestone Pot". Do not add the business name.
"meta_description": max 155 characters, include price if given and "pickup or delivery in Orange County".
"botanical": correct botanical name (or empty string if unknown).
"tags": array of tag slugs that clearly apply, chosen only from: ${allowed}.
"fields": object with any of these keys you can read from the facts or the seller's original listing text (omit unknown ones, never guess): name (short common name with variety, no size), price (number), height_in, width_in, pot_diameter_in, pot_height_in (numbers; "Pot Dimensions A x B" means diameter A, height B), vessel (short phrase), light ("low"|"medium"|"bright"), care ("easy"|"moderate"|"attentive"), placement ("indoor"|"indoor-outdoor"|"outdoor"), sold (true if the text says sold).`;
  try {
    const out = await c.env.AI.run(c.env.AI_MODEL || '@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
      messages: [{ role: 'system', content: system }, { role: 'user', content: facts }],
      max_tokens: 900, temperature: 0.5,
    });
    const text = typeof out.response === 'string' ? out.response : JSON.stringify(out.response ?? out);
    const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    json.tags = (json.tags || []).filter((t) => TAGS.some((x) => x.slug === t));
    return c.json(json);
  } catch (e) {
    return c.json({ error: 'The AI writer is unavailable right now (daily free limit or a temporary error). Try again later.' }, 502);
  }
});

// ---------- Journal ----------
admin.get('/posts', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT id, title, status, publish_at FROM posts ORDER BY publish_at DESC').all();
  const t = today();
  return shell(c, 'Journal', html`
<div class="a-head"><h1>Journal</h1><a class="a-btn" href="/admin/posts/new">+ New post</a></div>
<p class="a-muted">Scheduled posts go live automatically on their publish date.</p>
<ul class="a-list">${results.map((p) => html`<li><a class="a-item" href="/admin/posts/${p.id}"><span><strong>${p.title}</strong>
<small>${p.status === 'draft' ? 'Draft' : p.publish_at <= t ? 'Live since ' + p.publish_at : 'Scheduled · ' + p.publish_at}</small></span></a></li>`)}</ul>`);
});

const postForm = (c, p = {}) => shell(c, p.title || 'New post', html`
<div class="a-head"><a class="a-back" href="/admin/posts">← Journal</a>${p.id ? html`<a class="a-link" href="/journal/${p.slug}" target="_blank">View ↗</a>` : ''}</div>
<form class="a-form" method="post" action="${p.id ? '/admin/posts/' + p.id : '/admin/posts'}">
  <section class="a-card">
    <label>Title<input name="title" required value="${p.title || ''}"></label>
    <div class="a-row">
      <label>Publish date<input type="date" name="publish_at" value="${p.publish_at || today()}"></label>
      <label>Status${sel('status', p.status || 'scheduled', [['scheduled', 'Scheduled / live'], ['draft', 'Draft']])}</label>
    </div>
    <label>Excerpt<textarea name="excerpt" rows="2">${p.excerpt || ''}</textarea></label>
    <label>Body (Markdown)<textarea name="body" rows="18">${p.body || ''}</textarea></label>
    <details ${p.seo_title ? raw('open') : ''}><summary>SEO</summary>
      <label>SEO title <small class="a-count" data-for="post_seo_title" data-max="60"></small><input name="seo_title" id="post_seo_title" value="${p.seo_title || ''}" placeholder="Optional. Shorter title for Google (about 60 characters); the headline above stays on the page"></label>
      <label>Meta description<textarea name="meta_description" rows="2">${p.meta_description || ''}</textarea></label>
      <label>Keywords<input name="keywords" value="${p.keywords || ''}"></label>
      <label>Cover photo key<input name="cover" value="${p.cover || ''}" placeholder="optional"></label>
    </details>
  </section>
  <div class="a-save"><button class="a-btn">Save post</button></div>
</form>
${p.id ? html`<form class="a-danger" method="post" action="/admin/posts/${p.id}/delete" data-confirm="Delete this post permanently?"><button class="a-btn danger sm">Delete post</button></form>` : ''}`);

admin.get('/posts/new', (c) => postForm(c));
admin.get('/posts/:id', async (c) => {
  const p = await c.env.DB.prepare('SELECT * FROM posts WHERE id=?').bind(c.req.param('id')).first();
  return p ? postForm(c, p) : c.notFound();
});
async function savePost(c, id) {
  const f = await c.req.parseBody();
  const s = (k) => String(f[k] || '').trim();
  const d = [s('title'), s('excerpt'), s('body'), s('cover') || null, s('meta_description'), s('keywords'), s('status') === 'draft' ? 'draft' : 'scheduled', s('publish_at') || today(), s('seo_title') || null];
  if (id) {
    await c.env.DB.prepare(`UPDATE posts SET title=?, excerpt=?, body=?, cover=?, meta_description=?, keywords=?, status=?, publish_at=?, seo_title=?, updated_at=datetime('now') WHERE id=?`).bind(...d, id).run();
    const row = await c.env.DB.prepare('SELECT slug FROM posts WHERE id=?').bind(id).first();
    if (row && d[6] === 'scheduled' && d[7] <= today()) c.executionCtx.waitUntil(pingIndexNow(c.env, ['/journal/' + row.slug, '/journal']));
    return id;
  }
  let slug = slugify(s('title')), i = 2;
  while (await c.env.DB.prepare('SELECT 1 FROM posts WHERE slug=?').bind(slug).first()) slug = `${slugify(s('title'))}-${i++}`;
  const r = await c.env.DB.prepare('INSERT INTO posts (slug, title, excerpt, body, cover, meta_description, keywords, status, publish_at, seo_title) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(slug, ...d).run();
  if (d[6] === 'scheduled' && d[7] <= today()) c.executionCtx.waitUntil(pingIndexNow(c.env, ['/journal/' + slug, '/journal']));
  return r.meta.last_row_id;
}
admin.post('/posts', async (c) => c.redirect(`/admin/posts/${await savePost(c)}`, 303));
admin.post('/posts/:id', async (c) => c.redirect(`/admin/posts/${await savePost(c, Number(c.req.param('id')))}`, 303));
admin.post('/posts/:id/delete', async (c) => { await c.env.DB.prepare('DELETE FROM posts WHERE id=?').bind(c.req.param('id')).run(); return c.redirect('/admin/posts', 303); });

// ---------- Inbox ----------
const msgCard = (r, ads) => html`<article class="a-card a-msg ${r.handled ? 'done' : ''}">
  <header><strong>${r.name || 'No name'}</strong><small>${pacificTime(r.created_at)} · ${r.kind}${r.city ? ' · ' + r.city : ''}</small></header>
  ${r.plant_name ? html`<p class="a-muted">Re: <a href="/plants/${r.plant_slug}" target="_blank">${r.plant_name}</a></p>` : ''}
  <p class="a-pre">${r.message}</p>
  ${r.source ? html`<p class="a-muted">Found us via: ${r.source}</p>` : ''}
  ${r.spam ? '' : html`<details><summary>Lead source: ${leadLine(r, ads) || 'not set'}</summary><form class="a-form" method="post" action="/admin/inquiries/${r.id}/lead">${leadFields(r, ads)}<button class="a-btn sm">Save source</button></form></details>`}
  ${r.notify_status ? html`<p class="a-muted">Notification: ${r.notify_status}</p>` : ''}
  ${r.spam ? html`<p class="a-muted">Filtered: ${r.spam}</p>` : ''}
  <div class="a-actions">
    ${r.phone ? html`<a class="a-btn sm" href="sms:${r.phone}">Text</a><a class="a-btn ghost sm" href="tel:${r.phone}">Call</a>` : ''}
    ${r.email ? html`<a class="a-btn ghost sm" href="mailto:${r.email}">Email</a>` : ''}
    ${r.spam ? html`<form method="post" action="/admin/inquiries/${r.id}/not-spam"><button class="a-btn ghost sm">Not spam</button></form>` : ''}
    ${r.handled ? '' : html`<form method="post" action="/admin/inquiries/${r.id}/handled"><button class="a-btn ghost sm">Mark done</button></form>`}
  </div>
</article>`;
admin.get('/inquiries', async (c) => {
  await ensureLead(c.env.DB, 'inquiries').catch(() => {});
  const { results } = await c.env.DB.prepare(
    `SELECT i.*, p.name plant_name, p.slug plant_slug FROM inquiries i LEFT JOIN plants p ON p.id=i.plant_id ORDER BY i.handled, i.created_at DESC LIMIT 200`
  ).all().catch(() => ({ results: [] }));
  const taps = await recentTaps(c.env.DB).catch(() => []), ads = await listAds(c.env.DB);
  // "Save as a lead" on a tap fills in the time and, when its link named one, the ad.
  const tap = taps.find((t) => t.id === Number(c.req.query('tap'))), tapAd = tap && (adByTag(ads, tagOf(tap.source)) || adByTag(ads, tagOf(tap.first_touch)));
  const real = results.filter((r) => !r.spam), filtered = results.filter((r) => r.spam);
  return shell(c, 'Inbox', html`
<div class="a-head"><h1>Inbox</h1><div style="display:flex;gap:8px;flex-wrap:wrap"><form method="post" action="/admin/inquiries/test-push"><button class="a-btn ghost">Send a test phone alert</button></form><form method="post" action="/admin/inquiries/test-email"><button class="a-btn ghost">Send a test email alert</button></form></div></div>
${c.req.query('push') ? html`<p class="a-note" role="status">${c.req.query('push') === 'push:ok' ? 'Test alert sent. Your phone should show "OC Plants: test alert" within a few seconds.' : c.req.query('push') === 'email:sent' ? 'Test email sent to your alert address. It should arrive within a minute.' : c.req.query('push') === 'email:not configured' ? 'Email alerts are not set up on this site.' : c.req.query('push') === 'push:not set up' ? 'Phone alerts are not set up: save PUSHOVER_TOKEN and PUSHOVER_USER (or NTFY_TOPIC) as secrets in Cloudflare.' : 'The test alert did not send (' + c.req.query('push') + ').'}</p>` : ''}
<details class="a-card" id="add-lead" ${tap ? raw('open') : ''}><summary>+ Add a lead from a text, call or visit</summary>
<form class="a-form" method="post" action="/admin/inquiries/lead">
<div class="a-row"><label>Name (optional)<input name="name" autocomplete="off"></label><label>Mobile (optional)<input name="phone" type="tel" autocomplete="off"></label></div>
<div class="a-row"><label>How<select name="kind">${[['text', 'Text'], ['call', 'Call'], ['in person', 'In person'], ['other', 'Other']].map(([k, l]) => html`<option value="${k}" ${tap && tap.method === k ? raw('selected') : ''}>${l}</option>`)}</select></label><label>When (Pacific)<input name="at" type="datetime-local" value="${pacificInput(tap && tap.at)}" required></label></div>
<label>What they want (optional)<textarea name="message" rows="2"></textarea></label>
${leadFields(tapAd ? { lead_source: /instagram/i.test(tap.source || '') ? 'Instagram ad' : 'Facebook ad', ad_id: tapAd.id, lead_detail: 'Matched by timing to a tap on ' + tap.path } : {}, ads)}
<button class="a-btn">Save lead</button></form></details>
<details class="a-card" open><summary>Taps, delivery estimates and room previews (latest ${taps.length})</summary>
<p class="a-muted">Got a text or call out of the blue? Look for a tap a minute or so before it. Times are Pacific.</p>
${taps.length ? taps.map((t) => html`<p style="border-top:1px solid #ddd6c8;padding-top:10px;margin:10px 0 0"><strong>${{ text: 'Text tapped', call: 'Call tapped', email: 'Email tapped', delivery: 'Delivery estimate', room: 'Room preview' }[t.method]}</strong>${t.detail ? ' ' + t.detail + ',' : ''} ${pacificTime(t.at)} on ${t.path}${t.bot ? ' (likely a bot)' : ''}<br>
Came from: ${t.source || 'unknown (typed in, saved or hidden)'}<br>
<span class="a-muted">Phone alert: ${t.alert === 'push:ok' ? 'sent to your phone' + (t.tries > 1 ? ` on try ${t.tries}` : '') : /^email:ok/.test(t.alert || '') ? 'emailed instead, the alert app did not take it' : t.alert ? `not sent (${t.alert.replace(/^push:/, '')})` : 'no result yet'}${t.first_touch ? html`<br>First visit: ${t.first_touch}` : ''}</span>${['delivery', 'room'].includes(t.method) ? '' : html`<br><a class="a-link" href="?tap=${t.id}#add-lead">Save as a lead</a>`}</p>`) : html`<p class="a-muted">No taps recorded yet.</p>`}</details>
${real.length ? '' : html`<p class="a-muted">No messages yet.</p>`}
${real.map((r) => msgCard(r, ads))}
${filtered.length ? html`<details class="a-card"><summary>Filtered (${filtered.length}): spam, sales pitches and your own tests. No alerts or ad conversions were sent for these.</summary>${filtered.map((r) => msgCard(r, ads))}</details>` : ''}`);
});
admin.post('/inquiries/lead', async (c) => {
  const f = await c.req.parseBody(), one = (k) => String(f[k] ?? '').trim(), db = c.env.DB;
  await ensureLead(db, 'inquiries');
  const kind = ['text', 'call', 'in person'].includes(one('kind')) ? one('kind') : 'other', at = pacificToUtc(one('at'));
  await db.prepare(`INSERT INTO inquiries (name, phone, kind, message, created_at, ${LEAD_COLS.join(', ')}) VALUES (?,?,?,?,COALESCE(?, datetime('now')),?,?,?,?)`)
    .bind(one('name').slice(0, 120) || null, one('phone').slice(0, 40) || null, kind, one('message').slice(0, 4000) || null, at, ...readLead(one)).run();
  return c.redirect('/admin/inquiries?saved=1', 303);
});
admin.post('/inquiries/:id/lead', async (c) => {
  const f = await c.req.parseBody();
  await ensureLead(c.env.DB, 'inquiries');
  await c.env.DB.prepare(`UPDATE inquiries SET ${LEAD_COLS.map((k) => k + '=?').join(', ')} WHERE id=?`).bind(...readLead((k) => String(f[k] ?? '').trim()), Number(c.req.param('id'))).run();
  return c.redirect('/admin/inquiries?saved=1', 303);
});
admin.post('/inquiries/test-push', async (c) => {
  const r = await pushAlert(c.env, 'OC Plants: test alert', 'Phone alerts are working. Tap to open your Inbox.', { priority: 'high', email: false, test: true });
  return c.redirect('/admin/inquiries?push=' + encodeURIComponent(r), 303);
});
// Sends the same kind of email a new inquiry sends, so a mail-provider change can be checked without a fake inquiry.
admin.post('/inquiries/test-email', async (c) => {
  let r = 'email:not configured';
  if (c.env.MAILER && c.env.CONTACT_EMAIL) {
    try {
      await c.env.MAILER.send({ from: { email: c.env.MAIL_FROM || 'website@ocplants.com', name: 'OC Plants Website' }, to: c.env.CONTACT_EMAIL,
        subject: 'OC Plants: test email alert', text: 'Email alerts for new inquiries are working. This is a test sent from the admin Inbox.' });
      r = 'email:sent';
    } catch (e) { r = 'email:' + (e.code || '') + ' ' + String(e.message || e).slice(0, 160); }
  }
  return c.redirect('/admin/inquiries?push=' + encodeURIComponent(r), 303);
});
admin.post('/inquiries/:id/not-spam', async (c) => {
  await c.env.DB.prepare('UPDATE inquiries SET spam=NULL, handled=0 WHERE id=?').bind(c.req.param('id')).run();
  return c.redirect('/admin/inquiries', 303);
});
admin.post('/inquiries/:id/handled', async (c) => {
  await c.env.DB.prepare('UPDATE inquiries SET handled=1 WHERE id=?').bind(c.req.param('id')).run();
  return c.redirect('/admin/inquiries', 303);
});

registerCrosspost(admin, shell);
registerReceipts(admin, shell);
registerEstimates(admin, shell);
registerPlans(admin, shell);
registerProfit(admin, shell);
registerSocial(admin, shell);
registerInsights(admin, shell);
registerMedia(admin, shell);
registerArrange(admin, shell);
registerSubscribers(admin, shell);
registerOutreach(admin, shell);

export default admin;
