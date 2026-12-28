import { calc, num } from './estimate-math.js?v=2';
const D = JSON.parse(document.getElementById('es-data').textContent), root = document.getElementById('es');
const doc = Object.assign({ rooms: [], plan: [] }, D.doc), cust = D.customer;
let until = D.valid_until, rev = D.rev, dirty = false, saving = null, open = new Set(), timer = 0, busy = '';
const id = () => Math.random().toString(36).slice(2, 10);
const usd = (x) => '$' + Number(x || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'value' || k === 'checked' || k === 'disabled') n[k] = v; else if (v != null && v !== false) n.setAttribute(k, v === true ? '' : v); }
  n.append(...kids.flat(9).filter((x) => x != null && x !== false && x !== '')); return n;
};
const toast = (t) => { const d = el('div', { class: 'a-toast', role: 'status' }, t); document.body.append(d); setTimeout(() => d.remove(), 2400); };
const card = (title, ...k) => el('section', { class: 'a-card a-form' }, title && el('h2', {}, title), ...k);
const row = (...k) => el('div', { class: 'a-row' }, ...k);
const btn = (t, f, cls = 'ghost sm') => el('button', { type: 'button', class: 'a-btn ' + cls, onclick: f }, t);

function touch(redraw) { dirty = true; note(); if (redraw) draw(); else totals(); clearTimeout(timer); if (D.status === 'draft') timer = setTimeout(save, 2500); }
const field = (o, k, label, a = {}) => el('label', {}, label, el(a.rows ? 'textarea' : 'input', { value: o[k] ?? '', autocomplete: 'off', ...a, oninput: (e) => { o[k] = a.money ? (e.target.value.trim() === '' ? null : num(e.target.value.replace(/[$,]/g, ''))) : e.target.value; touch(); } }), a.hint && el('small', {}, a.hint));
const money = (o, k, label, a = {}) => field(o, k, label, { inputmode: 'decimal', money: true, ...a });
const pick = (o, k, label, opts) => el('label', {}, label, el('select', { onchange: (e) => { o[k] = e.target.value; touch(true); } }, opts.map(([v, t]) => { const x = el('option', { value: v }, t); if ((o[k] || opts[0][0]) === v) x.selected = true; return x; })));

