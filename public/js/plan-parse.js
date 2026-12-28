// Reads a plant design plan (text positions from pdf.js) into rooms and items. No guessing: it only
// understands two layouts, the numbered key table and the numbered card list. Anything else returns [].
// Each page: { width, height, items: [{ x, y, h, w, s }], images: [{ x, y, w, h }] } with y measured from the top.
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const title = (s) => { const t = clean(s).toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
const isNo = (s) => /^\d{1,3}$/.test(s.trim());

function splitPlant(raw) {
  const s = clean(raw), m = s.match(/\(([^)]+)\)/);
  if (!m) return { name: s, botanical: '' };
  const rest = clean(s.slice(0, m.index) + s.slice(m.index + m[0].length)).replace(/\s+,/g, ',');
  return { name: rest, botanical: clean(m[1]) };
}
function splitWhere(raw) {
  const s = clean(raw), i = s.indexOf(':');
  if (i < 1 || i > 48) return { room: '', placement: s };
  const p = clean(s.slice(i + 1));
  return { room: clean(s.slice(0, i)), placement: p.charAt(0).toUpperCase() + p.slice(1) };
}
function readSource(raw) {
  const s = clean(raw), price = s.match(/\$\s*([\d,]+(?:\.\d+)?)/);
  return { src: /^oc plants/i.test(s) ? 'listing' : /^your stock/i.test(s) ? 'stock' : /source/i.test(s) ? 'source' : '', price: price ? +price[1].replace(/,/g, '') : null, sourceNote: s };
}
const tidyDetail = (s) => clean(s).replace(/\s*\(suggested\)/gi, '').replace(/^As potted\.\s*/i, '').replace(/\.$/, '');

function readTable(page) {
  const it = page.items, find = (re) => it.find((i) => re.test(clean(i.s)));
  const head = { where: find(/^where$/i), plant: find(/^plant$/i), size: find(/^size/i), source: find(/^source$/i), light: find(/^light$/i) };
  if (!head.where || !head.plant || !head.size || Math.abs(head.where.y - head.plant.y) > 4) return [];
  const cols = Object.entries(head).filter(([, v]) => v && Math.abs(v.y - head.where.y) < 4).map(([k, v]) => ({ k, x: v.x })).sort((a, b) => a.x - b.x);
  const body = it.filter((i) => i.y > head.where.y + 4 && clean(i.s));
  const nums = body.filter((i) => isNo(i.s) && i.x < cols[0].x - 3).sort((a, b) => a.y - b.y);
  if (!nums.length) return [];
  const colOf = (x) => { let c = null; for (const k of cols) if (x >= k.x - 3) c = k.k; return c; };
  // A row starts at the first plant line nearest its number; a new plant line begins above each number.
  const starts = nums.map((n) => { const near = body.filter((i) => colOf(i.x) === 'plant' && i.x < head.plant.x + 3 && i.y <= n.y + 3 && i.y > n.y - 16).sort((a, b) => a.y - b.y); return near.length ? near[0].y : n.y - 5; });
  const levels = body.filter((i) => i.x < cols[0].x - 3 && !isNo(i.s) && clean(i.s) === clean(i.s).toUpperCase() && /[A-Z]{3}/.test(i.s)).map((i) => ({ y: i.y, name: title(i.s) }));
  const levelYs = new Set(levels.map((l) => l.y));
  const last = Math.max(...body.filter((i) => colOf(i.x) === 'plant' && i.x < head.plant.x + 3).map((i) => i.y));
  return nums.map((n, r) => {
    const top = starts[r] - 1, bottom = r + 1 < starts.length ? starts[r + 1] - 1 : last + 3;
    const cell = {};
    for (const i of body.filter((i) => i.y >= top && i.y < bottom && i !== n && !levelYs.has(i.y)).sort((a, b) => a.y - b.y || a.x - b.x)) { const c = colOf(i.x); if (c) cell[c] = clean((cell[c] || '') + ' ' + i.s); }
    const lv = levels.filter((l) => l.y < top + 2).pop();
    return { no: +clean(n.s), level: lv ? lv.name : '', ...splitWhere(cell.where), ...splitPlant(cell.plant), detail: tidyDetail(cell.size), light: cell.light || '', ...readSource(cell.source) };
  }).filter((x) => x.name);
}

// Card list: a number, then a line "Plant (Botanical)", then size and pot ending in its source, then the position.
function readCards(page) {
  const it = page.items.filter((i) => clean(i.s));
  const big = it.filter((i) => i.h >= 14).sort((a, b) => a.y - b.y)[0];
  const room = big && clean(big.s).includes(':') ? clean(big.s).split(':')[0] : '';
  const names = it.filter((i) => /\([A-Z][a-z]+[^)]*\)/.test(i.s) && it.some((n) => isNo(n.s) && n.x < i.x && i.x - n.x < 40 && Math.abs(n.y - i.y) < 9));
  return names.map((nm) => {
    const no = it.find((n) => isNo(n.s) && n.x < nm.x && nm.x - n.x < 40 && Math.abs(n.y - nm.y) < 9);
    const below = it.filter((i) => Math.abs(i.x - nm.x) < 3 && i.y > nm.y + 2 && i.y < nm.y + 28 && !names.includes(i)).sort((a, b) => a.y - b.y);
    const d = clean(below[0]?.s), m = d.match(/^(.*?)\s*((?:Your stock|To source|OC Plants)[^.]*)\.?$/i);
    if (!m) return null;
    return { no: +clean(no.s), level: '', room, placement: clean(below[1]?.s).replace(/\.$/, ''), ...splitPlant(nm.s), detail: tidyDetail(m[1]), light: '', ...readSource(m[2]) };
  }).filter(Boolean);
}

