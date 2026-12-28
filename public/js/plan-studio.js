// Plan studio editor (admin). Photos -> AI plan -> pins you can drag -> rendered views -> client page / estimate.
import { planRequest, readPlan, renderRequest, readRender, renderSize, RENDER } from './plan-ai.js?v=1';
const D = JSON.parse(document.getElementById('ps-data').textContent), root = document.getElementById('ps');
const doc = Object.assign({ photos: [], spots: [], logic: [] }, D.doc);
let client = D.client, rev = D.rev, status = D.status, dirty = false, saving = null, timer = 0, busy = false, mode = 'standard';
const showing = {}; // photo id -> 'before' | 'after'
const id = () => Math.random().toString(36).slice(2, 10);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'value' || k === 'checked' || k === 'disabled') n[k] = v; else if (v != null && v !== false) n.setAttribute(k, v === true ? '' : v); }
  n.append(...kids.flat(9).filter((x) => x != null && x !== false && x !== '')); return n;
};
const toast = (t) => { const d = el('div', { class: 'a-toast', role: 'status' }, t); document.body.append(d); setTimeout(() => d.remove(), 2600); };
const card = (title, ...k) => el('section', { class: 'a-card a-form' }, title && el('h2', {}, title), ...k);
const row = (...k) => el('div', { class: 'a-row' }, ...k);
const btn = (t, f, cls = 'ghost sm', a = {}) => el('button', { type: 'button', class: 'a-btn ' + cls, onclick: f, ...a }, t);
const src = (key, sm) => { const k = sm ? key.replace(/\.jpg$/, '-sm.jpg') : key; return key.startsWith('photos/') ? '/' + k : '/img/' + k; };
const plant = (pid) => D.plants.find((p) => p.id === pid);
const spot = (no) => doc.spots.find((s) => s.no === no);
const byNo = (a, b) => (+a.no || 1e6) - (+b.no || 1e6) || String(a.no).localeCompare(String(b.no));

function touch(redraw) { dirty = true; note(); if (redraw) draw(); clearTimeout(timer); timer = setTimeout(save, 2500); }
const field = (o, k, label, a = {}) => el('label', {}, label, el(a.rows ? 'textarea' : 'input', { value: o[k] ?? '', autocomplete: 'off', ...a, oninput: (e) => { o[k] = e.target.value; touch(); } }), a.hint && el('small', {}, a.hint));
function note(t) { const n = document.getElementById('ps-save'); if (n) n.textContent = t || (dirty ? 'Unsaved changes' : 'All changes saved'); }
async function save() {
  clearTimeout(timer); if (saving) await saving; if (!dirty) return true;
  dirty = false; note('Saving…');
  saving = fetch(`/admin/plans/${D.id}/save`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rev, doc, client }) })
    .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Not saved (' + r.status + ')'); rev = j.rev; note(); return true; })
    .catch((e) => { dirty = true; note('Not saved'); alert(e.message); return false; }).finally(() => { saving = null; });
  return saving;
}
addEventListener('beforeunload', (e) => { if (dirty || busy) e.preventDefault(); });

