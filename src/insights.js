// Insights dashboard (/admin/insights): which plants are getting attention, and from where.
//
// Data sources, each synced into the D1 `metrics` table (day, source, entity, metric, value):
//   site       first-party page views counted by this Worker (no setup; see countView in index.js)
//   meta_ads   Meta Ads Manager insights per ad per day      needs META_AD_ACCOUNT_ID + a token with ads_read
//   instagram  account reach/followers + lifetime stats per post  needs instagram_manage_insights
//   facebook   Page insights per day                           needs read_insights
//   ga4        Google Analytics 4 pages + channels per day      needs GA4_PROPERTY_ID + GOOGLE_SA_KEY
//   gsc        Google Search Console pages + queries per day    needs GOOGLE_SA_KEY (+ GSC_SITE)
// Inquiries, sales and listings come straight from the site's own tables.
//
// Syncs run one source at a time from the 10-minute cron (each source at most every 6 hours) so a single
// invocation stays well under the free plan's 50-subrequest limit. "Sync" buttons on the page run one now.
//
// Secrets (Cloudflare → Workers → ocplants → Settings → Variables and secrets, type Secret):
//   META_TOKEN       already used for posting; for insights it also needs ads_read, read_insights,
//                    instagram_manage_insights (or set META_INSIGHTS_TOKEN to a separate token that has them)
//   GOOGLE_SA_KEY    the full JSON key of a Google Cloud service account that has Viewer access to the
//                    GA4 property and is added as a user in Search Console
import { html, raw } from 'hono/html';
import { getAuth } from './social.js';
import { photosOf, img } from './lib.js';
import { ensureLead } from './leads.js';
import { estimateValue } from './profit.js';
import { estimate } from './delivery.js';
import { pushAlert, pushText, placeOf, netOf, hasPush } from './push.js';

const DAY = 864e5;
export const pacificDay = (t = Date.now()) => new Date(t - 8 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const ver = (env) => env.META_API_VERSION || 'v26.0';
const plantSlugOf = (url) => { const m = /\/plants\/([a-z0-9-]+)/i.exec(String(url || '')); return m ? m[1].toLowerCase() : null; };

// ---------- Storage ----------
let ready = false;
export async function ensureInsights(db) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS metrics (day TEXT NOT NULL, source TEXT NOT NULL, entity TEXT NOT NULL, metric TEXT NOT NULL, value REAL NOT NULL DEFAULT 0, PRIMARY KEY (day, source, entity, metric))`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_metrics_src ON metrics(source, metric, day)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS entities (source TEXT NOT NULL, id TEXT NOT NULL, name TEXT, plant_slug TEXT, url TEXT, extra TEXT, updated_at TEXT DEFAULT (datetime('now')), PRIMARY KEY (source, id))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS page_views (day TEXT NOT NULL, path TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, path))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS market_listings (platform TEXT NOT NULL, title TEXT NOT NULL, plant_id INTEGER, price REAL, status TEXT, listed_on TEXT, clicks INTEGER, captured TEXT, PRIMARY KEY (platform, title))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS market_chats (platform TEXT NOT NULL, title TEXT NOT NULL, plant_id INTEGER, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (platform, title, day))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sync_log (source TEXT PRIMARY KEY, ok INTEGER, message TEXT, rows INTEGER, at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS contact_taps (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL DEFAULT (datetime('now')), path TEXT NOT NULL, method TEXT NOT NULL, source TEXT, first_touch TEXT, bot TEXT, alert TEXT, tries INTEGER NOT NULL DEFAULT 0)`),
  ]);
  try { await db.prepare('ALTER TABLE social_posts ADD COLUMN plant_id INTEGER').run(); } catch (e) { /* already there */ }
  try { await db.prepare('ALTER TABLE contact_taps ADD COLUMN detail TEXT').run(); } catch (e) { /* already there */ }
  ready = true;
}

async function putMetrics(db, rows) {
  const st = db.prepare(`INSERT INTO metrics (day, source, entity, metric, value) VALUES (?,?,?,?,?)
    ON CONFLICT(day, source, entity, metric) DO UPDATE SET value=excluded.value`);
  const clean = rows.filter((r) => r[4] != null && !isNaN(+r[4]));
  for (let i = 0; i < clean.length; i += 90) await db.batch(clean.slice(i, i + 90).map((r) => st.bind(r[0], r[1], r[2], r[3], +r[4])));
  return clean.length;
}
async function putEntities(db, rows) {
  const st = db.prepare(`INSERT INTO entities (source, id, name, plant_slug, url, extra, updated_at) VALUES (?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(source, id) DO UPDATE SET name=excluded.name, plant_slug=COALESCE(excluded.plant_slug, entities.plant_slug), url=excluded.url, extra=excluded.extra, updated_at=excluded.updated_at`);
  for (let i = 0; i < rows.length; i += 90) await db.batch(rows.slice(i, i + 90).map((r) => st.bind(r.source, String(r.id), r.name || null, r.plant_slug || null, r.url || null, r.extra ? JSON.stringify(r.extra) : null)));
}

// ---------- First-party page views ----------
export const BOT = /bot|crawl|spider|slurp|preview|scrap|fetch|validator|phantom|selenium|puppeteer|playwright|google-inspectiontool|adsbot|mediapartners|feedfetcher|facebookexternalhit|meta-externalagent|headless|lighthouse|pagespeed|python|curl|wget|httpclient|okhttp|axios|monitor|uptime|gptbot|chatgpt|claude|anthropic|perplexity|bytespider|petalbot|semrush|ahrefs|mj12|dotbot|yandex|baidu|duckduck|applebot|bingpreview/i;
// Your own visits: signed in to the admin on this browser, or opted out with ?notrack=1.
export const ownVisit = (c) => /(?:^|;\s*)(?:ocp_admin=|ocp_nt=1)/.test(c.req.header('cookie') || '');

// Page views are counted from a beacon that /js/track.js sends after the page loads in a real browser,
// so crawlers, link previews and bots that don't run JavaScript are never counted.
export async function countView(c) {
  try {
    const ua = c.req.header('user-agent') || '';
    if (!ua || BOT.test(ua) || ownVisit(c)) return c.body(null, 204);
    const site = c.req.header('sec-fetch-site');
    if (site && site !== 'same-origin') return c.body(null, 204);
    let b = {};
    try { b = JSON.parse(await c.req.text()) || {}; } catch (e) { return c.body(null, 204); }
    const p = String(b.p || '');
    if (!p.startsWith('/') || p.startsWith('/admin') || p.startsWith('/r/')) return c.body(null, 204);
    const path = (p.replace(/\/+$/, '') || '/').toLowerCase().replace(/[^a-z0-9/_.-]/g, '').slice(0, 200);
    const db = c.env.DB, place = placeOf(c), net = netOf(c);
    c.executionCtx.waitUntil((async () => {
      await ensureInsights(db);
      await db.prepare(`INSERT INTO page_views (day, path, views) VALUES (?, ?, 1) ON CONFLICT(day, path) DO UPDATE SET views=views+1`).bind(pacificDay(), path).run();
      // Phone alert when someone arrives: first visit ever, or back after at least 30 minutes away.
      if ((b.v === 'new' || b.v === 'back') && hasPush(c.env) && await underCap(db, 'visitor', 200)) {
        const from = pushText(b.s, 60), who = place ? 'Someone in ' + place : 'Someone';
        // Visits from hosting networks are probably automated: still shown, but labelled and silent.
        const flag = net.bot ? ' (likely a bot)' : '', why = net.bot ? ` Network: ${net.org}.` : '', o = { priority: net.bot ? 'low' : 'default', tags: net.bot ? 'robot' : b.v === 'new' ? 'wave' : 'repeat', path, email: false };
        if (b.v === 'new') await pushAlert(c.env, 'OC Plants: new visitor' + flag, `${who} landed on ${path}${from ? ', from ' + from : ''}.${why}`, o);
        else await pushAlert(c.env, 'OC Plants: returning visitor' + flag, `${who} is back, on ${path}${/^[0-9a-z ]{1,24}$/.test(String(b.a || '')) ? '. Last visit ' + b.a + ' ago' : ''}${from ? ', from ' + from : ''}.${why}`, o);
      }
    })().catch((e) => console.error('countView', e)));
  } catch (e) { /* never break a page over analytics */ }
  return c.body(null, 204);
}