// Numbers drawn on a picture, as percentages of the given box: { no, x, y }, plus how wide the drawn circle is (pd).
const pinCenter = (i) => ({ x: i.x + (i.w || i.h * 0.6) / 2, y: i.y - i.h * 0.36 });
function pinsIn(page, b, known) {
  const r1 = (v) => Math.round(v * 10) / 10, pins = [], hs = [];
  for (const i of page.items) {
    if (!isNo(i.s) || !known.has(+clean(i.s)) || i.h < 6 || pins.some((p) => p.no === clean(i.s))) continue;
    const c = pinCenter(i); if (c.x < b.x || c.x > b.x + b.w || c.y < b.y || c.y > b.y + b.h) continue;
    pins.push({ no: clean(i.s), x: r1(((c.x - b.x) / b.w) * 100), y: r1(((c.y - b.y) / b.h) * 100) }); hs.push(i.h);
  }
  return { pins, pd: hs.length ? r1(((Math.max(...hs) * 2) / b.w) * 100) : 0 };
}
const STOP = /^(design logic|pin colou?rs?|schematic|legend|key\b|notes?\b)/i;
const words = (s) => new Set(clean(s).toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2));

// Clean pictures to show a client: each floor of the layout drawing, and each marked-up room photo, without the
// page's headings, legend or private notes. Each is { page, box, caption, kind: 'plan' | 'photo', room, pins, pd }.
function readViews(pages, items) {
  const known = new Set(items.map((i) => i.no)), levels = [...new Set(items.map((i) => i.level).filter(Boolean))], views = [];
  pages.forEach((p, page) => {
    const it = p.items.filter((i) => clean(i.s));
    if (!it.some((i) => /^where$/i.test(clean(i.s)))) {
      const heads = it.filter((i) => levels.some((l) => l.toUpperCase() === clean(i.s))).sort((a, b) => a.x - b.x);
      heads.forEach((h, k) => {
        const x0 = Math.max(0, h.x - 14), x1 = k + 1 < heads.length && Math.abs(heads[k + 1].y - h.y) < 4 ? heads[k + 1].x - 16 : p.width - 30, top = h.y + 5;
        const stop = it.filter((i) => STOP.test(clean(i.s)) && i.y > h.y && i.x >= x0 && i.x < x1).map((i) => i.y - i.h - 4), box = { x: x0, y: top, w: x1 - x0, h: Math.min(p.height - 30, ...stop) - top };
        const v = pinsIn(p, box, known); if (box.h > 40 && v.pins.length) views.push({ page, box, caption: levels.find((l) => l.toUpperCase() === clean(h.s)), kind: 'plan', ...v });
      });
    }
    for (const m of (p.images || []).filter((m) => m.w > 140 && m.h > 90)) {
      const v = pinsIn(p, m, known); if (!v.pins.length) continue;
      const line = it.filter((i) => i.y > m.y + m.h && i.y < m.y + m.h + 18 && i.x >= m.x - 3 && i.x < m.x + m.w).sort((a, b) => a.x - b.x), first = line.filter((i) => Math.abs(i.y - line[0].y) < 3);
      const caption = clean(first.map((i) => i.s).join(' ')).replace(/^Photo [A-Z]\b\s*/i, ''), cw = words(caption), votes = {};
      for (const n of v.pins) { const r = items.find((i) => String(i.no) === n.no)?.room; if (r) votes[r] = (votes[r] || 0) + 1; }
      for (const r of Object.keys(votes)) for (const w of words(r)) if (cw.has(w)) votes[r] += 0.4;
      views.push({ page, box: { x: m.x, y: m.y, w: m.w, h: m.h }, caption: caption.length <= 80 ? caption : '', kind: 'photo', room: Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0] || '', ...v });
    }
  });
  // Drop a photo when a fuller version of the same room (more numbers, same ones included) is there too.
  return views.filter((a) => !(a.kind === 'photo' && views.some((b) => b !== a && b.kind === 'photo' && b.room === a.room && b.pins.length > a.pins.length && a.pins.every((p) => b.pins.some((q) => q.no === p.no)))));
}

export function parsePlan(pages) {
  const out = [], seen = new Set();
  for (const read of [readTable, readCards]) for (const p of pages) for (const x of read(p)) { if (seen.has(x.no)) continue; seen.add(x.no); out.push(x); }
  const big = (pages[0]?.items || []).filter((i) => i.h >= 14).sort((a, b) => a.y - b.y)[0];
  const sub = big && (pages[0].items || []).filter((i) => i.y > big.y && i.y < big.y + 24 && Math.abs(i.x - big.x) < 4)[0];
  return { title: big ? clean(big.s) : '', subtitle: sub ? clean(sub.s) : '', items: out, views: readViews(pages, out) };
}

// Where each picture sits on a pdf.js page, from its drawing commands.
export function imageBoxes(ops, OPS, height) {
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  let m = [1, 0, 0, 1, 0, 0]; const st = [], out = [];
  ops.fnArray.forEach((f, i) => {
    const a = ops.argsArray[i];
    if (f === OPS.save) st.push(m); else if (f === OPS.restore) m = st.pop() || m; else if (f === OPS.transform) m = mul(m, a);
    else if (f === OPS.paintFormXObjectBegin) { st.push(m); if (a?.[0]) m = mul(m, a[0]); } else if (f === OPS.paintFormXObjectEnd) m = st.pop() || m;
    else if ((f === OPS.paintImageXObject || f === OPS.paintInlineImageXObject) && Math.abs(m[1]) < 0.01 && Math.abs(m[2]) < 0.01) out.push({ x: Math.min(m[4], m[4] + m[0]), y: height - Math.max(m[5], m[5] + m[3]), w: Math.abs(m[0]), h: Math.abs(m[3]) });
  });
  return out;
}
