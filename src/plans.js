// Plan studio: photos of a client's rooms become a numbered planting plan with rendered concept views.
// Admin: /admin/plans. Client: /p/<token>, a private link (noindex) that only works once the plan is shared.
// The AI work runs in the admin's browser (public/js/plan-studio.js builds the requests). This Worker only adds the
// API keys and passes the request on, so the keys never reach the browser and the Worker does almost no computing.
// clientPlan() is the only path from the working copy to the client page: the private brief, light notes, prices and
// render prompts stay out.
import { html, raw } from 'hono/html';
import { getCookie } from 'hono/cookie';
import { contact } from './layout.js';
import { img, photosOf, plantCost, botanicalHtml, checkSession } from './lib.js';
import { pushAlert } from './push.js';
import { createEstimate, estNo } from './estimates.js';

const V = 1; // bump when public/css/plan.css, public/js/plan-studio.js or plan-ai.js change
let ready = false;
async function ensure(db) {
  if (ready) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, status TEXT NOT NULL DEFAULT 'draft', rev INTEGER NOT NULL DEFAULT 1,
    client_name TEXT, doc TEXT NOT NULL DEFAULT '{}', estimate_id INTEGER, shared_at TEXT, viewed_at TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')))`).run();
  ready = true;
}

const parse = (s, d) => { try { return JSON.parse(s) || d; } catch { return d; } };
const str = (v, n) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n);
const num = (v) => (isFinite(+v) ? +v : 0);
const int = (v) => Math.round(num(v)) || null;
const pct = (v) => Math.round(Math.min(100, Math.max(0, num(v))) * 10) / 10;
const price = (v) => (v === '' || v == null || !isFinite(+v) ? null : Math.min(1e6, Math.max(0, Math.round(+v * 100) / 100)));
const KEY = /^estimates\/[a-f0-9]{32}\.jpg$/;
const PHOTO = /^(estimates|plants|photos)\/[a-z0-9/-]+\.jpg$/;
const uid = (v) => (/^[a-z0-9]{4,16}$/.test(v || '') ? v : Math.random().toString(36).slice(2, 10));
const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' }[c]));
const isAdmin = (c) => checkSession(c.env.SESSION_SECRET || (c.env.ADMIN_PASSWORD ? 'ocp-session:' + c.env.ADMIN_PASSWORD : ''), getCookie(c, 'ocp_admin'));
const longDate = (d) => (d ? new Date(d.replace(' ', 'T') + 'Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' }) : '');
const load = async (db, where, val) => { await ensure(db); return db.prepare(`SELECT * FROM plans WHERE ${where}=?`).bind(val).first(); };
const planNo = (p) => 'PLAN-' + (100 + Number(p.id));
const pic = (m) => (m && KEY.test(m.key) ? { key: m.key, w: int(m.w), h: int(m.h) } : null);

// Everything the editor sends is rebuilt field by field, so nothing unexpected is stored.
function cleanDoc(d) {
  d = d && typeof d === 'object' ? d : {};
  return {
    title: str(d.title, 120), subtitle: str(d.subtitle, 160), intro: str(d.intro, 2000), brief: str(d.brief, 3000), pets: d.pets === true,
    logic: (Array.isArray(d.logic) ? d.logic : []).map((x) => str(x, 400)).filter(Boolean).slice(0, 10),
    photos: (Array.isArray(d.photos) ? d.photos : []).filter((p) => pic(p)).slice(0, 40).map((p) => ({
      id: uid(p.id), ...pic(p), room: str(p.room, 80), view: str(p.view, 120), level: str(p.level, 60), windows: str(p.windows, 300), light: str(p.light, 400), note: str(p.note, 600), show: p.show !== false,
      pins: (Array.isArray(p.pins) ? p.pins : []).slice(0, 30).map((q) => ({ no: str(q?.no, 6), x: pct(q?.x), y: pct(q?.y), place: str(q?.place, 300) })).filter((q) => q.no),
      render: pic(p.render), renders: (Array.isArray(p.renders) ? p.renders : []).map(pic).filter(Boolean).slice(-8),
    })),
    spots: (Array.isArray(d.spots) ? d.spots : []).slice(0, 80).map((s) => ({
      no: str(s?.no, 6), room: str(s?.room, 80), plant_id: int(s?.plant_id), name: str(s?.name, 140), botanical: str(s?.botanical, 120), size: str(s?.size, 80), vessel: str(s?.vessel, 160),
      look: str(s?.look, 500), light: str(s?.light, 200), why: str(s?.why, 500), ref: PHOTO.test(s?.ref || '') ? s.ref : null, price: price(s?.price),
    })).filter((s) => s.no),
  };
}