// Daily ceiling on one kind of alert, so a burst of traffic cannot flood the phone. Counts in the metrics table.
async function underCap(db, kind, max) {
  const r = await db.prepare(`INSERT INTO metrics (day, source, entity, metric, value) VALUES (?, 'site', 'alerts', ?, 1) ON CONFLICT(day, source, entity, metric) DO UPDATE SET value=value+1 RETURNING value`).bind(pacificDay(), 'push_' + kind).first();
  return !r || r.value <= max;
}

// Taps on Text, Call and Email links, delivery estimates (a ZIP was entered) and "View in your room", counted per page (same rules as page views: real browsers, not your own visits).
export async function countTap(c) {
  try {
    const ua = c.req.header('user-agent') || '';
    if (!ua || BOT.test(ua) || ownVisit(c)) return c.body(null, 204);
    const site = c.req.header('sec-fetch-site');
    if (site && site !== 'same-origin') return c.body(null, 204);
    let b = {};
    try { b = JSON.parse(await c.req.text()) || {}; } catch (e) { return c.body(null, 204); }
    const p = String(b.p || ''), m = String(b.m || '');
    if (!p.startsWith('/') || p.startsWith('/admin') || p.startsWith('/r/') || !['text', 'call', 'email', 'delivery', 'room'].includes(m)) return c.body(null, 204);
    const path = (p.replace(/\/+$/, '') || '/').toLowerCase().replace(/[^a-z0-9/_.-]/g, '').slice(0, 200);
    // The fee is worked out here again, so the alert never repeats text sent by a browser.
    const est = m === 'delivery' ? estimate(b.z) : null;
    if (est && est.reason === 'invalid') return c.body(null, 204);
    const detail = est ? `${est.zip}: ${est.ok ? 'about $' + est.fee : 'outside the usual area'}` : null;
    const db = c.env.DB, place = placeOf(c), net = netOf(c);
    c.executionCtx.waitUntil((async () => {
      await ensureInsights(db);
      // The unlisted /ar/ test pages send alerts but stay out of the stats.
      if (!path.startsWith('/ar/')) await db.prepare(`INSERT INTO metrics (day, source, entity, metric, value) VALUES (?, 'site', ?, ?, 1) ON CONFLICT(day, source, entity, metric) DO UPDATE SET value=value+1`).bind(pacificDay(), 'page:' + path, 'tap_' + m).run();
      // One row per tap: when, which page, where the visit came from, and what happened to the phone alert.
      // Saved before the alert goes out, so a lost alert still leaves a trace. No city, IP address or device is stored.
      const tap = { path, method: m, detail, source: pushText(b.s, 60), bot: net.bot ? net.org || 'hosting network' : b.x ? 'scripted click' : null };
      const { id } = await db.prepare(`INSERT INTO contact_taps (path, method, source, first_touch, bot, detail) VALUES (?,?,?,?,?,?) RETURNING id`)
        .bind(path, m, tap.source || null, pushText(b.f, 300) || null, tap.bot, detail).first();
      if (!hasPush(c.env)) return setAlert(db, id, 'push:not set up');
      // Estimates and room previews have their own daily limits, so they can never use up the Text/Call/Email alerts.
      if (!(await underCap(db, est || m === 'room' ? m : 'tap', 100))) return setAlert(db, id, 'skipped: over 100 of these alerts that day');
      await setAlert(db, id, await pushTap(c.env, tap, place ? 'Someone in ' + place : 'Someone'));
    })().catch((e) => console.error('countTap', e)));
  } catch (e) { /* never break a page over analytics */ }
  return c.body(null, 204);
}

const QUIET = {
  delivery: { title: 'delivery estimate', did: 'checked delivery', tags: 'truck' },
  room: { title: 'room preview', did: 'tapped View in your room', tags: 'house' },
};
// Taps sent as high priority, which Arash chose; every other alert is regular. Add 'call' here to make Call taps urgent too.
const URGENT = ['text', 'email'];
// Phone alert: they opened a text, call or email to you. Whether they sent it shows up in your own messages.
function pushTap(env, t, who, late = '') {
  const q = QUIET[t.method];
  if (q) {
    const body = `${who} ${q.did}${t.detail ? ' to ' + t.detail + ',' : ''} on ${t.path}${late}${t.source ? ', came from ' + t.source : ''}.`;
    return pushAlert(env, `OC Plants: ${q.title}${t.bot ? ' (likely a bot)' : ''}`, body + (t.bot ? ` Why: ${t.bot}.` : ''), { priority: t.bot ? 'low' : 'default', tags: t.bot ? 'robot' : q.tags, path: t.path, email: !t.bot });
  }
  const what = { text: 'Text', call: 'Call', email: 'Email' }[t.method], where = `${who} tapped ${what} on ${t.path}${late}${t.source ? ', came from ' + t.source : ''}.`;
  if (t.bot) return pushAlert(env, `OC Plants: ${what} tapped (likely a bot)`, `${where} Why: ${t.bot}.`, { priority: 'low', tags: 'robot', path: t.path, email: false });
  return pushAlert(env, `OC Plants: ${what} tapped`, `${where} Watch your ${t.method === 'email' ? 'inbox' : 'phone'}.`, { priority: URGENT.includes(t.method) ? 'high' : 'default', tags: { text: 'speech_balloon', call: 'telephone_receiver', email: 'email' }[t.method], path: t.path });
}
const setAlert = (db, id, status) => db.prepare(`UPDATE contact_taps SET alert=?, tries=tries+1 WHERE id=?`).bind(String(status).slice(0, 200), id).run();

export const pacificTime = (at) => new Date(at.replace(' ', 'T') + 'Z').toLocaleString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// Every 10 minutes: resend tap alerts that went out neither to the phone nor by email (up to 4 tries in all, for 2 hours), and drop taps older than a year.
export async function retryTapAlerts(env) {
  try {
    const db = env.DB;
    await ensureInsights(db);
    await db.prepare(`DELETE FROM contact_taps WHERE at < datetime('now','-365 days')`).run();
    if (!hasPush(env)) return;
    const { results } = await db.prepare(`SELECT * FROM contact_taps WHERE (alert IS NULL OR (alert!='push:ok' AND alert NOT LIKE 'skipped%' AND alert NOT LIKE 'email:ok%')) AND tries<4
      AND at BETWEEN datetime('now','-2 hours') AND datetime('now','-1 minutes') ORDER BY id LIMIT 10`).all();
    for (const t of results) await setAlert(db, t.id, await pushTap(env, t, 'Someone', ` at ${pacificTime(t.at)} (late alert)`));
  } catch (e) { console.error('retryTapAlerts', e); }
}

// The latest taps, for the admin Inbox. Match a text you received to a tap a minute or so earlier.
export async function recentTaps(db, n = 30) {
  await ensureInsights(db);
  return (await db.prepare(`SELECT * FROM contact_taps ORDER BY id DESC LIMIT ?`).bind(n).all()).results;
}

// ---------- Meta Graph ----------
async function gget(env, path, params, token) {
  const url = new URL(path.startsWith('https://') ? path : `https://graph.facebook.com/${ver(env)}${path}`);
  for (const [k, v] of Object.entries(params || {})) if (v != null && v !== '') url.searchParams.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  if (token) url.searchParams.set('access_token', token);
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const e = data.error || {};
    throw new Error(`${e.message || res.statusText} (code ${e.code || res.status}${e.error_subcode ? '/' + e.error_subcode : ''})`);
  }
  return data;
}
async function gall(env, path, params, token, maxPages = 5) {
  let out = [], next = null, page = 0;
  let d = await gget(env, path, params, token);
  for (;;) {
    out = out.concat(d.data || []);
    next = d.paging && d.paging.next;
    if (!next || ++page >= maxPages) break;
    d = await gget(env, next, null, null);
  }
  return out;
}
// Up to 50 GETs in one HTTP request (counts as one subrequest).
async function gbatch(env, token, relUrls) {
  const out = [];
  for (let i = 0; i < relUrls.length; i += 50) {
    const body = new URLSearchParams({ access_token: token, include_headers: 'false', batch: JSON.stringify(relUrls.slice(i, i + 50).map((u) => ({ method: 'GET', relative_url: u }))) });
    const res = await fetch(`https://graph.facebook.com/${ver(env)}/`, { method: 'POST', body });
    const arr = await res.json().catch(() => []);
    if (!Array.isArray(arr)) throw new Error((arr.error && arr.error.message) || 'Graph batch failed');
    for (const r of arr) { let b = {}; try { b = JSON.parse((r && r.body) || '{}'); } catch {} out.push({ ok: r && r.code === 200, body: b }); }
  }
  return out;
}
const metaToken = (env) => env.META_INSIGHTS_TOKEN || env.META_TOKEN;
const unix = (day) => Math.floor(Date.parse(day + 'T08:00:00Z') / 1000); // Pacific midnight

