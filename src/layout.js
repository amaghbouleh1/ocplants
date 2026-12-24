import { trackingHead } from './tracking.js';
import { ownVisit } from './insights.js';
import { html, raw } from 'hono/html';
import { SITE, SERVICE_AREAS } from './config.js';

export const contact = (env) => ({
  tel: env.PHONE_E164 || '',
  telDisplay: env.PHONE_DISPLAY || '',
  // PUBLIC_EMAIL is the address shown on the site; CONTACT_EMAIL is where inquiry alerts are sent.
  email: env.PUBLIC_EMAIL || env.CONTACT_EMAIL || '',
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
    sameAs: [SITE.instagram, SITE.facebook, SITE.googleMaps, SITE.nextdoor].filter(Boolean),
    // Same hours as the Google, Bing, Yelp and Nextdoor listings (inquiries any time; pickup by appointment).
    openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], opens: '00:00', closes: '23:59' }],
    logo: k.url + '/logo.png',
    slogan: SITE.tagline,
    paymentAccepted: 'Cash, Zelle',
    currenciesAccepted: 'USD',
    geo: { '@type': 'GeoCoordinates', latitude: 33.764, longitude: -117.794 },
    knowsAbout: ['Statement plants', 'Sculptural plants', 'Indoor trees', 'Queensland bottle trees', 'ZZ plants', 'Dracaena marginata', 'Ponytail palms', 'Money trees', 'Interior plant installation', 'Real estate plant staging', 'Plant maintenance'],
    makesOffer: [
      ['Statement plants and indoor trees', '/shop'], ['Custom plant sourcing', '/custom'], ['Home and office plant installation', '/installations'],
      ['Real estate plant staging', '/staging'], ['Plant maintenance plans', '/maintenance'], ['Hand delivery', '/delivery'],
    ].map(([name, path]) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name, url: k.url + path } })),
  };
}
export const websiteSchema = (env) => {
  const k = contact(env);
  return { '@context': 'https://schema.org', '@type': 'WebSite', '@id': k.url + '/#website', url: k.url, name: SITE.name, alternateName: ['OC Plants Studio', 'ocplants.com'], description: 'Statement plants and indoor trees for Orange County homes, offices and listings.', publisher: { '@id': k.url + '/#business' }, inLanguage: 'en-US' };
};

const NAV_L = [['/shop', 'Shop'], ['/collected', 'Collected'], ['/installations', 'Installations']];
const NAV_R = [['/staging', 'Staging'], ['/journal', 'Journal'], ['/contact', 'Contact']];
const NAV = [...NAV_L, ...NAV_R];
const wordmark = (cls = '') => html`<a class="wordmark ${cls}" href="/"><span class="wm-oc">OC</span><span class="sr-only"> </span><span class="wm-pl">Plants</span><span class="sr-only">, home</span></a>`;
const fronds = raw('<div class="fronds" aria-hidden="true"><i></i><i></i></div>');
export { fronds };

const ASSET_V = 29;
// Footer links to the "where to buy" plant pages and city pages (kept here to avoid a circular import).
const SPECIES_NAV = [['/orange-county/queensland-bottle-tree', 'Queensland bottle trees'], ['/orange-county/zz-plant', 'ZZ plants'], ['/orange-county/dracaena-marginata', 'Dracaena'], ['/orange-county/ponytail-palm', 'Ponytail palms'], ['/orange-county/money-tree', 'Money trees'], ['/orange-county/rubber-plant', 'Rubber plants'], ['/orange-county/agave', 'Agaves']];
const CITY_NAV = [['/areas/newport-beach', 'Newport Beach'], ['/areas/laguna-beach', 'Laguna Beach'], ['/areas/irvine', 'Irvine'], ['/areas/tustin', 'Tustin'], ['/areas/orange', 'Orange'], ['/areas/costa-mesa', 'Costa Mesa'], ['/areas/huntington-beach', 'Huntington Beach'], ['/areas/yorba-linda', 'Yorba Linda'], ['/areas/dana-point', 'Dana Point'], ['/areas/san-clemente', 'San Clemente'], ['/areas/mission-viejo', 'Mission Viejo']];
const CITY_NAMES = CITY_NAV.map((x) => x[1]);

