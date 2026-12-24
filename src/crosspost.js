// Cross-posting kit: formats each plant for Facebook Marketplace, OfferUp and Nextdoor,
// and tracks where each plant is posted so sold pieces can be taken down everywhere.
import { html } from 'hono/html';
import { money, photosOf, img, clip, dims, LIGHT, CARE, PLACEMENT } from './lib.js';

export const MARKETS = [
  { id: 'facebook', name: 'Facebook Marketplace', url: 'https://www.facebook.com/marketplace/create/item', titleMax: 99, category: 'Patio & Garden, then Plants (pick the closest match)', link: false },
  { id: 'offerup', name: 'OfferUp', url: 'https://offerup.com/post', titleMax: 50, category: 'Home & Garden (pick the closest match)', link: false },
  { id: 'nextdoor', name: 'Nextdoor', url: 'https://nextdoor.com/for_sale_and_free/', titleMax: 70, category: 'Garden', link: true },
];

let ready = false;
async function ensure(db) {
  if (ready) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS crossposts (plant_id INTEGER NOT NULL, market TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'posted', url TEXT, updated_at TEXT DEFAULT (datetime('now')), PRIMARY KEY (plant_id, market))`).run();
  ready = true;
}

// Plain-text listing copy for one marketplace. Marketplaces dislike off-platform links, so only Nextdoor gets the site link.
export function kit(p, m, site) {
  const size = p.height_in ? `${+p.height_in}"` : '';
  // Longest version of the title that fits this marketplace's limit.
  const parts = [p.name, size && `${size} tall`, p.vessel && `in ${p.vessel.toLowerCase()}`].filter(Boolean);
  let title = clip(p.name, m.titleMax);
  for (let n = parts.length; n > 0; n--) { const t = parts.slice(0, n).join(', '); if (t.length <= m.titleMax) { title = t; break; } }
  const specs = [
    ...dims(p).map(([a, b]) => `${a}: ${b.replace(/″/g, '"')}`),
    p.vessel && `Vessel style: ${p.vessel}`,
    p.light && `Light: ${LIGHT[p.light]}`,
    p.care && `Care: ${CARE[p.care]}`,
    p.placement && `Placement: ${PLACEMENT[p.placement]}`,
  ].filter(Boolean);
  const plain = (x) => x.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();
  // The site description ends with its own pickup/delivery line; drop it and add one closing line here.
  const paras = String(p.description || '').split(/\n{2,}/).map(plain).filter(Boolean);
  const pickupOnly = paras.some((x) => /pickup only/i.test(x));
  const body = paras.filter((x) => !/^(pickup in north tustin|pickup only)/i.test(x)).join('\n\n');
  const description = [
    `${p.name}${p.botanical ? ` (${p.botanical})` : ''}. One of a kind, exactly as pictured, vessel included.`,
    specs.join('\n'),
    body,
    pickupOnly ? 'Pickup only in North Tustin (too large and heavy to deliver). Zelle or cash.' : 'Pickup in North Tustin, or hand delivery across Orange County for a fee. Zelle or cash.',
    m.link ? `More photos and details: ${site}/plants/${p.slug}` : 'From OC Plants, a statement plant studio in North Tustin.',
  ].filter(Boolean).join('\n\n');
  return { title, price: p.price || '', description, category: m.category, condition: 'New', location: 'North Tustin, CA (92705)' };
}

