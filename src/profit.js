// Private profit tracking: plant + pot costs per plant, profit per sale, and totals by period.
import { html, raw } from 'hono/html';
import { usd, receiptNo } from './receipts.js';
import { photosOf, img, plantCost } from './lib.js';

const num = (v) => (v === '' || v == null || isNaN(+v) ? 0 : +v);
const r2 = (x) => Math.round(x * 100) / 100;
const pct = (profit, rev) => (rev > 0 ? Math.round((profit / rev) * 100) + '%' : '—');

const PERIODS = [['month', 'This month'], ['last', 'Last month'], ['year', 'This year'], ['all', 'All time']];
function range(p) {
  const now = new Date(Date.now() - 8 * 3600e3); // Pacific-ish day boundary
  const y = now.getUTCFullYear(), m = now.getUTCMonth();
  const iso = (d) => d.toISOString().slice(0, 10);
  if (p === 'month') return [iso(new Date(Date.UTC(y, m, 1))), iso(new Date(Date.UTC(y, m + 1, 1)))];
  if (p === 'last') return [iso(new Date(Date.UTC(y, m - 1, 1))), iso(new Date(Date.UTC(y, m, 1)))];
  if (p === 'year') return [`${y}-01-01`, `${y + 1}-01-01`];
  return ['0000-01-01', '9999-12-31'];
}

async function report(db, period) {
  const [from, to] = range(period);
  // Paid receipts in the period, with item totals and recorded costs.
  const { results: rs } = await db.prepare(
    `SELECT r.*, COALESCE(SUM(i.price*i.qty),0) items, SUM(CASE WHEN i.cost IS NULL THEN 0 ELSE i.cost*i.qty END) cost,
            SUM(CASE WHEN i.cost IS NULL THEN 1 ELSE 0 END) missing, GROUP_CONCAT(i.name, ', ') names
     FROM receipts r LEFT JOIN receipt_items i ON i.receipt_id=r.id
     WHERE r.kind='receipt' AND r.sale_date>=? AND r.sale_date<? GROUP BY r.id ORDER BY r.sale_date DESC`).bind(from, to).all();
  const sales = rs.map((r) => {
    const revenue = r2(r.items - Math.min(num(r.discount), r.items) + num(r.delivery_fee));
    return { kind: 'receipt', id: r.id, date: r.sale_date, label: `${receiptNo(r)} · ${r.customer_name || 'No name'}`, names: r.names, revenue, cost: r2((r.cost || 0) + num(r.delivery_cost)), missing: r.missing > 0, href: `/admin/receipts/${r.id}`,
      delivery: r.fulfillment === 'delivery' || num(r.delivery_fee) > 0, fee: num(r.delivery_fee), dcost: r.delivery_cost, city: r.customer_city, customer: r.customer_name, no: receiptNo(r) };
  });
  // Plants marked sold without a receipt: count them at list price.
  const { results: loose } = await db.prepare(
    `SELECT * FROM plants WHERE status='sold' AND COALESCE(not_a_sale,0)=0 AND sold_at>=? AND sold_at<? AND id NOT IN (SELECT plant_id FROM receipt_items WHERE plant_id IS NOT NULL)`).bind(from, to).all();
  loose.forEach((p) => sales.push({ kind: 'plant', id: p.id, date: p.sold_at, label: p.name, names: 'No receipt, counted at list price', revenue: num(p.price), cost: plantCost(p) ?? 0, missing: plantCost(p) == null, href: `/admin/plants/${p.id}` }));
  sales.sort((a, b) => (a.date < b.date ? 1 : -1));
  const revenue = r2(sales.reduce((s, x) => s + x.revenue, 0)), cost = r2(sales.reduce((s, x) => s + x.cost, 0));
  // Current inventory.
  const { results: inv } = await db.prepare(`SELECT * FROM plants WHERE status='available' ORDER BY updated_at DESC`).all();
  const invCost = r2(inv.reduce((s, p) => s + (plantCost(p) ?? 0), 0)), invValue = r2(inv.reduce((s, p) => s + num(p.price), 0));
  const { results: due } = await db.prepare(`SELECT r.*, COALESCE((SELECT SUM(price*qty) FROM receipt_items WHERE receipt_id=r.id),0) items FROM receipts r WHERE r.kind='invoice'`).all();
  const deliveries = sales.filter((x) => x.delivery);
  const dFees = r2(deliveries.reduce((a, x) => a + x.fee, 0)), dCost = r2(deliveries.reduce((a, x) => a + num(x.dcost), 0));
  return { from, to, deliveries, dFees, dCost, sales, revenue, cost, profit: r2(revenue - cost), inv, invCost, invValue, invMissing: inv.filter((p) => plantCost(p) == null).length,
    due: due.map((r) => ({ ...r, amount: r2(r.items - num(r.discount) + num(r.delivery_fee)) })) };
}

