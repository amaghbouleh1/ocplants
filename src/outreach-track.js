// Who engaged with an outreach email: one row per open, click or real use of the page, tied to the email it came from.
// Each email gets a random code when it is sent (src/outbox.js). The stored text stays exactly as Arash previewed it;
// the code and the 1-pixel picture are added only to the copy that goes out.
//   open     the mail app loaded the picture. Weak: Apple Mail loads pictures by itself, and many people block them.
//   click    the landing page ran in a browser. Security scanners do this too, so likely ones are labelled in `auto`.
//   engaged  the visitor then scrolled, tapped or typed on that page. The strongest sign.
// No IP address, city or device is stored.
import { html } from 'hono/html';
import { BOT, ownVisit, pacificTime } from './insights.js';
import { ensureOutbox } from './outbox.js';
import { netOf } from './push.js';

const TOKEN = /^[a-z0-9]{16}$/;
const EARLY = 120; // seconds after sending in which an open or click is probably a scanner
const MAX = 40;    // rows kept per email, per kind, for people and for likely-automatic hits separately

// Why this hit is probably not a person, or ''.
export function autoReason({ ua, net, kind, sinceSent }) {
  if (!ua || BOT.test(ua)) return 'automated browser';
  if (kind === 'open') {
    if (/^Mozilla\/5\.0$/.test(ua.trim())) return 'Apple Mail loads pictures by itself';
    if (/Chrome\/42\.0\.2311\.135 .*Edge\/12\.246/.test(ua)) return 'Gmail checking the email';
  }
  // A tap or scroll on the page counts even this early: scanners rarely do that, and a business that answers this fast matters.
  if (sinceSent == null || (sinceSent < EARLY && kind !== 'engaged')) return 'within 2 minutes of sending';
  // Gmail and Yahoo load pictures through their own servers when someone reads the email, so those networks are fine for opens.
  if (net.bot && !(kind === 'open' && /GoogleImageProxy|YahooMailProxy/i.test(ua))) return ('network: ' + net.org).slice(0, 60);
  return '';
}

async function record(c, token, kind) {
  if (!TOKEN.test(token) || ownVisit(c)) return;
  const db = c.env.DB, ua = c.req.header('user-agent') || '', net = netOf(c);
  await ensureOutbox(db);
  const row = await db.prepare(`SELECT id, CAST(strftime('%s','now') AS INTEGER) - CAST(strftime('%s', sent_at) AS INTEGER) since FROM outreach_outbox WHERE track=?`).bind(token).first();
  if (!row) return;
  const auto = autoReason({ ua, net, kind, sinceSent: row.since }) || null;
  await db.prepare(`INSERT INTO outreach_events (outbox_id, kind, auto) SELECT ?1, ?2, ?3
    WHERE (SELECT COUNT(*) FROM outreach_events WHERE outbox_id=?1 AND kind=?2 AND (auto IS NULL)=(?3 IS NULL)) < ${MAX}`).bind(row.id, kind, auto).run();
}
const later = (c, p) => c.executionCtx.waitUntil(p.catch((e) => console.error('outreach event', e)));

const GIF = Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), (x) => x.charCodeAt(0));
// GET /o/<code>.gif, the picture at the end of each email. Always answers with the picture, known code or not.
export function openPixel(c) {
  if (c.req.method === 'GET') later(c, record(c, String(c.req.param('file')).replace(/\.gif$/, ''), 'open'));
  return c.body(GIF, 200, { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store, max-age=0' });
}

// POST /t/o from /js/track.js, on the page an email link opened.
export async function countEngagement(c) {
  try {
    const site = c.req.header('sec-fetch-site');
    if (site && site !== 'same-origin') return c.body(null, 204);
    const b = JSON.parse(await c.req.text()) || {};
    if (b.k === 'click' || b.k === 'engaged') later(c, record(c, String(b.r || ''), b.k));
  } catch (e) { /* never break a page over analytics */ }
  return c.body(null, 204);
}

// One row per sent email with any sign of life, strongest first.
export async function engagement(db) {
  await ensureOutbox(db);
  const n = (kind, auto) => `SUM(e.kind='${kind}' AND e.auto IS ${auto ? 'NOT NULL' : 'NULL'})`;
  const { results } = await db.prepare(`SELECT o.id, o.kind, o.outreach_id, o.sent_at, o.variant, r.name, r.category, r.city, r.email, r.instagram, r.source_url, r.status,
      ${n('engaged')} engaged, ${n('click')} clicks, ${n('open')} opens, SUM(e.auto IS NOT NULL) autos, GROUP_CONCAT(DISTINCT e.auto) why, MAX(CASE WHEN e.auto IS NULL THEN e.at END) last
    FROM outreach_events e JOIN outreach_outbox o ON o.id=e.outbox_id LEFT JOIN outreach r ON r.id=o.outreach_id
    GROUP BY o.id ORDER BY engaged>0 DESC, clicks>0 DESC, opens>0 DESC, last DESC LIMIT 1000`).all();
  return results.map((r) => ({ ...r, level: r.engaged ? 'Clicked and used the site' : r.clicks ? 'Clicked' : r.opens ? 'Opened' : 'Unclear' }));
}

const CLOSED = ['optout', 'bounced'];
const handle = (s) => String(s || '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?].*$/, '');
const times = (n, w) => (n ? `${w} ${n === 1 ? 'once' : n + ' times'}` : '');
export function engagementCard(rows, tracked) {
  const seen = rows.filter((r) => r.level !== 'Unclear'), rest = rows.length - seen.length;
  return html`<section class="a-card"><h2>Who engaged</h2>
<p>${tracked ? html`<b>${seen.length}</b> of ${tracked} tracked emails were opened or clicked, most interested first.` : 'Nothing tracked yet. Each outreach email sent from now on is tracked by business.'}</p>
${seen.length ? html`<ul class="a-list">${seen.map((r) => { const ig = handle(r.instagram); return html`<li><span class="a-item"><span><strong>${r.kind === 'test' ? 'Test to you' : r.name || 'removed'}</strong>
  <small><b>${r.level}</b> · ${[times(r.clicks, 'clicked'), times(r.opens, 'opened')].filter(Boolean).join(', ') || 'used the site'} · last ${pacificTime(r.last)}</small>
  <small>${[r.category, r.city].filter(Boolean).join(' · ')}${CLOSED.includes(r.status) ? html` · <b>${r.status === 'optout' ? 'asked not to be emailed' : 'email bounced'}</b>` : r.status === 'replied' ? ' · replied' : ''}${ig ? html` · <a href="https://www.instagram.com/${encodeURIComponent(ig)}/" target="_blank" rel="noopener noreferrer">@${ig} ↗</a>` : ''}${/^https?:\/\//.test(r.source_url || '') ? html` · <a href="${r.source_url}" target="_blank" rel="noopener noreferrer">contact page ↗</a>` : ''}</small></span></span></li>`; })}</ul>` : ''}
${rest ? html`<p class="a-muted">${rest} more had only automatic activity (Apple Mail, security scanners), so they are left out.</p>` : ''}
<p class="a-muted">Trust clicks more than opens. Some mail apps block the picture that counts opens, and opening an email in your own Sent folder can count as an open too.</p></section>`;
}
export const trackedCount = async (db) => (await db.prepare(`SELECT COUNT(*) n FROM outreach_outbox WHERE track IS NOT NULL AND status='sent' AND kind='outreach'`).first()).n;
