// Where a lead, estimate or sale came from, in one shape everywhere:
//   lead_source  one of LEAD_SOURCES
//   lead_detail  optional: which listing, post or person, or how we know
//   ad_id        optional: the Meta ad (entities.id where source='meta_ads'), so ad spend can be set against leads and sales
//   ad_sure      1 = confirmed, 0 = likely (for example matched on timing only)
// Private: never shown to a customer.
import { html, raw } from 'hono/html';

export const LEAD_SOURCES = ['Facebook Marketplace', 'Instagram', 'Instagram ad', 'Facebook ad', 'Google', 'Website', 'OfferUp', 'Nextdoor', 'Yelp', 'Referral', 'Repeat customer', 'In person', 'Other'];

const COLS = { lead_source: 'TEXT', lead_detail: 'TEXT', ad_id: 'TEXT', ad_sure: 'INTEGER' };
const NEEDS = { inquiries: COLS, receipts: { ...COLS, estimate_id: 'INTEGER' }, estimates: { ...COLS, inquiry_id: 'INTEGER' } };
const ready = new Set();
// Adds the columns above to a table that already exists (same as migration 0024).
export async function ensureLead(db, table) {
  if (ready.has(table)) return;
  const have = new Set((await db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all()).results.map((r) => r.name));
  if (!have.size) return;
  for (const [col, type] of Object.entries(NEEDS[table])) if (!have.has(col)) { try { await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`).run(); } catch (e) { if (!/duplicate column/i.test(String(e))) throw e; } }
  ready.add(table);
}

const parse = (s) => { try { return JSON.parse(s) || {}; } catch { return {}; } };
export async function listAds(db) {
  try {
    const { results } = await db.prepare(`SELECT id, name, extra FROM entities WHERE source='meta_ads' ORDER BY name`).all();
    return results.map((r) => { const x = parse(r.extra); return { id: r.id, name: r.name, on: x.status === 'ACTIVE', tag: new URLSearchParams(x.url_tags || '').get('utm_content') || '' }; }).sort((a, b) => b.on - a.on);
  } catch (e) { return []; } // no ad data synced yet
}
export const adName = (ads, id) => (id ? (ads.find((a) => a.id === id) || { name: 'ad ' + id }).name : '');
// The ad whose link carries this utm_content tag. Nothing when no ad, or more than one, uses it.
export function adByTag(ads, tag) { const m = tag ? ads.filter((a) => a.tag === tag) : []; return m.length === 1 ? m[0] : null; }
// Reads the tag out of the wording track.js writes: "an Instagram ad (video-yucca)" or "facebook / paid / campaign / video-yucca; landed on ...".
export function tagOf(text) {
  const t = String(text || ''), ad = /\bad \(([^)]+)\)/.exec(t);
  return ad ? ad[1] : (/\/ (?:paid|cpc|ppc) \//.test(t) ? (t.split(';')[0].split(' / ')[3] || '').trim() : '');
}

export const leadFields = (v, ads) => html`<div class="a-chips" role="radiogroup" aria-label="Where this came from">${LEAD_SOURCES.map((x) => html`<label><input type="radio" name="lead_source" value="${x}" ${x === v.lead_source ? raw('checked') : ''}><span>${x}</span></label>`)}<label><input type="radio" name="lead_source" value="" ${v.lead_source ? '' : raw('checked')}><span>Not sure</span></label></div>
<label>Which ad? (optional)<select name="ad_id"><option value="">Not from an ad, or not known</option>${v.ad_id && !ads.some((a) => a.id === v.ad_id) ? html`<option value="${v.ad_id}" selected>Ad ${v.ad_id}</option>` : ''}${ads.map((a) => html`<option value="${a.id}" ${a.id === v.ad_id ? raw('selected') : ''}>${a.name}${a.on ? '' : ' (off)'}</option>`)}</select></label>
<label class="a-check"><input type="checkbox" name="ad_sure" value="1" ${v.ad_sure ? raw('checked') : ''}> I'm sure about the ad (untick if it's a best guess)</label>
<label>Which listing, post or person? (optional)<input name="lead_detail" value="${v.lead_detail || ''}" maxlength="160" autocomplete="off" placeholder="e.g. Large Statement Plants listing"></label>`;
// Order: lead_source, lead_detail, ad_id, ad_sure.
export const LEAD_COLS = ['lead_source', 'lead_detail', 'ad_id', 'ad_sure'];
export function readLead(one) {
  const ad = /^\d{5,30}$/.test(one('ad_id')) ? one('ad_id') : null;
  return [LEAD_SOURCES.includes(one('lead_source')) ? one('lead_source') : null, one('lead_detail').slice(0, 160) || null, ad, ad ? (one('ad_sure') === '1' ? 1 : 0) : null];
}
export const leadLine = (r, ads) => [r.lead_source, r.ad_id && `${adName(ads, r.ad_id)}${r.ad_sure ? '' : ' (likely, not confirmed)'}`, r.lead_detail].filter(Boolean).join(' · ');

// "2026-12-27T07:22" typed in Pacific time -> "2026-12-27 15:22:00" UTC, as the database stores it.
export function pacificToUtc(s) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s || '')) return null;
  const guess = Date.parse(s + ':00Z');
  if (isNaN(guess)) return null;
  const wall = (t) => Date.parse(new Date(t).toLocaleString('sv-SE', { timeZone: 'America/Los_Angeles' }).replace(' ', 'T') + 'Z');
  let t = guess + (guess - wall(guess)); t += guess - wall(t);
  return new Date(t).toISOString().slice(0, 19).replace('T', ' ');
}
export const pacificInput = (utc) => new Date(utc ? utc.replace(' ', 'T') + 'Z' : Date.now()).toLocaleString('sv-SE', { timeZone: 'America/Los_Angeles' }).slice(0, 16).replace(' ', 'T');
