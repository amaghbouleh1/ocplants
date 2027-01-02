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
  // trial=1: an Instagram trial reel, shown to non-followers only and never posted to Facebook.
  try { await db.prepare('ALTER TABLE social_posts ADD COLUMN trial INTEGER NOT NULL DEFAULT 0').run(); } catch (e) { /* already there */ }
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
    const p = { ...common, media_type: 'REELS', video_url: mediaUrl(env, media[0]), thumb_offset: row.cover_ms || undefined };
    // MANUAL: a trial only reaches followers and the profile if someone shares it from the Instagram app.
    if (row.trial) p.trial_params = { graduation_strategy: 'MANUAL' };
    else p.share_to_feed = 'true';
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
  if (row.trial && row.kind !== 'reel') throw new Error('Only reels can be posted as trials.');
  const auth = await getAuth(env);
  const media = JSON.parse(row.media);
  if (row.status !== 'processing') await save(env.DB, row.id, { status: 'processing' });
  if (row.to_ig && !row.ig_media_id) { if (!(await stepInstagram(env, auth, row, media))) return 'waiting'; }
  if (row.to_fb && !row.trial && row.kind !== 'story' && !row.fb_post_id) await stepFacebook(env, auth, row, media);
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
    // Claim the post first, so "Publish now" and the 10-minute check can never post it twice at the same time.
    // Every step refreshes updated_at; a run that has been silent for 3 minutes has stopped and is picked up again.
    const claim = await env.DB.prepare(`UPDATE social_posts SET status='processing', updated_at=datetime('now') WHERE id=? AND (status='queued' OR (status='processing' AND updated_at < datetime('now','-3 minutes')))`).bind(row.id).run();
    if (!claim.meta.changes) continue;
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

// "Today, 5:30 PM", "Tomorrow, 11:30 AM" or "Sat, Jan 2, 11:30 AM", in Pacific time.
const dayKey = (d) => new Date(d).toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles' });
const when = (iso) => {
  const time = new Date(iso).toLocaleTimeString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });
  const day = dayKey(iso), now = Date.now();
  return day === dayKey(now) ? 'Today, ' + time : day === dayKey(now + 864e5) ? 'Tomorrow, ' + time : day === dayKey(now - 864e5) ? 'Yesterday, ' + time : pt(iso);
};

const PAGE = 12;
const TABS = {
  scheduled: { label: 'Scheduled', st: ['failed', 'processing', 'queued'], empty: 'Nothing is scheduled.' },
  posted: { label: 'Posted', st: ['published'], empty: 'Nothing has been posted yet.' },
  paused: { label: 'Paused', st: ['paused'], empty: 'Nothing is paused.' },
};
const tabOf = (status) => Object.keys(TABS).find((k) => TABS[k].st.includes(status)) || 'scheduled';
const socialUrl = (tab) => '/admin/social' + (tab === 'scheduled' ? '' : '?tab=' + tab);