// ---------- photos ----------
async function bitmap(f) { try { return await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('this file is not a photo')); i.src = URL.createObjectURL(f); }); } }
function toCanvas(src, max, crop) {
  const c0 = crop || { x: 0, y: 0, w: src.width, h: src.height }, s = Math.min(1, max / Math.max(c0.w, c0.h)), c = el('canvas');
  c.width = Math.max(1, Math.round(c0.w * s)); c.height = Math.max(1, Math.round(c0.h * s));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(src, c0.x, c0.y, c0.w, c0.h, 0, 0, c.width, c.height); return c;
}
const jpg = (c, q) => new Promise((r) => c.toBlob(r, 'image/jpeg', q));
async function put(src, caption, show, crop) {
  const key = 'estimates/' + [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('') + '.jpg', big = toCanvas(src, 2200, crop), small = toCanvas(big, 600);
  for (const [k, c, q] of [[key, big, 0.86], [key.replace('.jpg', '-sm.jpg'), small, 0.8]]) { const r = await fetch('/admin/api/estimate-media?key=' + k, { method: 'POST', body: await jpg(c, q), headers: { 'Content-Type': 'image/jpeg' } }); if (!r.ok) throw new Error('upload failed (' + r.status + ')'); }
  return { key, w: big.width, h: big.height, caption, show };
}
const work = async (label, f) => { busy = label; note(); try { await f(); } catch (e) { alert(e.message || e); } busy = ''; touch(true); };
const adder = (list, label) => el('label', { class: 'a-btn ghost sm a-file', style: 'width:auto' }, label, el('input', { type: 'file', accept: 'image/*', multiple: true, onchange: (e) => { const fs = [...e.target.files]; work('Uploading photos…', async () => { for (const f of fs) list.push(await put(await bitmap(f), '', true)); }); } }));
function gallery(list) {
  return el('div', { class: 'es-imgs' }, list.map((m, x) => el('div', { class: 'es-img' + (m.show ? '' : ' off') }, el('a', { href: '/img/' + m.key, target: '_blank' }, el('img', { src: '/img/' + m.key.replace('.jpg', '-sm.jpg'), alt: m.caption || 'Photo', loading: 'lazy' })),
    el('label', { class: 'a-check' }, el('input', { type: 'checkbox', checked: m.show, onchange: (e) => { m.show = e.target.checked; touch(true); } }), 'Show client'),
    el('input', { value: m.caption || '', placeholder: 'Caption', 'aria-label': 'Caption', oninput: (e) => { m.caption = e.target.value; touch(); } }),
    el('div', { class: 'es-ctl', style: 'margin-top:8px' }, el('button', { type: 'button', onclick: () => cropper(list, x) }, 'Crop'), x > 0 && el('button', { type: 'button', 'aria-label': 'Move earlier', onclick: () => { list.splice(x - 1, 0, list.splice(x, 1)[0]); touch(true); } }, '←'),
      list === doc.plan && doc.rooms.length > 0 && el('select', { 'aria-label': 'Move to room', style: 'padding:8px;margin:0;width:auto;max-width:110px;font-size:14px', onchange: (e) => { const r = doc.rooms[+e.target.value]; if (!r) return; r.media.push({ ...m, show: true }); list.splice(x, 1); touch(true); } }, el('option', { value: '' }, 'To room…'), doc.rooms.map((r, i) => el('option', { value: i }, r.name || 'Room'))),
      el('button', { type: 'button', 'aria-label': 'Remove', onclick: () => { if (confirm('Remove this image?')) { list.splice(x, 1); touch(true); } } }, '✕')))));
}
async function cropper(list, x) {
  const m = list[x], im = await bitmap(await (await fetch('/img/' + m.key)).blob()), c = el('canvas', { width: im.width, height: im.height }), g = c.getContext('2d');
  let a = null, b = null, down = false;
  const box = () => a && b && { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  const paint = () => { g.drawImage(im, 0, 0); const r = box(); if (!r) return; g.fillStyle = 'rgba(14,36,25,.6)'; g.fillRect(0, 0, c.width, r.y); g.fillRect(0, r.y + r.h, c.width, c.height); g.fillRect(0, r.y, r.x, r.h); g.fillRect(r.x + r.w, r.y, c.width, r.h); g.strokeStyle = '#C9AA6C'; g.lineWidth = Math.max(3, c.width / 400); g.strokeRect(r.x, r.y, r.w, r.h); };
  const at = (e) => { const r = c.getBoundingClientRect(); return { x: Math.min(c.width, Math.max(0, ((e.clientX - r.left) * c.width) / r.width)), y: Math.min(c.height, Math.max(0, ((e.clientY - r.top) * c.height) / r.height)) }; };
  c.addEventListener('pointerdown', (e) => { down = true; c.setPointerCapture(e.pointerId); a = b = at(e); paint(); });
  c.addEventListener('pointermove', (e) => { if (down) { b = at(e); paint(); } }); c.addEventListener('pointerup', () => { down = false; });
  const close = () => ov.remove(), ov = el('div', { class: 'es-crop', role: 'dialog', 'aria-label': 'Crop image' }, el('div', {}, c), el('p', {}, 'Drag over the part your client should see. The original stays here, hidden.'),
    el('footer', {}, btn('Cancel', close, ''), btn('Add cropped copy', () => { const r = box(); if (!r || r.w < 40 || r.h < 40) return alert('Drag a box over the part to keep first.'); close(); work('Saving crop…', async () => { m.show = false; const n = await put(im, m.caption, true, r); if (m.pins?.length) { n.pins = m.pins.map((p) => ({ no: p.no, x: ((p.x / 100) * im.width - r.x) / r.w * 100, y: ((p.y / 100) * im.height - r.y) / r.h * 100 })).filter((p) => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100); n.pd = ((m.pd || 0) * im.width) / r.w; } list.splice(x + 1, 0, n); }); }, '')));
  document.body.append(ov); paint();
}

// ---------- import a plant design plan (PDF) ----------
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
function match(x) { // link a line to a real listing only when the price, species and height all agree
  if (x.src !== 'listing') return null;
  const h = (x.detail.match(/^(\d+)\s*["″]/) || [])[1], c = D.plants.filter((p) => !p.draft && p.price === x.price && p.height && Math.abs(p.height - h) <= 1 && norm(p.botanical).startsWith(norm(x.botanical).slice(0, 10)));
  return c.length === 1 ? c[0] : null;
}
async function importPdf(file) {
  const [lib, { parsePlan, imageBoxes }] = await Promise.all([import('/vendor/pdf.min.mjs'), import('./plan-parse.js?v=3')]);
  lib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
  const pdf = await lib.getDocument({ data: await file.arrayBuffer() }).promise, pages = [], full = [], n = Math.min(pdf.numPages, 30);
  for (let i = 1; i <= n; i++) {
    busy = `Reading page ${i} of ${n}…`; note();
    const p = await pdf.getPage(i), v = p.getViewport({ scale: 1 }), t = await p.getTextContent();
    pages.push({ width: v.width, height: v.height, items: t.items.filter((q) => q.str).map((q) => ({ x: q.transform[4], y: v.height - q.transform[5], h: q.height, w: q.width, s: q.str })), images: imageBoxes(await p.getOperatorList(), lib.OPS, v.height) });
    const big = p.getViewport({ scale: 2200 / Math.max(v.width, v.height) }), c = el('canvas', { width: Math.round(big.width), height: Math.round(big.height) });
    await p.render({ canvasContext: c.getContext('2d'), viewport: big }).promise;
    full.push(await put(c, '', false)); c.width = 0;
  }
  const plan = parsePlan(pages); let linked = 0, sheet = null, sheetNo = -1;
  for (const x of plan.items) {
    const name = x.room || 'Other'; let r = doc.rooms.find((q) => norm(q.name) === norm(name));
    if (!r) doc.rooms.push(r = { id: id(), level: x.level, name, note: '', media: [], items: [] });
    if (r.items.some((q) => q.no === String(x.no) && q.name === x.name)) continue;
    const p = match(x); if (p) linked++;
    r.items.push({ id: id(), no: String(x.no), kind: 'plant', billing: 'once', plant_id: p?.id || null, name: x.name, botanical: x.botanical, detail: x.detail, placement: x.placement, photo: p?.photo || null, price: x.price, qty: 1, cost: p?.cost ?? null, memo: [x.sourceNote, x.light && 'Light: ' + x.light].filter(Boolean).join('. ') });
  }
  // Clean floor plans and room photos, cut from a sharper copy of each page. These are shown to the client.
  let k = 0;
  for (const v of plan.views) {
    busy = `Preparing picture ${++k} of ${plan.views.length}…`; note();
    if (sheetNo !== v.page) { const p = await pdf.getPage(v.page + 1), b = p.getViewport({ scale: 1 }), z = p.getViewport({ scale: 3900 / Math.max(b.width, b.height) }); if (sheet) sheet.width = 0; sheet = el('canvas', { width: Math.round(z.width), height: Math.round(z.height) }); await p.render({ canvasContext: sheet.getContext('2d'), viewport: z }).promise; sheetNo = v.page; }
    const f = sheet.width / pages[v.page].width, m = { ...(await put(sheet, v.caption, true, { x: v.box.x * f, y: v.box.y * f, w: v.box.w * f, h: v.box.h * f })), pins: v.pins, pd: v.pd };
    const r = v.kind === 'photo' && doc.rooms.find((q) => norm(q.name) === norm(v.room)); (r ? r.media : doc.plan).push(m);
  }
  if (sheet) sheet.width = 0;
  doc.plan.push(...full);
  if (plan.subtitle && (!doc.title || doc.title === 'Plant plan')) { doc.title = plan.title; doc.subtitle = plan.subtitle; }
  const need = plan.items.filter((x) => x.price == null).length;
  alert(plan.items.length ? `Added ${plan.items.length} pieces in ${doc.rooms.length} rooms. ${linked} matched your listings. ${need} still need a price.\n\n${plan.views.length ? `${plan.views.length} clean floor plans and room photos are ready for your client. ` : ''}The full PDF pages are hidden because they can carry private notes.` : 'I couldn\'t find a numbered plant list in this PDF, so only its pages were added (hidden). Add the rooms and pieces below.');
}

// ---------- screen ----------
function itemRow(r, i, x) {
  const isOpen = open.has(i.id);
  return el('div', { class: 'es-item' }, el('div', { class: 'es-line' }, el('span', { class: 'es-nm' }, i.no || '•'),
    el('button', { type: 'button', 'aria-expanded': String(isOpen), onclick: () => { isOpen ? open.delete(i.id) : open.add(i.id); draw(); } }, el('strong', {}, i.name || 'New item'), el('small', {}, [i.detail, i.qty > 1 && '× ' + i.qty, i.billing === 'month' && 'monthly'].filter(Boolean).join(' · ') || 'Tap to edit')),
    el('span', { class: i.price == null ? 'es-need' : '' }, el('input', { value: i.price ?? '', inputmode: 'decimal', placeholder: '$ price', 'aria-label': 'Price for ' + (i.name || 'item'), oninput: (e) => { const v = e.target.value.replace(/[$,]/g, '').trim(); i.price = v === '' ? null : num(v); e.target.parentNode.className = i.price == null ? 'es-need' : ''; touch(); } }))),
    i.memo && !isOpen && el('p', { class: 'es-memo' }, 'Private: ' + i.memo),
    isOpen && el('div', { class: 'es-more' }, field(i, 'name', 'Name'), field(i, 'detail', 'Size and pot'), field(i, 'placement', 'Where it goes'), field(i, 'botanical', 'Botanical name'),
      row(field(i, 'no', 'Number on plan'), el('label', {}, 'Quantity', el('input', { value: i.qty, inputmode: 'numeric', oninput: (e) => { i.qty = Math.max(1, Math.round(num(e.target.value) || 1)); touch(); } }))),
      row(pick(i, 'billing', 'Charged', [['once', 'Once'], ['month', 'Every month']]), pick(i, 'kind', 'Type', [['plant', 'Plant, pot or rental'], ['service', 'Service (not taxed)']])),
      money(i, 'cost', 'Your cost, each ($, private)'), field(i, 'memo', 'Private note', { rows: 2 }),
      el('div', { class: 'es-ctl' }, x > 0 && el('button', { type: 'button', onclick: () => { r.items.splice(x - 1, 0, r.items.splice(x, 1)[0]); touch(true); } }, '↑ Move up'),
        doc.rooms.length > 1 && el('select', { 'aria-label': 'Move to another room', style: 'width:auto;margin:0;padding:8px', onchange: (e) => { const t = doc.rooms[+e.target.value]; if (t) { t.items.push(i); r.items.splice(x, 1); touch(true); } } }, el('option', { value: '' }, 'Move to…'), doc.rooms.map((q, k) => q !== r && el('option', { value: k }, q.name || 'Room'))),
        el('button', { type: 'button', onclick: () => { if (confirm('Remove ' + (i.name || 'this item') + '?')) { r.items.splice(x, 1); touch(true); } } }, 'Remove'))));
}
const blank = (o) => ({ id: id(), no: '', kind: 'plant', billing: 'once', plant_id: null, name: '', botanical: '', detail: '', placement: '', photo: null, price: null, qty: 1, cost: null, memo: '', ...o });
function roomCard(r, x) {
  const add = (o) => { const i = blank(o); r.items.push(i); if (!i.name) open.add(i.id); touch(true); };
  return el('section', { class: 'a-card a-form es-room' }, el('div', { class: 'es-rh' }, field(r, 'name', 'Room'), field(r, 'level', 'Floor or area')), field(r, 'note', 'Note to client', { rows: 2, placeholder: 'Optional' }),
    r.media.length > 0 && gallery(r.media), el('div', { class: 'es-ctl' }, adder(r.media, '+ Renders or photos')),
    el('div', { style: 'margin-top:10px' }, r.items.map((i, k) => itemRow(r, i, k))),
    el('div', { class: 'es-ctl', style: 'margin-top:12px' }, el('select', { 'aria-label': 'Add from your inventory', style: 'width:auto;max-width:100%;margin:0;padding:9px', onchange: (e) => { const p = D.plants[+e.target.value]; if (p) add({ plant_id: p.id, name: p.name, botanical: p.botanical, detail: [p.height && `${+p.height}" tall`, p.vessel].filter(Boolean).join('. '), photo: p.photo, price: p.price, cost: p.cost }); } }, el('option', { value: '' }, '+ From inventory…'), D.plants.map((p, i) => el('option', { value: i }, `${p.name}${p.height ? ' ' + p.height + '"' : ''}${p.price ? ' $' + p.price : ''}${p.draft ? ' (draft)' : ''}`))),
      el('button', { type: 'button', onclick: () => add({}) }, '+ Other piece'), el('button', { type: 'button', onclick: () => add({ kind: 'service' }) }, '+ Service')),
    el('div', { class: 'es-ctl', style: 'margin-top:14px' }, x > 0 && el('button', { type: 'button', onclick: () => { doc.rooms.splice(x - 1, 0, doc.rooms.splice(x, 1)[0]); touch(true); } }, '↑ Move room up'), el('button', { type: 'button', onclick: () => { if (confirm(`Remove ${r.name || 'this room'} and everything in it?`)) { doc.rooms.splice(x, 1); touch(true); } } }, 'Remove room')));
}
const tot = el('div'), bar = el('div', { class: 'es-save' }), state = el('span', { role: 'status' });
function totals() {
  const t = calc(doc, { cardOn: D.stripe && doc.card_on !== false }), li = (a, b, c) => el('li', { class: c }, el('span', {}, a), el('b', {}, b));
  let cost = 0, unknown = 0; for (const r of doc.rooms) for (const i of r.items) if (i.billing !== 'month' && i.kind !== 'service') i.cost == null ? unknown++ : (cost += num(i.cost) * num(i.qty));
  tot.replaceChildren(el('ul', { class: 'es-tot' }, li('Pieces and services', usd(t.direct.subtotal)), t.direct.discount > 0 && li('Discount' + (num(doc.discount_pct) > 0 ? ` (${num(doc.discount_pct)}%)` : ''), '−' + usd(t.direct.discount)), t.direct.tax > 0 && li('Sales tax', usd(t.direct.tax)), t.direct.delivery > 0 && li('Delivery', usd(t.direct.delivery)), li('Total you receive', usd(t.direct.total), 'big'),
    t.pct > 0 && li('Client price by card', usd(t.card.total)), t.month.direct > 0 && li('Plus every month', usd(t.month.direct)), li('Deposit', usd(t.deposit.direct) + (t.pct > 0 ? ` (${usd(t.deposit.card)} by card)` : ''))),
    el('p', { class: 'a-muted' }, `Private: known plant and pot costs ${usd(cost)}${unknown ? `, ${unknown} without a cost yet` : ''}.`), t.missing > 0 && el('p', { class: 'a-err' }, `${t.missing} item${t.missing > 1 ? 's need' : ' needs'} a price before you can send this.`));
}
function note() { state.textContent = busy || (saving ? 'Saving…' : dirty ? (D.status === 'draft' ? 'Not saved yet' : 'Not saved. Client still sees the old version') : 'All changes saved'); }
async function save() {
  clearTimeout(timer); if (saving) await saving; if (!dirty) return true;
  dirty = false; let ok = false;
  saving = fetch(`/admin/estimates/${D.id}/save`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rev, doc, customer: cust, valid_until: until }) })
    .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Not saved. Check your connection.'); rev = j.rev; ok = true; }).catch((e) => { dirty = true; alert(e.message); });
  note(); await saving; saving = null; note(); return ok;
}
async function ready() {
  if (busy) return alert('Please wait for the upload to finish.');
  if (!(await save())) return;
  const r = await fetch(`/admin/estimates/${D.id}/ready`, { method: 'POST' }), j = await r.json().catch(() => ({}));
  if (!r.ok) return alert(j.error || 'Something went wrong.');
  D.status = 'sent'; send = j; draw(); document.getElementById('es-send').scrollIntoView({ behavior: 'smooth' });
}
let send = null;
function sendCard() {
  if (!send) return card(D.status === 'sent' ? 'Send again' : 'Send to client', el('p', { class: 'a-muted' }, D.status === 'sent' ? 'Your client can open the link now. Save your edits, then tap below to get the message again.' : 'This turns on the link and writes the message for you. Nothing is sent until you send it.'), btn(D.status === 'sent' ? 'Get the link and message' : 'Ready to send', ready, ''));
  const c = card('Send to client', el('p', { class: 'a-muted' }, 'The link is live. You\'ll get a phone alert when it is opened, approved or paid.'), el('div', { class: 'r-send' }, el('a', { class: 'a-btn', href: `sms:${send.phone}?&body=${encodeURIComponent(send.sms)}` }, 'Text it'), el('a', { class: 'a-btn ghost', href: `mailto:${send.email}?subject=${encodeURIComponent(send.subject)}&body=${encodeURIComponent(send.body)}` }, 'Email it')), btn('Copy link', () => navigator.clipboard.writeText(send.url).then(() => toast('Link copied'))));
  c.id = 'es-send'; return c;
}
function draw() {
  const y = scrollY;
  root.replaceChildren(
    card('Start from a plan', el('p', { class: 'a-muted' }, 'Import a plant design plan (PDF). It fills in the rooms, pieces, sizes and any prices, and turns the drawings and photos into pictures your client can tap.'), el('label', { class: 'a-btn a-file' }, busy || 'Import plan PDF', el('input', { type: 'file', accept: 'application/pdf,.pdf', disabled: !!busy, onchange: (e) => { const f = e.target.files[0]; if (f) work('Reading the plan…', () => importPdf(f)); } }))),
    card('Client', row(field(cust, 'name', 'Name'), field(cust, 'city', 'City')), row(field(cust, 'phone', 'Mobile', { type: 'tel' }), field(cust, 'email', 'Email', { type: 'email' }))),
    card('Introduction', field(doc, 'title', 'Title'), field(doc, 'subtitle', 'Subtitle'), field(doc, 'intro', 'Message', { rows: 4, placeholder: 'A few words about the idea behind the plan' })),
    card('Layout plans', el('p', { class: 'a-muted' }, 'Full PDF pages stay hidden because they can carry private notes, like where a plant comes from. Use Crop to share part of one.'), doc.plan.length > 0 && gallery(doc.plan), adder(doc.plan, '+ Add images')),
    ...doc.rooms.map(roomCard),
    el('div', { class: 'es-ctl', style: 'margin-bottom:14px' }, btn('+ Add room', () => { doc.rooms.push({ id: id(), level: '', name: '', note: '', media: [], items: [] }); touch(true); }), btn('+ Add services section', () => { doc.rooms.push({ id: id(), level: '', name: 'Styling and care', note: '', media: [], items: [blank({ kind: 'service', name: 'Delivery day placement and styling' }), blank({ kind: 'service', billing: 'month', name: 'Plant care visits' })] }); touch(true); })),
    card('Pricing', row(field(doc, 'discount_pct', 'Discount (%)', { inputmode: 'decimal', placeholder: '0' }), money(doc, 'discount', 'Or a set discount ($)', { placeholder: 'If no %' })), row(money(doc, 'delivery_fee', 'Delivery ($)'), field(doc, 'tax_rate', 'Sales tax (%)', { inputmode: 'decimal' })), row(field(doc, 'deposit_pct', 'Deposit (%)', { inputmode: 'decimal' }), money(doc, 'deposit_amount', 'Or a set deposit ($)', { placeholder: 'Uses the %' })), el('label', {}, 'Valid until', el('input', { type: 'date', value: until, oninput: (e) => { until = e.target.value; touch(); } })),
      D.stripe && el('label', { class: 'a-check' }, el('input', { type: 'checkbox', checked: doc.card_on !== false, onchange: (e) => { doc.card_on = e.target.checked; touch(true); } }), 'Accept cards on this estimate'), D.stripe && doc.card_on !== false && field(doc, 'card_pct', 'Card pricing (%)', { inputmode: 'decimal' }), tot),
    card('Terms', field(doc, 'terms', 'One per line', { rows: 8 })), card('Private notes', field(doc, 'memo', 'Only you see this', { rows: 3 })), sendCard(), bar);
  bar.replaceChildren(btn('Save', () => save().then((ok) => ok && toast('Saved')), ''), state); totals(); note(); scrollTo(0, y);
}
addEventListener('beforeunload', (e) => { if (dirty || busy) e.preventDefault(); });
draw();