// What the client may see: rendered views that are ticked, the plant list for each, and the design notes.
export function clientPlan(doc, plants) {
  const spot = new Map((doc.spots || []).map((s) => [s.no, s]));
  const item = (s) => { const p = plants.get(s.plant_id); return { no: s.no, name: s.name, botanical: s.botanical, detail: [s.size, s.vessel].filter(Boolean).join(' · '), photo: (p && photosOf(p)[0]) || s.ref || null, url: p && p.status === 'available' ? '/plants/' + p.slug : null }; };
  return {
    title: doc.title, subtitle: doc.subtitle, intro: doc.intro, logic: doc.logic || [],
    views: (doc.photos || []).filter((p) => p.show && p.render).map((p) => {
      const pins = p.pins.filter((q) => spot.has(q.no) && spot.get(q.no).name);
      return { key: p.render.key, w: p.render.w, h: p.render.h, before: p.key, room: p.room, view: p.view, pins: pins.map(({ no, x, y }) => ({ no, x, y })), items: pins.map((q) => item(spot.get(q.no))).sort((a, b) => (+a.no || 1e6) - (+b.no || 1e6)) };
    }),
  };
}
const plantsFor = async (db, doc) => {
  const ids = [...new Set((doc.spots || []).map((s) => s.plant_id).filter(Boolean))];
  if (!ids.length) return new Map();
  const { results } = await db.prepare(`SELECT * FROM plants WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
  return new Map(results.map((p) => [p.id, p]));
};

export function registerPlanPublic(app) {
  app.get('/p/:token', async (c) => {
    c.header('Cache-Control', 'private, no-store'); c.header('X-Robots-Tag', 'noindex, nofollow');
    const p = await load(c.env.DB, 'token', c.req.param('token')), admin = p ? await isAdmin(c) : false;
    if (!p || (p.status === 'draft' && !admin)) return c.text('This plan is not available. Please ask us for a new link.', 404);
    const doc = parse(p.doc, {}), d = clientPlan(doc, await plantsFor(c.env.DB, doc)), k = contact(c.env);
    const est = p.estimate_id ? await c.env.DB.prepare(`SELECT token FROM estimates WHERE id=? AND status!='draft'`).bind(p.estimate_id).first().catch(() => null) : null;
    const listed = new Set(), anchor = (no) => (listed.has(no) ? '' : (listed.add(no), raw(`id="i-${String(no).replace(/[^\w-]/g, '')}"`)));
    const peek = {}; d.views.forEach((v) => v.items.forEach((i) => { peek[i.no] ??= { name: i.name, detail: i.detail, placement: '', room: v.room, price: '', photo: i.photo ? img(i.photo, 'sm') : '' }; }));
    return c.html(html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow">
<title>${d.title || 'Plant plan'} · OC Plants</title><meta property="og:title" content="Your OC Plants plan"><meta property="og:image" content="${k.url}/og.jpg">
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="stylesheet" href="/css/estimate.css?v=3"><link rel="stylesheet" href="/css/plan.css?v=${V}"></head><body>
${p.status === 'draft' ? html`<p class="e-draft">Draft preview. Only you can see this page until you share the plan.</p>` : ''}
<main class="e">
<header class="e-top"><a href="/"><img src="/logo.png" alt="OC Plants" width="72" height="72"></a><p>Plant plan<br>${longDate(p.shared_at || p.created_at)}</p></header>
<section class="e-hero"><h1>${d.title || 'Your plant plan'}</h1>${d.subtitle ? html`<p class="e-sub">${d.subtitle}</p>` : ''}${p.client_name ? html`<p class="e-for">Prepared for ${p.client_name}</p>` : ''}${d.intro ? html`<div class="e-intro">${d.intro.split(/\n{2,}/).map((x) => html`<p>${x}</p>`)}</div>` : ''}</section>
${d.views.length ? html`<p class="p-tools"><button type="button" class="p-tog" id="p-nums" aria-pressed="false">Show numbers on the pictures</button><span>Tap a picture to make it bigger.</span></p>` : html`<p class="e-note">The concept views for this plan are still being prepared.</p>`}
${d.views.map((v) => html`<section class="e-room p-view"><h2>${v.room || 'Concept view'}</h2>${v.view ? html`<p class="e-note">${v.view}</p>` : ''}
<div class="e-figs"><figure><div class="e-frame" style="--r:${v.w && v.h ? (v.w / v.h).toFixed(4) : 1.5}" data-src="${img(v.key)}" data-cap="${[v.room, v.view].filter(Boolean).join(', ')}"><a class="e-zoom" href="${img(v.key)}" aria-label="Enlarge ${v.room || 'picture'}"><img src="${img(v.key)}" data-after="${img(v.key)}" data-before="${img(v.before)}" alt="Concept view: ${[v.room, v.view].filter(Boolean).join(', ')}" loading="lazy"></a>${v.pins.map((q) => html`<a class="e-pt" href="#i-${q.no}" data-no="${q.no}" style="left:${q.x}%;top:${q.y}%" aria-label="${q.no}, ${peek[q.no]?.name}">${q.no}</a>`)}</div></figure></div>
<p><button type="button" class="p-tog p-now" aria-pressed="false">See the room as it is now</button></p>
<ul class="p-list">${v.items.map((i) => html`<li ${anchor(i.no)}><span class="e-pin">${i.no}</span><div><strong>${i.name}</strong>${i.botanical ? html`<small>${raw(botanicalHtml(i.botanical))}</small>` : ''}${i.detail ? html`<small>${i.detail}</small>` : ''}</div>${i.url ? html`<a class="p-go" href="${i.url}">${i.photo ? html`<img src="${img(i.photo, 'sm')}" alt="" width="48" height="60" loading="lazy">` : ''}<span>See this piece</span></a>` : ''}</li>`)}</ul></section>`)}
${d.logic.length ? html`<section class="e-room p-notes"><h2>Design notes</h2><ul>${d.logic.map((x) => html`<li>${x}</li>`)}</ul></section>` : ''}
<section class="e-approve"><h2>Next step</h2>${est ? html`<p>Your itemized estimate is ready. You can review and approve it online.</p><p><a class="e-btn" href="/e/${est.token}">See your estimate</a></p>` : html`<p>Tell us what you love and what you would change, and we will price the plan for you.</p><p>${k.tel ? html`<a class="e-btn" href="sms:${k.tel}">Text ${k.telDisplay}</a>` : html`<a class="e-btn" href="mailto:${k.email}">Email us</a>`}</p>`}</section>
<footer class="e-foot"><p>These are concept views. Plant sizes and pot finishes are illustrative, and light is read from the photos, not measured on site.</p><p>OC Plants, North Tustin, California</p></footer>
</main>
<script type="application/json" id="e-items">${raw(JSON.stringify(peek).replace(/</g, '\\u003c'))}</script><script src="/js/estimate-view.js?v=3" defer></script>
<script>(()=>{const n=document.getElementById('p-nums');n&&n.addEventListener('click',()=>{const on=document.body.classList.toggle('p-on');n.setAttribute('aria-pressed',on);n.textContent=on?'Hide numbers':'Show numbers on the pictures'});
document.querySelectorAll('.p-now').forEach(b=>b.addEventListener('click',()=>{const s=b.closest('.p-view'),i=s.querySelector('.e-frame img'),f=s.querySelector('.e-frame'),on=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',on);i.src=on?i.dataset.before:i.dataset.after;f.dataset.src=i.src;s.classList.toggle('p-was',on);b.textContent=on?'See it with the plants':'See the room as it is now'}))})()</script>
${!admin && p.status !== 'draft' ? html`<script>navigator.sendBeacon&&navigator.sendBeacon('/p/${p.token}/seen')</script>` : ''}</body></html>`);
  });
  app.post('/p/:token/seen', async (c) => {
    const p = await load(c.env.DB, 'token', c.req.param('token'));
    if (p && p.status !== 'draft' && !(await isAdmin(c))) {
      const r = await c.env.DB.prepare(`UPDATE plans SET viewed_at=datetime('now') WHERE id=? AND viewed_at IS NULL`).bind(p.id).run();
      if (r.meta.changes) c.executionCtx.waitUntil(pushAlert(c.env, `${planNo(p)} was opened`, 'Your client is looking at the plant plan for the first time.', { path: '/admin/plans/' + p.id, priority: 'default' }));
    }
    return c.body(null, 204);
  });
}

