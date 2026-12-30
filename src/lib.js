import { marked } from 'marked';
import { TAGS } from './config.js';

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

// Every stored size of an uploaded photo, for deletes. -md is 800 px wide (2:3 photo), see mdPath.
export const photoFiles = (k) => [k, k.replace('.jpg', '-md.jpg'), k.replace('.jpg', '-sm.jpg')];
// The 800 px copy of a photo bundled in public/photos/<slug>/<name>.jpg lives in R2 as covers/<slug>__<name>-md.jpg.
export const mdPath = (key) => '/img/' + (key.startsWith('photos/') ? 'covers/' + key.slice(7).replace('/', '__') : key).replace(/\.jpg$/, '-md.jpg');
// Card thumbnails: high-density screens get the 800 px copy, others keep the 467 px one.
export const thumbSet = (key) => `${img(key, 'sm')} 467w, ${mdPath(key)} 800w`;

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
