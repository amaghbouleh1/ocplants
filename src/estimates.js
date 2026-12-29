// Estimates: a room-by-room proposal (renders, layout plans, itemized prices) that a client approves online and pays a
// deposit on. Admin: /admin/estimates. Client: /e/<token>, a private link. Nothing private (your cost, notes, unticked
// plan pages) is ever sent to the client page: clientDoc() is the only path from the working copy to the client.
import { html, raw } from 'hono/html';
import { getCookie } from 'hono/cookie';
import { contact } from './layout.js';
import { img, photosOf, plantCost, today, botanicalHtml, checkSession } from './lib.js';
import { pushAlert } from './push.js';
import { usd } from './receipts.js';
import { SITE } from './config.js';
import { ensureLead, leadFields, readLead, listAds, LEAD_COLS } from './leads.js';
import { pacificTime } from './insights.js';
import { calc, num, r2, cardUnit } from '../public/js/estimate-math.js';

const V = 3; // bump when public/css/estimate.css, public/js/estimate.js, estimate-math.js or plan-parse.js change
export const estNo = (e) => 'EST-' + (1000 + Number(e.id));
const DEFAULT_TERMS = `This estimate covers only the pieces and services listed above.
The deposit holds your pieces and lets us buy what we need to source. The rest is due on delivery day. Monthly services are billed at the start of each month.
Plants are living and one of a kind, so a sourced plant may differ a little in height or shape. We will ask before swapping any piece for a different one.
Any change to this plan or its price is agreed in writing first.
If you cancel before we have bought or reserved anything for you, we return the deposit in full. After that, we return whatever has not been spent on your project.
Please look everything over on delivery day. Once pieces are placed and accepted, sales are final.
Drilling, ceiling or wall anchoring, electrical work, irrigation and planting in the ground are not included.
Rented pieces remain the property of OC Plants.`;