// The two AI services the studio may call. Only these two addresses, and only for a signed-in admin.
// AI_BASE_* exist for local testing against a stand-in server; they are never set on the live site.
const AI = {
  claude: { key: 'ANTHROPIC_API_KEY', url: (e) => (e.AI_BASE_ANTHROPIC || 'https://api.anthropic.com') + '/v1/messages', headers: (k) => ({ 'x-api-key': k, 'anthropic-version': '2026-10-21' }) },
  openai: { key: 'OPENAI_API_KEY', url: (e) => (e.AI_BASE_OPENAI || 'https://api.openai.com') + '/v1/images/edits', headers: (k) => ({ Authorization: 'Bearer ' + k }) },
};

export function registerPlans(admin, shell) {
  admin.use('/plans*', async (c, next) => { await ensure(c.env.DB); return next(); });
  admin.get('/plans', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT * FROM plans ORDER BY updated_at DESC LIMIT 200').all();
    return shell(c, 'Plan studio', html`<div class="a-head"><h1>Plan studio</h1><form method="post" action="/admin/plans"><button class="a-btn">+ New plan</button></form></div>
<p class="a-muted">Upload photos of a client's rooms. The studio proposes where your plants go, renders each view, and turns the plan into an estimate.</p>
${AI.claude.key in c.env && AI.openai.key in c.env ? '' : html`<p class="a-card">To switch on the AI, add these secrets to the site in Cloudflare: ${c.env.ANTHROPIC_API_KEY ? '' : html`<code>ANTHROPIC_API_KEY</code> (plans) `}${c.env.OPENAI_API_KEY ? '' : html`<code>OPENAI_API_KEY</code> (renders)`}. You can still build a plan by hand without them.</p>`}
${results.length ? html`<ul class="a-list">${results.map((p) => { const d = parse(p.doc, {}); return html`<li><a class="a-item" href="/admin/plans/${p.id}"><span><strong>${p.client_name || d.title || 'Untitled'}</strong><small>${planNo(p)} · ${(d.photos || []).length} photos · ${(d.spots || []).length} plants · ${p.status === 'shared' ? (p.viewed_at ? 'Opened by client' : 'Shared') : 'Draft'}</small></span></a></li>`; })}</ul>` : html`<p class="a-muted">No plans yet.</p>`}`);
  });
  admin.post('/plans', async (c) => {
    const r = await c.env.DB.prepare('INSERT INTO plans (token, doc) VALUES (?,?)').bind(newToken(), JSON.stringify(cleanDoc({ title: 'Plant plan' }))).run();
    return c.redirect('/admin/plans/' + r.meta.last_row_id, 303);
  });
  admin.get('/plans/:id', async (c) => {
    const p = await load(c.env.DB, 'id', Number(c.req.param('id')));
    if (!p) return c.notFound();
    const url = `${contact(c.env).url}/p/${p.token}`;
    const { results } = await c.env.DB.prepare(`SELECT * FROM plants WHERE status IN ('available','hidden') ORDER BY status, name`).all();
    const plants = results.map((x) => ({ id: x.id, name: x.name, botanical: x.botanical || '', price: x.price, height: x.height_in, width: x.width_in, vessel: x.vessel || '', light: x.light || '', pets: x.pet_safety || '', placement: x.placement || '', tags: x.tags || '', photo: photosOf(x)[0] || null, draft: x.status === 'hidden' }));
    const est = p.estimate_id ? await c.env.DB.prepare('SELECT id FROM estimates WHERE id=?').bind(p.estimate_id).first().catch(() => null) : null;
    const data = { id: p.id, rev: p.rev, status: p.status, url, doc: parse(p.doc, {}), client: p.client_name || '', plants, ai: { claude: !!c.env.ANTHROPIC_API_KEY, openai: !!c.env.OPENAI_API_KEY }, estimate: est ? { id: est.id, no: estNo(est) } : null, viewed: p.viewed_at || '' };
    return shell(c, planNo(p), html`<div class="a-head"><a class="a-back" href="/admin/plans">← Plan studio</a><a class="a-link" href="${url}" target="_blank">Client view ↗</a></div>
<div class="es-top"><h1>${planNo(p)}</h1><span class="x-state ${p.status === 'draft' ? '' : 'on'}" id="ps-state">${p.status === 'shared' ? 'Shared' : 'Draft'}</span></div>
<div id="ps"><p class="a-muted">Loading…</p></div>
<div class="a-danger"><span></span><form method="post" action="/admin/plans/${p.id}/delete" data-confirm="Delete this plan? The client's link will stop working."><button class="a-btn danger sm">Delete</button></form></div>
<script type="application/json" id="ps-data">${raw(JSON.stringify(data).replace(/</g, '\\u003c'))}</script><script type="module" src="/js/plan-studio.js?v=${V}"></script>`);
  });
  admin.post('/plans/:id/save', async (c) => {
    const id = Number(c.req.param('id')), b = await c.req.json().catch(() => null), p = await load(c.env.DB, 'id', id);
    if (!p || !b) return c.json({ error: 'not found' }, 404);
    if (Number(b.rev) !== p.rev) return c.json({ error: 'This plan was changed in another window. Reload the page first.' }, 409);
    const doc = JSON.stringify(cleanDoc(b.doc));
    if (doc.length > 900000) return c.json({ error: 'This plan is too large to save.' }, 413);
    const r = await c.env.DB.prepare(`UPDATE plans SET doc=?, client_name=?, rev=rev+1, updated_at=datetime('now') WHERE id=? AND rev=?`).bind(doc, str(b.client, 120) || null, id, p.rev).run();
    return r.meta.changes ? c.json({ ok: true, rev: p.rev + 1 }) : c.json({ error: 'Not saved. Reload the page and try again.' }, 409);
  });
  admin.post('/plans/:id/share', async (c) => {
    const on = (await c.req.json().catch(() => ({}))).on === true;
    await c.env.DB.prepare(`UPDATE plans SET status=?, shared_at=CASE WHEN ? THEN COALESCE(shared_at, datetime('now')) ELSE shared_at END, updated_at=datetime('now') WHERE id=?`).bind(on ? 'shared' : 'draft', on ? 1 : 0, Number(c.req.param('id'))).run();
    return c.json({ ok: true, status: on ? 'shared' : 'draft' });
  });
  admin.post('/plans/:id/delete', async (c) => { await c.env.DB.prepare('DELETE FROM plans WHERE id=?').bind(Number(c.req.param('id'))).run(); return c.redirect('/admin/plans', 303); });

  // Turn the saved plan into a draft estimate: one room per room name, one line per plant, the renders as pinned pictures.
  admin.post('/plans/:id/estimate', async (c) => {
    const p = await load(c.env.DB, 'id', Number(c.req.param('id')));
    if (!p) return c.notFound();
    const doc = parse(p.doc, {}), plants = await plantsFor(c.env.DB, doc), rooms = new Map();
    const room = (name, level) => { const n = name || 'Rooms'; if (!rooms.has(n)) rooms.set(n, { name: n, level: level || '', media: [], items: [] }); return rooms.get(n); };
    const place = (no) => { for (const ph of doc.photos || []) { const q = ph.pins.find((x) => x.no === no); if (q?.place) return q.place; } return ''; };
    const named = new Set((doc.spots || []).filter((s) => s.name).map((s) => s.no));
    (doc.photos || []).forEach((ph) => room(ph.room, ph.level)); // rooms in photo order
    (doc.spots || []).filter((s) => s.name).forEach((s) => {
      const pl = plants.get(s.plant_id);
      room(s.room).items.push({ no: s.no, kind: 'plant', plant_id: pl ? pl.id : null, name: s.name, botanical: s.botanical, detail: [s.size, s.vessel].filter(Boolean).join('. '), placement: place(s.no).replace(/^./, (x) => x.toUpperCase()),
        photo: (pl && photosOf(pl)[0]) || s.ref, price: pl ? pl.price : s.price, cost: pl ? plantCost(pl) : null, memo: pl ? (pl.status === 'hidden' ? 'Your stock, not listed yet' : '') : 'To source', qty: 1 });
    });
    (doc.photos || []).forEach((ph) => { const m = ph.render || ph; room(ph.room, ph.level).media.push({ key: m.key, w: m.w, h: m.h, caption: [ph.room, ph.view].filter(Boolean).join(', '), show: !!ph.render && ph.show, pins: ph.pins.filter((q) => named.has(q.no)).map(({ no, x, y }) => ({ no, x, y })), pd: 0 }); });
    const id = await createEstimate(c.env.DB, { title: doc.title || 'Plant plan', subtitle: doc.subtitle, intro: doc.intro, rooms: [...rooms.values()].filter((r) => r.items.length || r.media.length) }, p.client_name);
    await c.env.DB.prepare(`UPDATE plans SET estimate_id=?, updated_at=datetime('now') WHERE id=?`).bind(id, p.id).run();
    return c.redirect('/admin/estimates/' + id, 303);
  });

  // Pass an AI request on with the key added. A space is sent every few seconds while the service works, so the
  // connection stays open; the reply then arrives as {"status":…,"body":…}.
  admin.post('/api/ai/:who', async (c) => {
    const t = AI[c.req.param('who')];
    if (!t) return c.json({ error: 'unknown service' }, 404);
    const key = c.env[t.key];
    if (!key) return c.json({ error: `Add the ${t.key} secret to the site in Cloudflare first.` }, 503);
    const body = await c.req.arrayBuffer();
    if (body.byteLength > 60 * 1024 * 1024) return c.json({ error: 'That request is too large. Use fewer or smaller photos.' }, 413);
    const { readable, writable } = new TransformStream(), w = writable.getWriter(), enc = new TextEncoder();
    const beat = setInterval(() => w.write(enc.encode(' ')).catch(() => {}), 8000);
    const run = (async () => {
      let out;
      try {
        const r = await fetch(t.url(c.env), { method: 'POST', headers: { ...t.headers(key), 'content-type': 'application/json' }, body });
        const text = await r.text();
        out = `{"status":${r.status},"body":${text.trimStart().startsWith('{') ? text : JSON.stringify({ error: { message: text.slice(0, 300) || 'empty reply' } })}}`;
      } catch (err) { out = JSON.stringify({ status: 0, body: { error: { message: 'Could not reach the AI service: ' + String(err?.message || err).slice(0, 200) } } }); }
      clearInterval(beat);
      await w.write(enc.encode(out)).catch(() => {}); await w.close().catch(() => {});
    })();
    c.executionCtx.waitUntil(run);
    return new Response(readable, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  });
}
