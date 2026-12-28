// Outreach list: businesses to email (designers, stagers, offices, storefronts). Admin only.
// Rows are added by Claude from public business contact pages. Emails go out through src/outbox.js.
import { html } from 'hono/html';
import { outboxStatus, setPaused, ensureOutbox, PICTURE, SCOPE } from './outbox.js';
import { engagement, engagementCard, trackedCount } from './outreach-track.js';
import PIECES from './outreach-pieces.json';

const CSVQ = (x) => `"${String(x == null ? '' : x).replace(/"/g, '""')}"`;
const sendingCard = (o) => html`<section class="a-card"><h2>Sending</h2>
${o.problem ? html`<p class="a-note" role="status">Not connected to Gmail yet. Google said: ${o.problem}</p>
<ol><li>${o.project ? html`<a href="https://console.cloud.google.com/apis/library/gmail.googleapis.com?project=${encodeURIComponent(o.project)}" target="_blank" rel="noopener noreferrer">Open the Gmail API page</a>` : 'Open the Gmail API page in Google Cloud'} and press Enable.</li>
<li><a href="https://admin.google.com/ac/owl/domainwidedelegation" target="_blank" rel="noopener noreferrer">Open Domain-wide delegation</a> (Google Admin: Security, Access and data control, API controls) and press Add new.</li>
<li>Client ID: <code>${o.clientId || 'not found'}</code></li><li>OAuth scopes: <code style="overflow-wrap:anywhere">${SCOPE}</code></li><li>Press Authorize, then reload this page. Google says it can take up to 24 hours.</li></ol>`
    : html`<p>Connected. Emails go out from hello@ocplants.com, one every 10 minutes, weekdays 10 AM to 4 PM Pacific.</p>`}
<form method="post" action="/admin/outreach/pause"><input type="hidden" name="on" value="${o.paused ? '0' : '1'}"><button class="a-btn sm ghost">${o.paused ? 'Resume sending' : 'Pause sending'}</button></form>
${o.paused ? html`<p class="a-muted">Sending is paused.</p>` : ''}
${o.rows.length ? html`<details><summary>Latest emails (${o.rows.length})</summary><ul>${o.rows.map((r) => html`<li>${r.send_on} · ${r.kind === 'test' ? 'Test to you' : r.name || 'removed'} · ${r.status}${r.error ? ': ' + r.error : ''}</li>`)}</ul></details>` : ''}
<details><summary>Email pictures</summary><p class="a-muted">Draws the photo tiles for the photo version and saves them. Press it after changing a photo, title or size in src/outreach-pieces.json.</p>
<button class="a-btn sm ghost" id="opic" data-pieces="${JSON.stringify(PIECES)}">Redraw email pictures</button> <span id="opicmsg" role="status"></span></details>
<script src="/js/outreach-pictures.js?v=1" defer></script></section>`;
export function registerOutreach(admin, shell) {
  admin.get('/outreach', async (c) => {
    const db = c.env.DB, cat = String(c.req.query('cat') || '');
    const [tot, cats, rows] = await db.batch([
      db.prepare(`SELECT COUNT(*) n, SUM(email IS NOT NULL) e, SUM(status='sent') s FROM outreach`),
      db.prepare(`SELECT category, COUNT(*) n FROM outreach GROUP BY category ORDER BY n DESC`),
      cat ? db.prepare(`SELECT * FROM outreach WHERE category=? ORDER BY id DESC LIMIT 300`).bind(cat) : db.prepare(`SELECT * FROM outreach ORDER BY id DESC LIMIT 300`),
    ]).catch(() => [{ results: [{ n: 0, e: 0, s: 0 }] }, { results: [] }, { results: [] }]);
    const t = tot.results[0] || { n: 0, e: 0, s: 0 };
    const o = await outboxStatus(c.env).catch((e) => ({ problem: String(e.message || e), rows: [], paused: false, clientId: '', project: '' }));
    const [eng, tracked] = await Promise.all([engagement(db), trackedCount(db)]).catch((e) => { console.error('engagement', e); return [[], 0]; });
    return shell(c, 'Outreach', html`
<div class="a-head"><h1>Outreach list</h1>${t.n ? html`<a class="a-btn ghost" href="/admin/outreach.csv">Download CSV</a>` : ''}</div>
<div class="a-card"><p><b>${t.n || 0}</b> businesses, ${t.e || 0} with an email address, ${t.s || 0} emailed so far.</p>
<p class="a-muted">Businesses to introduce OC Plants to. Every email address here was published by the business itself on the page linked in each row.</p>
<nav class="a-tabs" aria-label="Category"><a href="/admin/outreach" class="${cat ? '' : 'on'}">All</a>${cats.results.map((r) => html`<a href="/admin/outreach?cat=${encodeURIComponent(r.category)}" class="${cat === r.category ? 'on' : ''}">${r.category} (${r.n})</a>`)}</nav></div>
${engagementCard(eng, tracked)}
${sendingCard(o)}
<ul class="a-list">${rows.results.map((r) => html`<li><span class="a-item"><span><strong>${r.name}</strong>
  <small>${r.category}${r.city ? ' · ' + r.city : ''}${r.email ? ' · ' + r.email : ' · no email found'}${r.status !== 'new' ? ' · ' + r.status + (r.sent_on ? ' ' + r.sent_on : '') : ''}</small>
  <small>${r.source_url ? html`<a href="${r.source_url}" target="_blank" rel="noopener noreferrer">${r.domain || 'source'} ↗</a>` : r.domain || ''}${r.note ? ' · ' + r.note : ''}</small></span></span>
  <form method="post" action="/admin/outreach/${r.id}/remove"><button class="a-btn sm ghost">Remove</button></form></li>`)}</ul>
${rows.results.length ? (t.n > rows.results.length && !cat ? html`<p class="a-muted">Showing the newest ${rows.results.length}. The CSV has all of them.</p>` : '') : html`<p class="a-muted">Nothing here yet.</p>`}`);
  });
  admin.post('/outreach/pause', async (c) => { await ensureOutbox(c.env.DB); await setPaused(c.env.DB, (await c.req.parseBody()).on === '1'); return c.redirect('/admin/outreach', 303); });
  admin.post('/api/outreach-picture', async (c) => {
    const name = c.req.query('name') || '', body = await c.req.arrayBuffer(), b = new Uint8Array(body);
    if (!PICTURE.test(name) || b.length > 300000 || b[0] !== 0xff || b[1] !== 0xd8) return c.json({ error: 'not an email picture' }, 400);
    await c.env.PHOTOS.put('outreach/' + name, body, { httpMetadata: { contentType: 'image/jpeg' } });
    return c.json({ ok: true });
  });
  admin.get('/outreach.csv', async (c) => {
    const { results } = await c.env.DB.prepare(`SELECT name, category, city, email, domain, instagram, source_url, status, added_on, sent_on, note, id FROM outreach ORDER BY id`).all();
    const eng = new Map((await engagement(c.env.DB)).map((e) => [e.outreach_id, e]));
    results.forEach((r) => { const e = eng.get(r.id); if (e) Object.assign(r, { engagement: e.level, clicks: e.clicks, opens: e.opens, last_activity_utc: e.last }); });
    const cols = ['name', 'category', 'city', 'email', 'domain', 'instagram', 'source_url', 'status', 'added_on', 'sent_on', 'note', 'engagement', 'clicks', 'opens', 'last_activity_utc'];
    return c.body([cols.join(','), ...results.map((r) => cols.map((k) => CSVQ(r[k])).join(','))].join('\n') + '\n', 200,
      { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="oc-plants-outreach.csv"' });
  });
  admin.post('/outreach/:id/remove', async (c) => { await c.env.DB.prepare(`DELETE FROM outreach WHERE id=?`).bind(c.req.param('id')).run(); return c.redirect('/admin/outreach', 303); });
}
