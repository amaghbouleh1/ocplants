// Sends outreach emails from hello@ocplants.com through the Gmail API, one every 10 minutes, on weekdays.
// Why not Claude's Gmail connection: it rewrites every link into a google.com/url address.
// Rows are written to outreach_outbox as 'preview', shown to Arash, and released as 'queued'. Nothing is sent from any other status.
// Setup (once): the service account in GOOGLE_SA_KEY needs domain-wide delegation for SCOPE. /admin/outreach shows the steps.
import { googleToken } from './insights.js';
import { pushAlert } from './push.js';

export const PICTURE = /^[a-z0-9][a-z0-9-]*\.jpg$/;
export const SCOPE = 'https://www.googleapis.com/auth/gmail.send'; // send only: it cannot read mail
const MAILBOX = 'arash@ocplants.com', FROM = '"OC Plants | Statement Plants" <hello@ocplants.com>';
const FIRST_DAY = '2027-01-04', EARLY_DAY = '2026-12-28', PAUSE_KEY = 'outreach_paused';

let ready = false;
export async function ensureOutbox(db) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS outreach_outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL DEFAULT 'outreach', outreach_id INTEGER UNIQUE,
      to_email TEXT NOT NULL, send_on TEXT NOT NULL, variant TEXT, first_name TEXT, subject TEXT NOT NULL, text TEXT NOT NULL, html TEXT,
      status TEXT NOT NULL DEFAULT 'preview', error TEXT, message_id TEXT, thread_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), sent_at TEXT)`),
    db.prepare('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS outreach_events (id INTEGER PRIMARY KEY AUTOINCREMENT, outbox_id INTEGER NOT NULL, kind TEXT NOT NULL, auto TEXT, at TEXT NOT NULL DEFAULT (datetime('now')))`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_outreach_events ON outreach_events(outbox_id, kind)'),
  ]);
  try { await db.prepare('ALTER TABLE outreach_outbox ADD COLUMN track TEXT').run(); } catch (e) { /* already there */ }
  await db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_outbox_track ON outreach_outbox(track)').run();
  ready = true;
}

// Pacific date, hour and weekday, whatever the season.
export function pacific(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short' })
    .formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), weekday: p.weekday };
}
export const dailyCap = (date) => (date < FIRST_DAY && date !== EARLY_DAY ? 0 : date < '2027-01-11' ? 10 : date < '2027-01-18' ? 20 : 30);
const inWindow = (t) => !['Sat', 'Sun'].includes(t.weekday) && t.hour >= 10 && t.hour < 16;

// What every outreach email must carry, and what it must never contain. Returns the reason to refuse, or ''.
export function contentProblem(row) {
  for (const [part, body] of [['text', row.text], ['html', row.html]]) {
    if (part === 'html' && !body) continue;
    const s = String(body || '').replace(/&quot;/g, '"');
    if (!/This is an advertisement from OC Plants/.test(s)) return `${part}: no advertisement line`;
    if (!/Reply "no thanks"/.test(s)) return `${part}: no opt-out line`;
    if (!/OC Plants, .+ CA \d{5}/.test(s)) return `${part}: no postal address`;
    if (/google\.com\/url|javascript:/i.test(s)) return `${part}: rewritten link`;
  }
  return '';
}

// Adds this email's code to every ocplants.com link, and the 1-pixel picture that shows it was opened (src/outreach-track.js).
// Done only on the copy that goes out, so the stored text still matches what Arash previewed.
export function addTracking(row, code) {
  const tag = (u) => u + (u.includes('?') ? '&' : '?') + 'r=' + code;
  return { ...row,
    text: row.text.replace(/https:\/\/ocplants\.com\/[^\s<>"]*/g, tag),
    html: row.html && row.html.replace(/href="(https:\/\/ocplants\.com\/[^"#]*)"/g, (m, u) => `href="${tag(u)}"`)
      + `<img src="https://ocplants.com/o/${code}.gif" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px;">` };
}
const newCode = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => (b % 36).toString(36)).join('');

const enc = new TextEncoder();
function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); }
const lines = (s) => s.replace(/.{76}/g, '$&\r\n');
const header = (s) => { const x = String(s).replace(/[\r\n]+/g, ' ').trim(); return /^[\x20-\x7E]*$/.test(x) ? x : `=?UTF-8?B?${b64(enc.encode(x))}?=`; };

