import { Hono } from 'hono';
import { html } from 'hono/html';
import admin from './admin.js';
import * as P from './pages.js';
import { layout, contact } from './layout.js';
import { TAGS } from './config.js';
import { livePosts } from './lib.js';
import STARTER_POSTS from './starter-posts.js';
import STARTER_PLANTS, { EXISTING_PHOTOS } from './starter-plants.js';

let postsChecked = false;
let plantsChecked = false;
const IMPORT_KEY = 'import_2026_12_marketplace';
async function importPlantsOnce(db) {
  if (plantsChecked) return;
  plantsChecked = true;
  await db.prepare('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)').run();
  if (await db.prepare('SELECT 1 FROM meta WHERE key=?').bind(IMPORT_KEY).first()) return;
  const cols = ['slug', 'name', 'botanical', 'price', 'status', 'height_in', 'width_in', 'pot_diameter_in', 'pot_height_in', 'vessel', 'light', 'care', 'pet_safety', 'placement', 'tags', 'description', 'seo_title', 'meta_description', 'photos', 'featured', 'sold_at'];
  const stmts = STARTER_PLANTS.map((p) => {
    const row = { width_in: null, featured: 0, ...p, photos: JSON.stringify(p.photos), sold_at: p.status === 'sold' ? '2026-12-01' : null };
    return db.prepare(`INSERT OR IGNORE INTO plants (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => row[c] ?? null));
  });
  for (const [slug, v] of Object.entries(EXISTING_PHOTOS)) {
    stmts.push(db.prepare(`UPDATE plants SET photos=?, pet_safety=COALESCE(pet_safety, ?), updated_at=datetime('now') WHERE slug=? AND (photos IS NULL OR photos='[]')`).bind(JSON.stringify(v.photos), v.pet_safety, slug));
  }
  stmts.push(db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').bind(IMPORT_KEY, new Date().toISOString()));
  await db.batch(stmts);
}
async function seedPostsOnce(db) {
  if (postsChecked) return;
  postsChecked = true;
  const row = await db.prepare('SELECT COUNT(*) n FROM posts').first();
  if (row && row.n === 0) {
    await db.batch(STARTER_POSTS.map((p) => db.prepare(
      `INSERT OR IGNORE INTO posts (slug,title,excerpt,body,meta_description,keywords,status,publish_at) VALUES (?,?,?,?,?,?,'scheduled',?)`
    ).bind(p.slug, p.title, p.excerpt, p.body, p.meta_description, p.keywords, p.publish_at)));
  }
}

const app = new Hono();

// Redirect www and http to the canonical host.
app.use('*', async (c, next) => {
  const u = new URL(c.req.url);
  if (u.hostname.startsWith('www.')) { u.hostname = u.hostname.slice(4); return c.redirect(u.toString(), 301); }
  try { await seedPostsOnce(c.env.DB); } catch (e) { postsChecked = false; }
  try { await importPlantsOnce(c.env.DB); } catch (e) { plantsChecked = false; console.error('plant import failed', e); }
  await next();
  if (c.req.method === 'GET' && !c.req.path.startsWith('/admin') && !c.res.headers.get('Cache-Control')) {
    c.res.headers.set('Cache-Control', 'public, max-age=60');
  }
  c.res.headers.set('X-Content-Type-Options', 'nosniff');
  c.res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
});

app.route('/admin', admin);

app.get('/', P.home);
app.get('/shop', P.shop);
app.get('/shop/:tag', P.shop);
app.get('/plants/:slug', P.plant);
app.get('/collected', P.collected);
app.get('/journal', P.journal);
app.get('/journal/:slug', P.post);
app.get('/custom', P.custom);
app.get('/installations', P.installations);
app.get('/staging', P.staging);
app.get('/maintenance', P.maintenance);
app.get('/delivery', P.delivery);
app.get('/about', P.about);
app.get('/contact', P.contactPage);
app.post('/contact', P.submitContact);

// Photos from R2
app.get('/img/:folder/:file', async (c) => {
  const key = `${c.req.param('folder')}/${c.req.param('file')}`;
  const obj = await c.env.PHOTOS.get(key);
  if (!obj) return c.notFound();
  return new Response(obj.body, { headers: { 'Content-Type': obj.httpMetadata?.contentType || 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable', ETag: obj.httpEtag } });
});

app.get('/robots.txt', (c) => c.text(`User-agent: *\nAllow: /\nDisallow: /admin\n\nSitemap: ${contact(c.env).url}/sitemap.xml\n`));

app.get('/sitemap.xml', async (c) => {
  const base = contact(c.env).url;
  const { results: plants } = await c.env.DB.prepare(`SELECT slug, updated_at FROM plants WHERE status!='hidden'`).all();
  const posts = await livePosts(c.env.DB, 1000);
  const statics = ['/', '/shop', '/collected', '/custom', '/installations', '/staging', '/maintenance', '/delivery', '/about', '/contact', '/journal', ...TAGS.map((t) => '/shop/' + t.slug)];
  const url = (loc, mod) => `<url><loc>${base}${loc}</loc>${mod ? `<lastmod>${mod.slice(0, 10)}</lastmod>` : ''}</url>`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[
    ...statics.map((s) => url(s)),
    ...plants.map((p) => url('/plants/' + p.slug, p.updated_at)),
    ...posts.map((p) => url('/journal/' + p.slug, p.updated_at || p.publish_at)),
  ].join('')}</urlset>`;
  return c.body(xml, 200, { 'Content-Type': 'application/xml; charset=utf-8' });
});

app.notFound((c) => {
  c.status(404);
  return layout(c, {
    title: 'Page not found', description: 'This page could not be found.', noindex: true,
    body: html`<section class="page-head wrap"><p class="eyebrow">404</p><h1 class="h1">This page has moved on</h1><p class="lede">The piece you were looking for may have found a home. <a href="/shop">See what's available</a> or <a href="/collected">browse the archive</a>.</p></section>`,
  });
});

export default app;
