import { outboxTick } from './outbox.js';
import { openPixel, countEngagement } from './outreach-track.js';
import { Hono } from 'hono';
import { html } from 'hono/html';
import admin from './admin.js';
import * as P from './pages.js';
import { layout, contact } from './layout.js';
import { SHOP_TABS, SITE } from './config.js';
import { livePosts, SHOP_ORDER } from './lib.js';
import { registerAgentRoutes, wantsMarkdown, htmlToMarkdown, LINK_HEADER, CONTENT_SIGNAL } from './agents.js';
import * as G from './guides.js';
import { INDEXNOW_KEY, dailyIndexNow } from './indexnow.js';
import { publicReceipt } from './receipts.js';
import { registerEstimatePublic } from './estimates.js';
import { registerPlanPublic } from './plans.js';
import { socialTick } from './social.js';
import { countView, countTap, insightsTick, retryTapAlerts } from './insights.js';
import { consultation, submitConsultation, quiz, submitQuiz, quizMatches } from './funnels.js';
import { estimateApi } from './delivery.js';
import { serveImg } from './media.js';
import { arPage, arListing } from './ar.js';
import { subscribe, unsubscribe } from './subscribers.js';
import STARTER_POSTS from './starter-posts.js';
import STARTER_PLANTS, { EXISTING_PHOTOS } from './starter-plants.js';

let postsChecked = false;
const POSTS_VERSION = 'posts_v3';
async function seedPostsOnce(db) {
  if (postsChecked) return;
  postsChecked = true;
  await db.prepare('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)').run();
  if (await db.prepare('SELECT 1 FROM meta WHERE key=?').bind(POSTS_VERSION).first()) return;
  // Upsert the bundled journal posts once per version. Later edits in /admin are kept until the version changes.
  await db.batch([
    ...STARTER_POSTS.map((p) => db.prepare(
      `INSERT INTO posts (slug,title,excerpt,body,meta_description,keywords,cover,status,publish_at) VALUES (?,?,?,?,?,?,?,'scheduled',?)
       ON CONFLICT(slug) DO UPDATE SET title=excluded.title, excerpt=excluded.excerpt, body=excluded.body, meta_description=excluded.meta_description,
       keywords=excluded.keywords, cover=excluded.cover, publish_at=excluded.publish_at, status='scheduled', updated_at=datetime('now')`
    ).bind(p.slug, p.title, p.excerpt, p.body, p.meta_description, p.keywords, p.cover || null, p.publish_at)),
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').bind(POSTS_VERSION, new Date().toISOString()),
  ]);
}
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

const app = new Hono();

// Redirect www and http to the canonical host.
app.use('*', async (c, next) => {
  const u = new URL(c.req.url);
  if (u.hostname.startsWith('www.')) { u.hostname = u.hostname.slice(4); return c.redirect(u.toString(), 301); }
  try { await seedPostsOnce(c.env.DB); } catch (e) {
    postsChecked = false;
    console.error('post sync failed', e);
    try { await c.env.DB.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind(POSTS_VERSION + '_error', String(e && e.message || e).slice(0, 900)).run(); } catch {}
  }
  try { await importPlantsOnce(c.env.DB); } catch (e) { plantsChecked = false; console.error('plant import failed', e); }
  await next();
  // ?notrack=1 marks this browser as yours (no analytics, ads pixels or view counts); ?notrack=0 undoes it.
  const nt = c.req.query('notrack');
  if (c.req.method === 'GET' && (nt === '1' || nt === '0')) {
    c.res = new Response(c.res.body, c.res);
    c.res.headers.append('Set-Cookie', nt === '1' ? 'ocp_nt=1; Path=/; Max-Age=31536000; SameSite=Lax; Secure' : 'ocp_nt=; Path=/; Max-Age=0; SameSite=Lax; Secure');
  }
  const isAdmin = c.req.path.startsWith('/admin');
  const ct = c.res.headers.get('Content-Type') || '';
  if (c.req.method === 'GET' && !isAdmin && ct.includes('text/html')) {
    // Markdown for agents: serve a clean markdown version when the client prefers text/markdown.
    if (wantsMarkdown(c.req.header('accept'))) {
      const md = htmlToMarkdown(await c.res.text(), contact(c.env).url);
      c.res = new Response(md, { status: c.res.status, headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'x-markdown-tokens': String(Math.ceil(md.length / 4)) } });
    }
    c.res.headers.set('Vary', 'Accept');
    c.res.headers.set('Link', LINK_HEADER);
  }
  if (c.req.method === 'GET' && !isAdmin) {
    c.res.headers.set('Content-Signal', CONTENT_SIGNAL);
    if (!c.res.headers.get('Cache-Control')) c.res.headers.set('Cache-Control', 'public, max-age=60');
  }
  c.res.headers.set('X-Content-Type-Options', 'nosniff');
  c.res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
});