function deliveryView(R, stat) {
  const D = R.deliveries, net = r2(R.dFees - R.dCost), noCost = D.filter((x) => x.dcost == null).length, free = D.filter((x) => !x.fee).length;
  return html`<section class="a-card"><h2>Delivery</h2>
  <div class="p-stats">${stat('Deliveries', D.length, free ? `${free} free` : '')}${stat('Fees collected', usd(R.dFees), D.length ? 'avg ' + usd(R.dFees / D.length) : '')}${stat('Your delivery cost', usd(R.dCost), 'gas, helpers')}${stat('Delivery net', usd(net), net < 0 ? 'costing more than you charge' : '')}</div>
  ${noCost ? html`<p class="a-muted">⚠ ${noCost} deliver${noCost > 1 ? 'ies have' : 'y has'} no delivery cost entered. Add it on the receipt (Edit → Your delivery cost).</p>` : ''}
  <ul class="p-rows">${D.map((x) => html`<li><a href="${x.href}"><span><strong>${x.customer || 'No name'}${x.city ? ' · ' + x.city : ''}</strong><small>${x.date} · ${x.no}</small></span>
    <span class="p-num"><b>${x.dcost == null ? usd(x.fee) : usd(x.fee - num(x.dcost))}</b><small>${x.fee ? usd(x.fee) + ' fee' : 'free'} − ${x.dcost == null ? '?' : usd(x.dcost)}</small></span></a></li>`)}</ul>
  ${D.length ? '' : html`<p class="a-muted">No deliveries in this period. Receipts set to "Delivery" (or with a delivery fee) show up here.</p>`}
</section>`;
}

