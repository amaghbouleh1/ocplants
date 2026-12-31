import { marked } from 'marked';
import { SITE, TAGS } from './config.js';

export const slugify = (s) =>
  String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/['’"]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

export const money = (n) => (n == null || n === '' ? '' : '$' + Number(n).toLocaleString('en-US'));
export const md = (s) => marked.parse(String(s || ''), { breaks: false });
export const stripMd = (s) => String(s || '').replace(/[#*_>`\[\]()!-]/g, '').replace(/\s+/g, ' ').trim();
export const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s);

export const tagLabel = (slug) => TAGS.find((t) => t.slug === slug)?.label || slug;
export const parseTags = (s) => String(s || '').split(',').map((t) => t.trim()).filter(Boolean);
export const photosOf = (p) => { try { return JSON.parse(p.photos || '[]'); } catch { return []; } };
export const img = (key, size = 'lg') => {
  if (!key) return '';
  const k = size === 'sm' ? key.replace(/\.jpg$/, '-sm.jpg') : key;
  return key.startsWith('photos/') ? `/${k}` : `/img/${k}`; // photos/ = bundled with the site, plants/ = uploaded via admin (R2)
};

export const LIGHT = { low: 'Low to medium light', medium: 'Medium, indirect light', bright: 'Bright, indirect light' };
export const CARE = { easy: 'Easy care', moderate: 'Moderate care', attentive: 'Attentive care' };
export const PET = { safe: 'Generally pet-safe', toxic: 'Not pet-safe (toxic if eaten)', unknown: '' };
export const PLACEMENT = { indoor: 'Indoor', 'indoor-outdoor': 'Indoor or covered outdoor', outdoor: 'Outdoor' };

export function dims(p) {
  const out = [];
  if (p.height_in) out.push(['Plant height', `${+p.height_in}″`]);
  if (p.width_in) out.push(['Plant width', `${+p.width_in}″`]);
  if (p.pot_diameter_in || p.pot_height_in)
    out.push(['Vessel', [p.pot_diameter_in && `${+p.pot_diameter_in}″ diameter`, p.pot_height_in && `${+p.pot_height_in}″ tall`].filter(Boolean).join(' × ')]);
  return out;
}

// Order for every public list of plants, set at /admin/arrange: shop_rank for available plants, collected_rank for sold ones.
// Plants not placed yet (new listings, new sales) come first.
const RANK = `CASE WHEN status='sold' THEN collected_rank ELSE shop_rank END`;
export const SHOP_ORDER = `(${RANK}) IS NOT NULL, ${RANK}, sold_at DESC, featured DESC, created_at DESC, id`;
export const HOME_COUNT = 8; // plants in "Available now" on the homepage
export const STRIP_COUNT = 20; // plants in the scrolling "The collection" strip on the homepage

// Every plant that can be in "The collection" strip, in strip order; the homepage shows the first STRIP_COUNT.
// The order is set at /admin/arrange?s=strip (settings key strip_order, a JSON list of plant ids). A plant keeps its place when it sells.
// Until an order is saved, the strip alternates the first available and sold plants.
export async function stripPlants(db, cols) {
  const [{ results }, row] = await Promise.all([
    db.prepare(`SELECT ${cols} FROM plants WHERE status IN ('available','sold') ORDER BY ${SHOP_ORDER}`).all(),
    db.prepare(`SELECT value FROM settings WHERE key='strip_order'`).first().catch(() => null), // no settings table yet
  ]);
  const all = results.filter((p) => photosOf(p).length && !(SITE.stripHide || []).includes(p.slug));
  const avail = all.filter((p) => p.status === 'available'), sold = all.filter((p) => p.status === 'sold');
  let ids = [];
  try { ids = JSON.parse(row?.value || '[]'); } catch (e) { /* unreadable: use the automatic order */ }
  if (Array.isArray(ids) && ids.length) {
    const at = new Map(ids.map((id, i) => [id, i]));
    const placed = all.filter((p) => at.has(p.id)).sort((a, b) => at.get(a.id) - at.get(b.id));
    const isNew = (p) => !at.has(p.id);
    return { custom: true, isNew, plants: [...avail.filter(isNew), ...placed, ...sold.filter(isNew)] };
  }
  const a = avail.slice(0, HOME_COUNT), s = sold.slice(0, STRIP_COUNT - HOME_COUNT), plants = [];
  for (let i = 0; i < Math.max(a.length, s.length); i++) { if (a[i]) plants.push(a[i]); if (s[i]) plants.push(s[i]); }
  return { custom: false, isNew: () => false, plants: [...plants, ...avail.slice(a.length), ...sold.slice(s.length)] };
}

export const today = () => new Date().toISOString().slice(0, 10);

export async function livePosts(db, limit = 100) {
  const { results } = await db.prepare(
    `SELECT id, slug, title, excerpt, cover, publish_at, updated_at FROM posts
     WHERE status = 'scheduled' AND publish_at <= ? ORDER BY publish_at DESC, id ASC LIMIT ?`
  ).bind(today(), limit).all();
  return results;
}

// ---- Admin session: HMAC-signed expiring cookie ----
const enc = new TextEncoder();
async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' }[c]));
}
export async function makeSession(secret, days = 30) {
  const exp = Date.now() + days * 864e5;
  return `${exp}.${await hmac(secret, String(exp))}`;
}
export async function checkSession(secret, token) {
  if (!token || !secret) return false;
  const [exp, sig] = token.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await hmac(secret, exp));
}
export function safeEqual(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

// Botanical name as HTML: genus and species italic, 'Cultivar' upright in quotes.
export function botanicalHtml(name) {
  if (!name) return '';
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return String(name).split(/('[^']+')/).filter(Boolean)
    .map((part) => (part.startsWith("'") ? `<span class="cv">${esc(part)}</span>` : part.trim() ? `<i>${esc(part)}</i>` : esc(part)))
    .join('');
}
// Page title for a plant: adds the botanical name after the common name when it still fits in search results.
export function plantTitle(p, sold) {
  const base = p.seo_title || `${p.name} — ${sold ? 'Collected' : 'For Sale in Orange County'}`;
  if (!p.botanical || base.toLowerCase().includes(p.botanical.toLowerCase().split(' ')[0].replace(/'/g, ''))) return base;
  const core = base.replace(/\s*\|\s*OC Plants\s*$/, '');
  const withBot = core.includes(p.name) ? core.replace(p.name, `${p.name} (${p.botanical})`) : `${core} (${p.botanical})`;
  return (withBot + ' | OC Plants').length <= 75 ? withBot : base;
}

// Private: total of what was paid for a plant (plant + pot + other), or null if nothing entered.
export const plantCost = (p) => (p.plant_cost == null && p.pot_cost == null && p.extra_cost == null ? null
  : Math.round(((+p.plant_cost || 0) + (+p.pot_cost || 0) + (+p.extra_cost || 0)) * 100) / 100);