// The whole email as text (RFC 822). images: [{ cid, name, type, bytes }], shown in the HTML as cid:<cid>
export function buildMime(row, images = []) {
  const id = crypto.randomUUID().replace(/-/g, ''), alt = 'alt' + id, rel = 'rel' + id;
  const part = (type, body) => `Content-Type: ${type}; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${lines(b64(enc.encode(body)))}\r\n`;
  const html = row.html && row.html.replace(/cid:([\w.-]+)/g, (m, n) => `cid:${n}.${id}@ocplants.com`);
  let body = part('text/plain', row.text);
  if (html) body = `Content-Type: multipart/alternative; boundary="${alt}"\r\n\r\n--${alt}\r\n${body}--${alt}\r\n${part('text/html', html)}--${alt}--\r\n`;
  if (images.length) body = `Content-Type: multipart/related; boundary="${rel}"\r\n\r\n--${rel}\r\n${body}` + images.map((im) =>
    `--${rel}\r\nContent-Type: ${im.type}; name="${im.name}"\r\nContent-Transfer-Encoding: base64\r\nContent-ID: <${im.cid}.${id}@ocplants.com>\r\nContent-Disposition: inline; filename="${im.name}"\r\n\r\n${lines(b64(im.bytes))}\r\n`).join('') + `--${rel}--\r\n`;
  return `From: ${FROM}\r\nTo: ${header(row.to_email)}\r\nSubject: ${header(row.subject)}\r\nList-Unsubscribe: <mailto:hello@ocplants.com?subject=no%20thanks>\r\nMIME-Version: 1.0\r\n${body}`;
}

// Pictures an email shows: cid:att0 is the logo (public/logo.png); cid:<name>.jpg is a picture saved in R2 under outreach/
// by the button on /admin/outreach. A missing picture stops the email, so nobody gets one with holes in it.
async function loadPictures(env, row) {
  const cids = [...new Set([...String(row.html || '').matchAll(/cid:([\w.@-]+)/g)].map((m) => m[1]))];
  if (cids.length > 12) throw new Error('too many pictures');
  return Promise.all(cids.map(async (cid) => {
    if (cid === 'att0') {
      const res = await env.ASSETS.fetch(new Request('https://ocplants.com/logo.png'));
      if (!res.ok) throw new Error('could not load the logo');
      return { cid, name: 'logo.png', type: 'image/png', bytes: new Uint8Array(await res.arrayBuffer()) };
    }
    const obj = PICTURE.test(cid) && await env.PHOTOS.get('outreach/' + cid);
    if (!obj) throw new Error('missing picture ' + cid);
    return { cid, name: cid, type: 'image/jpeg', bytes: new Uint8Array(await obj.arrayBuffer()) };
  }));
}

export const isPaused = async (db) => !!(await db.prepare('SELECT 1 FROM meta WHERE key=?').bind(PAUSE_KEY).first());
export const setPaused = (db, on) => (on ? db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind(PAUSE_KEY, new Date().toISOString()) : db.prepare('DELETE FROM meta WHERE key=?').bind(PAUSE_KEY)).run();