app.post('/t/v', countView); // page-view beacon from /js/track.js
app.post('/t/c', countTap);  // taps on Text, Call and Email links
app.post('/t/o', countEngagement); // visits from an outreach email's own link
app.get('/o/:file', openPixel); // the picture that shows an outreach email was opened
app.route('/admin', admin);
registerAgentRoutes(app);

app.get('/', P.home);
// Short links to send in chats: /m opens the home page and /m/<plant> opens that plant, both tagged so the phone alert says "from a link you sent".
app.get('/m', (c) => c.redirect('/?via=msg', 302));
app.get('/m/:slug', (c) => c.redirect('/plants/' + String(c.req.param('slug')).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 120) + '?via=msg', 302));

app.get('/shop', P.shop);
app.get('/shop/:tag', P.shop);
app.get('/plants/:slug', P.plant);
registerEstimatePublic(app); // client estimates: /e/<token> (private link, noindex) and Stripe's payment messages
registerPlanPublic(app); // client plant plans: /p/<token> (private link, noindex)
app.get('/r/:token', publicReceipt); // customer receipt (private link, noindex)
app.get('/collected', P.collected);
app.get('/journal', P.journal);
app.get('/journal/:slug', P.post);
app.get('/custom', P.custom);
app.get('/installations', P.installations);
app.get('/staging', P.staging);
app.get('/maintenance', P.maintenance);
app.get('/delivery', P.delivery);
app.post('/delivery', P.delivery); // ZIP estimate without JavaScript
app.post('/delivery/estimate', estimateApi);
app.get('/about', P.about);
app.get('/contact', P.contactPage);
app.get('/consultation', (c) => consultation(c)); // ad landing pages, see src/funnels.js
app.post('/consultation', submitConsultation);
app.get('/plant-quiz', quiz);
app.post('/plant-quiz', submitQuiz);
app.get('/plant-quiz/matches', quizMatches);
app.get('/privacy', P.privacy);
app.get('/accessibility', P.accessibility);
app.get('/terms', P.terms);
app.get('/returns', P.returns);

