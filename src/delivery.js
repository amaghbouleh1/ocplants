// Delivery estimate by ZIP code. Fees step up in 5-mile rings from North Tustin (straight-line distance):
// $20 inside the first ring, then $10 more for each ring after it, never more than $100. The ZIP table is generated offline.
import { html } from 'hono/html';
import { ZIP_BANDS } from './delivery-zips.js';

export const DELIVERY = { base: 20, step: 10, ring: 5, cap: 100 };
const MAP = new Map();
for (const [b, s] of Object.entries(ZIP_BANDS)) for (let i = 0; i < s.length; i += 5) MAP.set(s.slice(i, i + 5), +b);
export const feeFor = (band) => Math.min(DELIVERY.cap, DELIVERY.base + DELIVERY.step * (band - 1));

export function estimate(zip) {
  zip = String(zip || '').trim().slice(0, 5);
  if (!/^\d{5}$/.test(zip)) return { ok: false, reason: 'invalid' };
  const band = MAP.get(zip);
  if (!band) return { ok: false, zip, reason: 'outside' };
  return { ok: true, zip, band, miles: band * DELIVERY.ring, fee: feeFor(band) };
}
export const estimateText = (e) => e.ok ? `Delivery to ${e.zip}: about $${e.fee}. We confirm the fee when you reserve.`
  : e.reason === 'invalid' ? 'Enter a 5-digit ZIP code.' : `${e.zip} is outside our usual delivery area. Text us for a quote.`;

// POST /delivery/estimate {zip} -> JSON (used by the form on plant pages and the delivery page).
export async function estimateApi(c) {
  let zip = '';
  try { zip = (await c.req.json()).zip; } catch (e) { /* empty */ }
  const e = estimate(zip);
  return c.json({ ok: e.ok, zip: e.zip || '', fee: e.fee || 0, text: estimateText(e) }, 200, { 'Cache-Control': 'no-store' });
}

// The small ZIP form. Without JavaScript it posts to /delivery, which shows the same answer.
export const zipForm = (id, est) => html`<form class="zip-est" method="post" action="/delivery#estimate" data-zip-est>
  <label for="${id}">Delivery estimate</label>
  <div class="zip-row"><input id="${id}" name="zip" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" autocomplete="postal-code" placeholder="ZIP code" required value="${est && est.zip ? est.zip : ''}"><button class="btn ghost">Estimate</button></div>
  <p class="zip-out" role="status" aria-live="polite" data-zip-out>${est ? estimateText(est) : ''}</p>
</form>`;
