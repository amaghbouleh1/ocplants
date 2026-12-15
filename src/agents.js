// Agent-readiness helpers: markdown negotiation, link headers, public inventory API and API catalog.
import { photosOf, img, parseTags, LIGHT, CARE, PET, PLACEMENT } from './lib.js';
import { contact } from './layout.js';

export const CONTENT_SIGNAL = 'search=yes, ai-input=yes, ai-train=yes';

export function wantsMarkdown(accept = '') {
  const parts = accept.toLowerCase().split(',').map((p) => {
    const [type, ...params] = p.trim().split(';');
    const q = params.map((x) => x.trim()).find((x) => x.startsWith('q='));
    return { type: type.trim(), q: q ? parseFloat(q.slice(2)) : 1 };
  });
  const md = parts.find((p) => p.type === 'text/markdown' || p.type === 'text/*');
  if (!md || md.q === 0) return false;
  const html = parts.find((p) => p.type === 'text/html');
  return !html || md.q >= html.q;
}

const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));

export function htmlToMarkdown(html, base) {
  const title = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const desc = (html.match(/<meta name="description" content="([^"]*)"/i) || [])[1] || '';
  let m = (html.match(/<main[^>]*>([\s\S]*?)<\/main>/i) || [, html])[1];
  m = m.replace(/<(script|style|form|svg|noscript)[\s\S]*?<\/\1>/gi, '')
    .replace(/<nav class="(crumbs|chips)"[\s\S]*?<\/nav>/gi, '')
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n')
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n')
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n')
    .replace(/<summary[^>]*>([\s\S]*?)<\/summary>/gi, '\n### $1\n')
    .replace(/<img[^>]*alt="([^"]*)"[^>]*src="([^"]*)"[^>]*>/gi, (_, a, s) => `![${a}](${s.startsWith('http') ? s : base + s})`)
    .replace(/<img[^>]*src="([^"]*)"[^>]*alt="([^"]*)"[^>]*>/gi, (_, s, a) => `![${a}](${s.startsWith('http') ? s : base + s})`)
    .replace(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, h, t) => `[${t.replace(/<[^>]+>/g, '').trim()}](${h.startsWith('/') ? base + h : h})`)
    .replace(/<li[^>]*>/gi, '\n- ').replace(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi, '\n- **$1:** $2')
    .replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, '**$2**').replace(/<(em|i)>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<blockquote[^>]*>/gi, '\n> ').replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|figure|blockquote|ul|ol|dl|table|tr)>/gi, '\n\n').replace(/<t[dh][^>]*>/gi, ' | ')
    .replace(/<[^>]+>/g, '');
  m = decode(m).split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return `---\ntitle: ${decode(title)}\ndescription: ${decode(desc)}\n---\n\n${m}\n`;
}

export const LINK_HEADER = '</sitemap.xml>; rel="sitemap"; type="application/xml", </llms.txt>; rel="describedby"; type="text/markdown", </.well-known/api-catalog>; rel="api-catalog"';

const plantJson = (p, base) => ({
  id: 'OCP-' + p.id, slug: p.slug, name: p.name, botanical_name: p.botanical || null,
  status: p.status, price: p.price, currency: 'USD',
  height_in: p.height_in, width_in: p.width_in, vessel: p.vessel,
  vessel_diameter_in: p.pot_diameter_in, vessel_height_in: p.pot_height_in,
  light: p.light ? LIGHT[p.light] : null, care: p.care ? CARE[p.care] : null,
  pet_safety: p.pet_safety && PET[p.pet_safety] ? PET[p.pet_safety] : null,
  placement: p.placement ? PLACEMENT[p.placement] : null, tags: parseTags(p.tags),
  url: `${base}/plants/${p.slug}`, images: photosOf(p).map((k) => base + img(k)),
  fulfillment: 'Pickup in North Tustin, CA or hand delivery (fee by drive time). No shipping. Pay by Zelle or cash.',
});

export function registerAgentRoutes(app) {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' };

  app.get('/api/plants', async (c) => {
    const base = contact(c.env).url;
    const status = ['available', 'sold'].includes(c.req.query('status')) ? c.req.query('status') : 'available';
    const { results } = await c.env.DB.prepare(`SELECT * FROM plants WHERE status=? ORDER BY featured DESC, created_at DESC`).bind(status).all();
    return c.json({ business: 'OC Plants', location: 'North Tustin, Orange County, CA', contact: `${base}/contact`, count: results.length, plants: results.map((p) => plantJson(p, base)) }, 200, cors);
  });
  app.get('/api/plants/:slug', async (c) => {
    const p = await c.env.DB.prepare(`SELECT * FROM plants WHERE slug=? AND status!='hidden'`).bind(c.req.param('slug')).first();
    return p ? c.json(plantJson(p, contact(c.env).url), 200, cors) : c.json({ error: 'not found' }, 404, cors);
  });
  app.get('/api/openapi.json', (c) => {
    const base = contact(c.env).url;
    return c.json({
      openapi: '3.1.0',
      info: { title: 'OC Plants Inventory API', version: '1.0.0', description: 'Read-only inventory of one-of-a-kind statement plants from OC Plants (North Tustin, Orange County, CA). To buy, contact the studio — pickup or hand delivery only.' },
      servers: [{ url: base }],
      paths: {
        '/api/plants': { get: { summary: 'List plants', parameters: [{ name: 'status', in: 'query', schema: { type: 'string', enum: ['available', 'sold'], default: 'available' } }], responses: { 200: { description: 'Plants with price, size, vessel, care and photos' } } } },
        '/api/plants/{slug}': { get: { summary: 'Get one plant', parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'One plant' }, 404: { description: 'Not found' } } } },
      },
    }, 200, cors);
  });
  app.get('/.well-known/api-catalog', (c) => {
    const base = contact(c.env).url;
    return c.body(JSON.stringify({
      linkset: [{
        anchor: `${base}/api/plants`,
        'service-desc': [{ href: `${base}/api/openapi.json`, type: 'application/vnd.oai.openapi+json' }],
        'service-doc': [{ href: `${base}/llms.txt`, type: 'text/markdown' }],
      }],
    }), 200, { 'Content-Type': 'application/linkset+json', ...cors });
  });
}