// ---------- pictures ----------
async function bitmap(f) { try { return await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That file is not a photo this browser can read. Use JPEG or PNG.')); i.src = URL.createObjectURL(f); }); } }
function toCanvas(s, max, exact) {
  const k = Math.min(1, max / Math.max(s.width, s.height)), c = el('canvas');
  c.width = exact ? exact.w : Math.max(1, Math.round(s.width * k)); c.height = exact ? exact.h : Math.max(1, Math.round(s.height * k));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, c.width, c.height); return c;
}
const jpg = (c, q) => new Promise((r) => c.toBlob(r, 'image/jpeg', q));
async function put(s) {
  const key = 'estimates/' + [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('') + '.jpg', big = toCanvas(s, 2200), small = toCanvas(big, 600);
  for (const [k, c, q] of [[key, big, 0.88], [key.replace('.jpg', '-sm.jpg'), small, 0.8]]) { const r = await fetch('/admin/api/estimate-media?key=' + k, { method: 'POST', body: await jpg(c, q), headers: { 'Content-Type': 'image/jpeg' } }); if (!r.ok) throw new Error('Upload failed (' + r.status + ')'); }
  return { key, w: big.width, h: big.height };
}
const loadKey = async (key) => { const r = await fetch(src(key)); if (!r.ok) throw new Error('Could not load a photo (' + r.status + ')'); return bitmap(await r.blob()); };

// ---------- long jobs ----------
async function work(label, fn) {
  if (busy) return; busy = true; const t0 = Date.now(), bar = el('div', { class: 'ps-busy', role: 'status' }), say = (t) => { label = t; tick(); };
  const tick = () => { const s = Math.floor((Date.now() - t0) / 1000); bar.textContent = `${label} ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}. Keep this tab open.`; };
  tick(); const iv = setInterval(tick, 1000); document.body.append(bar); draw();
  try { await fn(say); } catch (e) { console.error(e); alert(e.message || String(e)); } finally { clearInterval(iv); bar.remove(); busy = false; draw(); }
}
async function ai(who, body) {
  const r = await fetch('/admin/api/ai/' + who, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), text = await r.text();
  let j; try { j = JSON.parse(text); } catch { throw new Error('The AI service sent back something unreadable. Try again.'); }
  if (!r.ok) throw new Error(j.error || 'The request failed (' + r.status + ').');
  if (j.status !== 200) throw new Error((who === 'claude' ? 'Planning' : 'Rendering') + ' failed: ' + (j.body?.error?.message || 'error ' + j.status));
  return j.body;
}

// ---------- the AI plan ----------
function suggest() {
  if (!doc.photos.length) return toast('Add room photos first.');
  if (doc.spots.length && !confirm('Replace the plants and pins below with a new suggestion? Renders you already made are kept.')) return;
  work(`Reading ${doc.photos.length} photo${doc.photos.length > 1 ? 's' : ''}…`, async (say) => {
    if (!(await save())) return;
    const images = []; for (const p of doc.photos) images.push({ id: p.id, data: toCanvas(await loadKey(p.key), 1568).toDataURL('image/jpeg', 0.82).split(',')[1] });
    say('Planning where each plant goes…');
    const out = readPlan(await ai('claude', planRequest({ doc, plants: D.plants, images })), { doc, plants: D.plants });
    doc.spots = out.spots; if (out.logic.length) doc.logic = out.logic;
    for (const p of doc.photos) { const o = out.photos.find((x) => x.id === p.id); p.pins = o ? o.pins : []; if (o) { p.light = o.light; p.room ||= o.room; p.view ||= o.view; } }
    dirty = true; await save(); toast(`${out.spots.length} plants placed. Check each pin, then render.`);
  });
}

// ---------- renders ----------
const named = (p) => p.pins.filter((q) => spot(q.no)?.name);
function render(p) {
  if (!named(p).length) return toast('Pin at least one plant on this photo first.');
  work(`Rendering ${p.room || 'this view'}…`, async () => {
    if (!(await save())) return;
    const m = RENDER[mode], size = renderSize(p.w, p.h, m.edge), base = toCanvas(await loadKey(p.key), 0, size), pins = named(p);
    const mk = el('canvas', { width: size.w, height: size.h }), g = mk.getContext('2d'), r = Math.round(Math.max(size.w, size.h) * 0.02);
    g.strokeStyle = g.fillStyle = '#ff2a2a'; g.lineWidth = Math.max(3, r * 0.2); g.font = `700 ${Math.round(r * 1.5)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'bottom';
    for (const q of pins) { const x = (q.x / 100) * size.w, y = (q.y / 100) * size.h; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); g.fillText(q.no, x, Math.max(r * 1.6, y - r * 1.3)); }
    const refs = []; for (const q of pins) { const s = spot(q.no), key = s.ref || plant(s.plant_id)?.photo; if (key && refs.length < 12) { try { refs.push({ no: q.no, url: toCanvas(await loadKey(key), 1024).toDataURL('image/jpeg', 0.88) }); } catch { /* a missing reference photo should not stop the render */ } } }
    const reply = await ai('openai', renderRequest({ photo: p, spots: doc.spots, room: base.toDataURL('image/jpeg', 0.92), refs, markup: mk.toDataURL('image/png'), size, mode }));
    const out = await put(await bitmap(await (await fetch('data:image/jpeg;base64,' + readRender(reply))).blob()));
    p.renders = [...(p.renders || []), out].slice(-8); p.render = out; showing[p.id] = 'after'; dirty = true; await save();
  });
}

// ---------- photo cards ----------
function addPhotos(files) {
  const list = [...files].slice(0, 40 - doc.photos.length); if (!list.length) return;
  work(`Adding ${list.length} photo${list.length > 1 ? 's' : ''}…`, async (say) => {
    let n = 0; for (const f of list) { say(`Adding photo ${++n} of ${list.length}…`); const m = await put(await bitmap(f)); doc.photos.push({ id: id(), ...m, room: '', view: '', level: '', windows: '', light: '', note: '', show: true, pins: [], render: null, renders: [] }); }
    dirty = true; await save();
  });
}
function newSpot(room) { const no = String(Math.max(0, ...doc.spots.map((s) => +s.no || 0)) + 1), s = { no, room: room || '', plant_id: null, name: '', botanical: '', size: '', vessel: '', look: '', why: '', light: '', ref: null, price: null }; doc.spots.push(s); return s; }
function pinEl(p, q, stage) {
  const b = el('button', { type: 'button', class: 'ps-pin', style: `left:${q.x}%;top:${q.y}%`, 'aria-label': `Plant ${q.no}. Drag to move.` }, q.no); let moved = false;
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); moved = false; b.setPointerCapture(e.pointerId); });
  b.addEventListener('pointermove', (e) => { if (!b.hasPointerCapture(e.pointerId)) return; const r = stage.getBoundingClientRect(); q.x = Math.round(Math.min(98, Math.max(2, ((e.clientX - r.left) / r.width) * 100)) * 10) / 10; q.y = Math.round(Math.min(98, Math.max(2, ((e.clientY - r.top) / r.height) * 100)) * 10) / 10; b.style.left = q.x + '%'; b.style.top = q.y + '%'; moved = true; });
  b.addEventListener('pointerup', (e) => { b.releasePointerCapture(e.pointerId); if (moved) touch(); else { const t = document.getElementById('ps-spot-' + q.no); if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.classList.add('hit'); setTimeout(() => t.classList.remove('hit'), 1800); } } });
  b.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); q.x = Math.min(98, Math.max(2, q.x + d[0])); q.y = Math.min(98, Math.max(2, q.y + d[1])); b.style.left = q.x + '%'; b.style.top = q.y + '%'; touch(); });
  return b;
}
function photoCard(p, x) {
  const after = p.render && showing[p.id] !== 'before', cur = after ? p.render : p, stage = el('div', { class: 'ps-stage', style: `aspect-ratio:${cur.w || 3}/${cur.h || 2}` }, el('img', { src: src(cur.key), alt: p.room || 'Room photo', draggable: 'false' }));
  p.pins.forEach((q) => stage.append(pinEl(p, q, stage)));
  const free = doc.spots.filter((s) => !p.pins.some((q) => q.no === s.no)).sort(byNo);
  const add = el('select', { 'aria-label': 'Add a plant to this photo', onchange: (e) => { const v = e.target.value; if (!v) return; const s = v === '+' ? newSpot(p.room) : spot(v); p.pins.push({ no: s.no, x: 50, y: 60, place: '' }); touch(true); } },
    el('option', { value: '' }, '+ Pin a plant on this photo'), el('option', { value: '+' }, 'A new plant'), free.map((s) => el('option', { value: s.no }, `${s.no}. ${s.name || 'unnamed'}`)));
  const can = D.ai.openai && named(p).length;
  return el('div', { class: 'ps-photo' },
    el('div', { class: 'ps-ph' }, el('strong', {}, `Photo ${x + 1}`), p.render && el('span', { class: 'ps-seg' }, btn('Room now', () => { showing[p.id] = 'before'; draw(); }, 'sm ' + (after ? 'ghost' : '')), btn('With plants', () => { showing[p.id] = 'after'; draw(); }, 'sm ' + (after ? '' : 'ghost'))),
      btn('Remove', () => { if (confirm('Remove this photo and its renders from the plan?')) { doc.photos.splice(x, 1); touch(true); } }, 'ghost sm')),
    stage,
    (p.renders || []).length > 1 && el('div', { class: 'ps-hist' }, el('small', {}, 'Renders so far. Tap the one to use:'), p.renders.map((r) => el('button', { type: 'button', class: r.key === p.render?.key ? 'on' : '', 'aria-label': 'Use this render', onclick: () => { p.render = r; showing[p.id] = 'after'; touch(true); } }, el('img', { src: src(r.key, true), alt: '' })))),
    row(field(p, 'room', 'Room', { placeholder: 'Living room' }), field(p, 'view', 'This view', { placeholder: 'Ocean view' })),
    field(p, 'windows', 'Windows and light', { placeholder: 'Glass faces south-west, direct afternoon sun', hint: p.light ? 'AI read: ' + p.light : 'Which way the glass faces and how much sun. The AI trusts this over its own reading.' }),
    p.pins.length ? el('ul', { class: 'ps-pins' }, [...p.pins].sort(byNo).map((q) => el('li', {}, el('span', { class: 'ps-no' }, q.no), el('div', {}, el('strong', {}, spot(q.no)?.name || 'Unnamed plant'), el('input', { value: q.place, placeholder: 'Where in this photo, e.g. on the floor right of the sofa', 'aria-label': `Where plant ${q.no} goes in this photo`, oninput: (e) => { q.place = e.target.value; touch(); } })),
      btn('×', () => { p.pins.splice(p.pins.indexOf(q), 1); touch(true); }, 'ghost sm', { 'aria-label': `Take plant ${q.no} off this photo` })))) : el('p', { class: 'a-muted' }, 'No plants pinned on this photo yet.'),
    add,
    el('div', { class: 'ps-render' },
      field(p, 'note', 'Extra direction for this render (optional)', { placeholder: 'Make the yucca fuller. Leave the coffee table books.' }),
      el('div', { class: 'ps-go' }, el('select', { 'aria-label': 'Render quality', onchange: (e) => { mode = e.target.value; } }, Object.entries(RENDER).map(([k, m]) => { const o = el('option', { value: k }, m.label); o.selected = k === mode; return o; })),
        btn(p.render ? 'Render again' : 'Render this view', () => render(p), '', { disabled: busy || !can })),
      !D.ai.openai ? el('small', {}, 'Renders are off until the OPENAI_API_KEY secret is added in Cloudflare.') : !named(p).length ? el('small', {}, 'Pin and name at least one plant to render.') : ''),
    el('label', { class: 'a-check' }, el('input', { type: 'checkbox', checked: p.show, onchange: (e) => { p.show = e.target.checked; touch(); } }), p.render ? ' Show this view to the client' : ' Show this view to the client (once it has a render)'));
}

// ---------- plant list ----------
function spotCard(s) {
  const pl = plant(s.plant_id), usedBy = (pid) => doc.spots.find((o) => o !== s && o.plant_id === pid);
  const choose = el('select', { 'aria-label': 'Which plant', onchange: (e) => { const p = plant(+e.target.value); s.plant_id = p ? p.id : null; if (p) { s.name = p.name; s.botanical = p.botanical; if (p.height) s.size = `${+p.height} in`; if (p.vessel) s.vessel = p.vessel; s.ref = p.photo; s.price = null; } else s.ref = null; touch(true); } },
    el('option', { value: '' }, 'To source (not in your inventory)'), D.plants.map((p) => { const u = usedBy(p.id), o = el('option', { value: p.id }, `${p.name}${p.height ? `, ${+p.height} in` : ''}${p.price ? `, $${p.price}` : ''}${p.draft ? ' (unlisted)' : ''}${u ? ` (already at ${u.no})` : ''}`); o.selected = p.id === s.plant_id; return o; }));
  const ref = s.ref || pl?.photo;
  return el('div', { class: 'ps-spot', id: 'ps-spot-' + s.no },
    el('div', { class: 'ps-sh' }, el('input', { class: 'ps-n', value: s.no, 'aria-label': 'Number', inputmode: 'numeric', onchange: (e) => { const v = e.target.value.trim().slice(0, 6); if (!v || doc.spots.some((o) => o !== s && o.no === v)) { e.target.value = s.no; return toast('That number is taken.'); } doc.photos.forEach((p) => p.pins.forEach((q) => { if (q.no === s.no) q.no = v; })); s.no = v; touch(true); } }), choose,
      btn('Remove', () => { if (!confirm(`Remove plant ${s.no} from the plan?`)) return; doc.spots.splice(doc.spots.indexOf(s), 1); doc.photos.forEach((p) => { p.pins = p.pins.filter((q) => q.no !== s.no); }); touch(true); }, 'ghost sm')),
    el('div', { class: 'ps-sb' }, ref ? el('img', { src: src(ref, true), alt: '', width: 64, height: 80 }) : el('span', { class: 'ps-noref' }, 'No photo'),
      el('div', {}, row(field(s, 'name', 'Plant'), field(s, 'botanical', 'Botanical name')), row(field(s, 'size', 'Size', { placeholder: '6 ft' }), field(s, 'vessel', 'Pot', { placeholder: 'Matte ivory cylinder' })))),
    row(field(s, 'room', 'Room'), pl ? el('label', {}, 'Price', el('input', { value: pl.price ? '$' + pl.price : 'Not priced yet', disabled: true })) : el('label', {}, 'Your price ($)', el('input', { value: s.price ?? '', inputmode: 'decimal', oninput: (e) => { const v = e.target.value.replace(/[$,]/g, '').trim(); s.price = v === '' || !isFinite(+v) ? null : +v; touch(); } }))),
    field(s, 'look', 'How it looks (the render is drawn from this)', { rows: 2, placeholder: 'Slender trunk with a dense canopy of small glossy bright-green leaves' }),
    field(s, 'why', 'Note to self', { placeholder: 'Why it suits the spot, what to check on site' }),
    !pl && el('label', { class: 'ps-file' }, s.ref ? 'Change reference photo' : 'Add a reference photo of this exact plant (optional)', el('input', { type: 'file', accept: 'image/*', onchange: (e) => { const f = e.target.files[0]; if (f) work('Adding photo…', async () => { s.ref = (await put(await bitmap(f))).key; dirty = true; await save(); }); } })));
}

function draw() {
  const y = scrollY, ready = doc.photos.filter((p) => p.show && p.render).length;
  root.replaceChildren(
    card('The plan', row(field(doc, 'title', 'Title'), el('label', {}, 'Client name', el('input', { value: client, autocomplete: 'off', oninput: (e) => { client = e.target.value; touch(); } }))),
      field(doc, 'subtitle', 'Subtitle', { placeholder: 'Oceanfront residence' }), field(doc, 'intro', 'Note to the client (shown at the top of their page)', { rows: 3 }),
      field(doc, 'brief', 'Brief for the AI (private)', { rows: 3, placeholder: 'Modern, concrete and white oak. Wants low upkeep. Budget around $5,000. Keep the ocean view open.', hint: 'Style, budget, upkeep, anything to keep or avoid. Your client never sees this.' }),
      el('label', { class: 'a-check' }, el('input', { type: 'checkbox', checked: doc.pets, onchange: (e) => { doc.pets = e.target.checked; touch(); } }), ' Pet-safe plants only')),
    card('Rooms', doc.photos.length ? doc.photos.map(photoCard) : el('p', { class: 'a-muted' }, 'Add clear, well-lit photos of each room. Wide shots work best, one or two per room.'),
      el('label', { class: 'ps-file a-btn ghost' }, '+ Add room photos', el('input', { type: 'file', accept: 'image/*', multiple: true, disabled: busy, onchange: (e) => addPhotos(e.target.files) }))),
    card('Plants', el('div', { class: 'ps-ai' }, btn(doc.spots.length ? 'Suggest a new plan with AI' : 'Suggest a plan with AI', suggest, '', { disabled: busy || !D.ai.claude || !doc.photos.length }),
      el('small', {}, !D.ai.claude ? 'Off until the ANTHROPIC_API_KEY secret is added in Cloudflare. You can still add plants by hand.' : `Places your ${D.plants.length} inventory pieces first, then suggests plants to source. Takes about a minute.`)),
      [...doc.spots].sort(byNo).map(spotCard), btn('+ Add a plant by hand', () => { newSpot(''); touch(true); })),
    card('Design notes', el('label', {}, 'Shown to the client, one idea per line', el('textarea', { rows: 4, value: (doc.logic || []).join('\n'), oninput: (e) => { doc.logic = e.target.value.split('\n').map((t) => t.trim()).filter(Boolean); touch(); } }))),
    card('Share', el('p', { class: 'es-save', id: 'ps-save', role: 'status' }),
      el('p', {}, `${ready} of ${doc.photos.length} views are ready for the client.`, D.viewed ? ' Your client has opened the plan.' : ''),
      status === 'shared' ? [el('label', {}, 'Private link for your client', el('input', { value: D.url, readonly: true, onfocus: (e) => e.target.select() })),
        el('div', { class: 'ps-go' }, btn('Copy link', async () => { try { await navigator.clipboard.writeText(D.url); toast('Link copied'); } catch { toast('Press and hold the link to copy it'); } }, ''), btn('Stop sharing', () => share(false)))]
        : el('div', { class: 'ps-go' }, btn('Share with client', () => { if (!ready) return toast('Render at least one view first.'); share(true); }, ''), el('small', {}, 'Until you share it, only you can open the client view.')),
      el('hr'), D.estimate && el('p', {}, 'Estimate made from this plan: ', el('a', { href: '/admin/estimates/' + D.estimate.id }, D.estimate.no), '.'),
      el('form', { method: 'post', action: `/admin/plans/${D.id}/estimate`, id: 'ps-est' }, btn(D.estimate ? 'Make a fresh estimate from this plan' : 'Create estimate from this plan', async () => { if (!doc.spots.some((s) => s.name)) return toast('Add plants first.'); if (await save()) document.getElementById('ps-est').submit(); }, D.estimate ? 'ghost' : '')),
      el('small', {}, 'Makes a draft estimate with a room for each room here, a line for each plant with your prices, and the renders as pictures. Nothing is sent to your client.')));
  note(); scrollTo(0, y);
}
async function share(on) {
  if (!(await save())) return;
  const r = await fetch(`/admin/plans/${D.id}/share`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) });
  if (!r.ok) return alert('That did not work. Try again.');
  status = on ? 'shared' : 'draft'; const s = document.getElementById('ps-state'); s.textContent = on ? 'Shared' : 'Draft'; s.classList.toggle('on', on); draw(); toast(on ? 'Shared. Copy the link to send it.' : 'No longer shared.');
}
draw();