// Product feed for Meta (and Google Merchant Center): lets ads show the exact plant someone viewed.
// Item ids match the ids the Pixel sends ("OCP-<id>").
app.get('/feeds/catalog.csv', async (c) => {
  const site = (c.env.SITE_URL || 'https://ocplants.com').replace(/\/$/, '');
  const { results } = await c.env.DB.prepare(`SELECT id, slug, name, botanical, price, status, height_in, vessel, description, meta_description, photos FROM plants WHERE status IN ('available','sold') ORDER BY id`).all();
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""').replace(/\s+/g, ' ').trim() + '"';
  const plain = (t) => String(t || '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`#>]/g, '');
  const head = ['id', 'title', 'description', 'availability', 'condition', 'price', 'link', 'image_link', 'additional_image_link', 'brand', 'google_product_category', 'product_type'];
  const rows = results.map((p) => {
    let photos = []; try { photos = JSON.parse(p.photos || '[]'); } catch (e) {}
    const abs = (k) => site + (k.startsWith('photos/') ? '/' + k : '/img/' + k);
    const title = `${p.name}${p.botanical ? ' (' + p.botanical + ')' : ''}${p.height_in ? ', ' + +p.height_in + ' in' : ''}`.slice(0, 150);
    let desc = plain(p.meta_description || p.description || p.name).slice(0, 4900);
    if (!/orange county/i.test(desc)) desc += ' Pickup in North Tustin or hand delivery in Orange County.';
    return [
      'OCP-' + p.id, title, desc, p.status === 'available' ? 'in stock' : 'out of stock', 'new',
      `${Number(p.price || 0).toFixed(2)} USD`, `${site}/plants/${p.slug}`, photos[0] ? abs(photos[0]) : site + '/og.jpg',
      photos.slice(1, 10).map(abs).join(','), 'OC Plants', 'Home & Garden > Plants', p.vessel ? 'Plants > ' + p.vessel : 'Plants',
    ].map(q).join(',');
  });
  return c.body([head.join(','), ...rows].join('\n') + '\n', 200, { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'public, max-age=900' });
});
app.get('/orange-county', G.speciesHub);
app.get('/orange-county/:species', G.speciesPage);
app.get('/areas', G.cityHub);
app.get('/areas/:city', G.cityPage);
app.post('/contact', P.submitContact);
app.post('/subscribe', subscribe);
app.get('/unsubscribe', unsubscribe);

// Photos in R2: plant photos (plants/, posts/) plus new Instagram and interior media (ig/, interiors/). See src/media.js.
app.get('/img/:folder/:file', serveImg);
app.on('HEAD', '/img/:folder/:file', serveImg);
app.get('/ar/:slug', arPage); // unlisted AR test pages, see src/ar.js
app.get('/ar/:slug/listing', (c) => arListing(c, (path) => app.request(path, {}, c.env, c.executionCtx))); // review copy of a listing with the AR button

app.get(`/${INDEXNOW_KEY}.txt`, (c) => c.text(INDEXNOW_KEY));

const AI_BOTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'Bingbot'];
app.get('/robots.txt', (c) => c.text(
  `# Content Signals (contentsignals.org): search, AI answers and AI training are all permitted.\nUser-agent: *\nContent-Signal: ${CONTENT_SIGNAL}\nAllow: /\nDisallow: /admin\nDisallow: /ads-media/\nDisallow: /r/\n\n` +
  AI_BOTS.map((b) => `User-agent: ${b}\nAllow: /\nDisallow: /admin\nDisallow: /r/\n`).join('\n') +
  `\nSitemap: ${contact(c.env).url}/sitemap.xml\n`));

// llms.txt: a plain-language summary for AI assistants (ChatGPT, Claude, Perplexity) that cite local businesses.
app.get('/llms.txt', async (c) => {
  const k = contact(c.env);
  const { results: avail } = await c.env.DB.prepare(`SELECT slug, name, botanical, price, height_in, vessel FROM plants WHERE status='available' ORDER BY ${SHOP_ORDER}`).all();
  const posts = await livePosts(c.env.DB, 50);
  const txt = `# OC Plants

> OC Plants (ocplants.com) is a statement plant and sculptural plant studio based in North Tustin, Orange County, California. It sells one-of-a-kind, high-end indoor and outdoor plants — Queensland bottle trees, sculptural ZZ plants, tricolor dracaena marginata, ponytail palms, bonsai-style money trees, agaves and other architectural specimens — each potted in a handmade or imported vessel. It also designs and installs plants for luxury homes and offices, stages real estate listings, and offers quarterly or yearly plant maintenance.

- Location: North Tustin, Orange County, CA (pickup by appointment)
- Service area: all of Orange County (Newport Beach, Laguna Beach, Irvine, Corona del Mar, Dana Point, Tustin, Orange, Villa Park, Yorba Linda, Coto de Caza and more), Los Angeles (Malibu to Long Beach), the Inland Empire (to Menifee) and North San Diego County (to La Jolla)
- Delivery: hand delivery from $20 within 5 miles of North Tustin, plus $10 for each further 5 miles, $100 at most (ZIP estimate at /delivery); no shipping
- Payment: Zelle or cash at pickup or delivery
- Contact: ${k.telDisplay} (call or text)${k.email ? ', ' + k.email : ''}, ${k.url}/contact
- Rating: ${SITE.reviewSummary.rating.toFixed(1)} from ${SITE.reviewSummary.count} reviews
- Instagram: ${SITE.instagram} (${SITE.instagramHandle})
- Google Business Profile: ${SITE.googleMaps} (reviews: ${SITE.googleReview})

## Services
- [Shop statement plants](${k.url}/shop): one-of-a-kind sculptural plants with prices
- [Custom statement pieces](${k.url}/custom): sourced to a client's room, light and style
- [Plant installations for homes and offices](${k.url}/installations)
- [Real estate staging with plants](${k.url}/staging)
- [Plant maintenance plans](${k.url}/maintenance)
- [Pickup and delivery areas](${k.url}/delivery)

## Where to buy specific plants in Orange County
${G.SPECIES.map((s) => `- [${s.name} (${s.botanical})](${k.url}/orange-county/${s.slug}): ${s.intro.split('. ')[0]}.`).join('\n')}

## Cities served (hand delivery and installation)
${G.CITIES.map((s) => `- [${s.name}](${k.url}/areas/${s.slug}): ${s.hoods}`).join('\n')}

## Available now
${avail.map((p) => `- [${p.name}${p.botanical ? ' (' + p.botanical + ')' : ''}](${k.url}/plants/${p.slug}): ${p.height_in ? p.height_in + '″ tall, ' : ''}${p.vessel || ''}${p.price ? ', $' + p.price : ''}`).join('\n')}

## Guides
${posts.map((p) => `- [${p.title}](${k.url}/journal/${p.slug})${p.excerpt ? ': ' + p.excerpt : ''}`).join('\n')}
`;
  return c.text(txt, 200, { 'Content-Type': 'text/markdown; charset=utf-8' });
});

