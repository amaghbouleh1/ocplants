// Estimate totals. The server and the admin editor both use this file, so they can never disagree.
//
// Card pricing: an item's `price` is what OC Plants needs to receive. When cards are switched on, clients see each
// price raised by cardPct (rounded up to a whole dollar), and anyone paying by Zelle, cash or bank transfer gets that
// amount back as a discount. That makes it a discount for not using a card, not a fee for using one.
export const num = (v) => (v === '' || v == null || !isFinite(+v) ? 0 : +v);
export const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
export const cardUnit = (price, pct) => { const p = num(price); return pct > 0 && p > 0 ? Math.ceil(r2(p * (1 + pct / 100))) : r2(p); };

export function calc(doc, { cardOn = false } = {}) {
  const pct = cardOn ? Math.min(10, Math.max(0, num(doc.card_pct))) : 0;
  const unit = (i) => cardUnit(i.price, pct);
  const rooms = (doc.rooms || []).map((r) => {
    const out = { id: r.id, once: 0, month: 0, onceD: 0, monthD: 0, taxable: 0, taxableD: 0, missing: 0 };
    for (const i of r.items || []) {
      const q = Math.max(1, Math.round(num(i.qty) || 1)), c = r2(unit(i) * q), d = r2(num(i.price) * q);
      if (i.price == null || i.price === '') out.missing++;
      if (i.billing === 'month') { out.month += c; out.monthD += d; } else { out.once += c; out.onceD += d; if (i.kind !== 'service') { out.taxable += c; out.taxableD += d; } }
    }
    for (const k of Object.keys(out)) if (typeof out[k] === 'number' && k !== 'id') out[k] = r2(out[k]);
    return out;
  });
  const sum = (k) => r2(rooms.reduce((s, r) => s + r[k], 0));
  const side = (sub, taxable, delivery) => {
    // A percentage wins over a dollar amount. Either comes off pieces and services, before tax and delivery.
    const off = Math.min(100, Math.max(0, num(doc.discount_pct)));
    const discount = r2(Math.min(off > 0 ? (sub * off) / 100 : num(doc.discount), sub));
    const taxBase = sub > 0 ? taxable - (discount * taxable) / sub : 0;
    const tax = r2((taxBase * Math.min(20, Math.max(0, num(doc.tax_rate)))) / 100);
    return { subtotal: sub, discount, tax, delivery, total: r2(sub - discount + tax + delivery) };
  };
  const card = side(sum('once'), sum('taxable'), cardUnit(doc.delivery_fee, pct));
  const direct = side(sum('onceD'), sum('taxableD'), r2(num(doc.delivery_fee)));
  const fixed = num(doc.deposit_amount), share = Math.min(100, Math.max(0, num(doc.deposit_pct))) / 100;
  const deposit = {
    direct: r2(Math.min(direct.total, fixed > 0 ? fixed : direct.total * share)),
    card: r2(Math.min(card.total, fixed > 0 ? cardUnit(fixed, pct) : card.total * share)),
  };
  const shown = pct > 0 ? card : direct;
  return { pct, rooms, card, direct, shown, saving: r2(card.total - direct.total), month: { card: sum('month'), direct: sum('monthD') }, deposit, missing: rooms.reduce((s, r) => s + r.missing, 0) };
}