// ---------- Source: Meta Ads ----------
function adLinks(cr) {
  const out = [];
  const s = (cr && cr.object_story_spec) || {};
  const ld = s.link_data || {};
  if (ld.link) out.push(ld.link);
  (ld.child_attachments || []).forEach((a) => a.link && out.push(a.link));
  const vd = s.video_data || {};
  if (vd.call_to_action && vd.call_to_action.value && vd.call_to_action.value.link) out.push(vd.call_to_action.value.link);
  const af = (cr && cr.asset_feed_spec) || {};
  (af.link_urls || []).forEach((l) => l.website_url && out.push(l.website_url));
  if (cr && cr.link_url) out.push(cr.link_url);
  return out;
}
const actionVal = (actions, pred) => Math.max(0, ...(actions || []).filter((a) => pred(a.action_type)).map((a) => +a.value || 0));
async function syncMetaAds(env, db, days) {
  const acct = String(env.META_AD_ACCOUNT_ID || '').replace(/^act_/, '');
  const t = metaToken(env);
  const until = pacificDay(), since = addDays(until, -(days - 1));
  const ads = await gall(env, `/act_${acct}/ads`, { fields: 'id,name,effective_status,campaign{name},creative{object_story_spec,asset_feed_spec,link_url,url_tags}', limit: 200 }, t, 3);
  const ents = ads.map((a) => {
    const links = adLinks(a.creative);
    const slugs = [...new Set(links.map(plantSlugOf).filter(Boolean))];
    return { source: 'meta_ads', id: a.id, name: a.name, plant_slug: slugs.length === 1 ? slugs[0] : null, url: links[0] || null,
      extra: { campaign: a.campaign && a.campaign.name, status: a.effective_status, plants: slugs, url_tags: (a.creative && a.creative.url_tags) || '' } };
  });
  await putEntities(db, ents);
  const ins = await gall(env, `/act_${acct}/insights`, { level: 'ad', fields: 'ad_id,ad_name,spend,impressions,reach,inline_link_clicks,actions', time_increment: 1, time_range: { since, until }, limit: 500 }, t, 6);
  const rows = [];
  for (const r of ins) {
    const d = r.date_start, e = 'ad:' + r.ad_id;
    // Since Jan 2, 2027 a sent form reports both Lead and Contact to Meta, so adding them would count it twice.
    const le = actionVal(r.actions, (x) => /lead/.test(x)), co = actionVal(r.actions, (x) => /contact/.test(x));
    const leads = d >= '2027-01-02' ? Math.max(le, co) : le + co;
    rows.push([d, 'meta_ads', e, 'spend', r.spend], [d, 'meta_ads', e, 'impressions', r.impressions], [d, 'meta_ads', e, 'reach', r.reach],
      [d, 'meta_ads', e, 'link_clicks', r.inline_link_clicks || 0], [d, 'meta_ads', e, 'landing_views', actionVal(r.actions, (x) => x === 'landing_page_view')], [d, 'meta_ads', e, 'leads', leads]);
  }
  const n = await putMetrics(db, rows);
  return `${ads.length} ads, ${ins.length} ad-days (${since} → ${until})`;
}