export function registerProfit(admin, shell) {
  admin.get('/profit', async (c) => {
    const period = PERIODS.some(([k]) => k === c.req.query('p')) ? c.req.query('p') : 'month';
    const view = c.req.query('v') === 'delivery' ? 'delivery' : 'sales';
    const R = await report(c.env.DB, period);
    const stat = (label, val, sub = '') => html`<div class="p-stat"><small>${label}</small><b>${val}</b>${sub ? html`<small>${sub}</small>` : ''}</div>`;
    return shell(c, 'Profit', html`
<div class="a-head"><h1>Profit</h1><a class="a-link" href="/admin/profit.csv?p=${period}&v=${view}">Download CSV</a></div>
<nav class="p-views" aria-label="Report">${[['sales', 'Sales & stock'], ['delivery', 'Delivery']].map(([k, l]) => html`<a href="?v=${k}&p=${period}" class="${view === k ? 'on' : ''}">${l}</a>`)}</nav>
<nav class="a-tabs" aria-label="Period">${PERIODS.map(([k, l]) => html`<a href="?v=${view}&p=${k}" class="${period === k ? 'on' : ''}">${l}</a>`)}</nav>
${view === 'delivery' ? deliveryView(R, stat) : html`
<section class="a-card"><h2>Sales</h2>
  <div class="p-stats">${stat('Revenue', usd(R.revenue), 'before tax, incl. delivery')}${stat('Costs', usd(R.cost), 'plants, pots & delivery')}${stat('Profit', usd(R.profit), 'margin ' + pct(R.profit, R.revenue))}${stat('Sales', R.sales.length)}</div>
  ${R.sales.some((s) => s.missing) ? html`<p class="a-muted">⚠ Some sales have no cost entered, so profit is overstated. Add costs on the plant (or the receipt line).</p>` : ''}
  <ul class="p-rows">${R.sales.map((s) => html`<li><a href="${s.href}"><span><strong>${s.label}</strong><small>${s.date} · ${s.names || ''}</small></span>
    <span class="p-num"><b>${usd(s.revenue - s.cost)}</b><small>${usd(s.revenue)} − ${s.missing ? '?' : usd(s.cost)}</small></span></a></li>`)}</ul>
  ${R.sales.length ? '' : html`<p class="a-muted">No sales in this period.</p>`}
</section>
<section class="a-card"><h2>In stock now</h2>
  <div class="p-stats">${stat('Plants', R.inv.length)}${stat('Invested', usd(R.invCost))}${stat('List value', usd(R.invValue))}${stat('Potential profit', usd(R.invValue - R.invCost), 'margin ' + pct(R.invValue - R.invCost, R.invValue))}</div>
  ${R.invMissing ? html`<p class="a-muted">⚠ ${R.invMissing} plant${R.invMissing > 1 ? 's have' : ' has'} no cost entered yet.</p>` : ''}
  <ul class="p-rows">${R.inv.map((p) => { const cost = plantCost(p); return html`<li><a href="/admin/plants/${p.id}">
    ${photosOf(p)[0] ? html`<img src="${img(photosOf(p)[0], 'sm')}" alt="">` : ''}
    <span><strong>${p.name}</strong><small>${cost == null ? 'No cost entered' : `Plant ${usd(p.plant_cost)} · Pot ${usd(p.pot_cost)}${p.extra_cost ? ' · Other ' + usd(p.extra_cost) : ''}`}</small></span>
    <span class="p-num"><b>${cost == null ? '—' : usd(num(p.price) - cost)}</b><small>${usd(p.price)} list${cost == null ? '' : ' · ' + pct(num(p.price) - cost, num(p.price))}</small></span></a></li>`; })}</ul>
</section>
${R.due.length ? html`<section class="a-card"><h2>Unpaid invoices</h2><ul class="p-rows">${R.due.map((r) => html`<li><a href="/admin/receipts/${r.id}"><span><strong>${receiptNo(r)} · ${r.customer_name || 'No name'}</strong><small>${r.sale_date}</small></span><span class="p-num"><b>${usd(r.amount)}</b></span></a></li>`)}</ul></section>` : ''}`}`);
  });

  admin.get('/profit.csv', async (c) => {
    const period = PERIODS.some(([k]) => k === c.req.query('p')) ? c.req.query('p') : 'all';
    const R = await report(c.env.DB, period);
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    if (c.req.query('v') === 'delivery') {
      const rows = [['Date', 'Receipt', 'Customer', 'City', 'Fee charged', 'Your cost', 'Net'].map(q).join(',')]
        .concat(R.deliveries.map((x) => [x.date, x.no, x.customer, x.city, x.fee, x.dcost ?? '', x.dcost == null ? '' : r2(x.fee - num(x.dcost))].map(q).join(',')));
      c.header('Content-Type', 'text/csv; charset=utf-8');
      c.header('Content-Disposition', `attachment; filename="ocplants-delivery-${period}.csv"`);
      return c.body(rows.join('\n'));
    }
    const rows = [['Date', 'Sale', 'Items', 'Revenue (pre-tax)', 'Cost', 'Profit', 'Cost missing'].map(q).join(',')]
      .concat(R.sales.map((s) => [s.date, s.label, s.names, s.revenue, s.cost, r2(s.revenue - s.cost), s.missing ? 'yes' : ''].map(q).join(',')));
    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="ocplants-profit-${period}.csv"`);
    return c.body(rows.join('\n'));
  });
}