app.get('/sitemap.xml', async (c) => {
  const base = contact(c.env).url;
  const { results: plants } = await c.env.DB.prepare(`SELECT slug, name, botanical, photos, updated_at FROM plants WHERE status!='hidden'`).all();
  const posts = await livePosts(c.env.DB, 1000);
  const statics = ['/', '/shop', '/collected', '/custom', '/installations', '/staging', '/maintenance', '/delivery', '/about', '/contact', '/consultation', '/plant-quiz', '/privacy', '/terms', '/returns', '/accessibility', '/journal', ...SHOP_TABS.map((t) => '/shop/' + t.slug), ...G.GUIDE_PATHS];
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const imgUrl = (k) => base + (k.startsWith('photos/') ? '/' + k : '/img/' + k);
  const images = (p) => { let ph = []; try { ph = JSON.parse(p.photos || '[]'); } catch (e) {}
    return ph.slice(0, 6).map((k) => `<image:image><image:loc>${esc(imgUrl(k))}</image:loc></image:image>`).join(''); };
  const url = (loc, mod, extra = '') => `<url><loc>${base}${loc}</loc>${mod ? `<lastmod>${mod.slice(0, 10)}</lastmod>` : ''}${extra}</url>`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${[
    ...statics.map((s) => url(s)),
    ...plants.map((p) => url('/plants/' + p.slug, p.updated_at, images(p))),
    ...posts.map((p) => url('/journal/' + p.slug, p.updated_at || p.publish_at)),
  ].join('')}</urlset>`;
  return c.body(xml, 200, { 'Content-Type': 'application/xml; charset=utf-8' });
});

app.notFound((c) => {
  c.status(404);
  return layout(c, {
    title: 'Page not found', description: 'This page could not be found.', noindex: true,
    body: html`<section class="page-head wrap"><h1 class="h1">This page has moved on</h1><p class="lede">The piece you were looking for may have found a home. <a href="/shop">See what's available</a> or <a href="/collected">browse the archive</a>.</p></section>`,
  });
});

export default {
  fetch: app.fetch,
  // Daily: tell IndexNow search engines about pages that changed and posts that went live.
  // Every 10 minutes: publish due Instagram/Facebook posts from the social queue (src/social.js).
  scheduled(event, env, ctx) {
    if (event.cron === '15 16 * * *') ctx.waitUntil(dailyIndexNow(env));
    ctx.waitUntil(socialTick(env));
    // Every 10 minutes: refresh the stalest analytics source for /admin/insights (src/insights.js).
    if (event.cron !== '15 16 * * *') ctx.waitUntil(insightsTick(env));
    // Every 10 minutes: send at most one outreach email that Arash has already seen (src/outbox.js).
    if (event.cron !== '15 16 * * *') ctx.waitUntil(outboxTick(env).catch((e) => console.error('outbox', e)));
    // Every 10 minutes: resend Text/Call/Email tap alerts that failed.
    if (event.cron !== '15 16 * * *') ctx.waitUntil(retryTapAlerts(env));
  },
};
