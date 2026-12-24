// Instagram + Facebook auto-publisher.
// A queue of posts (social_posts) is published by the cron in index.js every 10 minutes:
// Instagram through the Content Publishing API (Reels get Instagram audio through the Audio API),
// and the same post to the Facebook Page through the Pages API. Media is served from /ig/ on this site.
//
// Setup (Cloudflare dashboard → Workers → ocplants → Settings → Variables and secrets):
//   META_TOKEN  (type Secret): a long-lived Page access token for the OC Plants Page, or a long-lived
//               user / system-user token that can manage it. Needs: instagram_basic, instagram_content_publish,
//               pages_show_list, pages_read_engagement, pages_manage_posts.
// Optional plain-text variables (wrangler.jsonc vars): META_PAGE_ID, META_LOCATION_NORTH_TUSTIN, META_LOCATION_ORANGE_COUNTY.
import { html, raw } from 'hono/html';

const LOCATIONS = { 'north-tustin': 'North Tustin, CA', 'orange-county': 'Orange County, CA' };
const locId = (env, key) => (key === 'north-tustin' ? env.META_LOCATION_NORTH_TUSTIN : key === 'orange-county' ? env.META_LOCATION_ORANGE_COUNTY : '') || '';
// Places to try for a post, best first: its own place, then Orange County (always a valid Facebook place).
const locCandidates = (env, key) => [...new Set([locId(env, key), env.META_LOCATION_ORANGE_COUNTY || ''].filter(Boolean))];
const site = (env) => (env.SITE_URL || 'https://ocplants.com').replace(/\/$/, '');
const ver = (env) => env.META_API_VERSION || 'v26.0';
const nowIso = () => new Date().toISOString().slice(0, 19) + 'Z';
const MAX_ATTEMPTS = 6;