export function registerCrosspost(admin, shell) {
  const site = (c) => (c.env.SITE_URL || 'https://ocplants.com').replace(/\/$/, '');

  admin.get('/crosspost', async (c) => {
    await ensure(c.env.DB);
    const [{ results: plants }, { results: rows }] = await Promise.all([
      c.env.DB.prepare(`SELECT id, slug, name, price, status, photos FROM plants WHERE status IN ('available','sold') ORDER BY status, updated_at DESC`).all(),
      c.env.DB.prepare(`SELECT plant_id, market, status FROM crossposts`).all(),
    ]);
    const posted = (id, m) => rows.some((r) => r.plant_id === id && r.market === m && r.status === 'posted');
    const takedown = plants.filter((p) => p.status === 'sold' && MARKETS.some((m) => posted(p.id, m.id)));
    const avail = plants.filter((p) => p.status === 'available');
    const row = (p) => html`<li><a class="a-item" href="/admin/crosspost/${p.id}">
      ${photosOf(p)[0] ? html`<img src="${img(photosOf(p)[0], 'sm')}" alt="">` : html`<span class="a-noimg">No photo</span>`}
      <span><strong>${p.name}</strong><small>${money(p.price)}</small>
      <span class="x-chips">${MARKETS.map((m) => html`<i class="${posted(p.id, m.id) ? 'on' : ''}">${m.name.split(' ')[0]}</i>`)}</span></span></a></li>`;
    return shell(c, 'Crosspost', html`
<div class="a-head"><h1>Crosspost</h1></div>
<p class="a-muted">Open a plant to get ready-to-paste listings for each marketplace. A filled chip means it is posted there.</p>
${takedown.length ? html`<div class="a-card x-warn"><h2>Sold: take these listings down</h2><ul class="a-list">${takedown.map(row)}</ul></div>` : ''}
<ul class="a-list">${avail.map(row)}</ul>
${avail.length ? '' : html`<p class="a-muted">No available plants.</p>`}`);
  });

  admin.get('/crosspost/:id', async (c) => {
    await ensure(c.env.DB);
    const p = await c.env.DB.prepare('SELECT * FROM plants WHERE id=?').bind(c.req.param('id')).first();
    if (!p) return c.notFound();
    const { results: rows } = await c.env.DB.prepare('SELECT market, status, url FROM crossposts WHERE plant_id=?').bind(p.id).all();
    const photos = photosOf(p);
    const field = (id, label, value, multi) => html`<label>${label}
      <span class="x-copy">${multi ? html`<textarea id="${id}" rows="9" readonly>${value}</textarea>` : html`<input id="${id}" value="${value}" readonly>`}
      <button type="button" class="a-btn sm ghost" data-copy="${id}">Copy</button></span></label>`;
    return shell(c, `Crosspost: ${p.name}`, html`
<div class="a-head"><a class="a-back" href="/admin/crosspost">← Crosspost</a><a class="a-link" href="/plants/${p.slug}" target="_blank">View on site ↗</a></div>
<h1 class="x-title">${p.name}</h1>
${p.status !== 'sold' ? html`<div class="a-card">${field('x-msg-link', 'Link to send in messages (your phone alert will say "from a link you sent")', `https://ocplants.com/plants/${p.slug}?via=msg`)}</div>` : ''}
${p.status === 'sold' ? html`<p class="a-err"><strong>This plant is sold.</strong> Remove it from any marketplace still marked as posted, then mark it removed below.</p>` : ''}
<div class="a-card"><h2>Photos (${photos.length})</h2>
  <p class="a-muted">The first photo is the cover. Tap a photo to open it full size, or use Download.</p>
  <div class="x-photos">${photos.map((k, i) => html`<a href="${img(k)}" download="${p.slug}-${i + 1}.jpg" data-photo="${site(c)}${img(k)}"><img src="${img(k, 'sm')}" alt="Photo ${i + 1}"><span>Download ${i + 1}</span></a>`)}</div>
</div>
${MARKETS.map((m) => {
  const k = kit(p, m, site(c));
  const st = rows.find((r) => r.market === m.id);
  const isPosted = st?.status === 'posted';
  return html`<section class="a-card a-form x-market" data-market="${m.id}">
  <div class="x-mhead"><h2>${m.name}</h2><span class="x-state ${isPosted ? 'on' : ''}">${isPosted ? 'Posted' : st?.status === 'removed' ? 'Removed' : 'Not posted'}</span></div>
  ${field(`${m.id}-title`, 'Title', k.title)}
  <div class="a-row">${field(`${m.id}-price`, 'Price', k.price)}${field(`${m.id}-condition`, 'Condition', k.condition)}</div>
  ${field(`${m.id}-category`, 'Category', k.category)}
  ${field(`${m.id}-location`, 'Location', k.location)}
  ${field(`${m.id}-description`, 'Description', k.description, true)}
  <p><a class="a-btn ghost" href="${m.url}" target="_blank" rel="noopener">Open ${m.name} ↗</a></p>
  <form method="post" action="/admin/crosspost/${p.id}/${m.id}" class="x-status">
    <label>Listing link (optional)<input name="url" value="${st?.url || ''}" placeholder="Paste the listing URL after posting"></label>
    <div class="x-btns"><button class="a-btn sm" name="status" value="posted">Mark posted</button><button class="a-btn sm ghost" name="status" value="removed">Mark removed</button></div>
  </form>
</section>`;
})}`);
  });

  admin.post('/crosspost/:id/:market', async (c) => {
    await ensure(c.env.DB);
    const m = MARKETS.find((x) => x.id === c.req.param('market'));
    const f = await c.req.parseBody();
    const status = f.status === 'removed' ? 'removed' : 'posted';
    if (!m) return c.notFound();
    await c.env.DB.prepare(`INSERT INTO crossposts (plant_id, market, status, url) VALUES (?,?,?,?)
      ON CONFLICT(plant_id, market) DO UPDATE SET status=excluded.status, url=excluded.url, updated_at=datetime('now')`)
      .bind(Number(c.req.param('id')), m.id, status, String(f.url || '').trim().slice(0, 500) || null).run();
    return c.redirect(`/admin/crosspost/${c.req.param('id')}#${m.id}`, 303);
  });
}
