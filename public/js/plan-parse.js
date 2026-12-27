// Reads a plant design plan (text positions from pdf.js) into rooms and items. No guessing: it only
// understands two layouts, the numbered key table and the numbered card list. Anything else returns [].
// Each page: { width, height, items: [{ x, y, h, s }] } with y measured from the top.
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

export function parsePlan(pages) {
  const out = [], seen = new Set();
  for (const read of [readTable, readCards]) for (const p of pages) for (const x of read(p)) { if (seen.has(x.no)) continue; seen.add(x.no); out.push(x); }
  const big = (pages[0]?.items || []).filter((i) => i.h >= 14).sort((a, b) => a.y - b.y)[0];
  const sub = big && (pages[0].items || []).filter((i) => i.y > big.y && i.y < big.y + 24 && Math.abs(i.x - big.x) < 4)[0];
  return { title: big ? clean(big.s) : '', subtitle: sub ? clean(sub.s) : '', items: out };
}
