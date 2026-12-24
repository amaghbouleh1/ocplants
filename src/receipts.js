// Receipts & invoices: build one from one or more plants (plus custom lines), then text or email the
// customer a link to a branded receipt page with care instructions and a review link.
import { html, raw } from 'hono/html';
import { contact } from './layout.js';
import { careFor } from './care.js';
import { img, photosOf, today, botanicalHtml, plantCost } from './lib.js';
import { pingIndexNow } from './indexnow.js';
import { SITE } from './config.js';
import { addToList } from './subscribers.js';

const PAYMENT_METHODS = ['Zelle', 'Cash', 'Venmo', 'Apple Pay', 'Card', 'Check', 'Other'];
// Where a sale came from. Private: used on the receipt form and the Profit page, never on the customer's receipt.
export const LEAD_SOURCES = ['Facebook Marketplace', 'Instagram', 'Instagram ad', 'Google', 'Website', 'OfferUp', 'Nextdoor', 'Yelp', 'Referral', 'Repeat customer', 'In person', 'Other'];
const DEFAULT_THANKS = 'Thank you for giving one of our plants a home.';

// ---------- data helpers ----------
let tablesReady = false;
async function ensureTables(db) {
  if (tablesReady) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS receipts (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, kind TEXT NOT NULL DEFAULT 'receipt',
      customer_name TEXT, customer_phone TEXT, customer_email TEXT, customer_city TEXT, sale_date TEXT, payment_method TEXT,
      delivery_fee REAL DEFAULT 0, discount REAL DEFAULT 0, tax_rate REAL DEFAULT 0, note TEXT, sent_sms_at TEXT, sent_email_at TEXT, fulfillment TEXT, delivery_cost REAL,
      lead_source TEXT, lead_detail TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS receipt_items (id INTEGER PRIMARY KEY AUTOINCREMENT, receipt_id INTEGER NOT NULL, plant_id INTEGER,
      name TEXT NOT NULL, botanical TEXT, detail TEXT, photo TEXT, price REAL DEFAULT 0, qty INTEGER DEFAULT 1, care TEXT, position INTEGER DEFAULT 0, cost REAL)`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_receipt_items ON receipt_items(receipt_id)'),
    db.prepare('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)'),
  ]);
  tablesReady = true;
}

export async function getSettings(db) {
  await ensureTables(db);
  const { results } = await db.prepare(`SELECT key, value FROM settings WHERE key LIKE 'receipt_%'`).all();
  const s = Object.fromEntries(results.map((r) => [r.key.replace('receipt_', ''), r.value]));
  return { review_url: s.review_url || SITE.googleReview || '', tax_rate: s.tax_rate || '0', thanks: s.thanks || DEFAULT_THANKS, signature: s.signature || 'Arash, OC Plants' };
}

const n = (v) => (v === '' || v == null || isNaN(+v) ? 0 : +v);
const round2 = (x) => Math.round(x * 100) / 100;
export const usd = (x) => '$' + Number(x || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const receiptNo = (r) => 'OCP-' + (1000 + Number(r.id));

// Split a receipt-wide discount across its lines in proportion to each line's price (to the cent).
export function allocate(items, discount) {
  const gross = items.map((i) => round2(n(i.price) * (n(i.qty) || 1)));
  const sub = round2(gross.reduce((a, b) => a + b, 0));
  if (!(discount > 0) || !(sub > 0)) return gross.map(() => 0);
  const shares = gross.map((g) => Math.floor(((discount * g) / sub) * 100) / 100);
  let rem = Math.round((discount - shares.reduce((a, b) => a + b, 0)) * 100);
  const order = gross.map((g, i) => i).sort((a, b) => gross[b] - gross[a]);
  for (let k = 0; rem > 0; k = (k + 1) % order.length, rem--) shares[order[k]] = round2(shares[order[k]] + 0.01);
  return shares;
}

export function totals(r, items) {
  const subtotal = round2(items.reduce((s, i) => s + n(i.price) * (n(i.qty) || 1), 0));
  const discount = round2(Math.min(n(r.discount), subtotal));
  const tax = round2(((subtotal - discount) * n(r.tax_rate)) / 100);
  const delivery = round2(n(r.delivery_fee));
  const shares = allocate(items, discount);
  const lines = items.map((i, x) => { const gross = round2(n(i.price) * (n(i.qty) || 1)); return { gross, disc: shares[x], net: round2(gross - shares[x]) }; });
  return { subtotal, discount, tax, delivery, lines, total: round2(subtotal - discount + tax + delivery) };
}

function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...b)).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' }[c]));
}
const plantDetail = (p) => [p.height_in && `${+p.height_in}″`, p.vessel].filter(Boolean).join(' · ');
const fmtDate = (d) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '');
const smsPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? '+1' + d : d ? '+' + d : ''; };
const firstName = (s) => String(s || '').trim().split(/\s+/)[0] || 'there';

const sourceChips = (cur) => html`<div class="a-chips" role="radiogroup" aria-label="Where this sale came from">${LEAD_SOURCES.map((x) => html`<label><input type="radio" name="lead_source" value="${x}" ${x === cur ? raw('checked') : ''}><span>${x}</span></label>`)}<label><input type="radio" name="lead_source" value="" ${cur ? '' : raw('checked')}><span>Not sure</span></label></div>`;
const sourceDetail = (v) => html`<label>Which listing, ad or person? (optional)<input name="lead_detail" value="${v || ''}" maxlength="160" autocomplete="off" placeholder="e.g. Large Statement Plants listing"></label>`;
const readSource = (one) => [LEAD_SOURCES.includes(one('lead_source')) ? one('lead_source') : null, one('lead_detail').slice(0, 160) || null];

async function loadReceipt(db, where, val) {
  await ensureTables(db);
  const r = await db.prepare(`SELECT * FROM receipts WHERE ${where}=?`).bind(val).first();
  if (!r) return null;
  const { results } = await db.prepare('SELECT * FROM receipt_items WHERE receipt_id=? ORDER BY position, id').bind(r.id).all();
  return { r, items: results };
}

// Messages for text and email. Kept short for texting.
function messages(env, r, items, s) {
  const url = `${contact(env).url}/r/${r.token}`;
  const t = totals(r, items);
  const plural = items.filter((i) => i.plant_id).length > 1 ? 's' : '';
  const isInvoice = r.kind === 'invoice';
  const sms = isInvoice
    ? `Hi ${firstName(r.customer_name)}, here is your OC Plants invoice for ${usd(t.total)}: ${url}`
    : `Hi ${firstName(r.customer_name)}, thank you for choosing OC Plants! Here is your receipt with care instructions for your new plant${plural}: ${url}` +
      (s.review_url ? `\n\nIf you love it, a quick review would mean a lot to us: ${s.review_url}` : '');
  const lines = items.map((i, x) => `• ${i.name}${n(i.qty) > 1 ? ' × ' + i.qty : ''}: ${usd(t.lines[x].net)}${t.lines[x].disc ? ` (was ${usd(t.lines[x].gross)})` : ''}`).join('\n');
  const body = [
    `Hi ${firstName(r.customer_name)},`, '',
    isInvoice ? 'Here is your invoice from OC Plants.' : `${s.thanks}`, '',
    lines,
    t.discount ? `Discount applied: -${usd(t.discount)}` : null, t.tax ? `Sales tax: ${usd(t.tax)}` : null, t.delivery ? `Delivery: ${usd(t.delivery)}` : null,
    `Total: ${usd(t.total)}${isInvoice ? ' (due)' : r.payment_method ? ` (paid by ${r.payment_method})` : ''}`, '',
    `View your ${isInvoice ? 'invoice' : 'receipt'} and care instructions: ${url}`,
    !isInvoice && s.review_url ? `\nIf you are enjoying your plant${plural}, a short review would mean a lot: ${s.review_url}` : '',
    '', 'Questions anytime, just reply or text us.', '', s.signature, contact(env).telDisplay,
  ].filter((x) => x !== null).filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n');
  const subject = `Your OC Plants ${isInvoice ? 'invoice' : 'receipt'} ${receiptNo(r)}`;
  return { url, sms, subject, body };
}

// ---------- public receipt page ----------
export async function publicReceipt(c) {
  const data = await loadReceipt(c.env.DB, 'token', c.req.param('token'));
  if (!data) return c.text('Receipt not found', 404);
  const { r, items } = data;
  const s = await getSettings(c.env.DB);
  const k = contact(c.env);
  const t = totals(r, items);
  const isInvoice = r.kind === 'invoice';
  const label = isInvoice ? 'Invoice' : 'Receipt';
  const cared = items.filter((i) => i.care);
  c.header('Cache-Control', 'private, no-store');
  c.header('X-Robots-Tag', 'noindex, nofollow');
  return c.html(html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow"><title>${label} ${receiptNo(r)} · OC Plants</title>
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="stylesheet" href="/css/receipt.css?v=3">
</head><body>
<main class="rc">
  <header class="rc-top">
    <a href="/" class="rc-brand"><img src="/logo.png" alt="OC Plants" width="76" height="76"></a>
    <div class="rc-meta"><h1>${label}</h1><p>${receiptNo(r)}<br>${fmtDate(r.sale_date)}</p></div>
  </header>

  <section class="rc-to">
    ${r.customer_name ? html`<p><span>For</span>${r.customer_name}${r.customer_city ? html`<br><small>${r.customer_city}</small>` : ''}</p>` : ''}
    ${r.fulfillment ? html`<p><span>${r.fulfillment === 'delivery' ? 'Delivery' : 'Pickup'}</span>${r.fulfillment === 'delivery' ? 'Hand delivered' : 'North Tustin'}</p>` : ''}
    <p><span>${isInvoice ? 'Status' : 'Payment'}</span>${isInvoice ? 'Payment due' : `Paid${r.payment_method ? ' by ' + r.payment_method : ''}`}</p>
  </section>

  <ul class="rc-items">
    ${items.map((i, x) => html`<li>
      ${i.photo ? html`<img src="${img(i.photo, 'sm')}" alt="" width="64" height="80" loading="lazy">` : html`<span class="rc-noimg"></span>`}
      <div><strong>${i.name}</strong>${i.botanical ? html`<small class="rc-bot">${raw(botanicalHtml(i.botanical))}</small>` : ''}${i.detail ? html`<small>${i.detail}</small>` : ''}</div>
      <b>${n(i.qty) > 1 ? html`<small>${i.qty} × ${usd(i.price)}</small>` : ''}${t.lines[x].disc ? html`<s>${usd(t.lines[x].gross)}</s>` : ''}${usd(t.lines[x].net)}</b>
    </li>`)}
  </ul>

  <dl class="rc-totals">
    <div><dt>Subtotal</dt><dd>${usd(t.subtotal - t.discount)}</dd></div>
    ${t.discount ? html`<div class="rc-saved"><dt>You saved</dt><dd>${usd(t.discount)}</dd></div>` : ''}
    ${t.tax ? html`<div><dt>Sales tax (${n(r.tax_rate)}%)</dt><dd>${usd(t.tax)}</dd></div>` : ''}
    ${t.delivery ? html`<div><dt>Delivery</dt><dd>${usd(t.delivery)}</dd></div>` : ''}
    <div class="rc-total"><dt>${isInvoice ? 'Amount due' : 'Total paid'}</dt><dd>${usd(t.total)}</dd></div>
  </dl>
  ${r.note ? html`<p class="rc-note">${r.note}</p>` : ''}
  ${isInvoice ? '' : html`<p class="rc-thanks">${s.thanks}</p>`}

  ${cared.length ? html`<section class="rc-care">
    <h2>Caring for your ${cared.length > 1 ? 'plants' : 'plant'}</h2>
    ${cared.map((i) => html`<article><h3>${i.name}</h3><ul>${String(i.care).split('\n').filter((l) => l.trim()).map((l) => {
      const m = l.match(/^(Light|Water):\s*(.*)$/);
      return m ? html`<li><b>${m[1]}</b> ${m[2]}</li>` : html`<li>${l}</li>`;
    })}</ul></article>`)}
  </section>` : ''}

  ${s.review_url && !isInvoice ? html`<section class="rc-review">
    <h2>Enjoying your ${items.filter((i) => i.plant_id).length > 1 ? 'plants' : 'plant'}?</h2>
    <p>A short review helps other people in Orange County find us. It takes about a minute.</p>
    <a class="rc-btn" href="${s.review_url}" target="_blank" rel="noopener">Leave a review</a>
  </section>` : ''}

  <footer class="rc-foot">
    <p>Questions about your plant? Text a photo anytime.</p>
    <p>${k.telDisplay ? html`<a href="sms:${k.tel}">${k.telDisplay}</a> · ` : ''}${k.email ? html`<a href="mailto:${k.email}">${k.email}</a> · ` : ''}<a href="/">ocplants.com</a>${SITE.instagram ? html` · <a href="${SITE.instagram}" target="_blank" rel="noopener">Instagram ${SITE.instagramHandle}</a>` : ''}</p>
    <button class="rc-print" onclick="window.print()">Print or save as PDF</button>
  </footer>
</main>
</body></html>`);
}