export function layout(c, { title, description, path = c.req.path, image, schema = [], body, noindex = false, track = null }) {
  const env = c.env;
  const k = contact(env);
  const own = ownVisit(c), cookies = c.req.header('cookie') || '';
  const joined = c.req.query('joined'); // set after the footer email form is sent
  const canonical = k.url + path;
  const ogImage = image ? (image.startsWith('http') ? image : k.url + image) : k.url + '/og.jpg';
  // Add the brand only when it fits: Google shows about 60 characters of a title.
  const fullTitle = title.includes(SITE.name) || title.length + SITE.name.length + 3 > 60 ? title : `${title} | ${SITE.name}`;
  const ld = [businessSchema(env), ...(path === '/' ? [websiteSchema(env)] : []), ...schema];
  const link = ([h, l]) => html`<a href="${h}" ${path.startsWith(h) ? raw('aria-current="page"') : ''}>${l}</a>`;
  return c.html(html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${fullTitle}</title>
<meta name="description" content="${description}">
${/^[a-z0-9]{20,40}$/.test(c.env.META_DOMAIN_VERIFICATION || '') ? html`<meta name="facebook-domain-verification" content="${c.env.META_DOMAIN_VERIFICATION}">` : ''}
<link rel="canonical" href="${canonical}">
${noindex ? raw('<meta name="robots" content="noindex">') : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE.name}">
<meta property="og:title" content="${fullTitle}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${ogImage}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#08150F">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon-96.png" sizes="96x96" type="image/png">
<link rel="icon" href="/favicon-192.png" sizes="192x192" type="image/png">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/fonts/bodoni-moda-latin-var.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/manrope-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/site.css?v=${ASSET_V}">
<script>document.documentElement.classList.add('js')</script>
${trackingHead(env, track, own)}
<script type="application/ld+json">${raw(JSON.stringify(ld.length === 1 ? ld[0] : ld).replace(/</g, '\\u003c'))}</script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap header-inner">
    <nav class="nav-desktop" aria-label="Main">${NAV_L.map(link)}</nav>
    ${wordmark()}
    <nav class="nav-desktop right" aria-label="More">${NAV_R.map(link)}</nav>
    <details class="nav-mobile">
      <summary aria-label="Menu"><span></span><span></span></summary>
      <nav aria-label="Mobile">
        ${NAV.map(([h, l]) => html`<a href="${h}">${l}</a>`)}
        <a class="sub" href="/custom">Custom pieces</a><a class="sub" href="/maintenance">Maintenance</a><a class="sub" href="/delivery">Pickup &amp; delivery</a><a class="sub" href="/about">About</a>
        ${k.tel ? html`<a class="nav-call" href="sms:${k.tel}">Text ${k.telDisplay}</a>` : ''}
      </nav>
    </details>
  </div>
</header>
<main id="main">${body}</main>
<footer class="site-footer">
  ${fronds}
  <div class="wrap">
    <div class="footer-brand">
      ${wordmark('big')}
      <p class="footer-note">Statement plants, indoor trees and custom installations. Pickup in ${SITE.locality}; hand delivery across Southern California.</p>
      <p class="footer-contact">${k.tel ? html`<a href="tel:${k.tel}">${k.telDisplay}</a>` : ''}${k.email ? html`<a href="mailto:${k.email}">${k.email}</a>` : ''}${SITE.instagram ? html`<a href="${SITE.instagram}" target="_blank" rel="noopener">Instagram ${SITE.instagramHandle}<span class="sr-only"> (opens in a new tab)</span></a>` : ''}${SITE.googleReview ? html`<a href="${SITE.googleReview}" target="_blank" rel="noopener">Review us on Google<span class="sr-only"> (opens in a new tab)</span></a>` : ''}</p>
    </div>
    <form class="drops" id="drops" method="post" action="/subscribe">
      <h2><label for="drops-email">New arrivals by email</label></h2>
      ${joined === '1' ? html`<p class="drops-ok" role="status">You're on the list. We'll email when new pieces arrive.</p>` : html`
      ${joined === '0' ? html`<p class="drops-err" role="alert">That email address doesn't look right. Check it and try again.</p>` : ''}
      <p>A short email when new pieces are ready, before they're listed anywhere else.</p>
      <div class="drops-row"><input id="drops-email" type="email" name="email" autocomplete="email" placeholder="you@example.com" required maxlength="200">
      <input class="hp" type="text" name="company" tabindex="-1" autocomplete="off" aria-hidden="true"><button class="btn sm">Join the list</button></div>
      <p class="drops-fine">Unsubscribe any time. <a href="/privacy">Privacy</a></p>`}
    </form>
    <div class="footer-grid">
      <div>
        <h2>Shop</h2>
        <a href="/shop">Available now</a><a href="/shop/statement">Statement plants</a><a href="/shop/tall">Tall plants</a><a href="/shop/low-light">Low light plants</a><a href="/shop/trees">Indoor trees</a><a href="/collected">Collected pieces</a>
      </div>
      <div>
        <h2>By plant</h2>
        ${SPECIES_NAV.map(([h, l]) => html`<a href="${h}">${l}</a>`)}
      </div>
      <div>
        <h2>Services</h2>
        <a href="/custom">Custom pieces</a><a href="/installations">Installations</a><a href="/staging">Real estate staging</a><a href="/maintenance">Plant maintenance</a><a href="/delivery">Pickup &amp; delivery</a>
      </div>
      <div>
        <h2>Studio</h2>
        <a href="/about">About</a><a href="/journal">Journal</a><a href="/areas">Areas we serve</a><a href="/orange-county">Where to buy</a><a href="/contact">Contact</a>
      </div>
    </div>
    <div class="footer-areas">
      <p><strong>Serving</strong> ${raw(CITY_NAV.map(([h, l]) => `<a href="${h}">${l}</a>`).join(', '))}, and ${Object.values(SERVICE_AREAS).flat().filter((x) => !CITY_NAMES.includes(x)).join(', ')}</p>
      <p>${SITE.name} · ${SITE.locality}, ${SITE.region} 92705 · Pickup by appointment${k.tel ? html` · <a href="tel:${k.tel}">${k.telDisplay}</a>` : ''}</p>
      <p>© ${new Date().getFullYear()} ${SITE.name}. Photos and text © ${SITE.name}. <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/returns">Returns</a> · <a href="/accessibility">Accessibility</a> · <a href="/privacy#choices">Your privacy choices</a></p>
    </div>
  </div>
</footer>
${!own && !/(?:^|;\s*)ocp_cc=1/.test(cookies) ? html`<section class="cc" aria-label="Cookie notice" data-cc-banner>
  <i class="cc-seed" aria-hidden="true"></i>
  <div class="cc-card">
    <p>We use cookies for analytics and to measure our ads. <a href="/privacy#cookies">Learn more</a></p>
    <div class="cc-actions"><button type="button" class="cc-btn" data-cc="ok">OK</button><button type="button" class="cc-btn" data-cc="optout">Opt out of ad cookies</button></div>
  </div>
</section>` : ''}
<script src="/js/site.js?v=${ASSET_V}" defer></script>
<script src="/js/track.js?v=${ASSET_V}" defer></script>
</body>
</html>`);
}
