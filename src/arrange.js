// /admin/arrange: drag available plants into the order used by the shop and home pages, sold plants into the Collected order, and both into the homepage strip.
import { html } from 'hono/html';
import { money, photosOf, img, SHOP_ORDER, HOME_COUNT, STRIP_COUNT, stripPlants } from './lib.js';

export function registerArrange(admin, shell) {
  admin.get('/arrange', async (c) => {
    const tab = ['sold', 'strip'].includes(c.req.query('s')) ? c.req.query('s') : 'available';
    const sold = tab === 'sold', cols = 'id, slug, name, price, status, photos, sold_at, shop_rank, collected_rank';
    const strip = tab === 'strip' ? await stripPlants(c.env.DB, cols) : null;
    const results = strip ? strip.plants : (await c.env.DB.prepare(`SELECT ${cols} FROM plants WHERE status=? ORDER BY ${SHOP_ORDER}`).bind(tab).all()).results;
    const unplaced = (p) => (strip ? strip.isNew(p) : (sold ? p.collected_rank : p.shop_rank) == null);
    const count = strip ? STRIP_COUNT : sold ? 0 : HOME_COUNT;
    return shell(c, 'Reorder plants', html`
<div class="a-head"><h1>Reorder plants</h1><a class="a-back" href="/admin">← Plants</a></div>
<nav class="a-tabs" aria-label="Which plants to reorder">${[['available', 'Available'], ['sold', 'Sold'], ['strip', 'Home page strip']].map(([k, l]) => html`<a href="/admin/arrange${k === 'available' ? '' : '?s=' + k}" class="${tab === k ? 'on' : ''}">${l}</a>`)}</nav>
<p class="a-muted">Hold the handle and drag, or use the arrows. ${strip
    ? `This is the scrolling row called “The collection” on the homepage, which shows the first ${STRIP_COUNT}. Moving plants here changes nothing on the shop or Collected pages. ${strip.custom ? 'New listings go to the top until you place them, and a plant that sells keeps its place.' : 'Right now it takes turns between available and sold plants on its own. Once you save an order here, it follows yours.'}`
    : sold
    ? 'The Collected page follows this order. A plant you mark sold goes to the top until you place it.'
    : `The shop page follows this order, and the first ${HOME_COUNT} are the ones under “Available now” on the homepage. New listings go to the top until you place them.`}</p>
<ol class="a-list o-list" id="order" data-status="${tab}" data-home="${count}">
${results.map((p) => html`<li data-id="${p.id}">
  <span class="o-num" aria-hidden="true"></span>
  <span class="a-item">${photosOf(p)[0] ? html`<img src="${img(photosOf(p)[0], 'sm')}" alt="" draggable="false">` : html`<span class="a-noimg">No photo</span>`}
    <span><strong>${p.name}</strong><small>${money(p.price)}${p.status === 'sold' ? ` · sold${p.sold_at ? ' ' + p.sold_at : ''}` : ''}${unplaced(p) ? ' · Not placed yet' : ''}</small></span></span>
  <span class="o-btns"><button type="button" data-move="top" aria-label="Move ${p.name} to the top">⤒</button><button type="button" data-move="up" aria-label="Move ${p.name} up">↑</button><button type="button" data-move="down" aria-label="Move ${p.name} down">↓</button></span>
  <span class="o-grip" aria-hidden="true">⠿</span>
</li>`)}
</ol>
<p class="sr-only" id="order-live" aria-live="polite"></p>
<div class="a-save o-save"><button class="a-btn" type="button" id="order-save" disabled>No changes yet</button></div>
${strip?.custom ? html`<form method="post" action="/admin/arrange/strip-auto"><button class="a-btn sm ghost">Go back to the automatic order</button></form>` : ''}
<script src="/js/arrange.js?v=2" defer></script>`);
  });

  admin.post('/arrange', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
    if (!ids.length) return c.json({ error: 'Nothing to save' }, 400);
    if (body.status === 'strip') {
      await c.env.DB.batch([
        c.env.DB.prepare('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)'),
        c.env.DB.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES ('strip_order', ?)`).bind(JSON.stringify(ids)),
      ]);
      return c.json({ ok: true });
    }
    const sql = body.status === 'sold' ? `UPDATE plants SET collected_rank=? WHERE id=? AND status='sold'` : `UPDATE plants SET shop_rank=? WHERE id=? AND status='available'`;
    await c.env.DB.batch(ids.map((id, i) => c.env.DB.prepare(sql).bind(i + 1, id)));
    return c.json({ ok: true });
  });

  admin.post('/arrange/strip-auto', async (c) => {
    await c.env.DB.prepare(`DELETE FROM settings WHERE key='strip_order'`).run();
    return c.redirect('/admin/arrange?s=strip', 303);
  });
}