// ---------- Source: Instagram ----------
async function syncInstagram(env, db, days) {
  const auth = await getAuth(env);
  const t = metaToken(env) === env.META_TOKEN ? auth.pageToken || env.META_TOKEN : metaToken(env);
  const ig = auth.igId, today = pacificDay(), notes = [];
  const rows = [];
  const acc = await gget(env, `/${ig}`, { fields: 'followers_count,media_count' }, t);
  rows.push([today, 'instagram', 'account', 'followers', acc.followers_count], [today, 'instagram', 'account', 'media_count', acc.media_count]);
  // Daily reach (time series, up to 30 days per call).
  const since = addDays(today, -Math.min(days, 29)), until = today;
  try {
    const r = await gget(env, `/${ig}/insights`, { metric: 'reach', period: 'day', since: unix(since), until: unix(until) }, t);
    for (const m of r.data || []) for (const v of m.values || []) rows.push([pacificDay(Date.parse(v.end_time) - DAY), 'instagram', 'account', 'reach', v.value]);
  } catch (e) { notes.push('reach: ' + e.message); }
  // Yesterday's totals for profile actions.
  const y = addDays(today, -1);
  try {
    const r = await gget(env, `/${ig}/insights`, { metric: 'profile_views,website_clicks,accounts_engaged,total_interactions,views', period: 'day', metric_type: 'total_value', since: unix(y), until: unix(today) }, t);
    for (const m of r.data || []) rows.push([y, 'instagram', 'account', m.name, (m.total_value && m.total_value.value) || 0]);
  } catch (e) { notes.push('profile metrics: ' + e.message); }
  // Posts and their lifetime stats (stored as today's snapshot).
  const media = await gall(env, `/${ig}/media`, { fields: 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,thumbnail_url,media_url', limit: 50 }, t, 2);
  const { results: sp } = await db.prepare(`SELECT s.ig_media_id, s.media, p.slug FROM social_posts s LEFT JOIN plants p ON p.id=s.plant_id WHERE s.ig_media_id IS NOT NULL`).all();
  const bySp = new Map(sp.map((r) => [String(r.ig_media_id), r]));
  await putEntities(db, media.map((m) => {
    const s = bySp.get(String(m.id)); let local = null; try { local = s ? JSON.parse(s.media || '[]')[0] : null; } catch {}
    return { source: 'ig_media', id: m.id, name: String(m.caption || '').split('\n')[0].slice(0, 120), plant_slug: s && s.slug, url: m.permalink,
      extra: { type: m.media_product_type === 'REELS' ? 'reel' : String(m.media_type || '').toLowerCase(), ts: m.timestamp, thumb: local && /\.(jpe?g|png|webp)$/i.test(local) ? local : m.thumbnail_url || m.media_url } };
  }));
  for (const m of media) rows.push([today, 'ig_media', m.id, 'likes', m.like_count || 0], [today, 'ig_media', m.id, 'comments', m.comments_count || 0]);
  const res = await gbatch(env, t, media.map((m) => `${m.id}/insights?metric=reach,saved,shares,views,total_interactions`));
  let failed = 0;
  res.forEach((r, i) => {
    if (!r.ok) { failed++; return; }
    for (const x of r.body.data || []) rows.push([today, 'ig_media', media[i].id, x.name, (x.values && x.values[0] && x.values[0].value) || (x.total_value && x.total_value.value) || 0]);
  });
  if (failed) notes.push(`${failed} posts had no insights (${(res.find((r) => !r.ok)?.body?.error?.message || '').slice(0, 120)})`);
  await putMetrics(db, rows);
  return `${acc.followers_count} followers, ${media.length} posts${notes.length ? ' · ' + notes.join(' · ') : ''}`;
}

// ---------- Source: Facebook Page ----------
async function syncFacebook(env, db, days) {
  const auth = await getAuth(env);
  const t = auth.pageToken || metaToken(env);
  const today = pacificDay(), since = addDays(today, -Math.min(days, 89)), rows = [], ok = [], bad = [];
  for (const metric of ['page_media_view', 'page_post_engagements', 'page_follows', 'page_views_total']) {
    try {
      const r = await gget(env, `/${auth.pageId}/insights`, { metric, period: 'day', since: unix(since), until: unix(today) }, t);
      for (const m of r.data || []) for (const v of m.values || []) rows.push([pacificDay(Date.parse(v.end_time) - DAY), 'facebook', 'page', metric, typeof v.value === 'object' ? Object.values(v.value || {}).reduce((a, b) => a + (+b || 0), 0) : v.value]);
      ok.push(metric);
    } catch (e) { bad.push(`${metric}: ${e.message}`); }
  }
  if (!ok.length) throw new Error(bad[0] || 'No Page metrics returned');
  await putMetrics(db, rows);
  return `${ok.length} metrics${bad.length ? ' · skipped ' + bad.map((b) => b.split(':')[0]).join(', ') : ''}`;
}

// ---------- Google (service account) ----------
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlStr = (s) => b64url(new TextEncoder().encode(s));
const READ_SCOPES = 'https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly';
const gToks = new Map(); // one token per scope and mailbox
// sub: act as this ocplants.com user (needs domain-wide delegation; only the outreach sender in src/outbox.js uses it).
export async function googleToken(env, scope = READ_SCOPES, sub) {
  const gKey = scope + '|' + (sub || ''), gTok = gToks.get(gKey);
  if (gTok && gTok.until > Date.now() && gTok.src === env.GOOGLE_SA_KEY) return gTok.v;
  let sa; try { sa = JSON.parse(env.GOOGLE_SA_KEY); } catch { throw new Error('GOOGLE_SA_KEY is not valid JSON (paste the whole key file)'); }
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (ch) => ch.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64urlStr(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64urlStr(JSON.stringify({
    iss: sa.client_email, scope, ...(sub ? { sub } : {}),
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + b64url(sig) }) });
  const j = await res.json().catch(() => ({}));
  if (!j.access_token) throw new Error('Google sign-in failed: ' + (j.error_description || j.error || res.status));
  gToks.set(gKey, { v: j.access_token, until: Date.now() + 50 * 60e3, src: env.GOOGLE_SA_KEY });
  return j.access_token;
}
async function gpost(url, token, body) {
  const res = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((j.error && (j.error.message || j.error.status)) || res.statusText);
  return j;
}
const gaDay = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;

async function syncGa4(env, db, days) {
  const tok = await googleToken(env);
  const prop = String(env.GA4_PROPERTY_ID).replace(/^properties\//, '');
  const url = `https://analyticsdata.googleapis.com/v1beta/properties/${prop}:runReport`;
  const range = [{ startDate: `${days}daysAgo`, endDate: 'today' }];
  const rows = [];
  const site = await gpost(url, tok, { dateRanges: range, dimensions: [{ name: 'date' }], metrics: ['sessions', 'activeUsers', 'screenPageViews', 'keyEvents', 'engagedSessions'].map((name) => ({ name })), limit: 1000 });
  for (const r of site.rows || []) ['sessions', 'users', 'views', 'key_events', 'engaged'].forEach((m, i) => rows.push([gaDay(r.dimensionValues[0].value), 'ga4', 'site', m, r.metricValues[i].value]));
  const pages = await gpost(url, tok, { dateRanges: range, dimensions: [{ name: 'date' }, { name: 'pagePath' }], metrics: [{ name: 'screenPageViews' }, { name: 'sessions' }, { name: 'keyEvents' }], limit: 10000 });
  for (const r of pages.rows || []) {
    const e = 'page:' + (r.dimensionValues[1].value.replace(/\/+$/, '') || '/').toLowerCase();
    ['views', 'sessions', 'key_events'].forEach((m, i) => rows.push([gaDay(r.dimensionValues[0].value), 'ga4', e, m, r.metricValues[i].value]));
  }
  const ch = await gpost(url, tok, { dateRanges: range, dimensions: [{ name: 'date' }, { name: 'sessionDefaultChannelGroup' }], metrics: [{ name: 'sessions' }, { name: 'keyEvents' }], limit: 5000 });
  for (const r of ch.rows || []) ['sessions', 'key_events'].forEach((m, i) => rows.push([gaDay(r.dimensionValues[0].value), 'ga4', 'channel:' + r.dimensionValues[1].value, m, r.metricValues[i].value]));
  await putMetrics(db, rows);
  return `${(site.rows || []).length} days, ${(pages.rows || []).length} page-days, ${(ch.rows || []).length} channel-days`;
}

async function syncGsc(env, db, days) {
  const tok = await googleToken(env);
  const site = env.GSC_SITE || 'sc-domain:ocplants.com';
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`;
  const endDate = pacificDay(), startDate = addDays(endDate, -days);
  const rows = [];
  const push = (d, e, r) => { rows.push([d, 'gsc', e, 'clicks', r.clicks], [d, 'gsc', e, 'impressions', r.impressions], [d, 'gsc', e, 'pos_x_impr', r.position * r.impressions]); };
  const s = await gpost(url, tok, { startDate, endDate, dimensions: ['date'], rowLimit: 1000 });
  for (const r of s.rows || []) push(r.keys[0], 'site', r);
  const p = await gpost(url, tok, { startDate, endDate, dimensions: ['date', 'page'], rowLimit: 5000 });
  for (const r of p.rows || []) { let path = '/'; try { path = new URL(r.keys[1]).pathname.replace(/\/+$/, '') || '/'; } catch {} push(r.keys[0], 'page:' + path.toLowerCase(), r); }
  const q = await gpost(url, tok, { startDate, endDate, dimensions: ['date', 'query'], rowLimit: 5000 });
  for (const r of q.rows || []) push(r.keys[0], 'query:' + r.keys[1].slice(0, 120), r);
  await putMetrics(db, rows);
  return `${(s.rows || []).length} days, ${(p.rows || []).length} page-days, ${(q.rows || []).length} query-days (${startDate} → ${endDate})`;
}

// ---------- Scheduling ----------
export const SOURCES = [
  { id: 'meta_ads', label: 'Meta Ads', run: syncMetaAds, backfill: 90, recent: 10,
    configured: (e) => !!(e.META_AD_ACCOUNT_ID && metaToken(e)), setup: 'Needs META_AD_ACCOUNT_ID (set in wrangler.jsonc) and a Meta token with the ads_read permission.' },
  { id: 'instagram', label: 'Instagram', run: syncInstagram, backfill: 30, recent: 3,
    configured: (e) => !!metaToken(e), setup: 'Needs the instagram_manage_insights permission on the Meta token.' },
  { id: 'facebook', label: 'Facebook Page', run: syncFacebook, backfill: 90, recent: 4,
    configured: (e) => !!metaToken(e), setup: 'Needs the read_insights permission on the Meta token.' },
  { id: 'ga4', label: 'Google Analytics', run: syncGa4, backfill: 90, recent: 4,
    configured: (e) => !!(e.GA4_PROPERTY_ID && e.GOOGLE_SA_KEY), setup: 'Needs GA4_PROPERTY_ID (the numeric property ID) and the GOOGLE_SA_KEY secret, with the service account added as a Viewer on the property.' },
  { id: 'gsc', label: 'Search Console', run: syncGsc, backfill: 90, recent: 10,
    configured: (e) => !!e.GOOGLE_SA_KEY, setup: 'Needs the GOOGLE_SA_KEY secret, with the service account added as a user in Search Console for ocplants.com.' },
];

export async function runSource(env, id) {
  const db = env.DB;
  await ensureInsights(db);
  const s = SOURCES.find((x) => x.id === id);
  if (!s) throw new Error('Unknown source');
  if (!s.configured(env)) {
    await db.prepare(`INSERT INTO sync_log (source, ok, message, rows, at) VALUES (?, NULL, ?, 0, datetime('now')) ON CONFLICT(source) DO UPDATE SET ok=NULL, message=excluded.message, at=excluded.at`).bind(id, 'Not set up. ' + s.setup).run();
    return { ok: null, message: 'Not set up. ' + s.setup };
  }
  const prev = await db.prepare('SELECT ok FROM sync_log WHERE source=?').bind(id).first();
  const days = prev && prev.ok === 1 ? s.recent : s.backfill;
  try {
    const message = await s.run(env, db, days);
    await db.prepare(`INSERT INTO sync_log (source, ok, message, rows, at) VALUES (?, 1, ?, 0, datetime('now')) ON CONFLICT(source) DO UPDATE SET ok=1, message=excluded.message, at=excluded.at`).bind(id, String(message).slice(0, 500)).run();
    return { ok: true, message };
  } catch (e) {
    const message = String((e && e.message) || e).slice(0, 500);
    await db.prepare(`INSERT INTO sync_log (source, ok, message, rows, at) VALUES (?, 0, ?, 0, datetime('now')) ON CONFLICT(source) DO UPDATE SET ok=0, message=excluded.message, at=excluded.at`).bind(id, message).run();
    return { ok: false, message };
  }
}

// Cron: sync the stalest configured source if it's more than 6 hours old (one source per run).
export async function insightsTick(env) {
  try {
    await ensureInsights(env.DB);
    const { results } = await env.DB.prepare('SELECT source, at FROM sync_log').all();
    const last = new Map(results.map((r) => [r.source, Date.parse((r.at || '').replace(' ', 'T') + 'Z') || 0]));
    const due = SOURCES.filter((s) => s.configured(env)).map((s) => ({ s, at: last.get(s.id) || 0 })).filter((x) => Date.now() - x.at > 6 * 3600e3).sort((a, b) => a.at - b.at)[0];
    if (due) await runSource(env, due.s.id);
  } catch (e) { console.error('insightsTick', e); }
}

// ---------- Dashboard ----------
const PERIODS = [[7, '7 days'], [30, '30 days'], [90, '90 days']];
const n0 = (v) => Math.round(+v || 0).toLocaleString('en-US');
const usd = (v) => '$' + (+v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pctTxt = (a, b) => (b > 0 ? ((a / b) * 100).toFixed(1) + '%' : '—');
function delta(cur, prev) {
  if (!prev && !cur) return '';
  if (!prev) return 'new';
  const d = Math.round(((cur - prev) / prev) * 100);
  return (d > 0 ? '▲ ' : d < 0 ? '▼ ' : '') + Math.abs(d) + '% vs previous';
}

// One series per chart (small multiples), daily bars with a hover title per bar.
function bars(title, days, values, fmt = n0) {
  const W = 320, H = 72, max = Math.max(1, ...values), bw = W / Math.max(1, values.length), total = values.reduce((a, b) => a + b, 0);
  return html`<figure class="i-chart"><figcaption><span>${title}</span><b>${fmt(total)}</b></figcaption>
  <svg viewBox="0 0 ${W} ${H + 14}" role="img" aria-label="${title}: ${fmt(total)} over ${values.length} days" preserveAspectRatio="none">
    <line x1="0" y1="${H}" x2="${W}" y2="${H}" class="i-axis"/>
    ${raw(values.map((v, i) => { const h = v ? Math.max(2, (v / max) * (H - 4)) : 0; return `<g><rect x="${(i * bw + 0.5).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${Math.max(1, bw - 1.5).toFixed(1)}" height="${h.toFixed(1)}" rx="1"/><rect class="i-hit" x="${(i * bw).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${H}"><title>${days[i]}: ${fmt(v)}</title></rect></g>`; }).join(''))}
    <text x="0" y="${H + 12}">${days[0].slice(5)}</text><text x="${W}" y="${H + 12}" text-anchor="end">${days[days.length - 1].slice(5)}</text>
  </svg></figure>`;
}

// Marketplace and OfferUp buyers saved as leads are already counted in market_chats, so inquiry totals skip them.
const NOT_MARKET = `COALESCE(lead_source,'') NOT IN ('Facebook Marketplace','OfferUp')`;
async function sums(db, from, to) {
  const q = (sql, ...b) => db.prepare(sql).bind(...b);
  const [pv, inq, ads, ig, igF, gsc, ga, fb, mk, tp] = await db.batch([
    q(`SELECT COALESCE(SUM(views),0) v FROM page_views WHERE day>=? AND day<=?`, from, to),
    q(`SELECT COUNT(*) v FROM inquiries WHERE spam IS NULL AND ${NOT_MARKET} AND date(created_at,'-8 hours')>=? AND date(created_at,'-8 hours')<=?`, from, to),
    q(`SELECT metric, SUM(value) v FROM metrics WHERE source='meta_ads' AND day>=? AND day<=? GROUP BY metric`, from, to),
    q(`SELECT metric, SUM(value) v FROM metrics WHERE source='instagram' AND entity='account' AND metric!='followers' AND metric!='media_count' AND day>=? AND day<=? GROUP BY metric`, from, to),
    q(`SELECT value v, day FROM metrics WHERE source='instagram' AND entity='account' AND metric='followers' AND day<=? ORDER BY day DESC LIMIT 1`, to),
    q(`SELECT metric, SUM(value) v FROM metrics WHERE source='gsc' AND entity='site' AND day>=? AND day<=? GROUP BY metric`, from, to),
    q(`SELECT metric, SUM(value) v FROM metrics WHERE source='ga4' AND entity='site' AND day>=? AND day<=? GROUP BY metric`, from, to),
    q(`SELECT metric, SUM(value) v FROM metrics WHERE source='facebook' AND day>=? AND day<=? GROUP BY metric`, from, to),
    q(`SELECT platform metric, SUM(n) v FROM market_chats WHERE day>=? AND day<=? GROUP BY platform`, from, to),
    q(`SELECT metric, SUM(value) v FROM metrics WHERE source='site' AND entity LIKE 'page:%' AND day>=? AND day<=? GROUP BY metric`, from, to),
  ]);
  const m = (r) => Object.fromEntries((r.results || []).map((x) => [x.metric, x.v || 0]));
  return { views: pv.results[0].v, inquiries: inq.results[0].v, ads: m(ads), ig: m(ig), followers: igF.results[0] ? igF.results[0].v : null, gsc: m(gsc), ga: m(ga), fb: m(fb), mk: m(mk), taps: m(tp) };
}

async function plantBoard(db, from, to, period) {
  const q = (sql, ...b) => db.prepare(sql).bind(...b);
  const [pl, pv, inq, ads, ig, gsc, ga, xp, mkc, mkl, tap] = await db.batch([
    q(`SELECT id, slug, name, price, status, photos, created_at, sold_at FROM plants WHERE status='available' OR (status='sold' AND sold_at>=?)`, addDays(to, -period)),
    q(`SELECT path, SUM(views) v FROM page_views WHERE path LIKE '/plants/%' AND day>=? AND day<=? GROUP BY path`, from, to),
    q(`SELECT plant_id, COUNT(*) v FROM inquiries WHERE spam IS NULL AND ${NOT_MARKET} AND plant_id IS NOT NULL AND date(created_at,'-8 hours')>=? AND date(created_at,'-8 hours')<=? GROUP BY plant_id`, from, to),
    q(`SELECT e.plant_slug slug, m.metric, SUM(m.value) v FROM metrics m JOIN entities e ON e.source='meta_ads' AND 'ad:'||e.id=m.entity
       WHERE m.source='meta_ads' AND e.plant_slug IS NOT NULL AND m.day>=? AND m.day<=? GROUP BY e.plant_slug, m.metric`, from, to),
    q(`SELECT e.plant_slug slug, m.metric, SUM(m.value) v FROM metrics m JOIN entities e ON e.source='ig_media' AND e.id=m.entity
       WHERE m.source='ig_media' AND e.plant_slug IS NOT NULL AND m.day=(SELECT MAX(day) FROM metrics WHERE source='ig_media' AND entity=m.entity) GROUP BY e.plant_slug, m.metric`),
    q(`SELECT entity, metric, SUM(value) v FROM metrics WHERE source='gsc' AND entity LIKE 'page:/plants/%' AND day>=? AND day<=? GROUP BY entity, metric`, from, to),
    q(`SELECT entity, SUM(value) v FROM metrics WHERE source='ga4' AND metric='views' AND entity LIKE 'page:/plants/%' AND day>=? AND day<=? GROUP BY entity`, from, to),
    q(`SELECT plant_id, COUNT(*) v FROM crossposts WHERE status='posted' GROUP BY plant_id`),
    q(`SELECT plant_id, SUM(n) v FROM market_chats WHERE plant_id IS NOT NULL AND day>=? AND day<=? GROUP BY plant_id`, from, to),
    q(`SELECT plant_id, SUM(clicks) v FROM market_listings WHERE plant_id IS NOT NULL GROUP BY plant_id`),
    q(`SELECT entity, SUM(value) v FROM metrics WHERE source='site' AND metric IN ('tap_text','tap_call') AND entity LIKE 'page:/plants/%' AND day>=? AND day<=? GROUP BY entity`, from, to),
  ]);
  const by = (rows, key) => { const o = {}; for (const r of rows.results || []) { const k = key(r); (o[k] = o[k] || {})[r.metric || 'v'] = r.v; } return o; };
  const PV = by(pv, (r) => r.path.slice(8)), INQ = by(inq, (r) => r.plant_id), ADS = by(ads, (r) => r.slug), IG = by(ig, (r) => r.slug);
  const GSC = by(gsc, (r) => r.entity.slice(13)), GA = by(ga, (r) => r.entity.slice(13)), XP = by(xp, (r) => r.plant_id);
  const MKC = by(mkc, (r) => r.plant_id), MKL = by(mkl, (r) => r.plant_id), TAP = by(tap, (r) => r.entity.slice(13));
  const now = Date.parse(to + 'T23:59:59Z');
  const list = (pl.results || []).map((p) => {
    const a = ADS[p.slug] || {}, g = IG[p.slug] || {}, s = GSC[p.slug] || {};
    const r = {
      p, taps: (TAP[p.slug] || {}).v || 0, views: (PV[p.slug] || {}).v || 0, ga: (GA[p.slug] || {}).v || 0, inquiries: (INQ[p.id] || {}).v || 0,
      adSpend: a.spend || 0, adClicks: a.link_clicks || 0, adImpr: a.impressions || 0, adLeads: a.leads || 0,
      igReach: g.reach || 0, igSaves: g.saved || 0, igShares: g.shares || 0, igInter: g.total_interactions || ((g.likes || 0) + (g.comments || 0)),
      scClicks: s.clicks || 0, scImpr: s.impressions || 0, markets: (XP[p.id] || {}).v || 0,
      mkChats: (MKC[p.id] || {}).v || 0, mkClicks: (MKL[p.id] || {}).v || 0,
      daysListed: Math.max(0, Math.round(((p.status === 'sold' && p.sold_at ? Date.parse(p.sold_at) : now) - Date.parse((p.created_at || '').replace(' ', 'T') + 'Z')) / DAY)),
    };
    // Interest: on-site attention first, weighted by how strong each signal is.
    r.score = Math.round(r.views + 3 * r.scClicks + 2 * (r.igSaves + r.igShares) + 0.1 * r.igReach + 0.5 * r.adClicks + 15 * r.inquiries + 15 * r.mkChats + 0.2 * r.mkClicks);
    return r;
  });
  return list;
}

const mkTot = (s) => Object.values(s.mk || {}).reduce((a, b) => a + (b || 0), 0);
const SORTS = [['score', 'Interest'], ['mkChats', 'Marketplace chats'], ['mkClicks', 'Marketplace clicks'], ['views', 'Site views'], ['inquiries', 'Inquiries'], ['adClicks', 'Ad clicks'], ['igReach', 'Instagram'], ['scClicks', 'Search'], ['daysListed', 'Days listed']];

export function registerInsights(admin, shell) {
  admin.get('/insights', async (c) => {
    const db = c.env.DB;
    await ensureInsights(db);
    const period = PERIODS.some(([d]) => d === +c.req.query('d')) ? +c.req.query('d') : 30;
    const sort = SORTS.some(([k]) => k === c.req.query('sort')) ? c.req.query('sort') : 'score';
    const to = pacificDay(), from = addDays(to, -(period - 1)), pto = addDays(from, -1), pfrom = addDays(pto, -(period - 1));
    const [cur, prev, board, logs] = await Promise.all([sums(db, from, to), sums(db, pfrom, pto), plantBoard(db, from, to, period), db.prepare('SELECT * FROM sync_log').all()]);
    const days = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
    const q = (sql, ...b) => db.prepare(sql).bind(...b);
    const [dPv, dAd, dIg, dSc, adRows, igRows, qRows, pRows, chRows, topPages, dMk, mkRows, mkMeta] = await db.batch([
      q(`SELECT day, SUM(views) v FROM page_views WHERE day>=? AND day<=? GROUP BY day`, from, to),
      q(`SELECT day, SUM(value) v FROM metrics WHERE source='meta_ads' AND metric='link_clicks' AND day>=? AND day<=? GROUP BY day`, from, to),
      q(`SELECT day, value v FROM metrics WHERE source='instagram' AND entity='account' AND metric='reach' AND day>=? AND day<=?`, from, to),
      q(`SELECT day, value v FROM metrics WHERE source='gsc' AND entity='site' AND metric='clicks' AND day>=? AND day<=?`, from, to),
      q(`SELECT e.id, e.name, e.plant_slug, e.extra, SUM(CASE WHEN m.metric='spend' THEN m.value END) spend, SUM(CASE WHEN m.metric='impressions' THEN m.value END) impr,
         SUM(CASE WHEN m.metric='link_clicks' THEN m.value END) clicks, SUM(CASE WHEN m.metric='leads' THEN m.value END) leads
         FROM metrics m JOIN entities e ON e.source='meta_ads' AND 'ad:'||e.id=m.entity WHERE m.source='meta_ads' AND m.day>=? AND m.day<=? GROUP BY e.id ORDER BY spend DESC LIMIT 40`, from, to),
      q(`SELECT e.id, e.name, e.url, e.extra, e.plant_slug, SUM(CASE WHEN m.metric='reach' THEN m.value END) reach, SUM(CASE WHEN m.metric='saved' THEN m.value END) saved,
         SUM(CASE WHEN m.metric='shares' THEN m.value END) shares, SUM(CASE WHEN m.metric='likes' THEN m.value END) likes, SUM(CASE WHEN m.metric='comments' THEN m.value END) comments
         FROM metrics m JOIN entities e ON e.source='ig_media' AND e.id=m.entity
         WHERE m.source='ig_media' AND m.day=(SELECT MAX(day) FROM metrics WHERE source='ig_media') GROUP BY e.id ORDER BY reach DESC LIMIT 12`),
      q(`SELECT substr(entity,7) query, SUM(CASE WHEN metric='clicks' THEN value END) clicks, SUM(CASE WHEN metric='impressions' THEN value END) impr, SUM(CASE WHEN metric='pos_x_impr' THEN value END) px
         FROM metrics WHERE source='gsc' AND entity LIKE 'query:%' AND day>=? AND day<=? GROUP BY entity ORDER BY clicks DESC, impr DESC LIMIT 15`, from, to),
      q(`SELECT substr(entity,6) path, SUM(CASE WHEN metric='clicks' THEN value END) clicks, SUM(CASE WHEN metric='impressions' THEN value END) impr, SUM(CASE WHEN metric='pos_x_impr' THEN value END) px
         FROM metrics WHERE source='gsc' AND entity LIKE 'page:%' AND day>=? AND day<=? GROUP BY entity ORDER BY clicks DESC, impr DESC LIMIT 12`, from, to),
      q(`SELECT substr(entity,9) channel, SUM(CASE WHEN metric='sessions' THEN value END) sessions, SUM(CASE WHEN metric='key_events' THEN value END) ke
         FROM metrics WHERE source='ga4' AND entity LIKE 'channel:%' AND day>=? AND day<=? GROUP BY entity ORDER BY sessions DESC`, from, to),
      q(`SELECT path, SUM(views) v FROM page_views WHERE day>=? AND day<=? GROUP BY path ORDER BY v DESC LIMIT 12`, from, to),
      q(`SELECT day, SUM(n) v FROM market_chats WHERE day>=? AND day<=? GROUP BY day`, from, to),
      q(`SELECT l.platform, l.title, l.plant_id, l.price, l.status, l.listed_on, l.clicks, COALESCE(c.n, 0) chats
         FROM (SELECT platform, title, plant_id, price, status, listed_on, clicks FROM market_listings
               UNION SELECT DISTINCT platform, title, plant_id, NULL, NULL, NULL, NULL FROM market_chats mc
               WHERE NOT EXISTS (SELECT 1 FROM market_listings ml WHERE ml.platform=mc.platform AND ml.title=mc.title)) l
         LEFT JOIN (SELECT platform, title, SUM(n) n FROM market_chats WHERE day>=? AND day<=? GROUP BY platform, title) c ON c.platform=l.platform AND c.title=l.title
         ORDER BY chats DESC, l.clicks DESC LIMIT 60`, from, to),
      q(`SELECT MAX(captured) captured FROM market_listings`),
    ]);
    // Your own count per ad: leads tied to it, what they were quoted, and what they paid. Leads and quotes by the day they came in, sales by sale date.
    for (const t of ['inquiries', 'estimates', 'receipts']) await ensureLead(db, t);
    const [ldR, esR, rcR] = await db.batch([
      q(`SELECT ad_id, COUNT(*) n, SUM(CASE WHEN COALESCE(ad_sure,0)=0 THEN 1 ELSE 0 END) likely FROM inquiries WHERE ad_id IS NOT NULL AND spam IS NULL AND date(created_at,'-8 hours')>=? AND date(created_at,'-8 hours')<=? GROUP BY ad_id`, from, to),
      q(`SELECT * FROM estimates WHERE ad_id IS NOT NULL AND date(created_at,'-8 hours')>=? AND date(created_at,'-8 hours')<=?`, from, to),
      q(`SELECT r.ad_id, SUM(COALESCE((SELECT SUM(price*qty) FROM receipt_items WHERE receipt_id=r.id),0) - COALESCE(r.discount,0) + COALESCE(r.delivery_fee,0)) v FROM receipts r WHERE r.kind='receipt' AND r.ad_id IS NOT NULL AND r.sale_date>=? AND r.sale_date<=? GROUP BY r.ad_id`, from, to),
    ]);
    const own = new Map(), at = (id) => { if (!own.has(id)) own.set(id, { n: 0, likely: 0, quoted: 0, sold: 0 }); return own.get(id); };
    ldR.results.forEach((r) => Object.assign(at(r.ad_id), { n: r.n, likely: r.likely })); esR.results.forEach((e) => { at(e.ad_id).quoted += estimateValue(e); }); rcR.results.forEach((r) => { at(r.ad_id).sold = r.v; });
    const series = (r) => { const m = new Map((r.results || []).map((x) => [x.day, x.v || 0])); return days.map((d) => m.get(d) || 0); };
    const logMap = new Map((logs.results || []).map((l) => [l.source, l]));
    board.sort((a, b) => (b[sort] - a[sort]) || (b.score - a.score));
    const ranked = [...board].sort((a, b) => b.score - a.score);
    const hot = new Set(ranked.filter((r) => r.score > 0).slice(0, 3).map((r) => r.p.id));
    const avail = board.filter((r) => r.p.status === 'available');
    const sortedScores = avail.map((r) => r.score).sort((a, b) => a - b), q1 = sortedScores[Math.floor(sortedScores.length / 4)] || 0;
    const needsPush = (r) => r.p.status === 'available' && r.daysListed >= 21 && r.score <= q1;
    const stat = (label, val, sub = '') => html`<div class="p-stat"><small>${label}</small><b>${val}</b>${sub ? html`<small>${sub}</small>` : ''}</div>`;
    const spend = cur.ads.spend || 0, clicks = cur.ads.link_clicks || 0;
    const anyAds = logMap.has('meta_ads') && logMap.get('meta_ads').ok === 1;
    const chip = (label, v) => (v ? html`<i>${label} <b>${v}</b></i>` : '');
    const thumb = (p) => { const ph = photosOf(p)[0]; return ph ? html`<img src="${img(ph, 'sm')}" alt="" loading="lazy">` : html`<span class="a-noimg"></span>`; };
    const posAvg = (r) => (r.impr ? (r.px / r.impr).toFixed(1) : '—');

    return shell(c, 'Insights', html`
<div class="a-head"><h1>Insights</h1><span class="a-muted">${from} → ${to}</span></div>
<nav class="a-tabs" aria-label="Period">${PERIODS.map(([d, l]) => html`<a href="?d=${d}&sort=${sort}" class="${period === d ? 'on' : ''}">${l}</a>`)}</nav>

<section class="a-card"><h2>Overview</h2>
  <div class="p-stats i-stats">
    ${stat('Site views', n0(cur.views), delta(cur.views, prev.views))}
    ${stat('Inquiries', n0(cur.inquiries), [delta(cur.inquiries, prev.inquiries), 'site messages, texts and calls; marketplace buyers count as chats'].filter(Boolean).join(' · '))}
    ${stat('Taps on Text or Call', n0((cur.taps.tap_text || 0) + (cur.taps.tap_call || 0)), `${n0(cur.taps.tap_text)} text · ${n0(cur.taps.tap_call)} call · ${n0(cur.taps.tap_email)} email · counted from Dec 24`)}
    ${stat('Marketplace chats', n0(mkTot(cur)), `${n0(cur.mk.facebook)} Facebook · ${n0(cur.mk.offerup)} OfferUp · ${delta(mkTot(cur), mkTot(prev)) || 'vs ' + n0(mkTot(prev)) + ' before'}`)}
    ${stat('Ad spend', usd(spend), anyAds ? `${n0(clicks)} link clicks · ${clicks ? usd(spend / clicks) + ' per click' : 'no clicks'}` : 'not connected')}
    ${stat('Cost per inquiry', (cur.inquiries + mkTot(cur)) && spend ? usd(spend / (cur.inquiries + mkTot(cur))) : '—', 'ad spend ÷ (inquiries + marketplace chats)')}
    ${stat('Instagram reach', logMap.get('instagram')?.ok === 1 ? n0(cur.ig.reach) : '—', cur.followers != null ? `${n0(cur.followers)} followers` : 'not connected')}
    ${stat('Search clicks', logMap.get('gsc')?.ok === 1 ? n0(cur.gsc.clicks) : '—', logMap.get('gsc')?.ok === 1 ? `${n0(cur.gsc.impressions)} impressions · ${pctTxt(cur.gsc.clicks, cur.gsc.impressions)} CTR` : 'not connected')}
    ${stat('Google Analytics sessions', logMap.get('ga4')?.ok === 1 ? n0(cur.ga.sessions) : '—', logMap.get('ga4')?.ok === 1 ? `${n0(cur.ga.key_events)} key events` : 'not connected')}
    ${stat('Facebook Page views', logMap.get('facebook')?.ok === 1 ? n0(cur.fb.page_media_view || cur.fb.page_views_total) : '—', logMap.get('facebook')?.ok === 1 ? `${n0(cur.fb.page_post_engagements)} engagements` : 'not connected')}
  </div>
  <div class="i-charts">
    ${bars('Site views per day', days, series(dPv))}
    ${bars('Ad link clicks per day', days, series(dAd))}
    ${bars('Instagram reach per day', days, series(dIg))}
    ${bars('Search clicks per day', days, series(dSc))}
    ${bars('Marketplace chats per day', days, series(dMk))}
  </div>
</section>

<section class="a-card"><h2>Plants</h2>
  <p class="a-muted">Interest = site views + 3 × search clicks + 2 × Instagram saves and shares + reach ÷ 10 + ad clicks ÷ 2 + 15 × inquiries + 15 × Marketplace/OfferUp chats + Marketplace listing clicks ÷ 5. 🔥 marks the top three; "needs a push" marks plants listed 3+ weeks in the bottom quarter.</p>
  <nav class="a-tabs i-sort" aria-label="Sort plants">${SORTS.map(([k, l]) => html`<a href="?d=${period}&sort=${k}" class="${sort === k ? 'on' : ''}">${l}</a>`)}</nav>
  <ul class="i-plants">${board.map((r, i) => html`<li class="${needsPush(r) ? 'i-weak' : ''}">
    <a href="/admin/plants/${r.p.id}">${thumb(r.p)}</a>
    <div><a href="/admin/plants/${r.p.id}"><strong>${hot.has(r.p.id) ? '🔥 ' : ''}${r.p.name}</strong></a>
      <small>${r.p.price ? '$' + r.p.price : ''}${r.p.status === 'sold' ? ' · sold' : ''} · ${r.daysListed} days listed${r.markets ? ` · on ${r.markets} marketplace${r.markets > 1 ? 's' : ''}` : ''}${needsPush(r) ? ' · needs a push' : ''}</small>
      <span class="x-chips i-chips">${chip('Views', n0(r.views))}${chip('Text/Call taps', r.taps || '')}${chip('Inquiries', r.inquiries)}${chip('Chats', r.mkChats)}${chip('Mkt clicks', r.mkClicks ? n0(r.mkClicks) : '')}${chip('GA views', r.ga ? n0(r.ga) : '')}${chip('Ad clicks', r.adClicks ? `${n0(r.adClicks)} (${usd(r.adSpend)})` : '')}${chip('IG reach', r.igReach ? n0(r.igReach) : '')}${chip('Saves+shares', r.igSaves + r.igShares || '')}${chip('Search', r.scImpr ? `${n0(r.scClicks)} / ${n0(r.scImpr)}` : '')}</span>
    </div>
    <b class="i-score" title="Interest score">${r.score}</b></li>`)}</ul>
</section>

<section class="a-card"><h2>Facebook Marketplace &amp; OfferUp</h2>
  <p class="a-muted">Chats are counted from the Marketplace and OfferUp inboxes, dated by their latest message; clicks are Facebook's lifetime "clicks on listing". These are counts only; buyers who showed real interest are also saved by name in the Inbox. Last read ${(mkMeta.results[0] || {}).captured || 'never'}; ask Claude to "top up the marketplace numbers" to refresh. "Lead:" rows are the general inventory listings that point people to the whole collection.</p>
  ${mkRows.results.length ? html`<div class="i-table"><table><thead><tr><th>Listing</th><th>Where</th><th>Price</th><th>Status</th><th>Clicks</th><th>Chats</th><th>Chats per 100 clicks</th></tr></thead><tbody>
    ${mkRows.results.map((r) => html`<tr><td>${r.plant_id ? html`<a href="/admin/plants/${r.plant_id}">${r.title}</a>` : r.title}${r.listed_on ? html`<small>listed ${r.listed_on}</small>` : ''}</td><td>${r.platform === 'facebook' ? 'Facebook' : 'OfferUp'}</td><td>${r.price ? usd(r.price) : '—'}</td><td>${r.status || '—'}</td><td>${r.clicks != null ? n0(r.clicks) : '—'}</td><td>${n0(r.chats)}</td><td>${r.clicks ? (100 * r.chats / r.clicks).toFixed(1) : '—'}</td></tr>`)}
  </tbody></table></div>` : html`<p class="a-muted">No marketplace data yet.</p>`}
</section>

<section class="a-card"><h2>Ads</h2>
  ${adRows.results.length ? html`<div class="i-table"><table><thead><tr><th>Ad</th><th>Spend</th><th>Impr.</th><th>Clicks</th><th>CTR</th><th>CPC</th><th>Meta's count</th><th>Your leads</th><th>Quoted</th><th>Sold</th></tr></thead><tbody>
  ${adRows.results.map((a) => { const x = JSON.parse(a.extra || '{}'); return html`<tr><td>${a.name}<small>${a.plant_slug ? '/plants/' + a.plant_slug : (x.plants || []).length > 1 ? `${x.plants.length} plants` : 'brand / home page'}${x.status && x.status !== 'ACTIVE' ? ' · ' + x.status.toLowerCase() : ''}</small></td>
    <td>${usd(a.spend)}</td><td>${n0(a.impr)}</td><td>${n0(a.clicks)}</td><td>${pctTxt(a.clicks, a.impr)}</td><td>${a.clicks ? usd(a.spend / a.clicks) : '—'}</td><td>${n0(a.leads)}</td><td>${own.has(a.id) ? n0(own.get(a.id).n) : '0'}${own.get(a.id)?.likely ? html`<small>${own.get(a.id).likely} likely</small>` : ''}</td><td>${own.get(a.id)?.quoted ? usd(own.get(a.id).quoted) : '—'}</td><td>${own.get(a.id)?.sold ? usd(own.get(a.id).sold) : '—'}</td></tr>`; })}
  </tbody></table></div>` : html`<p class="a-muted">No ad data for this period yet.</p>`}
</section>

<section class="a-card"><h2>Instagram posts</h2>
  ${igRows.results.length ? html`<ul class="p-rows">${igRows.results.map((m) => { const x = JSON.parse(m.extra || '{}'); return html`<li><a href="${m.url}" target="_blank" rel="noopener">${x.thumb ? html`<img src="${x.thumb}" alt="" loading="lazy">` : ''}
    <span><strong>${m.name || '(no caption)'}</strong><small>${(x.ts || '').slice(0, 10)} · ${x.type || ''}${m.plant_slug ? ' · ' + m.plant_slug : ''}</small></span>
    <span class="p-num"><b>${n0(m.reach)}</b><small>reach · ${n0(m.saved)} saves · ${n0(m.shares)} shares · ${n0(m.likes)} likes</small></span></a></li>`; })}</ul>`
    : html`<p class="a-muted">No Instagram post data yet.</p>`}
</section>

<section class="a-card"><h2>Google Search</h2>
  ${qRows.results.length ? html`<div class="i-table"><table><thead><tr><th>Search term</th><th>Clicks</th><th>Impr.</th><th>Avg. position</th></tr></thead><tbody>
    ${qRows.results.map((r) => html`<tr><td>${r.query}</td><td>${n0(r.clicks)}</td><td>${n0(r.impr)}</td><td>${posAvg(r)}</td></tr>`)}</tbody></table></div>
    <div class="i-table"><table><thead><tr><th>Page</th><th>Clicks</th><th>Impr.</th><th>Avg. position</th></tr></thead><tbody>
    ${pRows.results.map((r) => html`<tr><td>${r.path}</td><td>${n0(r.clicks)}</td><td>${n0(r.impr)}</td><td>${posAvg(r)}</td></tr>`)}</tbody></table></div>`
    : html`<p class="a-muted">No Search Console data yet. Google reports search data about 2–3 days late.</p>`}
</section>

<section class="a-card"><h2>Traffic</h2>
  ${chRows.results.length ? html`<div class="i-table"><table><thead><tr><th>Channel (Google Analytics)</th><th>Sessions</th><th>Key events</th></tr></thead><tbody>
    ${chRows.results.map((r) => html`<tr><td>${r.channel}</td><td>${n0(r.sessions)}</td><td>${n0(r.ke)}</td></tr>`)}</tbody></table></div>` : ''}
  <div class="i-table"><table><thead><tr><th>Top pages (site count)</th><th>Views</th></tr></thead><tbody>
    ${topPages.results.map((r) => html`<tr><td>${r.path}</td><td>${n0(r.v)}</td></tr>`)}</tbody></table></div>
  ${topPages.results.length ? '' : html`<p class="a-muted">The site started counting views today. Bots and your own signed-in visits are left out.</p>`}
</section>

<section class="a-card" id="sources"><h2>Data sources</h2>
  <ul class="i-sources">
    <li><span class="x-state on">Live</span><div><strong>Website</strong><small>Page views from real browsers (bots and your own visits are skipped), inquiries (spam filtered out), listings and sales.</small></div></li>
    ${SOURCES.map((s) => { const l = logMap.get(s.id); const st = !s.configured(c.env) ? 'Not set up' : !l ? 'Waiting' : l.ok === 1 ? 'Live' : l.ok === 0 ? 'Error' : 'Not set up';
      return html`<li><span class="x-state ${st === 'Live' ? 'on' : ''} ${st === 'Error' ? 'i-err' : ''}">${st}</span><div><strong>${s.label}</strong>
        <small>${l ? `${l.message || ''}${l.at ? ' · ' + l.at.slice(0, 16) + ' UTC' : ''}` : s.configured(c.env) ? 'Syncs automatically every 6 hours.' : s.setup}</small></div>
        <button class="a-btn ghost i-sync" type="button" data-src="${s.id}">Sync</button></li>`; })}
  </ul>
  <button class="a-btn i-sync-all" type="button">Sync all now</button>
  <p class="a-muted i-msg" role="status" aria-live="polite"></p>
</section>
<script>
(() => {
  const msg = document.querySelector('.i-msg');
  async function run(src) {
    const r = await fetch('/admin/insights/sync/' + src, { method: 'POST' });
    const j = await r.json().catch(() => ({ ok: false, message: 'Request failed' }));
    return j;
  }
  document.querySelectorAll('.i-sync').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true; msg.textContent = 'Syncing ' + b.dataset.src + '…';
    const j = await run(b.dataset.src); msg.textContent = (j.ok ? 'Done: ' : j.ok === false ? 'Error: ' : '') + (j.message || '');
    setTimeout(() => location.reload(), 1200);
  }));
  const all = document.querySelector('.i-sync-all');
  all && all.addEventListener('click', async () => {
    all.disabled = true;
    for (const b of document.querySelectorAll('.i-sync')) { msg.textContent = 'Syncing ' + b.dataset.src + '…'; await run(b.dataset.src); }
    location.reload();
  });
})();
</script>`);
  });

  admin.post('/insights/sync/:src', async (c) => {
    const r = await runSource(c.env, c.req.param('src'));
    return c.json(r);
  });
}