// ---------- admin ----------
export function registerReceipts(admin, shell) {
  admin.use('/receipts*', async (c, next) => { await ensureTables(c.env.DB); return next(); });

  admin.get('/receipts', async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT r.*, (SELECT COALESCE(SUM(price*qty),0) FROM receipt_items WHERE receipt_id=r.id) items_total,
       (SELECT GROUP_CONCAT(name, ', ') FROM receipt_items WHERE receipt_id=r.id) item_names
       FROM receipts r ORDER BY r.sale_date DESC, r.id DESC LIMIT 300`).all();
    return shell(c, 'Receipts', html`
<div class="a-head"><h1>Receipts</h1><a class="a-btn" href="/admin/receipts/new">+ New receipt</a></div>
<p class="a-muted"><a href="/admin/receipts/settings">Receipt settings</a> (review link, default tax, thank-you note)</p>
${results.length ? '' : html`<p class="a-muted">No receipts yet. Create one after a sale, or from a plant's page.</p>`}
<ul class="a-list">${results.map((r) => {
      const t = totals(r, [{ price: r.items_total, qty: 1 }]);
      return html`<li><a class="a-item" href="/admin/receipts/${r.id}"><span>
  <strong>${r.customer_name || 'No name'} · ${usd(t.total)}</strong>
  <small>${receiptNo(r)} · ${fmtDate(r.sale_date)} · ${r.kind === 'invoice' ? 'Invoice (due)' : 'Paid'}${r.sent_sms_at ? ' · texted' : ''}${r.sent_email_at ? ' · emailed' : ''} · ${r.lead_source || html`<b>source not set</b>`}</small>
  <small>${r.item_names || ''}</small></span></a></li>`;
    })}</ul>`);
  });

  // ----- settings -----
  admin.get('/receipts/settings', async (c) => {
    const s = await getSettings(c.env.DB);
    return shell(c, 'Receipt settings', html`
<div class="a-head"><a class="a-back" href="/admin/receipts">← Receipts</a></div>
<form class="a-form" method="post" action="/admin/receipts/settings">
  <section class="a-card"><h2>Receipt settings</h2>
    <label>Review link<input name="review_url" type="url" value="${s.review_url}" placeholder="https://g.page/r/…/review"></label>
    <p class="a-muted">Google: open your Business Profile (search "OC Plants" while signed in) → <b>Ask for reviews</b> → copy the link. Leave empty to hide the review button.</p>
    <label>Default sales tax (%)<input name="tax_rate" inputmode="decimal" value="${s.tax_rate}"></label>
    <p class="a-muted">Used as the starting value on new receipts. Leave at 0 if you don't collect sales tax.</p>
    <label>Thank-you line<input name="thanks" value="${s.thanks}"></label>
    <label>Email sign-off<input name="signature" value="${s.signature}"></label>
  </section>
  <div class="a-save"><button class="a-btn">Save settings</button></div>
</form>`);
  });
  admin.post('/receipts/settings', async (c) => {
    const f = await c.req.parseBody();
    const v = (k) => String(f[k] || '').trim().slice(0, 500);
    const review = /^https:\/\/\S+$/.test(v('review_url')) ? v('review_url') : '';
    const rows = { review_url: review, tax_rate: String(n(v('tax_rate'))), thanks: v('thanks') || DEFAULT_THANKS, signature: v('signature') || 'Arash, OC Plants' };
    await c.env.DB.batch(Object.entries(rows).map(([k, val]) => c.env.DB.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').bind('receipt_' + k, val)));
    return c.redirect('/admin/receipts?saved=1', 303);
  });

  // ----- form (new + edit) -----
  async function form(c, r = null, items = []) {
    const s = await getSettings(c.env.DB);
    const pre = Number(c.req.query('plant')) || 0;
    const onReceipt = new Set(items.map((i) => i.plant_id).filter(Boolean));
    const { results: plants } = await c.env.DB.prepare(`SELECT id, name, price, status, photos, height_in, vessel FROM plants WHERE status != 'hidden' ORDER BY status='sold', updated_at DESC`).all();
    const pickable = plants.filter((p) => !onReceipt.has(p.id));
    const row = (p) => html`<label class="r-pick">
      <input type="checkbox" name="add_plant" value="${p.id}" ${p.id === pre ? raw('checked') : ''}>
      ${photosOf(p)[0] ? html`<img src="${img(photosOf(p)[0], 'sm')}" alt="">` : html`<span class="a-noimg"></span>`}
      <span><strong>${p.name}</strong><small>${[plantDetail(p), p.status === 'sold' ? 'sold' : ''].filter(Boolean).join(' · ')}</small></span>
      <span class="r-price">$<input name="add_price_${p.id}" inputmode="decimal" value="${p.price ?? ''}" aria-label="Price for ${p.name}"></span>
    </label>`;
    const avail = pickable.filter((p) => p.status === 'available'), sold = pickable.filter((p) => p.status !== 'available');
    const preSold = sold.some((p) => p.id === pre);
    const v = r || { kind: 'receipt', sale_date: today(), tax_rate: s.tax_rate, payment_method: 'Zelle', delivery_fee: 0, discount: 0 };
    const opt = (val, cur, label = val) => html`<option value="${val}" ${val === cur ? raw('selected') : ''}>${label}</option>`;
    return shell(c, r ? 'Edit ' + receiptNo(r) : 'New receipt', html`
<div class="a-head"><a class="a-back" href="${r ? '/admin/receipts/' + r.id : '/admin/receipts'}">← ${r ? receiptNo(r) : 'Receipts'}</a></div>
<form class="a-form" method="post" action="${r ? '/admin/receipts/' + r.id : '/admin/receipts'}">
  ${items.length ? html`<section class="a-card"><h2>On this ${v.kind}</h2>
    <input type="hidden" name="li_count" value="${items.length}">
    ${items.map((i, x) => html`<div class="r-line">
      <input type="hidden" name="li_${x}_id" value="${i.id}">
      <div class="r-line-head"><strong>${i.name}</strong><label class="a-check"><input type="checkbox" name="li_${x}_remove" value="1"> Remove</label></div>
      <div class="a-row r-3"><label>Price ($)<input name="li_${x}_price" inputmode="decimal" value="${i.price}"></label><label>Qty<input name="li_${x}_qty" inputmode="numeric" value="${i.qty || 1}"></label><label>Your cost ($)<input name="li_${x}_cost" inputmode="decimal" value="${i.cost ?? ''}" placeholder="private"></label></div>
      <label>Name on receipt<input name="li_${x}_name" value="${i.name}"></label>
      <details><summary>Care instructions</summary><textarea name="li_${x}_care" rows="6">${i.care || ''}</textarea></details>
    </div>`)}
  </section>` : ''}

  <section class="a-card"><h2>${items.length ? 'Add plants' : 'Plants sold'}</h2>
    <p class="a-muted">Tick every plant in this sale. Adjust the price if you agreed on a different one.</p>
    <div class="r-picks">${avail.map(row)}</div>
    ${avail.length ? '' : html`<p class="a-muted">No available plants.</p>`}
    ${sold.length ? html`<details ${preSold ? raw('open') : ''}><summary>Sold plants (${sold.length})</summary><div class="r-picks">${sold.map(row)}</div></details>` : ''}
    <label class="a-check"><input type="checkbox" name="mark_sold" value="1" checked> Mark these plants as sold on the website</label>
  </section>

  <section class="a-card"><h2>Other items</h2>
    <p class="a-muted">Optional: custom pieces, pots, installation and so on. Cost is private, for profit tracking.</p>
    ${[0, 1].map((j) => html`<div class="r-custom"><input name="cx_${j}_name" placeholder="Description" aria-label="Item description"><input name="cx_${j}_price" inputmode="decimal" placeholder="Price" aria-label="Item price"><input name="cx_${j}_cost" inputmode="decimal" placeholder="Cost" aria-label="Your cost (private)"></div>`)}
  </section>

  <section class="a-card"><h2>Customer</h2>
    <label>Name<input name="customer_name" value="${v.customer_name || ''}" autocomplete="off"></label>
    <div class="a-row">
      <label>Mobile (for texting)<input name="customer_phone" type="tel" inputmode="tel" value="${v.customer_phone || ''}"></label>
      <label>Email<input name="customer_email" type="email" value="${v.customer_email || ''}"></label>
    </div>
    <label>City<input name="customer_city" value="${v.customer_city || ''}" placeholder="Irvine"></label>
  </section>

  <section class="a-card"><h2>Where did this sale come from?</h2>
    <p class="a-muted">Private. The customer never sees this.</p>
    ${sourceChips(v.lead_source)}
    ${sourceDetail(v.lead_detail)}
  </section>

  <section class="a-card"><h2>Payment</h2>
    <div class="a-row">
      <label>Type<select name="kind">${opt('receipt', v.kind, 'Receipt (paid)')}${opt('invoice', v.kind, 'Invoice (payment due)')}</select></label>
      <label>Date<input type="date" name="sale_date" value="${v.sale_date || today()}"></label>
    </div>
    <div class="a-row">
      <label>Paid by<select name="payment_method"><option value="">—</option>${PAYMENT_METHODS.map((m) => opt(m, v.payment_method))}</select></label>
      <label>Pickup or delivery<select name="fulfillment">${opt('pickup', v.fulfillment || 'pickup', 'Pickup')}${opt('delivery', v.fulfillment, 'Delivery')}</select></label>
    </div>
    <div class="a-row">
      <label>Delivery fee charged ($)<input name="delivery_fee" inputmode="decimal" value="${v.delivery_fee || ''}"></label>
      <label>Your delivery cost ($)<input name="delivery_cost" inputmode="decimal" value="${v.delivery_cost ?? ''}" placeholder="private: gas, helper"></label>
    </div>
    <div class="a-row">
      <label>Discount ($, whole sale)<input name="discount" inputmode="decimal" value="${v.discount || ''}"></label>
      <label>Sales tax (%)<input name="tax_rate" inputmode="decimal" value="${v.tax_rate ?? s.tax_rate}"></label>
    </div>
    <p class="a-muted">A discount is split across the items in proportion to their prices, so each plant's profit stays accurate.</p>
    <label>Note on receipt (optional)<textarea name="note" rows="2" placeholder="e.g. Delivered and placed in the living room">${v.note || ''}</textarea></label>
  </section>
  <div class="a-save"><button class="a-btn">${r ? 'Save receipt' : 'Create receipt'}</button></div>
</form>`);
  }

  async function save(c, id = 0) {
    const db = c.env.DB;
    const f = await c.req.parseBody({ all: true });
    const one = (k) => String(Array.isArray(f[k]) ? f[k][0] : f[k] ?? '').trim();
    const items = [];
    // existing lines
    for (let x = 0; x < Math.min(n(one('li_count')), 100); x++) {
      if (one(`li_${x}_remove`)) continue;
      items.push({ id: n(one(`li_${x}_id`)), name: one(`li_${x}_name`).slice(0, 140), price: round2(n(one(`li_${x}_price`))), qty: Math.max(1, Math.round(n(one(`li_${x}_qty`)) || 1)), care: one(`li_${x}_care`).slice(0, 3000), cost: one(`li_${x}_cost`) === '' ? null : round2(n(one(`li_${x}_cost`))) });
    }
    const keepOld = id ? (await db.prepare('SELECT * FROM receipt_items WHERE receipt_id=?').bind(id).all()).results : [];
    const kept = items.map((i) => { const o = keepOld.find((x) => x.id === i.id); return o ? { ...o, ...i, name: i.name || o.name } : null; }).filter(Boolean);
    // added plants
    const addIds = [].concat(f.add_plant || []).map(Number).filter(Boolean).slice(0, 50);
    const added = [];
    for (const pid of addIds) {
      const p = await db.prepare('SELECT * FROM plants WHERE id=?').bind(pid).first();
      if (!p) continue;
      const price = one(`add_price_${pid}`) === '' ? n(p.price) : n(one(`add_price_${pid}`));
      added.push({ plant_id: p.id, name: p.name, botanical: p.botanical, detail: plantDetail(p), photo: photosOf(p)[0] || null, price: round2(price), qty: 1, care: careFor(p), cost: plantCost(p), slug: p.slug, status: p.status });
    }
    // custom lines
    const custom = [0, 1].map((j) => ({ name: one(`cx_${j}_name`).slice(0, 140), price: round2(n(one(`cx_${j}_price`))), cost: one(`cx_${j}_cost`) === '' ? null : round2(n(one(`cx_${j}_cost`))) })).filter((x) => x.name)
      .map((x) => ({ plant_id: null, name: x.name, price: x.price, qty: 1, care: null, cost: x.cost }));
    const all = [...kept, ...added, ...custom];
    if (!all.length) return { error: 'Add at least one plant or item.' };

    const kind = one('kind') === 'invoice' ? 'invoice' : 'receipt';
    const vals = [kind, one('customer_name').slice(0, 120) || null, one('customer_phone').slice(0, 40) || null, one('customer_email').slice(0, 160) || null,
      one('customer_city').slice(0, 80) || null, /^\d{4}-\d{2}-\d{2}$/.test(one('sale_date')) ? one('sale_date') : today(),
      PAYMENT_METHODS.includes(one('payment_method')) ? one('payment_method') : null,
      round2(n(one('delivery_fee'))), round2(n(one('discount'))), Math.min(20, Math.max(0, n(one('tax_rate')))), one('note').slice(0, 1000) || null,
      one('fulfillment') === 'delivery' || n(one('delivery_fee')) > 0 ? 'delivery' : 'pickup', one('delivery_cost') === '' ? null : round2(n(one('delivery_cost'))), ...readSource(one)];
    const cols = 'kind, customer_name, customer_phone, customer_email, customer_city, sale_date, payment_method, delivery_fee, discount, tax_rate, note, fulfillment, delivery_cost, lead_source, lead_detail';
    if (id) {
      await db.prepare(`UPDATE receipts SET ${cols.split(', ').map((x) => x + '=?').join(', ')}, updated_at=datetime('now') WHERE id=?`).bind(...vals, id).run();
    } else {
      const res = await db.prepare(`INSERT INTO receipts (token, ${cols}) VALUES (?, ${vals.map(() => '?').join(',')})`).bind(newToken(), ...vals).run();
      id = res.meta.last_row_id;
    }
    if (kind === 'receipt') await addToList(db, one('customer_email'), 'customer'); // buyers join the new-arrivals list
    const stmts = [db.prepare('DELETE FROM receipt_items WHERE receipt_id=?').bind(id)];
    all.forEach((i, pos) => stmts.push(db.prepare('INSERT INTO receipt_items (receipt_id, plant_id, name, botanical, detail, photo, price, qty, care, position, cost) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id, i.plant_id || null, i.name, i.botanical || null, i.detail || null, i.photo || null, i.price, i.qty || 1, i.care || null, pos, i.cost ?? null)));
    // Mark newly added plants as sold so they leave the shop.
    const toSell = one('mark_sold') ? added.filter((p) => p.status === 'available') : [];
    toSell.forEach((p) => stmts.push(db.prepare(`UPDATE plants SET status='sold', sold_at=?, updated_at=datetime('now') WHERE id=?`).bind(today(), p.plant_id)));
    await db.batch(stmts);
    if (toSell.length) c.executionCtx.waitUntil(pingIndexNow(c.env, [...toSell.map((p) => '/plants/' + p.slug), '/', '/shop', '/collected']));
    return { id };
  }

  admin.get('/receipts/new', (c) => form(c));
  admin.post('/receipts', async (c) => {
    const out = await save(c);
    return out.error ? c.text(out.error + ' Go back and tick a plant.', 400) : c.redirect(`/admin/receipts/${out.id}?created=1`, 303);
  });
  admin.get('/receipts/:id/edit', async (c) => {
    const d = await loadReceipt(c.env.DB, 'id', Number(c.req.param('id')));
    return d ? form(c, d.r, d.items) : c.notFound();
  });
  admin.post('/receipts/:id', async (c) => {
    const id = Number(c.req.param('id'));
    if (!(await c.env.DB.prepare('SELECT 1 FROM receipts WHERE id=?').bind(id).first())) return c.notFound();
    const out = await save(c, id);
    return out.error ? c.text(out.error, 400) : c.redirect(`/admin/receipts/${id}?saved=1`, 303);
  });

  // ----- view + send -----
  admin.get('/receipts/:id', async (c) => {
    const d = await loadReceipt(c.env.DB, 'id', Number(c.req.param('id')));
    if (!d) return c.notFound();
    const { r, items } = d;
    const s = await getSettings(c.env.DB);
    const m = messages(c.env, r, items, s);
    const t = totals(r, items);
    const phone = smsPhone(r.customer_phone);
    const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.customer_email || '') ? r.customer_email : '';
    const smsHref = `sms:${phone}?&body=${encodeURIComponent(m.sms)}`;
    const mailHref = `mailto:${email}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;
    return shell(c, receiptNo(r), html`
<div class="a-head"><a class="a-back" href="/admin/receipts">← Receipts</a><a class="a-link" href="/admin/receipts/${r.id}/edit">Edit</a></div>
${c.req.query('created') ? html`<p class="a-note">Receipt created. Send it below.</p>` : ''}
<section class="a-card">
  <h2>${r.kind === 'invoice' ? 'Invoice' : 'Receipt'} ${receiptNo(r)}</h2>
  <p><strong>${r.customer_name || 'No name'}</strong><br><small class="a-muted">${[r.customer_phone, r.customer_email, r.customer_city].filter(Boolean).join(' · ')}</small></p>
  <ul class="r-sum">${items.map((i, x) => html`<li><span>${i.name}${n(i.qty) > 1 ? ' × ' + i.qty : ''}${t.lines[x].disc ? html`<small class="a-muted"> (${usd(t.lines[x].gross)} − ${usd(t.lines[x].disc)} discount)</small>` : ''}</span><b>${usd(t.lines[x].net)}</b></li>`)}
    ${t.discount ? html`<li><span class="a-muted">Discount ${usd(t.discount)}, split across items by price</span><b></b></li>` : ''}${t.tax ? html`<li><span>Tax</span><b>${usd(t.tax)}</b></li>` : ''}${t.delivery ? html`<li><span>Delivery</span><b>${usd(t.delivery)}</b></li>` : ''}
    <li class="r-sum-total"><span>${r.kind === 'invoice' ? 'Due' : 'Total'}${r.payment_method && r.kind !== 'invoice' ? ' · ' + r.payment_method : ''}</span><b>${usd(t.total)}</b></li></ul>
  ${(() => {
    const cost = round2(items.reduce((s2, i) => s2 + n(i.cost) * (n(i.qty) || 1), 0) + n(r.delivery_cost));
    const revenue = round2(t.subtotal - t.discount + t.delivery), profit = round2(revenue - cost);
    const missing = items.filter((i) => i.cost == null).length;
    return html`<div class="r-profit"><span>Your profit (private)</span><b>${usd(profit)}</b><small>${usd(revenue)} before tax − ${usd(cost)} cost${n(r.delivery_cost) ? ` (incl. ${usd(r.delivery_cost)} delivery)` : ''}${revenue > 0 ? ` · ${Math.round((profit / revenue) * 100)}% margin` : ''}${missing ? ` · ${missing} line${missing > 1 ? 's have' : ' has'} no cost (edit to add)` : ''}</small>
      ${items.length > 1 ? html`<ul class="r-lines">${items.map((i, x) => html`<li><span>${i.name}</span><span>${usd(t.lines[x].net)} − ${i.cost == null ? '?' : usd(n(i.cost) * (n(i.qty) || 1))} = <b>${i.cost == null ? '—' : usd(t.lines[x].net - n(i.cost) * (n(i.qty) || 1))}</b></span></li>`)}${t.delivery || n(r.delivery_cost) ? html`<li><span>Delivery</span><span>${usd(t.delivery)} − ${usd(r.delivery_cost)} = <b>${usd(t.delivery - n(r.delivery_cost))}</b></span></li>` : ''}</ul>` : ''}</div>`;
  })()}
  <a class="a-btn ghost sm" href="${m.url}" target="_blank">View customer receipt ↗</a>
</section>

<form class="a-card a-form" method="post" action="/admin/receipts/${r.id}/source"><h2>Where did this sale come from?</h2>
  <p class="a-muted">${r.lead_source ? html`Saved as <b>${r.lead_source}</b>. ` : ''}Private. The customer never sees this.</p>
  ${sourceChips(r.lead_source)}
  ${sourceDetail(r.lead_detail)}
  <button class="a-btn sm">Save source</button></form>

<section class="a-card"><h2>Send</h2>
  ${!s.review_url ? html`<p class="a-muted">Tip: add your Google review link in <a href="/admin/receipts/settings">receipt settings</a> so it's included.</p>` : ''}
  <div class="r-send">
    <a class="a-btn" data-sent="sms" href="${smsHref}">Text receipt${phone ? '' : ' (choose contact)'}</a>
    <a class="a-btn ghost" data-sent="email" href="${mailHref}">Email receipt${email ? '' : ' (add address)'}</a>
    <button class="a-btn ghost" type="button" id="r-share">Share…</button>
    <button class="a-btn ghost" type="button" id="r-copy">Copy link</button>
  </div>
  <p class="a-muted">${r.sent_sms_at ? html`Texted ${r.sent_sms_at} UTC. ` : ''}${r.sent_email_at ? html`Emailed ${r.sent_email_at} UTC.` : ''}</p>
  <details><summary>Preview the text message</summary><p class="a-pre">${m.sms}</p></details>
  <details><summary>Preview the email</summary><p class="a-pre"><b>${m.subject}</b>\n\n${m.body}</p></details>
</section>

${r.kind === 'invoice' ? html`<form class="a-card a-form" method="post" action="/admin/receipts/${r.id}/paid"><h2>Got paid?</h2>
  <div class="a-row"><label>Paid by<select name="payment_method">${PAYMENT_METHODS.map((x) => html`<option>${x}</option>`)}</select></label><span></span></div>
  <button class="a-btn sm">Mark paid (turns this into a receipt)</button></form>` : ''}

<div class="a-danger"><a class="a-btn ghost sm" href="/admin/receipts/${r.id}/edit">Edit receipt</a>
<form method="post" action="/admin/receipts/${r.id}/delete" data-confirm="Delete this receipt? The customer's link will stop working. Plants stay marked as sold."><button class="a-btn danger sm">Delete</button></form></div>
<script>
(() => {
  const url = ${raw(JSON.stringify(m.url).replace(/</g, '\\u003c'))}, text = ${raw(JSON.stringify(m.sms).replace(/</g, '\\u003c'))};
  const mark = (via) => fetch('/admin/receipts/${r.id}/sent?via=' + via, { method: 'POST' }).catch(() => {});
  document.querySelectorAll('[data-sent]').forEach((a) => a.addEventListener('click', () => mark(a.dataset.sent)));
  const toast = (t) => { const d = document.createElement('div'); d.className = 'a-toast'; d.textContent = t; document.body.append(d); setTimeout(() => d.remove(), 1800); };
  document.getElementById('r-copy').onclick = () => navigator.clipboard.writeText(url).then(() => toast('Link copied'));
  const sh = document.getElementById('r-share');
  if (!navigator.share) sh.hidden = true;
  sh.onclick = () => navigator.share({ title: 'OC Plants receipt', text }).then(() => mark('sms')).catch(() => {});
})();
</script>`);
  });

  admin.post('/receipts/:id/sent', async (c) => {
    const col = c.req.query('via') === 'email' ? 'sent_email_at' : 'sent_sms_at';
    await c.env.DB.prepare(`UPDATE receipts SET ${col}=datetime('now') WHERE id=?`).bind(Number(c.req.param('id'))).run();
    return c.json({ ok: true });
  });
  admin.post('/receipts/:id/source', async (c) => {
    const f = await c.req.parseBody();
    const id = Number(c.req.param('id'));
    await c.env.DB.prepare(`UPDATE receipts SET lead_source=?, lead_detail=?, updated_at=datetime('now') WHERE id=?`).bind(...readSource((k) => String(f[k] ?? '').trim()), id).run();
    return c.redirect(`/admin/receipts/${id}?saved=1`, 303);
  });
  admin.post('/receipts/:id/paid', async (c) => {
    const { payment_method } = await c.req.parseBody();
    await c.env.DB.prepare(`UPDATE receipts SET kind='receipt', payment_method=?, updated_at=datetime('now') WHERE id=?`)
      .bind(PAYMENT_METHODS.includes(payment_method) ? payment_method : null, Number(c.req.param('id'))).run();
    return c.redirect(`/admin/receipts/${c.req.param('id')}`, 303);
  });
  admin.post('/receipts/:id/delete', async (c) => {
    const id = Number(c.req.param('id'));
    await c.env.DB.batch([c.env.DB.prepare('DELETE FROM receipt_items WHERE receipt_id=?').bind(id), c.env.DB.prepare('DELETE FROM receipts WHERE id=?').bind(id)]);
    return c.redirect('/admin/receipts', 303);
  });
}
