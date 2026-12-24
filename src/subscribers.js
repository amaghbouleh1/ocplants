// Email list: footer sign-up, unsubscribe link, and the admin list with a CSV export.
import { html } from 'hono/html';
import { layout } from './layout.js';

const EMAIL = /^[^@\s<>"]+@[^@\s<>"]+\.[a-z]{2,}$/i;
const token = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
let ready = false;
async function ensure(db) {
  if (ready) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS subscribers (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE COLLATE NOCASE, source TEXT NOT NULL DEFAULT 'site', token TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')), unsubscribed_at TEXT)`).run();
  try { await db.prepare('ALTER TABLE subscribers ADD COLUMN interest TEXT').run(); } catch (e) { /* already there */ }
  ready = true;
}

// POST /subscribe (footer form). Always lands back on the page the visitor was on.
export async function subscribe(c) {
  const f = await c.req.parseBody();
  let back = '/';
  try { const u = new URL(c.req.header('referer') || ''); if (u.host === new URL(c.req.url).host && !u.pathname.startsWith('/admin')) back = u.pathname; } catch {}
  const email = String(f.email || '').trim().toLowerCase().slice(0, 200);
  // The box on a sold plant's page sends that plant's slug, so we know what they want to hear about.
  const plant = /^[a-z0-9-]{1,120}$/.test(String(f.plant || '')) ? String(f.plant) : null;
  const done = (ok) => c.redirect(back + (plant ? `?similar=${ok}#similar` : `?joined=${ok}#drops`), 303);
  if (f.company) return done(1); // honeypot: bots fill every field
  if (!EMAIL.test(email)) return done(0);
  await ensure(c.env.DB);
  // Joining again after unsubscribing turns the emails back on.
  await c.env.DB.prepare(`INSERT INTO subscribers (email, source, token, interest) VALUES (?, 'site', ?, ?) ON CONFLICT(email) DO UPDATE SET unsubscribed_at=NULL, interest=COALESCE(excluded.interest, interest)`).bind(email, token(), plant).run();
  return done(1);
}

// GET /unsubscribe?t=<token> (the link in every email).
export async function unsubscribe(c) {
  await ensure(c.env.DB);
  const t = String(c.req.query('t') || '');
  const r = /^[a-f0-9]{32}$/.test(t) ? await c.env.DB.prepare(`UPDATE subscribers SET unsubscribed_at=COALESCE(unsubscribed_at, datetime('now')) WHERE token=?`).bind(t).run() : null;
  const ok = !!(r && r.meta.changes);
  return layout(c, { title: 'Email updates', noindex: true, body: html`
<section class="page-head wrap"><h1 class="h1">${ok ? 'You are unsubscribed' : 'That link did not work'}</h1>
<p class="lede">${ok ? 'We will not email you about new arrivals again. You can rejoin any time at the bottom of any page.' : 'The unsubscribe link is incomplete or out of date. Reply to any of our emails and we will remove you by hand.'}</p></section>` });
}

export function registerSubscribers(admin, shell) {
  const SRC = { site: 'Joined on the site', customer: 'Past buyer', inquiry: 'Sent an inquiry' };
  admin.get('/subscribers', async (c) => {
    await ensure(c.env.DB);
    const { results } = await c.env.DB.prepare('SELECT * FROM subscribers ORDER BY unsubscribed_at IS NOT NULL, created_at DESC, id DESC').all();
    const on = results.filter((r) => !r.unsubscribed_at);
    const n = (s) => on.filter((r) => r.source === s).length;
    return shell(c, 'Email list', html`
<div class="a-head"><h1>Email list</h1>${on.length ? html`<a class="a-btn ghost" href="/admin/subscribers.csv">Download CSV</a>` : ''}</div>
<div class="a-card"><p><b>${on.length}</b> ${on.length === 1 ? 'person' : 'people'} on the list: ${n('site')} joined on the site, ${n('customer')} past ${n('customer') === 1 ? 'buyer' : 'buyers'}, ${n('inquiry')} from inquiries.</p>
<p class="a-muted">People join with the "New arrivals by email" box at the bottom of every page. Buyers are added when a receipt has their email; so is anyone who sends a real inquiry with one. Past buyers and inquiries did not ask to join, so say why they are hearing from you in the first email, and put the unsubscribe link in every email.</p></div>
<ul class="a-list">${results.map((r) => html`<li><span class="a-item"><span><strong>${r.email}</strong><small>${SRC[r.source] || r.source} · ${(r.created_at || '').slice(0, 10)}${r.interest ? ' · wants something like ' + r.interest : ''}${r.unsubscribed_at ? ' · unsubscribed ' + r.unsubscribed_at.slice(0, 10) : ''}</small></span></span>
  <form method="post" action="/admin/subscribers/${r.id}/${r.unsubscribed_at ? 'restore' : 'remove'}"><button class="a-btn sm ghost">${r.unsubscribed_at ? 'Put back' : 'Remove'}</button></form></li>`)}</ul>
${results.length ? '' : html`<p class="a-muted">Nobody yet.</p>`}`);
  });
  admin.get('/subscribers.csv', async (c) => {
    await ensure(c.env.DB);
    const { results } = await c.env.DB.prepare('SELECT email, source, created_at, token, interest FROM subscribers WHERE unsubscribed_at IS NULL ORDER BY created_at').all();
    const base = (c.env.SITE_URL || 'https://ocplants.com').replace(/\/$/, '');
    const rows = results.map((r) => [r.email, r.source, (r.created_at || '').slice(0, 10), r.interest || '', `${base}/unsubscribe?t=${r.token}`].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','));
    return c.body(['email,source,joined,interested_in,unsubscribe_link', ...rows].join('\n') + '\n', 200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="oc-plants-email-list.csv"' });
  });
  admin.post('/subscribers/:id/remove', async (c) => { await c.env.DB.prepare(`UPDATE subscribers SET unsubscribed_at=datetime('now') WHERE id=?`).bind(c.req.param('id')).run(); return c.redirect('/admin/subscribers', 303); });
  admin.post('/subscribers/:id/restore', async (c) => { await c.env.DB.prepare('UPDATE subscribers SET unsubscribed_at=NULL WHERE id=?').bind(c.req.param('id')).run(); return c.redirect('/admin/subscribers', 303); });
}

// Adds a buyer or a real inquiry to the list (never overrides an unsubscribe).
export async function addToList(db, email, source) {
  email = String(email || '').trim().toLowerCase();
  if (!EMAIL.test(email)) return;
  try { await ensure(db); await db.prepare('INSERT OR IGNORE INTO subscribers (email, source, token) VALUES (?, ?, ?)').bind(email, source, token()).run(); } catch (e) { console.error('list add failed', e.message); }
}