let ready = false;
async function ensure(db) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS estimates (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, status TEXT NOT NULL DEFAULT 'draft', rev INTEGER NOT NULL DEFAULT 1,
      customer_name TEXT, customer_phone TEXT, customer_email TEXT, customer_city TEXT, valid_until TEXT, doc TEXT NOT NULL DEFAULT '{}', change_request TEXT, change_requested_at TEXT,
      sent_at TEXT, viewed_at TEXT, approved TEXT, approved_name TEXT, approved_at TEXT, approved_ip TEXT, approved_ua TEXT, approved_hash TEXT, history TEXT,
      deposit_status TEXT, deposit_method TEXT, deposit_paid REAL, deposit_paid_at TEXT, stripe_session TEXT, stripe_payment TEXT,
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')))`),
    db.prepare('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)'),
  ]);
  await ensureLead(db, 'estimates'); await ensureLead(db, 'inquiries'); await ensureLead(db, 'receipts');
  ready = true;
}
async function settings(db) {
  await ensure(db);
  const { results } = await db.prepare(`SELECT key, value FROM settings WHERE key LIKE 'estimate_%'`).all();
  const s = Object.fromEntries(results.map((r) => [r.key.slice(9), r.value]));
  return { zelle: s.zelle || '', zelle_name: s.zelle_name || '', deposit_pct: s.deposit_pct || '30', card_pct: s.card_pct || '3', terms: s.terms || DEFAULT_TERMS };
}
const hasStripe = (env) => !!env.STRIPE_SECRET_KEY;
const parse = (s, d) => { try { return JSON.parse(s) || d; } catch { return d; } };
const str = (v, n) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n);
const price = (v) => (v === '' || v == null || !isFinite(+v) ? null : Math.min(1e6, Math.max(0, r2(+v))));
const KEY = /^estimates\/[a-f0-9]{32}\.jpg$/;
const PHOTO = /^(estimates|plants|photos)\/[a-z0-9/-]+\.jpg$/;
const uid = (v) => (/^[a-z0-9]{4,16}$/.test(v || '') ? v : Math.random().toString(36).slice(2, 10));
const firstName = (s) => String(s || '').trim().split(/\s+/)[0] || 'there';
const smsPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? '+1' + d : d ? '+' + d : ''; };
const longDate = (d) => (d ? new Date(d.length > 10 ? d.replace(' ', 'T') + 'Z' : d + 'T19:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' }) : '');
const longTime = (d) => (d ? new Date(d.replace(' ', 'T') + 'Z').toLocaleString('en-US', { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' }) + ' Pacific' : '');
const pacificToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' }[c]));
const isAdmin = (c) => checkSession(c.env.SESSION_SECRET || (c.env.ADMIN_PASSWORD ? 'ocp-session:' + c.env.ADMIN_PASSWORD : ''), getCookie(c, 'ocp_admin'));

// Everything the editor sends is rebuilt field by field, so nothing unexpected is stored.
const pct = (v) => Math.round(Math.min(100, Math.max(0, num(v))) * 10) / 10;
const cleanPins = (m) => (Array.isArray(m.pins) && m.pins.length ? { pins: m.pins.slice(0, 80).map((p) => ({ no: str(p?.no, 6), x: pct(p?.x), y: pct(p?.y) })).filter((p) => p.no), pd: Math.min(20, pct(m.pd)) } : {});
const cleanMedia = (list, max) => (Array.isArray(list) ? list : []).filter((m) => m && KEY.test(m.key)).slice(0, max)
  .map((m) => ({ key: m.key, w: Math.round(num(m.w)) || null, h: Math.round(num(m.h)) || null, caption: str(m.caption, 160), show: m.show === true, ...cleanPins(m) }));

function cleanDoc(d) {
  d = d && typeof d === 'object' ? d : {};
  return {
    title: str(d.title, 120), subtitle: str(d.subtitle, 160), intro: str(d.intro, 2000), terms: str(d.terms, 6000), memo: str(d.memo, 4000),
    deposit_pct: Math.min(100, Math.max(0, num(d.deposit_pct))), deposit_amount: price(d.deposit_amount), card_on: d.card_on !== false, card_pct: Math.min(10, Math.max(0, num(d.card_pct))),
    discount: price(d.discount), discount_pct: Math.min(100, Math.max(0, num(d.discount_pct))), tax_rate: Math.min(20, Math.max(0, num(d.tax_rate))), delivery_fee: price(d.delivery_fee),
    plan: cleanMedia(d.plan, 40),
    rooms: (Array.isArray(d.rooms) ? d.rooms : []).slice(0, 60).map((r) => ({
      id: uid(r.id), level: str(r.level, 60), name: str(r.name, 80), note: str(r.note, 1000), media: cleanMedia(r.media, 20),
      items: (Array.isArray(r.items) ? r.items : []).slice(0, 100).map((i) => ({
        id: uid(i.id), no: str(i.no, 6), kind: i.kind === 'service' ? 'service' : 'plant', billing: i.billing === 'month' ? 'month' : 'once',
        plant_id: Math.round(num(i.plant_id)) || null, name: str(i.name, 140), botanical: str(i.botanical, 120), detail: str(i.detail, 300), placement: str(i.placement, 300),
        photo: PHOTO.test(i.photo || '') ? i.photo : null, price: price(i.price), qty: Math.min(999, Math.max(1, Math.round(num(i.qty) || 1))), cost: price(i.cost), memo: str(i.memo, 400),
      })).filter((i) => i.name),
    })),
  };
}
// What the client may see. Costs, private notes and unticked images are left out here.
export function clientDoc(doc, cardOn) {
  const media = (l) => (l || []).filter((m) => m.show).map(({ key, w, h, caption, pins, pd }) => ({ key, w, h, caption, ...(pins ? { pins, pd } : {}) }));
  const t = calc(doc, { cardOn });
  return {
    title: doc.title, subtitle: doc.subtitle, intro: doc.intro, terms: doc.terms, tax_rate: doc.tax_rate, discount_pct: doc.discount_pct || null, deposit_pct: doc.deposit_amount > 0 ? null : doc.deposit_pct, plan: media(doc.plan),
    rooms: (doc.rooms || []).map((r, x) => ({ level: r.level, name: r.name, note: r.note, media: media(r.media), once: t.pct ? t.rooms[x].once : t.rooms[x].onceD, month: t.pct ? t.rooms[x].month : t.rooms[x].monthD,
      items: r.items.map((i) => { const u = cardUnit(i.price, t.pct); return { no: i.no, name: i.name, botanical: i.botanical, detail: i.detail, placement: i.placement, photo: i.photo, qty: i.qty, billing: i.billing, unit: u, line: r2(u * i.qty) }; }) }))
      .filter((r) => r.items.length || r.media.length),
    totals: { pct: t.pct, shown: t.shown, direct: t.direct, saving: t.saving, month: t.pct ? t.month.card : t.month.direct, monthDirect: t.month.direct, deposit: t.deposit },
  };
}
const cardOnFor = (env, doc) => hasStripe(env) && doc.card_on !== false;
// Fixed when an estimate is saved or sent, so connecting Stripe later never changes prices a client already has.
const cardLive = (env, doc) => hasStripe(env) && doc.card_live === true;

async function load(db, where, val) { await ensure(db); return db.prepare(`SELECT * FROM estimates WHERE ${where}=?`).bind(val).first(); }
const alert = (c, title, body, id, o = {}) => c.executionCtx.waitUntil(pushAlert(c.env, title, body, { path: '/admin/estimates/' + id, ...o }));
function mailMe(c, subject, text) {
  if (!c.env.MAILER || !c.env.CONTACT_EMAIL) return;
  c.executionCtx.waitUntil(c.env.MAILER.send({ from: { email: c.env.MAIL_FROM || 'website@ocplants.com', name: 'OC Plants Website' }, to: c.env.CONTACT_EMAIL, subject, text }).catch((e) => console.error('estimate email', e)));
}

// ---------- client page ----------
export async function publicEstimate(c) {
  c.header('Cache-Control', 'private, no-store'); c.header('X-Robots-Tag', 'noindex, nofollow');
  let e = await load(c.env.DB, 'token', c.req.param('token'));
  const admin = e ? await isAdmin(c) : false;
  if (!e || (e.status === 'draft' && !admin)) return c.text('This estimate is not available. Please ask us for a new link.', 404);
  if (c.req.query('paid') && e.stripe_session && e.deposit_status !== 'paid') { try { await settle(c, await stripe(c.env, 'GET', '/v1/checkout/sessions/' + e.stripe_session)); e = await load(c.env.DB, 'id', e.id); } catch (err) { console.error('stripe check', err); } }
  const doc = parse(e.doc, {}), done = e.status === 'approved';
  const d = done ? parse(e.approved, {}) : clientDoc(doc, cardLive(c.env, doc)), t = d.totals, s = await settings(c.env.DB), k = contact(c.env);
  const expired = !done && e.valid_until && e.valid_until < pacificToday();
  const msg = c.req.query('m');
  // Pictures open inside the page (estimate-view.js). Without JavaScript the numbers still jump to their piece in the list.
  const byNo = new Map(); d.rooms.forEach((r) => r.items.forEach((i) => { if (i.no && !byNo.has(i.no)) byNo.set(i.no, { ...i, room: r.name }); }));
  const anchored = new Set(), anchor = (no) => (no && !anchored.has(no) ? (anchored.add(no), `i-${no}`) : null), pinsOf = (m) => (m.pins || []).filter((p) => byNo.has(p.no));
  const fig = (m) => html`<figure><div class="e-frame" style="--r:${m.w && m.h ? (m.w / m.h).toFixed(4) : 1.33}" data-src="${img(m.key)}" data-cap="${m.caption || ''}"><a class="e-zoom" href="${img(m.key)}" aria-label="Enlarge ${m.caption || 'picture'}"><img src="${img(m.key)}" alt="${m.caption || ''}" loading="lazy"></a>${pinsOf(m).map((p) => html`<a class="e-pt" href="#i-${p.no}" data-no="${p.no}" style="left:${p.x}%;top:${p.y}%;--pd:${m.pd || 0}%" aria-label="${p.no}, ${byNo.get(p.no).name}">${p.no}</a>`)}</div>${m.caption ? html`<figcaption>${m.caption}</figcaption>` : ''}</figure>`;
  const order = (a, b) => (+a || 1e6) - (+b || 1e6), listed = new Set();
  const legend = (nos) => { const l = nos.filter((x) => !listed.has(x)).sort(order); l.forEach((x) => listed.add(x)); return l.length ? html`<ul class="e-legend">${l.map((x) => html`<li><a href="#i-${x}" data-no="${x}"><span class="e-pin">${x}</span><span>${byNo.get(x).name}<small>${byNo.get(x).room}</small></span></a></li>`)}</ul>` : ''; };
  const hasPins = [...d.plan, ...d.rooms.flatMap((r) => r.media)].some((m) => pinsOf(m).length), peek = Object.fromEntries([...byNo].map(([no, i]) => [no, { name: i.name, detail: i.detail, placement: i.placement, room: i.room, price: usd(i.line) + (i.billing === 'month' ? ' per month' : ''), photo: i.photo ? img(i.photo, 'sm') : '' }]));
  let level = null;
  const paidLine = e.deposit_status === 'paid' ? r2((e.deposit_method === 'Card' ? t.shown.total : t.direct.total) - num(e.deposit_paid)) : 0;
  return c.html(html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow">
<title>${d.title || 'Estimate'} · OC Plants</title><meta property="og:title" content="Your OC Plants estimate"><meta property="og:image" content="${k.url}/og.jpg">
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="stylesheet" href="/css/estimate.css?v=${V}"></head><body>
${e.status === 'draft' ? html`<p class="e-draft">Draft preview. Only you can see this page until you mark it ready to send.</p>` : ''}
<main class="e">
<header class="e-top"><a href="/"><img src="/logo.png" alt="OC Plants" width="72" height="72"></a><p>Estimate ${estNo(e)}<br>${longDate(e.sent_at || e.created_at)}${!done && e.valid_until ? html`<br>Valid until ${longDate(e.valid_until)}` : ''}</p></header>
${done ? html`<p class="e-ok" role="status"><b>Plan approved</b> by ${e.approved_name} on ${longDate(e.approved_at)}.${e.deposit_status === 'paid' ? ' Deposit received, thank you.' : ''}</p>` : ''}
${msg === 'updated' ? html`<p class="e-warn" role="alert">We updated this estimate while you had it open. Please look it over again before approving.</p>` : msg === 'changes' ? html`<p class="e-ok" role="status">Thank you. We have your notes and will send you an updated plan.</p>` : msg === 'name' ? html`<p class="e-warn" role="alert">Please type your full name and tick the box to approve.</p>` : ''}
<section class="e-hero"><h1>${d.title || 'Your plant plan'}</h1>${d.subtitle ? html`<p class="e-sub">${d.subtitle}</p>` : ''}${e.customer_name ? html`<p class="e-for">Prepared for ${e.customer_name}${e.customer_city ? ', ' + e.customer_city : ''}</p>` : ''}${d.intro ? html`<div class="e-intro">${d.intro.split(/\n{2,}/).map((p) => html`<p>${p}</p>`)}</div>` : ''}</section>
${d.plan.length ? html`<section class="e-plan"><h2>Layout plan</h2>${hasPins ? html`<p class="e-tip">Tap a number to see that plant. Tap a picture to make it bigger.</p>` : ''}${d.plan.map((m) => html`<div class="e-floor"><div class="e-figs">${fig(m)}</div>${legend(pinsOf(m).map((p) => p.no))}</div>`)}${d.plan.some((m) => pinsOf(m).length) ? '' : legend([...byNo.keys()])}</section>` : ''}
${d.rooms.map((r) => { const head = r.level && r.level !== level && r.level !== r.name; level = r.level || level; return html`${head ? html`<p class="e-level">${r.level}</p>` : ''}
<section class="e-room"><h2>${r.name}</h2>${r.note ? html`<p class="e-note">${r.note}</p>` : ''}
${r.media.length ? html`<div class="e-figs">${r.media.map(fig)}</div>` : ''}
${r.items.length ? html`<ul class="e-items">${r.items.map((i) => html`<li ${((x) => (x ? raw(`id="${x.replace(/[^\w-]/g, '')}"`) : ''))(anchor(i.no))}>${i.photo ? html`<img src="${img(i.photo, 'sm')}" alt="" width="60" height="75" loading="lazy">` : html`<span class="e-no">${i.no || ''}</span>`}
<div><strong>${i.photo && i.no ? html`<span class="e-pin">${i.no}</span> ` : ''}${i.name}</strong>${i.botanical ? html`<small>${raw(botanicalHtml(i.botanical))}</small>` : ''}${i.detail ? html`<small>${i.detail}</small>` : ''}${i.placement ? html`<small class="e-place">${i.placement}</small>` : ''}</div>
<b>${usd(i.line)}${i.billing === 'month' ? html`<small>per month</small>` : ''}${i.qty > 1 ? html`<small>${i.qty} × ${usd(i.unit)}</small>` : ''}</b></li>`)}</ul>
<p class="e-roomsum"><span>${r.name} total</span><b>${r.once || !r.month ? usd(r.once) : ''}${r.month ? html`${r.once ? ' + ' : ''}${usd(r.month)} per month` : ''}</b></p>` : ''}</section>`; })}
<section class="e-sum"><h2>Summary</h2><dl>
${d.rooms.filter((r) => r.once).map((r) => html`<div><dt>${r.name}</dt><dd>${usd(r.once)}</dd></div>`)}
${t.shown.discount ? html`<div><dt>Discount${d.discount_pct ? ` (${+d.discount_pct}%)` : ''}</dt><dd>−${usd(t.shown.discount)}</dd></div>` : ''}${t.shown.tax ? html`<div><dt>Sales tax (${+d.tax_rate}%)</dt><dd>${usd(t.shown.tax)}</dd></div>` : ''}${t.shown.delivery ? html`<div><dt>Delivery</dt><dd>${usd(t.shown.delivery)}</dd></div>` : ''}
<div class="e-total"><dt>Total</dt><dd>${usd(t.shown.total)}</dd></div>
${t.saving > 0 ? html`<div class="e-save"><dt>Zelle, cash or bank transfer discount</dt><dd>−${usd(t.saving)}</dd></div><div class="e-total"><dt>Total by Zelle, cash or bank</dt><dd>${usd(t.direct.total)}</dd></div>` : ''}
${t.month ? html`<div class="e-month"><dt>Monthly services</dt><dd>${usd(t.month)} per month${t.monthDirect < t.month ? html`<small>${usd(t.monthDirect)} by Zelle, cash or bank</small>` : ''}</dd></div>` : ''}
${t.deposit.direct > 0 ? html`<div class="e-dep"><dt>Deposit to get started${d.deposit_pct ? ` (${+d.deposit_pct}%)` : ''}</dt><dd>${usd(t.saving > 0 ? t.deposit.card : t.deposit.direct)}${t.saving > 0 ? html`<small>${usd(t.deposit.direct)} by Zelle or bank</small>` : ''}</dd></div>` : ''}
</dl></section>
${d.terms ? html`<section class="e-terms"><h2>Terms</h2><ol>${d.terms.split('\n').filter((x) => x.trim()).map((x) => html`<li>${x}</li>`)}</ol><p>Our <a href="/terms">terms of use</a> and <a href="/returns">returns policy</a> also apply. Where they differ, this estimate wins.</p></section>` : ''}
${done ? depositBlock(c.env, e, t, s, k, paidLine) : e.status === 'draft' ? html`<section class="e-approve"><h2>Approve this plan</h2><p>Your client's approval form appears here once you mark the estimate ready to send.</p></section>`
    : expired ? html`<section class="e-approve"><h2>This estimate has expired</h2><p>Plants and prices may have changed. Text us and we will refresh it for you.</p>${k.tel ? html`<a class="e-btn" href="sms:${k.tel}">Text ${k.telDisplay}</a>` : ''}</section>` : html`
<section class="e-approve" id="approve"><h2>Approve this plan</h2>
<form method="post" action="/e/${e.token}/approve"><input type="hidden" name="rev" value="${e.rev}">
<label class="e-tick"><input type="checkbox" name="agree" value="1" required><span>I approve this plan, its prices and the terms above. I agree to sign electronically, and typing my name counts as my signature.</span></label>
<label>Your full name<input name="name" autocomplete="name" required minlength="3" maxlength="120"></label><button class="e-btn">Approve plan</button></form>
<details><summary>Ask for a change instead</summary><form method="post" action="/e/${e.token}/changes"><label>What would you like changed?<textarea name="text" rows="4" required maxlength="2000"></textarea></label><button class="e-btn ghost">Send my notes</button></form></details></section>`}
<footer class="e-foot"><p>Questions? ${k.tel ? html`<a href="sms:${k.tel}">Text ${k.telDisplay}</a>` : ''}${k.email ? html` or <a href="mailto:${k.email}">${k.email}</a>` : ''}</p><p>OC Plants, North Tustin, California</p><button type="button" class="e-print" onclick="window.print()">Print or save as PDF</button>
${done ? html`<p class="e-record">Signed electronically by ${e.approved_name}, ${longTime(e.approved_at)}. Record ${String(e.approved_hash || '').slice(0, 16)}</p>` : ''}</footer>
</main>${!done && e.status === 'sent' && !expired ? html`<div class="e-bar"><span>Total <b>${usd(t.shown.total)}</b></span><a class="e-btn" href="#approve">Review and approve</a></div>` : ''}
<script type="application/json" id="e-items">${raw(JSON.stringify(peek).replace(/</g, '\\u003c'))}</script><script src="/js/estimate-view.js?v=${V}" defer></script>${!admin && e.status !== 'draft' ? html`<script>navigator.sendBeacon&&navigator.sendBeacon('/e/${e.token}/seen')</script>` : ''}</body></html>`);
}

function depositBlock(env, e, t, s, k, balance) {
  if (e.deposit_status === 'paid') return html`<section class="e-approve" id="deposit"><h2>Deposit received</h2><p>${usd(e.deposit_paid)} by ${e.deposit_method} on ${longDate(e.deposit_paid_at)}.</p>${balance > 0 ? html`<p>The remaining balance is ${usd(balance)}, due on delivery day.</p>` : ''}</section>`;
  if (!(t.deposit.direct > 0)) return html`<section class="e-approve" id="deposit"><h2>You're all set</h2><p>No deposit is needed. We will be in touch to arrange the next step.</p></section>`;
  if (e.deposit_status === 'processing') return html`<section class="e-approve" id="deposit"><h2>Your bank payment is on its way</h2><p>Bank transfers usually take a few business days. We will confirm as soon as it arrives.</p></section>`;
  const st = hasStripe(env), post = (path, label, cls = '') => html`<form method="post" action="/e/${e.token}/${path}"><button class="e-btn ${cls}">${label}</button></form>`;
  return html`<section class="e-approve" id="deposit"><h2>Pay your deposit</h2>
${s.zelle ? html`<div class="e-pay"><h3>Zelle <b>${usd(t.deposit.direct)}</b></h3><p>Send to <strong>${s.zelle}</strong>${s.zelle_name ? html` (${s.zelle_name})` : ''} and put <strong>${estNo(e)}</strong> in the memo.</p>${e.deposit_status === 'reported' ? html`<p class="e-ok">Thank you. We will confirm here once we see it.</p>` : post('zelle', 'I sent it by Zelle')}</div>` : ''}
${st ? html`<div class="e-pay"><h3>Bank transfer <b>${usd(t.deposit.direct)}</b></h3><p>Paid from your bank account on Stripe's secure page.</p>${post('pay/bank', 'Pay from my bank', 'ghost')}</div>` : ''}
${st && t.pct > 0 ? html`<div class="e-pay"><h3>Card <b>${usd(t.deposit.card)}</b></h3><p>Credit or debit card on Stripe's secure page.</p>${post('pay/card', 'Pay by card', 'ghost')}</div>` : ''}
${!s.zelle && !st ? html`<p>We will send you payment details shortly.</p>` : ''}${k.tel ? html`<p class="e-fine">Paying another way? <a href="sms:${k.tel}">Text us</a>.</p>` : ''}</section>`;
}

const sameSite = (c) => { const o = c.req.header('origin'); return !o || o === 'null' || o === new URL(c.req.url).origin; };
const back = (c, q = '', h = '') => c.redirect(`/e/${c.req.param('token')}${q}${h}`, 303);

export function registerEstimatePublic(app) {
  app.get('/e/:token', publicEstimate);
  app.post('/e/:token/seen', async (c) => {
    const e = await load(c.env.DB, 'token', c.req.param('token'));
    if (e && e.status !== 'draft' && !(await isAdmin(c))) {
      const r = await c.env.DB.prepare(`UPDATE estimates SET viewed_at=datetime('now') WHERE id=? AND viewed_at IS NULL`).bind(e.id).run();
      if (r.meta.changes) alert(c, `${estNo(e)} was opened`, 'Your client is looking at the estimate for the first time.', e.id, { priority: 'default' });
    }
    return c.body(null, 204);
  });
  app.post('/e/:token/approve', async (c) => {
    if (!sameSite(c)) return c.text('Bad origin', 403);
    const e = await load(c.env.DB, 'token', c.req.param('token')), f = await c.req.parseBody(), name = str(f.name, 120);
    if (!e || e.status === 'draft') return c.notFound();
    if (e.status === 'approved') return back(c, '', '#deposit');
    if (e.valid_until && e.valid_until < pacificToday()) return back(c);
    if (name.length < 3 || f.agree !== '1') return back(c, '?m=name', '#approve');
    if (Number(f.rev) !== e.rev) return back(c, '?m=updated');
    const doc = parse(e.doc, {}), snap = clientDoc(doc, cardLive(c.env, doc)), at = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const text = JSON.stringify(snap), hash = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode([estNo(e), e.rev, name, at, text].join('\n'))));
    const r = await c.env.DB.prepare(`UPDATE estimates SET status='approved', approved=?, approved_name=?, approved_at=?, approved_ip=?, approved_ua=?, approved_hash=?, change_request=NULL, updated_at=datetime('now') WHERE id=? AND status='sent' AND rev=?`)
      .bind(text, name, at, str(c.req.header('cf-connecting-ip'), 60), str(c.req.header('user-agent'), 300), hash, e.id, e.rev).run();
    if (!r.meta.changes) return back(c, '?m=updated');
    alert(c, `${estNo(e)} approved`, `Total ${usd(snap.totals.shown.total)}. Deposit ${usd(snap.totals.deposit.direct)}.`, e.id, { tags: 'white_check_mark', email: false });
    mailMe(c, `${estNo(e)} approved by ${name}`, `${name} approved ${estNo(e)} (${snap.title || 'plant plan'}) on ${longTime(at)}.\n\nTotal: ${usd(snap.totals.shown.total)}${snap.totals.saving > 0 ? ` (${usd(snap.totals.direct.total)} by Zelle, cash or bank)` : ''}\nDeposit: ${usd(snap.totals.deposit.direct)}\nRecord: ${hash}\n\n${contact(c.env).url}/admin/estimates/${e.id}`);
    return back(c, '', '#deposit');
  });
  app.post('/e/:token/changes', async (c) => {
    if (!sameSite(c)) return c.text('Bad origin', 403);
    const e = await load(c.env.DB, 'token', c.req.param('token')), text = str((await c.req.parseBody()).text, 2000);
    if (!e || e.status !== 'sent' || !text) return back(c);
    const r = await c.env.DB.prepare(`UPDATE estimates SET change_request=?, change_requested_at=datetime('now') WHERE id=? AND (change_requested_at IS NULL OR change_requested_at < datetime('now','-1 minute'))`).bind(text, e.id).run();
    if (r.meta.changes) { alert(c, `${estNo(e)}: changes requested`, 'Your client sent notes on the plan. Tap to read them.', e.id, { tags: 'pencil2', email: false }); mailMe(c, `${estNo(e)}: changes requested`, `${text}\n\n${contact(c.env).url}/admin/estimates/${e.id}`); }
    return back(c, '?m=changes');
  });
  app.post('/e/:token/zelle', async (c) => {
    if (!sameSite(c)) return c.text('Bad origin', 403);
    const e = await load(c.env.DB, 'token', c.req.param('token'));
    if (!e || e.status !== 'approved') return back(c);
    const r = await c.env.DB.prepare(`UPDATE estimates SET deposit_status='reported', deposit_method='Zelle' WHERE id=? AND deposit_status IS NULL`).bind(e.id).run();
    if (r.meta.changes) alert(c, `${estNo(e)}: Zelle deposit sent`, 'Your client says the deposit is on its way. Check your bank, then mark it received.', e.id, { tags: 'moneybag' });
    return back(c, '', '#deposit');
  });
  app.post('/e/:token/pay/:how', async (c) => {
    if (!sameSite(c)) return c.text('Bad origin', 403);
    const e = await load(c.env.DB, 'token', c.req.param('token')), card = c.req.param('how') === 'card';
    if (!e || e.status !== 'approved' || !hasStripe(c.env) || ['paid', 'processing'].includes(e.deposit_status)) return back(c, '', '#deposit');
    const t = parse(e.approved, {}).totals || {}, amount = Math.round(num(card ? t.deposit?.card : t.deposit?.direct) * 100);
    if (amount < 50 || (card && !(t.pct > 0))) return back(c, '', '#deposit');
    const url = `${contact(c.env).url}/e/${e.token}`;
    try {
      const s = await stripe(c.env, 'POST', '/v1/checkout/sessions', { mode: 'payment', 'payment_method_types[0]': card ? 'card' : 'us_bank_account', 'line_items[0][quantity]': 1, 'line_items[0][price_data][currency]': 'usd',
        'line_items[0][price_data][unit_amount]': amount, 'line_items[0][price_data][product_data][name]': `Deposit for ${estNo(e)}`, client_reference_id: estNo(e), 'metadata[estimate_id]': e.id, 'metadata[how]': card ? 'Card' : 'Bank transfer',
        'payment_intent_data[description]': `OC Plants deposit, ${estNo(e)}`, success_url: url + '?paid=1#deposit', cancel_url: url + '#deposit', ...(e.customer_email ? { customer_email: e.customer_email } : {}) });
      await c.env.DB.prepare('UPDATE estimates SET stripe_session=? WHERE id=?').bind(s.id, e.id).run();
      return c.redirect(s.url, 303);
    } catch (err) {
      console.error('stripe session', err); alert(c, `${estNo(e)}: payment page failed`, 'Stripe did not open for your client. ' + String(err.message || err).slice(0, 160), e.id);
      return c.text('The payment page could not open. Please go back and use Zelle, or text us.', 502);
    }
  });
  // Stripe tells us here when a payment lands (bank transfers take days). Every message must carry a valid signature.
  app.post('/stripe/webhook', async (c) => {
    const body = await c.req.text();
    if (!c.env.STRIPE_WEBHOOK_SECRET || !(await signed(c.env.STRIPE_WEBHOOK_SECRET, c.req.header('stripe-signature'), body))) return c.text('bad signature', 400);
    const ev = parse(body, {}), s = ev.data?.object;
    if (/^checkout\.session\.(completed|async_payment_succeeded|async_payment_failed)$/.test(ev.type || '') && s?.metadata?.estimate_id) await settle(c, s, ev.type.endsWith('failed'));
    return c.json({ received: true });
  });
}

async function stripe(env, method, path, params) {
  const res = await fetch('https://api.stripe.com' + path, { method, headers: { Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY, ...(params ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) }, body: params ? new URLSearchParams(params).toString() : undefined });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error?.message || 'Stripe ' + res.status);
  return j;
}
export async function signed(secret, header, body, now = Date.now() / 1000) {
  const parts = String(header || '').split(',').map((x) => x.split('=')), t = parts.find(([k]) => k === 't')?.[1];
  if (!t || Math.abs(now - +t) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const want = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`)));
  return parts.some(([k, v]) => { if (k !== 'v1' || !v || v.length !== want.length) return false; let d = 0; for (let i = 0; i < want.length; i++) d |= v.charCodeAt(i) ^ want.charCodeAt(i); return d === 0; });
}
async function settle(c, s, failed = false) {
  const db = c.env.DB, id = Number(s.metadata?.estimate_id), how = s.metadata?.how || 'Card', e = id ? await load(db, 'id', id) : null;
  if (!e) return;
  if (failed) { const r = await db.prepare(`UPDATE estimates SET deposit_status=NULL WHERE id=? AND deposit_status='processing'`).bind(id).run(); if (r.meta.changes) alert(c, `${estNo(e)}: bank payment failed`, 'The deposit did not go through. Your client can try again from the same link.', id); return; }
  if (s.payment_status === 'paid') {
    const r = await db.prepare(`UPDATE estimates SET deposit_status='paid', deposit_method=?, deposit_paid=?, deposit_paid_at=datetime('now'), stripe_payment=? WHERE id=? AND COALESCE(deposit_status,'')!='paid'`).bind(how, s.amount_total / 100, s.payment_intent || s.id, id).run();
    if (r.meta.changes) alert(c, `${estNo(e)}: deposit paid`, `${usd(s.amount_total / 100)} by ${how.toLowerCase()}.`, id, { tags: 'moneybag' });
    else if (e.stripe_payment !== (s.payment_intent || s.id)) alert(c, `${estNo(e)}: second payment`, 'A second deposit payment arrived. Check Stripe, you may need to refund one.', id);
  } else if (s.status === 'complete') await db.prepare(`UPDATE estimates SET deposit_status='processing', deposit_method=? WHERE id=? AND COALESCE(deposit_status,'') NOT IN ('paid','processing')`).bind(how, id).run();
}

// ---------- admin ----------
// A new draft estimate with your default terms and deposit. Also used by the plan studio (src/plans.js).
export async function createEstimate(db, d, customer) {
  await ensure(db);
  const s = await settings(db), until = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const doc = cleanDoc({ terms: s.terms, deposit_pct: s.deposit_pct, card_pct: s.card_pct, ...d });
  const r = await db.prepare('INSERT INTO estimates (token, doc, valid_until, customer_name) VALUES (?,?,?,?)').bind(newToken(), JSON.stringify(doc), until, str(customer, 120) || null).run();
  return r.meta.last_row_id;
}
const STATE = (e) => (e.deposit_status === 'paid' ? 'Deposit paid' : e.deposit_status === 'reported' ? 'Check for Zelle' : e.deposit_status === 'processing' ? 'Bank payment pending' : e.status === 'approved' ? 'Approved' : e.change_request ? 'Changes requested' : e.status === 'sent' ? (e.viewed_at ? 'Opened by client' : 'Sent') : 'Draft');
export function registerEstimates(admin, shell) {
  admin.use('/estimates*', async (c, next) => { await ensure(c.env.DB); return next(); });
  admin.get('/estimates', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT * FROM estimates ORDER BY updated_at DESC LIMIT 200').all();
    return shell(c, 'Estimates', html`<div class="a-head"><h1>Estimates</h1><form method="post" action="/admin/estimates"><button class="a-btn">+ New estimate</button></form></div>
<p class="a-muted"><a href="/admin/estimates/settings">Estimate settings</a> (Zelle details, default deposit, terms)</p>
${results.length ? html`<ul class="a-list">${results.map((e) => { const d = parse(e.doc, {}), t = e.status === 'approved' ? parse(e.approved, {}).totals : calc(d, { cardOn: cardLive(c.env, d) }); return html`<li><a class="a-item" href="/admin/estimates/${e.id}"><span><strong>${e.customer_name || d.title || 'Untitled'}</strong><small>${estNo(e)} · ${usd(t?.shown?.total)} · ${STATE(e)}</small></span></a></li>`; })}</ul>` : html`<p class="a-muted">No estimates yet. Start one, then import your plant design plan (PDF) or add rooms by hand.</p>`}`);
  });
  admin.get('/estimates/settings', async (c) => {
    const s = await settings(c.env.DB);
    return shell(c, 'Estimate settings', html`<div class="a-head"><a class="a-back" href="/admin/estimates">← Estimates</a></div>
<form class="a-card a-form" method="post" action="/admin/estimates/settings"><h2>Zelle</h2><label>Zelle phone or email<input name="zelle" value="${s.zelle}" autocomplete="off"></label><label>Name shown on that Zelle account<input name="zelle_name" value="${s.zelle_name}" autocomplete="off"></label>
<p class="a-muted">Clients only see this after they approve. Without it they're told you'll send payment details.</p>
<h2>Defaults for new estimates</h2><div class="a-row"><label>Deposit (%)<input name="deposit_pct" inputmode="decimal" value="${s.deposit_pct}"></label><label>Card pricing (%)<input name="card_pct" inputmode="decimal" value="${s.card_pct}"></label></div>
<p class="a-muted">Card pricing raises the prices clients see by this much, and gives it back as a discount for Zelle, cash or bank transfer. It only applies while Stripe is connected. Stripe is <b>${hasStripe(c.env) ? 'connected' : 'not connected'}</b>${hasStripe(c.env) && !c.env.STRIPE_WEBHOOK_SECRET ? ', but STRIPE_WEBHOOK_SECRET is missing, so bank transfers will not confirm by themselves' : ''}.</p>
<label>Terms, one per line<textarea name="terms" rows="16">${s.terms}</textarea></label><button class="a-btn">Save settings</button></form>`);
  });
  admin.post('/estimates/settings', async (c) => {
    const f = await c.req.parseBody(), rows = { zelle: str(f.zelle, 120), zelle_name: str(f.zelle_name, 120), deposit_pct: String(Math.min(100, Math.max(0, num(f.deposit_pct)))), card_pct: String(Math.min(10, Math.max(0, num(f.card_pct)))), terms: str(f.terms, 6000) };
    await c.env.DB.batch(Object.entries(rows).map(([k, v]) => c.env.DB.prepare('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('estimate_' + k, v)));
    return c.redirect('/admin/estimates/settings?saved=1', 303);
  });
  admin.post('/estimates', async (c) => c.redirect('/admin/estimates/' + (await createEstimate(c.env.DB, { title: 'Plant plan', rooms: [] })), 303));
  admin.get('/estimates/:id', async (c) => {
    const e = await load(c.env.DB, 'id', Number(c.req.param('id')));
    if (!e) return c.notFound();
    const doc = parse(e.doc, {}), url = `${contact(c.env).url}/e/${e.token}`, locked = e.status === 'approved', snap = locked ? parse(e.approved, {}) : null;
    const { results } = await c.env.DB.prepare(`SELECT * FROM plants WHERE status IN ('available','hidden') ORDER BY status, name`).all();
    const plants = results.map((p) => ({ id: p.id, name: p.name, botanical: p.botanical || '', price: p.price, height: p.height_in, vessel: p.vessel || '', photo: photosOf(p)[0] || null, cost: plantCost(p), draft: p.status === 'hidden' }));
    const data = { id: e.id, rev: e.rev, status: e.status, url, stripe: hasStripe(c.env), doc, plants, customer: { name: e.customer_name || '', phone: e.customer_phone || '', email: e.customer_email || '', city: e.customer_city || '' }, valid_until: e.valid_until || '' };
    const dep = snap?.totals?.deposit?.direct, ads = await listAds(c.env.DB);
    const leads = (await c.env.DB.prepare(`SELECT id, name, kind, created_at FROM inquiries WHERE spam IS NULL OR id=? ORDER BY created_at DESC LIMIT 60`).bind(e.inquiry_id || 0).all()).results;
    return shell(c, estNo(e), html`<div class="a-head"><a class="a-back" href="/admin/estimates">← Estimates</a><a class="a-link" href="${url}" target="_blank">Client view ↗</a></div>
<div class="es-top"><h1>${estNo(e)}</h1><span class="x-state ${e.status === 'draft' ? '' : 'on'}">${STATE(e)}</span></div>
${e.change_request ? html`<section class="a-card es-ask"><h2>Your client asked for changes</h2><p class="a-pre">${e.change_request}</p><p class="a-muted">Edit below, save, then send the link again.</p></section>` : ''}
${locked ? html`<section class="a-card"><h2>Approved</h2><p><strong>${e.approved_name}</strong> signed on ${longTime(e.approved_at)}.<br>Total ${usd(snap.totals.shown.total)}${snap.totals.saving > 0 ? ` (${usd(snap.totals.direct.total)} by Zelle, cash or bank)` : ''}, deposit ${usd(dep)}.</p>
${e.deposit_status === 'paid' ? html`<p>Deposit of <strong>${usd(e.deposit_paid)}</strong> received by ${e.deposit_method} on ${longDate(e.deposit_paid_at)}.</p>` : html`${e.deposit_status === 'reported' ? html`<p><strong>Your client says they sent it by Zelle.</strong> Check your bank before marking it received.</p>` : ''}
<form class="a-form" method="post" action="/admin/estimates/${e.id}/deposit"><div class="a-row"><label>Amount received ($)<input name="amount" inputmode="decimal" value="${dep}" required></label><label>Paid by<select name="method">${['Zelle', 'Cash', 'Check', 'Venmo', 'Bank transfer', 'Card'].map((m) => html`<option>${m}</option>`)}</select></label></div><button class="a-btn">Mark deposit received</button></form>`}
<p class="a-muted">The approved plan is locked. To change it, reopen it: your client will need to approve again, and this approval is kept on file.</p>
<form method="post" action="/admin/estimates/${e.id}/reopen" data-confirm="Reopen this estimate? Your client will need to approve the new version."><button class="a-btn ghost sm">Reopen for changes</button></form></section>` : ''}
<div id="es" ${locked ? raw('hidden') : ''}><p class="a-muted">Loading…</p></div>
<form class="a-card a-form" method="post" action="/admin/estimates/${e.id}/source"><h2>Where did this client come from?</h2>
<p class="a-muted">Private. The client never sees this. It carries over to the receipt, so the sale counts toward the right source and ad. Save the estimate above first if you changed it.</p>
<label>Their message, text or call<select name="inquiry_id"><option value="">Not linked</option>${leads.map((l) => html`<option value="${l.id}" ${l.id === e.inquiry_id ? raw('selected') : ''}>${l.name || 'No name'} · ${l.kind || 'message'} · ${pacificTime(l.created_at)}</option>`)}</select></label>
<p class="a-muted">Pick one and leave the source on "Not sure" to copy its source.</p>
${leadFields(e, ads)}<div class="a-actions"><button class="a-btn sm">Save source</button><a class="a-btn ghost sm" href="/admin/receipts/new?estimate=${e.id}">Make a receipt</a></div></form>
<div class="a-danger"><span></span>${locked && e.deposit_status === 'paid' ? '' : html`<form method="post" action="/admin/estimates/${e.id}/delete" data-confirm="Delete this estimate? The client's link will stop working."><button class="a-btn danger sm">Delete</button></form>`}</div>
<script type="application/json" id="es-data">${raw(JSON.stringify(data).replace(/</g, '\\u003c'))}</script>${locked ? '' : html`<script type="module" src="/js/estimate.js?v=${V}"></script>`}`);
  });
  admin.post('/estimates/:id/save', async (c) => {
    const id = Number(c.req.param('id')), b = await c.req.json().catch(() => null), e = await load(c.env.DB, 'id', id);
    if (!e || !b) return c.json({ error: 'not found' }, 404);
    if (e.status === 'approved') return c.json({ error: 'This plan was just approved, so it is locked. Reload the page.' }, 409);
    if (Number(b.rev) !== e.rev) return c.json({ error: 'This estimate was changed in another window. Reload the page first.' }, 409);
    const cu = b.customer || {}, next = cleanDoc(b.doc); next.card_live = cardOnFor(c.env, next);
    const doc = JSON.stringify(next);
    if (doc.length > 900000) return c.json({ error: 'This estimate is too large to save.' }, 413);
    const r = await c.env.DB.prepare(`UPDATE estimates SET doc=?, customer_name=?, customer_phone=?, customer_email=?, customer_city=?, valid_until=?, rev=rev+1, updated_at=datetime('now') WHERE id=? AND rev=? AND status!='approved'`)
      .bind(doc, str(cu.name, 120) || null, str(cu.phone, 40) || null, /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(str(cu.email, 160)) ? str(cu.email, 160) : null, str(cu.city, 80) || null, /^\d{4}-\d{2}-\d{2}$/.test(b.valid_until || '') ? b.valid_until : null, id, e.rev).run();
    return r.meta.changes ? c.json({ ok: true, rev: e.rev + 1 }) : c.json({ error: 'Not saved. Reload the page and try again.' }, 409);
  });
  admin.post('/estimates/:id/ready', async (c) => {
    const e = await load(c.env.DB, 'id', Number(c.req.param('id')));
    if (!e || e.status === 'approved') return c.json({ error: 'This estimate is locked.' }, 409);
    const doc = parse(e.doc, {}), t = calc(doc, { cardOn: cardOnFor(c.env, doc) });
    if (!(doc.rooms || []).some((r) => r.items.length)) return c.json({ error: 'Add at least one item first.' }, 400);
    if (t.missing) return c.json({ error: `${t.missing} item${t.missing > 1 ? 's have' : ' has'} no price yet.` }, 400);
    await c.env.DB.prepare(`UPDATE estimates SET status='sent', doc=?, sent_at=datetime('now'), change_request=NULL, change_requested_at=NULL, updated_at=datetime('now') WHERE id=?`).bind(JSON.stringify({ ...doc, card_live: cardOnFor(c.env, doc) }), e.id).run();
    const url = `${contact(c.env).url}/e/${e.token}`, hi = `Hi ${firstName(e.customer_name)},`;
    return c.json({ ok: true, url, phone: smsPhone(e.customer_phone), email: e.customer_email || '', sms: `${hi} here is your OC Plants estimate. You can look through each room, approve it and pay the deposit here: ${url}`,
      subject: `Your OC Plants estimate ${estNo(e)}`, body: `${hi}\n\nYour estimate is ready. It walks through the plan room by room, with every piece and price:\n\n${url}\n\nIf it looks right, you can approve it on that page. If you'd like something changed, there's a place to tell me, or just reply here.\n\nArash\nOC Plants\n${contact(c.env).telDisplay}` });
  });
  admin.post('/estimates/:id/deposit', async (c) => {
    const f = await c.req.parseBody(), id = Number(c.req.param('id')), a = price(f.amount);
    if (a > 0) await c.env.DB.prepare(`UPDATE estimates SET deposit_status='paid', deposit_method=?, deposit_paid=?, deposit_paid_at=datetime('now') WHERE id=? AND status='approved' AND COALESCE(deposit_status,'')!='paid'`).bind(str(f.method, 30) || 'Zelle', a, id).run();
    return c.redirect(`/admin/estimates/${id}?saved=1`, 303);
  });
  admin.post('/estimates/:id/source', async (c) => {
    const f = await c.req.parseBody(), id = Number(c.req.param('id')), db = c.env.DB, one = (k) => String(f[k] ?? '').trim();
    const lead = Number(one('inquiry_id')) ? await db.prepare('SELECT * FROM inquiries WHERE id=?').bind(Number(one('inquiry_id'))).first() : null;
    let v = readLead(one);
    if (lead && !v[0] && !v[2]) v = LEAD_COLS.map((k, x) => (k === 'lead_detail' ? v[x] : null) ?? lead[k] ?? null);
    await db.prepare(`UPDATE estimates SET inquiry_id=?, ${LEAD_COLS.map((k) => k + '=?').join(', ')} WHERE id=?`).bind(lead ? lead.id : null, ...v, id).run();
    return c.redirect(`/admin/estimates/${id}?saved=1`, 303);
  });
  admin.post('/estimates/:id/reopen', async (c) => {
    const e = await load(c.env.DB, 'id', Number(c.req.param('id')));
    if (e && e.status === 'approved') {
      const h = parse(e.history, []); h.push({ approved: parse(e.approved, null), name: e.approved_name, at: e.approved_at, ip: e.approved_ip, ua: e.approved_ua, hash: e.approved_hash, rev: e.rev, deposit: e.deposit_paid, deposit_method: e.deposit_method });
      await c.env.DB.prepare(`UPDATE estimates SET status='draft', history=?, approved=NULL, approved_name=NULL, approved_at=NULL, approved_ip=NULL, approved_ua=NULL, approved_hash=NULL, rev=rev+1, updated_at=datetime('now') WHERE id=? AND status='approved'`).bind(JSON.stringify(h), e.id).run();
    }
    return c.redirect('/admin/estimates/' + c.req.param('id'), 303);
  });
  admin.post('/estimates/:id/delete', async (c) => { await c.env.DB.prepare(`DELETE FROM estimates WHERE id=? AND NOT (status='approved' AND COALESCE(deposit_status,'')='paid')`).bind(Number(c.req.param('id'))).run(); return c.redirect('/admin/estimates', 303); });
  admin.post('/api/estimate-media', async (c) => {
    const key = c.req.query('key') || '';
    if (!/^estimates\/[a-f0-9]{32}(-sm)?\.jpg$/.test(key)) return c.json({ error: 'bad key' }, 400);
    const body = await c.req.arrayBuffer(), h = new Uint8Array(body.slice(0, 3));
    if (body.byteLength > 8 * 1024 * 1024 || h[0] !== 0xff || h[1] !== 0xd8) return c.json({ error: 'not a photo, or too large' }, 400);
    await c.env.PHOTOS.put(key, body, { httpMetadata: { contentType: 'image/jpeg', cacheControl: 'private, max-age=31536000, immutable' } });
    return c.json({ ok: true, key });
  });
}
