import { html, raw } from 'hono/html';
import { SITE, SERVICE_AREAS } from './config.js';

export const contact = (env) => ({
  tel: env.PHONE_E164 || '',
  telDisplay: env.PHONE_DISPLAY || '',
  email: env.CONTACT_EMAIL || '',
  url: (env.SITE_URL || 'https://ocplants.com').replace(/\/$/, ''),
});

export function businessSchema(env) {
  const k = contact(env);
  return {
    '@context': 'https://schema.org',
    '@type': ['GardenStore', 'LocalBusiness'],
    '@id': k.url + '/#business',
    name: SITE.name,
    description: 'Statement plants, indoor trees and custom plant installations for homes, offices and real estate staging across Orange County and Southern California.',
    url: k.url,
    telephone: k.tel || undefined,
    email: k.email || undefined,
    image: k.url + '/og.jpg',
    priceRange: '$$',
    address: { '@type': 'PostalAddress', addressLocality: SITE.locality, addressRegion: SITE.region, addressCountry: 'US' },
    areaServed: Object.values(SERVICE_AREAS).flat().map((c) => ({ '@type': 'City', name: c + ', CA' })),
    aggregateRating: SITE.reviewSummary.count
      ? { '@type': 'AggregateRating', ratingValue: SITE.reviewSummary.rating, reviewCount: SITE.reviewSummary.count }
      : undefined,
    sameAs: [SITE.instagram, SITE.facebook].filter(Boolean),
  };
}

const NAV = [
  ['/shop', 'Shop'],
  ['/collected', 'Collected'],
  ['/installations', 'Installations'],
  ['/staging', 'Staging'],
  ['/journal', 'Journal'],
  ['/contact', 'Contact'],
];

export function layout(c, { title, description, path = c.req.path, image, schema = [], body, noindex = false }) {
  const env = c.env;
  const k = contact(env);
  const canonical = k.url + path;
  const ogImage = image ? (image.startsWith('http') ? image : k.url + image) : k.url + '/og.jpg';
  const fullTitle = title.includes(SITE.name) ? title : `${title} | ${SITE.name}`;
  const ld = [businessSchema(env), ...schema];
  return c.html(html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${fullTitle}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${canonical}">
${noindex ? raw('<meta name="robots" content="noindex">') : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE.name}">
<meta property="og:title" content="${fullTitle}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${ogImage}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#F3EFE7">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/cormorant-garamond-latin-500-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/manrope-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/site.css?v=6">
<script type="application/ld+json">${raw(JSON.stringify(ld.length === 1 ? ld[0] : ld).replace(/</g, '\\u003c'))}</script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="wordmark" href="/" aria-label="OC Plants home">OC<span>Plants</span></a>
    <nav class="nav-desktop" aria-label="Main">${NAV.map(([h, l]) => html`<a href="${h}" ${path.startsWith(h) ? raw('aria-current="page"') : ''}>${l}</a>`)}</nav>
    <details class="nav-mobile">
      <summary aria-label="Menu"><span></span><span></span></summary>
      <nav aria-label="Mobile">
        ${NAV.map(([h, l]) => html`<a href="${h}">${l}</a>`)}
        <a href="/maintenance">Maintenance</a><a href="/delivery">Pickup &amp; Delivery</a><a href="/about">About</a>
        ${k.tel ? html`<a class="nav-call" href="tel:${k.tel}">Call or text ${k.telDisplay}</a>` : ''}
      </nav>
    </details>
  </div>
</header>
<main id="main">${body}</main>
<footer class="site-footer">
  <div class="wrap footer-grid">
    <div>
      <a class="wordmark light" href="/">OC<span>Plants</span></a>
      <p class="footer-note">Statement plants, indoor trees and custom installations. Pickup in ${SITE.locality}; hand delivery across Southern California.</p>
      ${k.tel ? html`<p><a href="tel:${k.tel}">${k.telDisplay}</a></p>` : ''}
      ${k.email ? html`<p><a href="mailto:${k.email}">${k.email}</a></p>` : ''}
    </div>
    <div>
      <h2 class="eyebrow">Shop</h2>
      <a href="/shop">Available now</a><a href="/shop/statement">Statement plants</a><a href="/shop/tall">Tall plants</a><a href="/shop/low-light">Low light plants</a><a href="/shop/trees">Indoor trees</a><a href="/collected">Collected pieces</a>
    </div>
    <div>
      <h2 class="eyebrow">Services</h2>
      <a href="/custom">Custom pieces</a><a href="/installations">Installations</a><a href="/staging">Real estate staging</a><a href="/maintenance">Plant maintenance</a><a href="/delivery">Pickup &amp; delivery</a>
    </div>
    <div>
      <h2 class="eyebrow">Studio</h2>
      <a href="/about">About</a><a href="/journal">Journal</a><a href="/contact">Contact</a>
    </div>
  </div>
  <div class="wrap footer-areas">
    <p><strong>Serving</strong> ${Object.values(SERVICE_AREAS).flat().join(' · ')}</p>
    <p>© ${new Date().getFullYear()} ${SITE.name} · ocplants.com</p>
  </div>
</footer>
</body>
</html>`);
}