let ready = false;
export async function ensureSocial(db) {
  if (ready) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS social_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    publish_at TEXT NOT NULL,            -- UTC, ISO 8601 (e.g. 2026-12-22T01:30:00Z)
    kind TEXT NOT NULL,                  -- reel | carousel | image | story (Instagram only, gone after 24 h)
    media TEXT NOT NULL,                 -- JSON array of site paths, e.g. ["/ig/R01.mp4"]
    poster TEXT,                         -- thumbnail path for the admin list
    caption TEXT NOT NULL,
    location TEXT,                       -- north-tustin | orange-county
    cover_ms INTEGER,
    alt TEXT,
    audio_query TEXT,                    -- search used when no track was chosen; empty = trending
    audio_id TEXT, audio_title TEXT,
    to_ig INTEGER NOT NULL DEFAULT 1, to_fb INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'queued', -- queued | paused | processing | published | failed
    ig_children TEXT, ig_container TEXT, ig_media_id TEXT, ig_permalink TEXT,
    fb_post_id TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    note TEXT, error TEXT,
    updated_at TEXT DEFAULT (datetime('now')))`).run();
  ready = true;
}

// ---------- Graph API ----------
async function graph(env, method, path, params = {}, token) {
  const host = path.startsWith('https://') ? '' : `https://graph.facebook.com/${ver(env)}`;
  const url = new URL(host + path);
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, access_token: token })) {
    if (v === undefined || v === null || v === '') continue;
    (method === 'GET' ? url.searchParams : body).set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  const res = await fetch(url, method === 'GET' ? {} : { method, body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const e = data.error || {};
    const err = new Error(`${e.message || res.statusText}${e.error_user_msg ? ' — ' + e.error_user_msg : ''} (${path.split('?')[0]}, code ${e.code || res.status}${e.error_subcode ? '/' + e.error_subcode : ''})`);
    err.code = e.code; err.subcode = e.error_subcode;
    throw err;
  }
  return data;
}

// Resolves the Page, its Page token and the linked Instagram account from META_TOKEN.
let authCache = null;
export async function getAuth(env) {
  if (!env.META_TOKEN) throw new Error('META_TOKEN is not set (Cloudflare → Workers → ocplants → Settings → Variables and secrets).');
  if (authCache && authCache.until > Date.now() && authCache.src === env.META_TOKEN) return authCache.v;
  const t = env.META_TOKEN;
  let page = null;
  try {
    const { data = [] } = await graph(env, 'GET', '/me/accounts', { fields: 'id,name,access_token,instagram_business_account{id,username}', limit: 100 }, t);
    page = data.find((p) => (env.META_PAGE_ID ? p.id === env.META_PAGE_ID : p.instagram_business_account)) || null;
    if (page) page = { id: page.id, name: page.name, token: page.access_token, ig: page.instagram_business_account };
  } catch (e) { /* a Page token cannot list /me/accounts: fall through */ }
  if (!page) {
    const me = await graph(env, 'GET', '/me', { fields: 'id,name,instagram_business_account{id,username}' }, t);
    if (!me.instagram_business_account) throw new Error(`Token belongs to "${me.name}", which has no linked Instagram professional account. Use a Page token for the OC Plants Page.`);
    page = { id: me.id, name: me.name, token: t, ig: me.instagram_business_account };
  }
  const v = { pageId: page.id, pageName: page.name, pageToken: page.token, igId: page.ig.id, igUsername: page.ig.username };
  authCache = { v, until: Date.now() + 30 * 60 * 1000, src: env.META_TOKEN };
  return v;
}

// ---------- Audio ----------
export async function searchAudio(env, auth, query) {
  const r = await graph(env, 'GET', '/ig_audio', { audio_type: 'music', user_id: auth.igId, search_query: query || undefined }, auth.pageToken);
  return r.audio || r.data || []; // the endpoint returns { audio: [...] }
}

// ---------- Publishing ----------
const mediaUrl = (env, p) => site(env) + p;
const isVideo = (p) => /\.(mp4|mov)$/i.test(p);
const fbCaption = (c) => c.replace(/ocplants\.com,? link in bio\.?/gi, 'https://ocplants.com');

async function save(db, id, fields) {
  const keys = Object.keys(fields);
  await db.prepare(`UPDATE social_posts SET ${keys.map((k) => k + '=?').join(',')}, updated_at=datetime('now') WHERE id=?`).bind(...keys.map((k) => fields[k]), id).run();
}

async function igCreate(env, auth, row, media, loc, withAudio) {
  // Stories take one photo or video and nothing else: the API accepts no caption, place, music or stickers for them.
  if (row.kind === 'story') return graph(env, 'POST', `/${auth.igId}/media`, { media_type: 'STORIES', [isVideo(media[0]) ? 'video_url' : 'image_url']: mediaUrl(env, media[0]) }, auth.pageToken);
  const common = { caption: row.caption, location_id: loc || undefined };
  if (row.kind === 'image') return graph(env, 'POST', `/${auth.igId}/media`, { ...common, image_url: mediaUrl(env, media[0]), alt_text: row.alt || undefined }, auth.pageToken);
  if (row.kind === 'reel') {
    const p = { ...common, media_type: 'REELS', video_url: mediaUrl(env, media[0]), share_to_feed: 'true', thumb_offset: row.cover_ms || undefined };
    if (withAudio && row.audio_id) p.audio_configuration = { audio_id: row.audio_id, audio_volume: 100, video_volume: 0 };
    return graph(env, 'POST', `/${auth.igId}/media`, p, auth.pageToken);
  }
  // carousel: children are created once and kept, so a retry does not duplicate them
  let children = row.ig_children ? JSON.parse(row.ig_children) : [];
  if (children.length !== media.length) {
    children = [];
    for (const m of media) children.push((await graph(env, 'POST', `/${auth.igId}/media`, { image_url: mediaUrl(env, m), is_carousel_item: 'true' }, auth.pageToken)).id);
    row.ig_children = JSON.stringify(children);
    await save(env.DB, row.id, { ig_children: row.ig_children });
  }
  return graph(env, 'POST', `/${auth.igId}/media`, { ...common, media_type: 'CAROUSEL', children: children.join(',') }, auth.pageToken);
}

async function stepInstagram(env, auth, row, media) {
  if (!row.ig_container) {
    let notes = [];
    if (row.kind === 'reel' && !row.audio_id) {
      try {
        let tracks = await searchAudio(env, auth, row.audio_query);
        if (!tracks.length && row.audio_query) tracks = await searchAudio(env, auth, ''); // fall back to trending
        const pick = tracks.find((t) => !t.duration_in_ms || t.duration_in_ms >= 12000) || tracks[0];
        if (pick) { row.audio_id = pick.audio_id; row.audio_title = [pick.title, pick.display_artist].filter(Boolean).join(' — '); await save(env.DB, row.id, { audio_id: row.audio_id, audio_title: row.audio_title }); }
        else notes.push('No audio found for "' + (row.audio_query || 'trending') + '"');
      } catch (e) { notes.push('Audio search failed: ' + e.message); }
    }
    // Try each place (own, then Orange County, then none), with audio first; fall back rather than miss the slot.
    const places = row.kind === 'story' ? [''] : [...locCandidates(env, row.location), ''];
    const audioOpts = row.kind === 'reel' && row.audio_id ? [true, false] : [false];
    let created = null, lastErr = null;
    outer: for (const A of audioOpts) for (const L of places) {
      try {
        created = await igCreate(env, auth, row, media, L, A);
        if (L !== places[0]) notes.push(L ? 'Tagged Orange County (own place was rejected)' : 'Posted without location tag');
        if (audioOpts[0] && !A) notes.push('Posted without audio');
        break outer;
      } catch (e) { lastErr = e; if (e.code === 190 || e.code === 10 || e.code === 200) break outer; }
    }
    if (!created) throw lastErr || new Error('Could not create Instagram container');
    row.ig_container = created.id;
    await save(env.DB, row.id, { ig_container: created.id, note: notes.join('; ') || null });
  }
  const st = await graph(env, 'GET', `/${row.ig_container}`, { fields: 'status_code,status' }, auth.pageToken);
  if (st.status_code === 'IN_PROGRESS') return false;
  if (st.status_code === 'EXPIRED') { await save(env.DB, row.id, { ig_container: null }); return false; }
  if (st.status_code === 'ERROR') { await save(env.DB, row.id, { ig_container: null }); throw new Error('Instagram could not process the media: ' + (st.status || 'ERROR')); }
  const pub = await graph(env, 'POST', `/${auth.igId}/media_publish`, { creation_id: row.ig_container }, auth.pageToken);
  let permalink = null;
  try { permalink = (await graph(env, 'GET', `/${pub.id}`, { fields: 'permalink' }, auth.pageToken)).permalink; } catch {}
  row.ig_media_id = pub.id;
  await save(env.DB, row.id, { ig_media_id: pub.id, ig_permalink: permalink });
  return true;
}

async function stepFacebook(env, auth, row, media) {
  const msg = fbCaption(row.caption);
  const places = [...locCandidates(env, row.location), undefined];
  const tryPlace = async (fn) => { let err; for (const pl of places) { try { return await fn(pl); } catch (e) { err = e; } } throw err; };
  let id;
  if (row.kind === 'reel') {
    const start = await graph(env, 'POST', `/${auth.pageId}/video_reels`, { upload_phase: 'start' }, auth.pageToken);
    const up = await fetch(`https://rupload.facebook.com/video-upload/${ver(env)}/${start.video_id}`, { method: 'POST', headers: { Authorization: 'OAuth ' + auth.pageToken, file_url: mediaUrl(env, media[0]) } });
    const upd = await up.json().catch(() => ({}));
    if (!up.ok || !upd.success) throw new Error('Facebook reel upload failed: ' + JSON.stringify(upd).slice(0, 300));
    await tryPlace((pl) => graph(env, 'POST', `/${auth.pageId}/video_reels`, { video_id: start.video_id, upload_phase: 'finish', video_state: 'PUBLISHED', description: msg, place: pl }, auth.pageToken));
    id = start.video_id;
  } else if (row.kind === 'image') {
    const r = await tryPlace((pl) => graph(env, 'POST', `/${auth.pageId}/photos`, { url: mediaUrl(env, media[0]), message: msg, place: pl }, auth.pageToken));
    id = r.post_id || r.id;
  } else {
    const ids = [];
    for (const m of media) ids.push((await graph(env, 'POST', `/${auth.pageId}/photos`, { url: mediaUrl(env, m), published: 'false' }, auth.pageToken)).id);
    const r = await tryPlace((pl) => graph(env, 'POST', `/${auth.pageId}/feed`, { message: msg, place: pl, ...Object.fromEntries(ids.map((x, i) => [`attached_media[${i}]`, { media_fbid: x }])) }, auth.pageToken));
    id = r.id;
  }
  row.fb_post_id = id;
  await save(env.DB, row.id, { fb_post_id: id });
}

export async function publishOne(env, row) {
  const auth = await getAuth(env);
  const media = JSON.parse(row.media);
  if (row.status !== 'processing') await save(env.DB, row.id, { status: 'processing' });
  if (row.to_ig && !row.ig_media_id) { if (!(await stepInstagram(env, auth, row, media))) return 'waiting'; }
  if (row.to_fb && row.kind !== 'story' && !row.fb_post_id) await stepFacebook(env, auth, row, media);
  await save(env.DB, row.id, { status: 'published', error: null });
  return 'published';
}

// Cron entry point: publishes what is due, a couple of posts per run.
export async function socialTick(env) {
  if (!env.META_TOKEN) return;
  await ensureSocial(env.DB);
  // A queued post that is more than 6 hours late (for example, before the token was set up) is paused instead of
  // published, so the queue never dumps a backlog of posts at once. Resume or reschedule it in /admin/social.
  const late = new Date(Date.now() - 6 * 3600 * 1000).toISOString().slice(0, 19) + 'Z';
  await env.DB.prepare(`UPDATE social_posts SET status='paused', note='Missed its time slot; resume or publish now in /admin/social', updated_at=datetime('now') WHERE status='queued' AND publish_at < ?`).bind(late).run();
  const { results } = await env.DB.prepare(`SELECT * FROM social_posts WHERE status IN ('queued','processing') AND publish_at <= ? ORDER BY publish_at LIMIT 2`).bind(nowIso()).all();
  for (const row of results) {
    try { await publishOne(env, row); }
    catch (e) {
      const attempts = (row.attempts || 0) + 1;
      console.error('social publish failed', row.id, e.message);
      await save(env.DB, row.id, { attempts, error: String(e.message).slice(0, 900), status: attempts >= MAX_ATTEMPTS ? 'failed' : 'processing' });
    }
  }
}

// ---------- Admin ----------
const pt = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const PILL = { queued: '#e7efe9', processing: '#fdf1d6', published: '#d9eedd', failed: '#f6dada', paused: '#eee' };

export function registerSocial(admin, shell) {
  admin.get('/social', async (c) => {
    await ensureSocial(c.env.DB);
    const { results } = await c.env.DB.prepare('SELECT * FROM social_posts ORDER BY publish_at').all();
    let conn = '', quota = '';
    try {
      const a = await getAuth(c.env);
      try { const q = await graph(c.env, 'GET', `/${a.igId}/content_publishing_limit`, { fields: 'quota_usage,config' }, a.pageToken); const d = (q.data || [])[0] || {}; quota = `${d.quota_usage ?? '?'} of ${d.config?.quota_total ?? '?'} API posts used in the last 24 h`; } catch (e) { quota = 'Quota check failed: ' + e.message; }
      conn = html`<p>Connected: Facebook Page <b>${a.pageName}</b> and Instagram <b>@${a.igUsername}</b>. ${quota}</p>
        <p class="a-muted">Location tags: North Tustin ${c.env.META_LOCATION_NORTH_TUSTIN ? '✓' : '— not set'}, Orange County ${c.env.META_LOCATION_ORANGE_COUNTY ? '✓' : '— not set'}.</p>`;
    } catch (e) { conn = html`<p class="a-err">${e.message}</p>`; }
    const row = (p) => html`<li style="align-items:flex-start">
      <a class="a-item" href="/admin/social/${p.id}">${p.poster ? html`<img src="${p.poster}" alt="" loading="lazy">` : html`<span class="a-noimg">${p.kind}</span>`}
        <span><strong>${pt(p.publish_at)} · ${p.kind}</strong><small>${p.caption.split('\n')[0]}</small>
        <small><span style="background:${PILL[p.status] || '#eee'};padding:1px 8px;border-radius:9px">${p.status}</span>
        ${p.kind === 'reel' ? html` · ♪ ${p.audio_title || (p.audio_query ? 'auto: ' + p.audio_query : 'auto: trending')}` : ''}
        ${p.ig_permalink ? html` · <a href="${p.ig_permalink}" target="_blank">IG ↗</a>` : ''}</small>
        ${p.error ? html`<small class="a-err">${p.error}</small>` : ''}${p.note ? html`<small>${p.note}</small>` : ''}</span></a></li>`;
    return shell(c, 'Social', html`<div class="a-head"><h1>Social</h1><span style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end"><a class="a-btn sm" href="/admin/social/preview">Feed preview</a><a class="a-btn sm" href="/admin/social/music">Choose reel music</a></span></div>
      <div class="a-card"><h2>Instagram + Facebook</h2>${conn}<p class="a-muted">Posts publish automatically at their time (Pacific), checked every 10 minutes. Tap a post to pause it, publish it now or choose its audio.</p></div>
      <ul class="a-list">${results.map(row)}</ul>`);
  });

  // Instagram profile grid as it will look: queued posts (newest on top) above what is already on the account.
  admin.get('/social/preview', async (c) => {
    await ensureSocial(c.env.DB);
    const { results } = await c.env.DB.prepare(`SELECT * FROM social_posts WHERE to_ig=1 AND kind!='story' AND status IN ('queued','processing') ORDER BY publish_at DESC`).all();
    let live = [], user = 'oc_plants', err = '';
    try {
      const a = await getAuth(c.env); user = a.igUsername || user;
      const r = await graph(c.env, 'GET', `/${a.igId}/media`, { fields: 'id,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,caption', limit: 60 }, a.pageToken);
      live = (r.data || []).map((m) => ({ img: m.thumbnail_url || m.media_url, kind: m.media_product_type === 'REELS' ? 'reel' : m.media_type === 'CAROUSEL_ALBUM' ? 'carousel' : 'image', href: m.permalink, title: (m.caption || '').split('\n')[0], when: 'Posted' }));
    } catch (e) { err = 'Could not load the posts already on Instagram: ' + e.message; }
    const next = results.map((p) => ({ img: p.kind === 'reel' ? p.poster : JSON.parse(p.media)[0], kind: p.kind, href: '/admin/social/' + p.id, title: p.caption.split('\n')[0], when: pt(p.publish_at), day: new Date(p.publish_at).toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric' }) }));
    const icon = { reel: raw('<svg viewBox="0 0 24 24"><path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm5 5.5v7l6-3.5z"/></svg>'), carousel: raw('<svg viewBox="0 0 24 24"><path d="M8 3h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM3 8h1.500v11.500H16V21H5a2 2 0 0 1-2-2z"/></svg>'), image: '' };
    const cell = (p) => html`<a class="${p.day ? 'nx' : ''}" href="${p.href}"${p.day ? '' : raw(' target="_blank" rel="noopener"')} title="${p.when}: ${p.title}">${p.img ? html`<img src="${p.img}" alt="${p.title}" loading="lazy">` : ''}${icon[p.kind]}${p.day ? html`<small>${p.day}</small>` : ''}</a>`;
    const n = next.length;
    return shell(c, 'Feed preview', html`<style>
      .fp{max-width:470px;margin:0 auto;background:#0b0f14;color:#f5f5f5;border-radius:14px;overflow:hidden}.fp header{padding:16px}.fp header b{font-size:1.05rem}.fp header small{display:block;opacity:.75;margin-top:2px}
      .fpg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px}.fpg a{position:relative;display:block;aspect-ratio:3/4;background:#1d242b;overflow:hidden}.fpg a[hidden]{display:none}
      .fpg img{width:100%;height:100%;object-fit:cover;display:block}.fpg svg{position:absolute;top:7px;right:7px;width:18px;height:18px;fill:#fff;fill-rule:evenodd;filter:drop-shadow(0 0 2px rgba(0,0,0,.6))}
      .fpg small{position:absolute;left:5px;bottom:5px;background:rgba(8,21,15,.78);color:#fff;padding:1px 6px;border-radius:4px;font-size:.68rem}.fp.clean small{display:none}
      .fpc{max-width:470px;margin:0 auto 14px}.fpc input[type=range]{width:100%;min-height:44px}.fpc label{display:flex;gap:8px;align-items:center;min-height:44px}</style>
      <div class="a-head"><a class="a-back" href="/admin/social">← Social</a><h1>Feed preview</h1></div>
      ${err ? html`<p class="a-err">${err}</p>` : ''}
      <div class="fpc"><p id="fpt" aria-live="polite" style="margin:0"></p>
        <input type="range" id="fpr" min="0" max="${n}" value="${n}" aria-label="Show the feed after this many scheduled posts">
        <label><input type="checkbox" id="fpd" checked> Show dates on scheduled posts</label></div>
      <div class="fp" id="fp"><header><b>${user}</b><small>Newest first. Tap a scheduled post to open it.</small></header><div class="fpg">${next.map(cell)}${live.map(cell)}</div></div>
      <script>(function(){var nx=[].slice.call(document.querySelectorAll('.nx')),r=document.getElementById('fpr'),t=document.getElementById('fpt'),d=document.getElementById('fpd');
        function go(){var k=+r.value,n=nx.length;nx.forEach(function(a,i){a.hidden=i<n-k});t.textContent=k===0?'Your feed right now':'Your feed after '+nx[n-k].title.split(': ')[0]+' ('+k+' of '+n+' scheduled)'}
        r.addEventListener('input',go);d.addEventListener('change',function(){document.getElementById('fp').classList.toggle('clean',!d.checked)});go()})()</script>`);
  });

  // One page to hear and choose the track for every upcoming reel. Playing a track also plays the reel, so the pairing can be judged.
  admin.get('/social/music', async (c) => {
    await ensureSocial(c.env.DB);
    const { results } = await c.env.DB.prepare(`SELECT * FROM social_posts WHERE kind='reel' AND status='queued' ORDER BY publish_at LIMIT 12`).all();
    let auth = null, err = '';
    try { auth = await getAuth(c.env); } catch (e) { err = e.message; }
    const only = Number(c.req.query('id')) || 0, q1 = c.req.query('q');
    const cache = new Map();
    const find = async (q) => { if (!cache.has(q)) cache.set(q, searchAudio(c.env, auth, q).catch(() => [])); return cache.get(q); };
    const lists = await Promise.all(results.map(async (p) => (auth ? (await find(p.id === only && q1 !== undefined ? q1 : p.audio_query || '')).filter((t) => t.download_url && (!t.duration_in_ms || t.duration_in_ms >= 12000)).slice(0, 8) : [])));
    const name = (t) => [t.title, t.display_artist].filter(Boolean).join(' — ');
    return shell(c, 'Reel music', html`<div class="a-head"><a class="a-back" href="/admin/social">← Social</a><h1>Reel music</h1></div>
      ${err ? html`<p class="a-err">${err}</p>` : ''}<p class="a-muted">Press play on a track to hear it with the reel. Tap Use to choose it. If you change nothing, the current pick is posted.</p>
      ${results.map((p, n) => html`<section class="a-card" id="r${p.id}" data-reel><h2>${pt(p.publish_at)}</h2><p>${p.caption.split('\n')[0]}</p>
        <video src="${JSON.parse(p.media)[0]}" poster="${p.poster || ''}" muted playsinline loop controls preload="none" style="width:100%;max-width:240px;border-radius:10px"></video>
        <p>Current pick: <b>${p.audio_title || 'automatic'}</b></p>
        <ul class="a-list">${lists[n].map((t) => html`<li><span style="flex:1;min-width:0"><strong>${t.title}</strong><br><small>${t.display_artist || ''} · ${Math.round((t.duration_in_ms || 0) / 1000)}s</small>
          <audio controls preload="none" src="${t.download_url}" style="display:block;width:100%;max-width:320px;height:36px;margin-top:6px"></audio></span>
          ${t.audio_id === p.audio_id ? html`<b>✓ Picked</b>` : html`<form method="post" action="/admin/social/${p.id}/audio"><input type="hidden" name="back" value="music"><input type="hidden" name="audio_id" value="${t.audio_id}"><input type="hidden" name="audio_title" value="${name(t)}"><button class="a-btn sm">Use</button></form>`}</li>`)}</ul>
        <form method="get" action="/admin/social/music#r${p.id}"><input type="hidden" name="id" value="${p.id}"><input name="q" value="${p.id === only ? q1 || '' : ''}" aria-label="Search other tracks" placeholder="Search other tracks, e.g. jazz, house, piano" style="width:100%;min-height:44px;padding:0 10px;border:1px solid #ccc;border-radius:8px"></form></section>`)}
      <script>document.addEventListener('play',function(e){var a=e.target;if(a.tagName!=='AUDIO')return;document.querySelectorAll('audio,video').forEach(function(m){if(m!==a)m.pause()});var v=a.closest('[data-reel]').querySelector('video');v.currentTime=0;v.play()},true);document.addEventListener('pause',function(e){if(e.target.tagName==='AUDIO')e.target.closest('[data-reel]').querySelector('video').pause()},true)</script>`);
  });

  admin.get('/social/:id', async (c) => {
    await ensureSocial(c.env.DB);
    const p = await c.env.DB.prepare('SELECT * FROM social_posts WHERE id=?').bind(c.req.param('id')).first();
    if (!p) return c.notFound();
    const media = JSON.parse(p.media);
    const q = c.req.query('q') ?? p.audio_query ?? '';
    let tracks = [], terr = '';
    if (p.kind === 'reel') { try { tracks = await searchAudio(c.env, await getAuth(c.env), q); } catch (e) { terr = e.message; } }
    const btn = (action, label, cls = 'ghost') => html`<form method="post" action="/admin/social/${p.id}/${action}" style="display:inline"><button class="a-btn sm ${cls}">${label}</button></form>`;
    return shell(c, 'Social post', html`<div class="a-head"><a class="a-back" href="/admin/social">← Social</a></div>
      <div class="a-card"><h2>${pt(p.publish_at)} · ${p.kind}${p.kind === 'story' ? '' : ' · ' + (LOCATIONS[p.location] || 'no location')}</h2>
        ${p.kind === 'story' ? html`<p class="a-muted">Stories go to Instagram only and disappear after 24 hours. The text below is a label for this list; stories are posted without a caption, music or stickers.</p>` : ''}
        ${isVideo(media[0]) ? html`<video src="${media[0]}" controls playsinline muted style="width:100%;max-width:300px;border-radius:10px"></video>`
          : html`<div style="display:flex;gap:6px;overflow:auto">${media.map((m) => html`<img src="${m}" alt="" style="height:180px;border-radius:8px">`)}</div>`}
        <p style="white-space:pre-wrap">${p.caption}</p>
        ${c.req.query('cap') === 'fb' ? html`<p class="a-note">Caption saved and updated on Facebook.</p>` : c.req.query('cap') === 'err' ? html`<p class="a-err">Saved here, but Facebook did not accept the change. Edit it on Facebook.</p>` : c.req.query('cap') ? html`<p class="a-note">Caption saved.</p>` : ''}
        <details${p.kind === 'story' ? raw(' hidden') : ''}><summary>Edit caption</summary><form class="a-form" method="post" action="/admin/social/${p.id}/caption">
          <textarea name="caption" rows="12" maxlength="2200" required aria-label="Caption">${p.caption}</textarea>
          ${p.status === 'published' ? html`<p class="a-muted">Saving also updates the Facebook copy. Instagram only allows caption edits in its own app${p.ig_permalink ? html`: <a href="${p.ig_permalink}" target="_blank" rel="noopener">open the post ↗</a>, then ⋯ → Edit` : ''}.</p>` : ''}
          <button class="a-btn sm">Save caption</button></form></details>
        <p class="a-muted">Status: ${p.status}${p.error ? ' — ' + p.error : ''}</p>
        <p>${p.status === 'paused' ? btn('resume', 'Resume') : p.status !== 'published' ? btn('pause', 'Pause') : ''}
           ${p.status !== 'published' ? btn('now', 'Publish now', '') : ''} ${p.status === 'failed' ? btn('retry', 'Retry') : ''}</p></div>
      ${p.kind === 'reel' ? html`<div class="a-card"><h2>Audio</h2>
        <p>Current: <b>${p.audio_title || 'chosen automatically at publish time (' + (p.audio_query || 'trending') + ')'}</b> ${p.audio_id ? btn('audio-clear', 'Use automatic') : ''}</p>
        <form method="get"><input name="q" value="${q}" placeholder="Search Instagram audio, or leave empty for trending" style="width:100%;min-height:44px;padding:0 10px;border:1px solid #ccc;border-radius:8px"></form>
        ${terr ? html`<p class="a-err">${terr}</p>` : ''}
        <ul class="a-list">${tracks.slice(0, 25).map((t) => html`<li><span style="flex:1"><strong>${t.title}</strong><br><small>${t.display_artist || ''} · ${Math.round((t.duration_in_ms || 0) / 1000)}s
          ${t.on_platform_audio_preview_link ? html` · <a href="${t.on_platform_audio_preview_link}" target="_blank">Listen ↗</a>` : ''}</small>
          ${t.download_url ? html`<audio controls preload="none" src="${t.download_url}" style="display:block;width:100%;max-width:320px;height:32px;margin-top:6px"></audio>` : ''}</span>
          <form method="post" action="/admin/social/${p.id}/audio"><input type="hidden" name="audio_id" value="${t.audio_id}"><input type="hidden" name="audio_title" value="${[t.title, t.display_artist].filter(Boolean).join(' — ')}"><button class="a-btn sm">Use</button></form></li>`)}</ul></div>` : ''}`);
  });

  const upd = (sql) => async (c) => { await ensureSocial(c.env.DB); await c.env.DB.prepare(sql).bind(c.req.param('id')).run(); return c.redirect('/admin/social/' + c.req.param('id'), 303); };
  admin.post('/social/:id/pause', upd(`UPDATE social_posts SET status='paused', updated_at=datetime('now') WHERE id=? AND status!='published'`));
  admin.post('/social/:id/resume', upd(`UPDATE social_posts SET status='queued', updated_at=datetime('now') WHERE id=? AND status='paused'`));
  admin.post('/social/:id/retry', upd(`UPDATE social_posts SET status='queued', attempts=0, error=NULL, updated_at=datetime('now') WHERE id=? AND status='failed'`));
  admin.post('/social/:id/audio-clear', upd(`UPDATE social_posts SET audio_id=NULL, audio_title=NULL, updated_at=datetime('now') WHERE id=? AND ig_container IS NULL`));
  admin.post('/social/:id/caption', async (c) => {
    await ensureSocial(c.env.DB);
    const id = c.req.param('id');
    const caption = String((await c.req.parseBody()).caption || '').replace(/\r\n/g, '\n').trim().slice(0, 2200);
    const p = await c.env.DB.prepare('SELECT * FROM social_posts WHERE id=?').bind(id).first();
    if (!p) return c.notFound();
    if (!caption) return c.text('The caption cannot be empty.', 400);
    await save(c.env.DB, p.id, { caption });
    let done = '1';
    if (p.fb_post_id) {
      try {
        const auth = await getAuth(c.env);
        await graph(c.env, 'POST', `/${p.fb_post_id}`, { [p.kind === 'reel' ? 'description' : 'message']: fbCaption(caption) }, auth.pageToken);
        done = 'fb';
      } catch (e) { console.error('facebook caption update failed', id, e.message); done = 'err'; }
    }
    return c.redirect(`/admin/social/${id}?cap=${done}`, 303);
  });
  admin.post('/social/:id/now', async (c) => {
    await ensureSocial(c.env.DB);
    const id = c.req.param('id');
    await c.env.DB.prepare(`UPDATE social_posts SET status='queued', publish_at=?, updated_at=datetime('now') WHERE id=? AND status!='published'`).bind(nowIso(), id).run();
    c.executionCtx.waitUntil(socialTick(c.env));
    return c.redirect('/admin/social/' + id, 303);
  });
  admin.post('/social/:id/audio', async (c) => {
    await ensureSocial(c.env.DB);
    const b = await c.req.parseBody();
    await c.env.DB.prepare(`UPDATE social_posts SET audio_id=?, audio_title=?, updated_at=datetime('now') WHERE id=? AND ig_container IS NULL`).bind(String(b.audio_id || ''), String(b.audio_title || ''), c.req.param('id')).run();
    return c.redirect(b.back === 'music' ? '/admin/social/music#r' + c.req.param('id') : '/admin/social/' + c.req.param('id'), 303);
  });
}