const MOCK_CSS = raw(`<style>
.a-main{max-width:1080px}.sm-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:26px 20px;align-items:start}
.sm-card{min-width:0;max-width:400px;width:100%;margin:0 auto;scroll-margin-top:70px}.sm-t{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin:0 2px 8px}.sm-t h2{font-size:16px;margin:0}.sm-t span{font-size:13px;color:var(--muted);white-space:nowrap}
.sm-f{background:#fff;color:#0f1419;border:1px solid var(--line);border-radius:14px;overflow:hidden;font-size:14px;line-height:1.4}
.sm-h{display:flex;align-items:center;gap:9px;padding:9px 11px}.sm-h img{width:32px;height:32px;border-radius:50%;flex:none}.sm-h b{display:block;font-size:13px;line-height:1.25}.sm-h small{display:block;font-size:11.5px;line-height:1.25}.sm-h i{margin-left:auto;font-style:normal;letter-spacing:1px}
.sm-m{position:relative;background:#e9e4da}.sm-s{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none}.sm-s::-webkit-scrollbar{display:none}
.sm-s img{flex:0 0 100%;width:100%;aspect-ratio:4/5;object-fit:cover;scroll-snap-align:center;scroll-snap-stop:always;display:block}
.sm-n{position:absolute;top:11px;right:11px;background:rgba(15,20,25,.72);color:#fff;font-size:12px;padding:3px 9px;border-radius:12px}
.sm-a{position:absolute;top:50%;width:44px;height:44px;margin-top:-22px;border:0;background:none;padding:8px;cursor:pointer}.sm-a span{display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:rgba(255,255,255,.88);color:#0f1419;font-size:18px;line-height:1}.sm-a.p{left:0}.sm-a.x{right:0}.sm-a[hidden]{display:none}
.sm-i{display:flex;align-items:center;gap:13px;padding:9px 11px 4px;position:relative}.sm-i svg,.sm-v svg{width:23px;height:23px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round}.sm-i svg:last-child{margin-left:auto}
.sm-d{position:absolute;left:50%;transform:translateX(-50%);display:flex;gap:4px}.sm-d i{width:6px;height:6px;border-radius:50%;background:#cfd3d6}.sm-d i.on{background:#0095f6}
.sm-c{margin:0;padding:3px 11px 0;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}.sm-c.open{display:block;white-space:pre-line}.sm-more{border:0;background:none;color:#65676b;font:inherit;padding:4px 11px 10px;min-height:32px;cursor:pointer}
.sm-v{position:relative;aspect-ratio:9/16;background:#0b0f14;color:#fff}.sm-v>img,.sm-v>video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.sm-play{position:absolute;inset:0;width:100%;border:0;background:none;cursor:pointer;display:flex;align-items:center;justify-content:center}.sm-play span{width:62px;height:62px;border-radius:50%;background:rgba(11,15,20,.55);display:flex;align-items:center;justify-content:center}.sm-play svg{width:28px;height:28px;fill:#fff;stroke:none;margin-left:3px}
.sm-o{position:absolute;left:0;right:0;pointer-events:none;text-shadow:0 1px 4px rgba(0,0,0,.6)}.sm-o.b{bottom:0;padding:50px 56px 14px 12px;background:linear-gradient(transparent,rgba(0,0,0,.6))}.sm-o.t{top:0;padding:9px 10px 34px;background:linear-gradient(rgba(0,0,0,.5),transparent)}.sm-o .sm-h{padding:0 0 6px}.sm-o p{margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px}.sm-bar{height:2px;border-radius:2px;background:rgba(255,255,255,.45);margin-bottom:9px}.sm-bar i{display:block;width:30%;height:100%;background:#fff}
.sm-r{position:absolute;right:12px;bottom:18px;display:flex;flex-direction:column;gap:18px;pointer-events:none;filter:drop-shadow(0 1px 3px rgba(0,0,0,.5))}.sm-playing .sm-o,.sm-playing .sm-r,.sm-playing .sm-play{display:none}
.sm-b{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:8px 2px 0;font-size:13px}.sm-b .a-btn{flex:none}.sm-b span{color:var(--muted);min-width:0}.sm-x{margin:6px 2px 0;font-size:13px;overflow-wrap:anywhere}.sm-end{text-align:center;margin:28px 0}.sm-end+.a-card,.sm-g+.a-card{margin-top:28px}
.sm-card :focus-visible{outline:2px solid #0095f6;outline-offset:-2px}</style>`);

const IC = {
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20.500C5 15.500 2.500 12 2.500 8.600A5 5 0 0 1 12 6.500a5 5 0 0 1 9.500 2.100c0 3.400-2.500 6.900-9.500 11.900z"/></svg>',
  talk: '<svg viewBox="0 0 24 24"><path d="M20.500 16.800A9.600 9.600 0 1 0 17 20.300l4.200 1z"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M21.500 3 2.500 8.800l7.300 4.300L14 20.500zM21.500 3 9.800 13.100"/></svg>',
  save: '<svg viewBox="0 0 24 24"><path d="M19 21l-7-6.500L5 21V3h14z"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M6 3.500v17L20.500 12z"/></svg>',
};
const who = (sub) => html`<div class="sm-h"><img src="/favicon-96.png" alt=""><span><b>oc_plants</b>${sub ? html`<small>${sub}</small>` : ''}</span>`;

