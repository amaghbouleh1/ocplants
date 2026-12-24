// /admin/arrange: drag available plants into the order used by the shop and home pages, and sold plants into the Collected order.
import { html } from 'hono/html';
import { money, photosOf, img, SHOP_ORDER, HOME_COUNT } from './lib.js';

export function registerArrange(admin, shell) {
  admin.get('/arrange', async (c) => {
    const sold = c.req.query('s') === 'sold';
    const { results } = await c.env.DB.prepare(`SELECT id, name, price, photos, sold_at, shop_rank, collected_rank FROM plants WHERE status=? ORDER BY ${SHOP_ORDER}`).bind(sold ? 'sold' : 'available').all();
    return shell(c, 'Reorder plants', html`
<div class="a-head"><h1>Reorder plants</h1><a class="a-back" href="/admin">← Plants</a></div>
<nav class="a-tabs" aria-label="Which plants to reorder"><a href="/admin/arrange" class="${sold ? '' : 'on'}">Available</a><a href="/admin/arrange?s=sold" class="${sold ? 'on' : ''}">Sold</a></nav>
<p class="a-muted">Hold the handle and drag, or use the arrows. ${sold
    ? 'The Collected page follows this order, and so do the sold plants in the homepage strip. A plant you mark sold goes to the top until you place it.'
    : `The shop page follows this order, and the first ${HOME_COUNT} are the ones shown on the homepage. New listings go to the top until you place them.`}</p>
<ol class="a-list o-list" id="order" data-status="${sold ? 'sold' : 'available'}" data-home="${sold ? 0 : HOME_COUNT}">
${results.map((p) => html`<li data-id="${p.id}">
  <span class="o-num" aria-hidden="true"></span>
  <span class="a-item">${photosOf(p)[0] ? html`<img src="${img(photosOf(p)[0], 'sm')}" alt="" draggable="false">` : html`<span class="a-noimg">No photo</span>`}
    <span><strong>${p.name}</strong><small>${money(p.price)}${sold && p.sold_at ? ` · sold ${p.sold_at}` : ''}${(sold ? p.collected_rank : p.shop_rank) == null ? ' · Not placed yet' : ''}</small></span></span>
  <span class="o-btns"><button type="button" data-move="top" aria-label="Move ${p.name} to the top">⤒</button><button type="button" data-move="up" aria-label="Move ${p.name} up">↑</button><button type="button" data-move="down" aria-label="Move ${p.name} down">↓</button></span>
  <span class="o-grip" aria-hidden="true">⠿</span>
</li>`)}
</ol>
<p class="sr-only" id="order-live" aria-live="polite"></p>
<div class="a-save o-save"><button class="a-btn" type="button" id="order-save" disabled>No changes yet</button></div>
<script src="/js/arrange.js?v=2" defer></script>`);
  });

  admin.post('/arrange', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
    if (!ids.length) return c.json({ error: 'Nothing to save' }, 400);
    const sql = body.status === 'sold' ? `UPDATE plants SET collected_rank=? WHERE id=? AND status='sold'` : `UPDATE plants SET shop_rank=? WHERE id=? AND status='available'`;
    await c.env.DB.batch(ids.map((id, i) => c.env.DB.prepare(sql).bind(i + 1, id)));
    return c.json({ ok: true });
  });
}
