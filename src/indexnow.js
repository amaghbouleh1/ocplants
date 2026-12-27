// IndexNow: tells Bing (which also feeds ChatGPT search and Copilot), Yandex, Seznam and Naver
// the moment a page is added or changed, instead of waiting for the next crawl.
// The key is public by design: search engines check it at /<key>.txt.
import { SHOP_TABS } from './config.js';
import { GUIDE_PATHS } from './guides.js';
import { livePosts } from './lib.js';

export const INDEXNOW_KEY = 'b582baea2d09a54784aea6ed5488e82b';

const site = (env) => (env.SITE_URL || 'https://ocplants.com').replace(/\/$/, '');

export async function pingIndexNow(env, paths) {
  const base = site(env);
  const urlList = [...new Set(paths.filter(Boolean).map((p) => (p.startsWith('http') ? p : base + p)))].slice(0, 10000);
  if (!urlList.length || !base.startsWith('https://ocplants.com')) return 'skipped';
  try {
    const r = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: new URL(base).host, key: INDEXNOW_KEY, keyLocation: `${base}/${INDEXNOW_KEY}.txt`, urlList }),
    });
    return `indexnow:${r.status} (${urlList.length})`;
  } catch (e) {
    return 'indexnow:error';
  }
}

// Daily cron: pages that changed in the last day, plus journal posts whose scheduled date arrived today.
export async function dailyIndexNow(env) {
  const { results: plants } = await env.DB.prepare(`SELECT slug FROM plants WHERE status!='hidden' AND updated_at >= datetime('now','-1 day')`).all();
  const { results: posts } = await env.DB.prepare(
    `SELECT slug FROM posts WHERE status='scheduled' AND (publish_at = date('now') OR (updated_at >= datetime('now','-1 day') AND publish_at <= date('now')))`
  ).all();
  if (!plants.length && !posts.length) return 'nothing new';
  const paths = [...plants.map((p) => '/plants/' + p.slug), ...posts.map((p) => '/journal/' + p.slug)];
  if (plants.length) paths.push('/', '/shop', '/collected');
  if (posts.length) paths.push('/journal');
  return pingIndexNow(env, paths);
}

// Every public page (same list as the sitemap).
export async function allPaths(env) {
  const { results: plants } = await env.DB.prepare(`SELECT slug FROM plants WHERE status!='hidden'`).all();
  const posts = await livePosts(env.DB, 1000);
  return ['/', '/shop', '/collected', '/custom', '/installations', '/staging', '/maintenance', '/delivery', '/about', '/contact', '/privacy', '/journal',
    ...SHOP_TABS.map((t) => '/shop/' + t.slug), ...GUIDE_PATHS, ...plants.map((p) => '/plants/' + p.slug), ...posts.map((p) => '/journal/' + p.slug)];
}