// Runs every 10 minutes and sends at most one email.
export async function outboxTick(env, now = new Date()) {
  const db = env.DB, t = pacific(now);
  await ensureOutbox(db);
  await db.prepare(`DELETE FROM outreach_events WHERE at < datetime('now','-365 days')`).run();
  let row = await db.prepare(`SELECT * FROM outreach_outbox WHERE kind='test' AND status='queued' AND send_on=? AND to_email=? COLLATE NOCASE ORDER BY id LIMIT 1`).bind(t.date, env.CONTACT_EMAIL || '').first();
  if (!row) {
    if (!inWindow(t) || !dailyCap(t.date) || await isPaused(db)) return 'closed';
    const n = await db.prepare(`SELECT (SELECT COUNT(*) FROM outreach WHERE sent_on=?1) + (SELECT COUNT(*) FROM outreach_outbox WHERE kind='outreach' AND send_on=?1 AND status IN ('sending','unknown')) used,
      (SELECT COUNT(*) FROM outreach_outbox WHERE kind='outreach' AND send_on=?1 AND status IN ('failed','unknown')) bad`).bind(t.date).first();
    if (n.used >= dailyCap(t.date)) return 'cap reached';
    if (n.bad >= 2) return 'stopped after two failures';
    row = await db.prepare(`SELECT o.* FROM outreach_outbox o JOIN outreach r ON r.id=o.outreach_id
      WHERE o.kind='outreach' AND o.status='queued' AND o.send_on=? AND r.status='new' AND r.email=o.to_email COLLATE NOCASE ORDER BY o.id LIMIT 1`).bind(t.date).first();
    if (!row) return 'nothing to send';
  }
  // Claim the row first, so two overlapping runs can never send the same email.
  const code = newCode();
  const claim = await db.prepare(`UPDATE outreach_outbox SET status='sending', track=? WHERE id=? AND status='queued'`).bind(code, row.id).run();
  if (claim.meta.changes !== 1) return 'already claimed';
  const fail = async (status, e) => {
    const msg = String((e && e.message) || e).slice(0, 300);
    await db.prepare('UPDATE outreach_outbox SET status=?, error=? WHERE id=?').bind(status, msg, row.id).run();
    await pushAlert(env, 'OC Plants: an outreach email did not go out', 'Tap to see why on the Outreach page.', { path: '/admin/outreach', tags: 'warning' });
    return status + ': ' + msg;
  };
  let mime, pics, token;
  try {
    const why = contentProblem(row);
    if (why) throw new Error(why);
    pics = await loadPictures(env, row); mime = enc.encode(buildMime(addTracking(row, code), pics));
    token = await googleToken(env, SCOPE, MAILBOX);
  } catch (e) { return fail('failed', e); }
  let res, j;
  try {
    // Photo emails go through Gmail's upload address, which takes the email as it is and saves encoding it a second time.
    const photos = pics.some((p) => p.cid !== 'att0');
    res = await fetch(`https://gmail.googleapis.com/${photos ? 'upload/' : ''}gmail/v1/users/me/messages/send${photos ? '?uploadType=media' : ''}`, { method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': photos ? 'message/rfc822' : 'application/json' },
      body: photos ? mime : JSON.stringify({ raw: b64(mime).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }), signal: AbortSignal.timeout(30000) });
    j = await res.json();
  } catch (e) { return fail('unknown', e); } // it may have gone out, so it is never tried again
  if (!res.ok) return fail(res.status >= 500 ? 'unknown' : 'failed', `Gmail ${res.status}: ${(j.error && j.error.message) || ''}`);
  const done = [db.prepare(`UPDATE outreach_outbox SET status='sent', error=NULL, message_id=?, thread_id=?, sent_at=datetime('now') WHERE id=?`).bind(j.id, j.threadId, row.id)];
  if (row.kind === 'outreach') done.push(db.prepare(`UPDATE outreach SET status='sent', sent_on=?, variant=?, subject=?, thread_id=?, first_name=? WHERE id=?`).bind(t.date, row.variant, row.subject, j.threadId, row.first_name, row.outreach_id));
  await db.batch(done);
  return 'sent';
}

// For /admin/outreach: is Google set up, and what is waiting?
export async function outboxStatus(env) {
  await ensureOutbox(env.DB);
  let sa = {}, problem = '';
  try { sa = JSON.parse(env.GOOGLE_SA_KEY); } catch { problem = 'The GOOGLE_SA_KEY secret is missing or not valid.'; }
  if (!problem) try { await googleToken(env, SCOPE, MAILBOX); } catch (e) { problem = String(e.message || e); }
  const { results } = await env.DB.prepare(`SELECT o.id, o.kind, o.send_on, o.status, o.error, r.name FROM outreach_outbox o LEFT JOIN outreach r ON r.id=o.outreach_id ORDER BY o.id DESC LIMIT 40`).all();
  return { problem, clientId: sa.client_id || '', project: sa.project_id || '', rows: results, paused: await isPaused(env.DB) };
}