// The post drawn the way Instagram shows it. Only the first picture loads until someone swipes; videos load on play.
function mock(p) {
  let media = [];
  try { media = JSON.parse(p.media); } catch (e) { /* shown as an empty frame */ }
  const first = p.caption.split('\n')[0];
  const place = LOCATIONS[p.location] || '';
  if (p.kind === 'reel' || p.kind === 'story') {
    const video = isVideo(media[0] || ''), still = p.poster || (video ? '' : media[0]);
    return html`<div class="sm-f sm-v">${still ? html`<img src="${still}" alt="${p.alt || first}" loading="lazy">` : ''}
      ${p.kind === 'story' ? html`<div class="sm-o t"><div class="sm-bar"><i></i></div>${who()}</div></div>`
        : html`<div class="sm-o b">${who(place)}</div><p>${first}</p><p>♪ ${p.audio_title || 'Music picked when it posts'}</p></div><div class="sm-r">${raw(IC.heart + IC.talk + IC.send + IC.save)}</div>`}
      ${video ? html`<button class="sm-play" type="button" data-video="${media[0]}" aria-label="Play ${p.kind}: ${first}"><span>${raw(IC.play)}</span></button>` : ''}</div>`;
  }
  const n = media.length;
  return html`<div class="sm-f">${who(place)}<i aria-hidden="true">•••</i></div>
    <div class="sm-m"><div class="sm-s"${n > 1 ? raw(' tabindex="0" role="group" aria-label="Carousel photos"') : ''}>${media.map((m, i) => (i ? html`<img data-src="${m}" alt="Photo ${i + 1} of ${n}">` : html`<img src="${m}" alt="${p.alt || first}" loading="lazy">`))}</div>
      ${n > 1 ? html`<span class="sm-n">1/${n}</span><button class="sm-a p" type="button" aria-label="Previous photo" hidden><span>‹</span></button><button class="sm-a x" type="button" aria-label="Next photo"><span>›</span></button>` : ''}</div>
    <div class="sm-i" aria-hidden="true">${raw(IC.heart + IC.talk + IC.send)}${n > 1 ? html`<span class="sm-d">${media.map((m, i) => html`<i class="${i ? '' : 'on'}"></i>`)}</span>` : ''}${raw(IC.save)}</div>
    <p class="sm-c"><b>oc_plants</b> ${p.caption}</p><button class="sm-more" type="button" aria-expanded="false">more</button></div>`;
}

const MOCK_JS = raw(`<script>document.querySelectorAll('.sm-card').forEach(function(card){
  var s=card.querySelector('.sm-s'),more=card.querySelector('.sm-more'),play=card.querySelector('.sm-play');
  if(more)more.addEventListener('click',function(){var o=card.querySelector('.sm-c').classList.toggle('open');more.textContent=o?'less':'more';more.setAttribute('aria-expanded',o)});
  if(play)play.addEventListener('click',function(){document.querySelectorAll('.sm-card video').forEach(function(v){v.pause()});var v=document.createElement('video');v.src=play.dataset.video;v.controls=v.loop=v.playsInline=true;var f=play.parentNode;f.appendChild(v);f.classList.add('sm-playing');v.focus();v.play().catch(function(){})});
  if(!s||s.children.length<2)return;
  var n=s.children.length,num=card.querySelector('.sm-n'),dots=card.querySelectorAll('.sm-d i'),prev=card.querySelector('.sm-a.p'),next=card.querySelector('.sm-a.x');
  function load(){s.querySelectorAll('img[data-src]').forEach(function(i){i.src=i.dataset.src;i.removeAttribute('data-src')})}
  function at(){return Math.round(s.scrollLeft/s.clientWidth)}
  function go(d){load();s.scrollTo({left:(at()+d)*s.clientWidth,behavior:'smooth'})}
  ['pointerenter','touchstart','focusin'].forEach(function(e){card.querySelector('.sm-m').addEventListener(e,load,{passive:true,once:true})});
  s.addEventListener('scroll',function(){load();var k=at();num.textContent=(k+1)+'/'+n;dots.forEach(function(d,i){d.className=i===k?'on':''});prev.hidden=k===0;next.hidden=k===n-1},{passive:true});
  prev.addEventListener('click',function(){go(-1)});next.addEventListener('click',function(){go(1)});
})</script>`);

export function registerSocial(admin, shell) {
  admin.get('/social', async (c) => {
    await ensureSocial(c.env.DB);
    const tab = Object.hasOwn(TABS, c.req.query('tab') || '') ? c.req.query('tab') : 'scheduled';
    const shown = Math.max(PAGE, Math.min(1000, parseInt(c.req.query('n'), 10) || PAGE));
    const { st, empty } = TABS[tab];
    // Failed posts come first in Scheduled, because they need a hand. Posted runs newest first.
    const { results: counts } = await c.env.DB.prepare('SELECT status, COUNT(*) AS n FROM social_posts GROUP BY status').all();
    const { results } = await c.env.DB.prepare(`SELECT * FROM social_posts WHERE status IN (${st.map(() => '?').join(',')}) ORDER BY status='failed' DESC, publish_at ${tab === 'posted' ? 'DESC' : 'ASC'}, id LIMIT ?`).bind(...st, shown).all();
    const count = (k) => counts.filter((r) => TABS[k].st.includes(r.status)).reduce((a, r) => a + r.n, 0);
    const total = count(tab);
    let conn = '', connErr = '';
    if (tab === 'scheduled') {
      try {
        const a = await getAuth(c.env);
        let quota = '';
        try { const q = await graph(c.env, 'GET', `/${a.igId}/content_publishing_limit`, { fields: 'quota_usage,config' }, a.pageToken); const d = (q.data || [])[0] || {}; quota = `${d.quota_usage ?? '?'} of ${d.config?.quota_total ?? '?'} API posts used in the last 24 h`; } catch (e) { quota = 'Quota check failed: ' + e.message; }
        conn = html`<p>Connected: Facebook Page <b>${a.pageName}</b> and Instagram <b>@${a.igUsername}</b>. ${quota}</p>
          <p class="a-muted">Location tags: North Tustin ${c.env.META_LOCATION_NORTH_TUSTIN ? '✓' : '— not set'}, Orange County ${c.env.META_LOCATION_ORANGE_COUNTY ? '✓' : '— not set'}.</p>`;
      } catch (e) { connErr = html`<p class="a-err" role="alert">Not connected to Instagram and Facebook: ${e.message}</p>`; }
    }
    const card = (p) => html`<article class="sm-card" id="p${p.id}"><div class="sm-t"><h2>${when(p.publish_at)}</h2><span>${p.status === 'queued' || p.status === 'published' || p.status === 'paused' ? '' : html`<b style="background:${PILL[p.status]};color:var(--ink);padding:1px 8px;border-radius:9px">${p.status === 'processing' ? 'posting now' : p.status}</b> `}${p.kind === 'image' ? 'photo' : p.trial ? 'trial reel' : p.kind}</span></div>
      ${mock(p)}
      ${p.error && p.status !== 'published' ? html`<p class="sm-x a-err">${p.error}</p>` : ''}${p.note && p.status !== 'queued' && p.status !== 'published' ? html`<p class="sm-x">${p.note}</p>` : ''}
      <div class="sm-b"><span>${[p.to_ig && 'Instagram', p.to_fb && !p.trial && 'Facebook'].filter(Boolean).join(' + ')}${p.kind === 'story' && Date.now() - new Date(p.publish_at) > 864e5 ? ' · expired after 24 h' : p.ig_permalink ? html` · <a href="${p.ig_permalink}" target="_blank" rel="noopener">View post ↗</a>` : ''}</span><a class="a-btn sm ghost" href="/admin/social/${p.id}" aria-label="${p.status === 'published' ? 'Details' : 'Edit'}: ${p.caption.split('\n')[0]}">${p.status === 'published' ? 'Details' : 'Edit'}</a></div></article>`;
    const more = total > results.length ? html`<p class="sm-end"><a class="a-btn ghost" href="/admin/social?tab=${tab}&n=${shown + PAGE}#p${results[results.length - 1].id}">Show more (${total - results.length} left)</a></p>` : '';
    return shell(c, 'Social', html`${MOCK_CSS}<div class="a-head"><h1>Social</h1><span style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end"><a class="a-btn sm" href="/admin/social/preview">Feed preview</a><a class="a-btn sm" href="/admin/social/music">Choose reel music</a></span></div>
      ${connErr}
      <nav class="a-tabs" aria-label="Posts">${Object.keys(TABS).map((k) => html`<a class="${k === tab ? 'on' : ''}" href="${socialUrl(k)}"${k === tab ? raw(' aria-current="page"') : ''}>${TABS[k].label} (${count(k)})</a>`)}</nav>
      ${results.length ? html`<div class="sm-g">${results.map(card)}</div>${more}` : html`<p class="a-muted">${empty}</p>`}
      ${tab === 'scheduled' ? html`<div class="a-card"><h2>Instagram + Facebook</h2>${conn}<p class="a-muted">Posts publish automatically at their time (Pacific), checked every 10 minutes. Press Edit on a post to change its caption, pause it, publish it now or choose its audio.</p></div>` : ''}${MOCK_JS}`);
  });

  // Instagram profile grid as it will look: queued posts (newest on top) above what is already on the account.
  admin.get('/social/preview', async (c) => {
    await ensureSocial(c.env.DB);
    const { results } = await c.env.DB.prepare(`SELECT * FROM social_posts WHERE to_ig=1 AND trial=0 AND kind!='story' AND status IN ('queued','processing') ORDER BY publish_at DESC`).all();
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
    return shell(c, 'Social post', html`<div class="a-head"><a class="a-back" href="${socialUrl(tabOf(p.status))}">← ${TABS[tabOf(p.status)].label} posts</a></div>
      <div class="a-card"><h2>${pt(p.publish_at)} · ${p.trial ? 'trial reel' : p.kind}${p.kind === 'story' ? '' : ' · ' + (LOCATIONS[p.location] || 'no location')}</h2>
        ${p.kind === 'story' ? html`<p class="a-muted">Stories go to Instagram only and disappear after 24 hours. The text below is a label for this list; stories are posted without a caption, music or stickers.</p>` : ''}
        ${isVideo(media[0]) ? html`<video src="${media[0]}" controls playsinline muted style="width:100%;max-width:300px;border-radius:10px"></video>`
          : html`<div style="display:flex;gap:6px;overflow:auto">${media.map((m) => html`<img src="${m}" alt="" style="height:180px;border-radius:8px">`)}</div>`}
        <p style="white-space:pre-wrap">${p.caption}</p>
        ${c.req.query('cap') === 'fb' ? html`<p class="a-note">Caption saved and updated on Facebook.</p>` : c.req.query('cap') === 'err' ? html`<p class="a-err">Saved here, but Facebook did not accept the change. Edit it on Facebook.</p>` : c.req.query('cap') ? html`<p class="a-note">Caption saved.</p>` : ''}
        <details${p.kind === 'story' ? raw(' hidden') : ''}><summary>Edit caption</summary><form class="a-form" method="post" action="/admin/social/${p.id}/caption">
          <textarea name="caption" rows="12" maxlength="2200" required aria-label="Caption">${p.caption}</textarea>
          ${p.status === 'published' ? html`<p class="a-muted">Saving also updates the Facebook copy. Instagram only allows caption edits in its own app${p.ig_permalink ? html`: <a href="${p.ig_permalink}" target="_blank" rel="noopener">open the post ↗</a>, then ⋯ → Edit` : ''}.</p>` : ''}
          <button class="a-btn sm">Save caption</button></form></details>
        ${p.status === 'processing' ? html`<p class="a-note" role="status">Posting now. This can take up to 20 minutes, and nothing else needs to be pressed. Refresh this page to check.</p>` : ''}
        <p class="a-muted">Status: ${p.status}${p.error ? ' — ' + p.error : ''}${p.ig_permalink ? html` · <a href="${p.ig_permalink}" target="_blank" rel="noopener">View on Instagram ↗</a>` : ''}</p>
        <p>${p.status === 'paused' ? btn('resume', 'Resume') : p.status !== 'published' ? btn('pause', 'Pause') : ''}
           ${p.status !== 'published' && p.status !== 'processing' ? btn('now', 'Publish now', '') : ''} ${p.status === 'failed' ? btn('retry', 'Retry') : ''}</p></div>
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
    await c.env.DB.prepare(`UPDATE social_posts SET status='queued', publish_at=?, updated_at=datetime('now') WHERE id=? AND status NOT IN ('published','processing')`).bind(nowIso(), id).run();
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
