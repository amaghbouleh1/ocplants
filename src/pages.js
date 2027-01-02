import { sendMetaLead } from './tracking.js';
import { html, raw } from 'hono/html';
import { SITE, SHOP_TABS, SERVICE_AREAS, REVIEWS, FAQ, INTERIORS, PAIRINGS, ALSO_SOURCED, PLANT_CLIPS, pickInteriors } from './config.js';
import { addToList } from './subscribers.js';
import { layout, contact, fronds } from './layout.js';
import { grid, tagChips, plantCard, picture, inquiryForm, ctaBand, smsHref, breadcrumbs, tagLinks, roomsGallery, photoPair } from './components.js';
import { speciesLinks, cityLinks, arrow } from './guides.js';
import { estimate, zipForm, DELIVERY, feeFor } from './delivery.js';
import { pushAlert, hasPush } from './push.js';
import { ensureLead, listAds, adByTag, tagOf } from './leads.js';
import { money, md, photosOf, img, dims, LIGHT, CARE, PET, PLACEMENT, parseTags, stripMd, clip, livePosts, today, botanicalHtml, plantTitle, SHOP_ORDER, HOME_COUNT, STRIP_COUNT, stripPlants } from './lib.js';
import { arFor, CUBE } from './ar.js';

export const PLANT_COLS = 'id, slug, name, botanical, price, status, height_in, vessel, photos, tags, featured';

// Wide silent film of the collection in a room (homepage).
const film = () => html`<section class="film" data-video="/img/interiors/film-evening-light.mp4"><img src="/img/interiors/film-evening-light-sm.jpg" srcset="/img/interiors/film-evening-light-sm.jpg 600w, /img/interiors/film-evening-light.jpg 1280w" sizes="100vw" alt="Yucca against a sunlit plaster wall in a dining room, at the end of the day" loading="lazy" decoding="async" width="1280" height="720"></section>`;

export const reviewsBlock = () => html`
<section class="section reviews">
  <div class="wrap" data-reveal>
    <p class="rating" aria-label="${SITE.reviewSummary.rating} out of 5">${SITE.reviewSummary.rating.toFixed(1)}</p>
    <p class="stars" aria-hidden="true">★★★★★</p>
    <p class="lede">${SITE.reviewSummary.count} five-star reviews.</p>
    ${SITE.googleReview ? html`<p class="review-cta"><a href="${SITE.googleReview}" target="_blank" rel="noopener">Bought from us? Leave a Google review</a></p>` : ''}
    ${REVIEWS.length ? html`<div class="quotes" tabindex="0" role="group" aria-label="Customer reviews">${REVIEWS.map((r) => html`<figure><blockquote>“${r.quote}”</blockquote><figcaption>${r.name}${r.place ? ', ' + r.place : ''}</figcaption></figure>`)}</div>` : ''}
  </div>
</section>`;

const faqBlock = (items) => html`
<section class="section faq">
  <div class="wrap narrow">
    <h2 class="h2">Questions</h2>
    ${items.map((f) => html`<details><summary>${f.q}</summary><p>${f.a}</p></details>`)}
  </div>
</section>`;
const faqSchema = (items) => ({
  '@context': 'https://schema.org', '@type': 'FAQPage',
  mainEntity: items.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
});

// ---------------- Home ----------------
const mqItem = (p, dup = false) => html`
<a class="mq-item ${dup ? 'mq-dup' : ''}" href="/plants/${p.slug}" ${dup ? raw('aria-hidden="true" tabindex="-1"') : ''}>
  <img src="${img(photosOf(p)[0], 'sm')}" alt="${dup ? '' : p.name}" loading="lazy" decoding="async" width="467" height="700">
  <span class="mq-cap"><b>${p.name}</b>${p.botanical ? html`<em lang="la">${raw(botanicalHtml(p.botanical))}</em>` : ''}<span>${p.status === 'sold' ? 'Collected' : money(p.price)}</span></span>
</a>`;

// Hero photo URL without extension: { r2: true } entries live in R2 (/img/interiors/), older ones in public/photos/hero/.
const heroBase = (h) => (h.r2 ? '/img/interiors/' : '/photos/hero/') + h.key;

export async function home(c) {
  const db = c.env.DB;
  const [{ results: avail }, collection, posts] = await Promise.all([
    db.prepare(`SELECT ${PLANT_COLS} FROM plants WHERE status='available' ORDER BY ${SHOP_ORDER} LIMIT ${HOME_COUNT}`).all(),
    stripPlants(db, PLANT_COLS),
    livePosts(db, 3),
  ]);
  const hero = avail.find((p) => photosOf(p).length) || null;
  // One hero photo per visit, only from plants that are still available.
  const { results: live } = await db.prepare(`SELECT slug FROM plants WHERE status='available'`).all();
  const liveSet = new Set(live.map((r) => r.slug));
  const heroPool = (SITE.heroImages || []).filter((h) => (h.needs || [(h.href || '').replace('/plants/', '')]).every((s) => liveSet.has(s)));
  const heroList = heroPool.length ? heroPool : SITE.heroImages || [];
  // The image marked first: true opens every visit while its plant is available; otherwise one at random.
  const firstHero = heroList.find((h) => h.first);
  const heroPick = firstHero || (heroList.length ? heroList[Math.floor(Math.random() * heroList.length)] : null);
  const k = contact(c.env);
  const strip = collection.plants.slice(0, STRIP_COUNT);
  return layout(c, {
    title: 'OC Plants — Statement Plants & Indoor Trees in Orange County',
    description: 'One-of-a-kind statement plants and indoor trees in handmade vessels. Pickup in North Tustin or hand delivery across Orange County. Installs and staging.',
    path: '/',
    schema: [faqSchema(FAQ)],
    body: html`
<section class="hero">
  ${fronds}
  <div class="hero-media"${heroPick && heroPick.video ? html` data-video="/img/interiors/${heroPick.video}.mp4"` : ''}>${heroPick
    ? heroPick.video
      ? html`<a href="${heroPick.href || '/shop'}"><img class="still" src="/img/interiors/${heroPick.video}.jpg" srcset="/img/interiors/${heroPick.video}-sm.jpg 600w, /img/interiors/${heroPick.video}.jpg 1200w" sizes="(min-width: 960px) 46vw, 100vw" alt="${heroPick.alt}" fetchpriority="high" width="1200" height="1600"></a>`
      : html`<a href="${heroPick.href || '/shop'}"><picture>${heroPick.tall ? html`<source media="(max-width: 959px)" srcset="/img/interiors/${heroPick.tall}-sm.jpg 600w, /img/interiors/${heroPick.tall}.jpg 1200w" sizes="100vw">` : ''}<img ${heroPick.tall ? html`class="top" ` : ''}src="${heroBase(heroPick)}.jpg" srcset="${heroBase(heroPick)}-sm.jpg ${heroPick.r2 ? 600 : 900}w, ${heroBase(heroPick)}.jpg ${heroPick.r2 ? 1200 : 1600}w" sizes="(min-width: 960px) 46vw, 100vw" alt="${heroPick.alt}" fetchpriority="high" width="1600" height="1937"></picture></a>`
    : hero ? html`<img src="${img(photosOf(hero)[0])}" alt="${hero.name}" fetchpriority="high">` : ''}</div>
  <div class="hero-copy wrap">
    <p class="eyebrow">Orange County, California</p>
    <h1>Statement plants, chosen like art.</h1>
    <p class="lede">Sculptural plants and indoor trees, each potted in a vessel picked to match. One of a kind, ready to pick up or hand deliver.</p>
    <div class="btns"><a class="btn" href="/shop">Shop the collection</a><a class="btn ghost" href="/contact?kind=custom">Commission a piece</a></div>
    <p class="hero-proof"><span><b>★★★★★</b> ${SITE.reviewSummary.rating.toFixed(1)} from ${SITE.reviewSummary.count} reviews</span><span>Pickup in North Tustin or hand delivery</span></p>
  </div>
</section>

${strip.length > 3 ? html`<section class="marquee" aria-label="The collection">
  <div class="wrap mq-head"><h2 class="h2">The collection</h2><span class="mq-actions"><span class="mq-nav"><button type="button" class="mq-btn" data-dir="-1" aria-label="Previous plants" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><button type="button" class="mq-btn" data-dir="1" aria-label="Next plants"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></span><a class="more" href="/shop">Shop all</a></span></div>
  <div class="mq-view" tabindex="0" role="region" aria-label="Plants in the collection, scroll sideways"><div class="mq-track">${strip.map((p) => mqItem(p))}</div></div>
</section>` : ''}

<section class="section">
  <div class="wrap">
    <div class="section-head" data-reveal><h2 class="h2">Available now</h2><a class="more" href="/shop">View all</a></div>
    ${grid(avail)}
  </div>
</section>

<section class="section light split">
  <div class="wrap split-inner" data-reveal>
    <div><h2 class="h2">Every piece is a single piece.</h2></div>
    <div class="prose">
      <p>OC Plants is a small studio in North Tustin offering statement plants for homes, offices and listings across Southern California. We look for plants with real character — a bottle tree's swollen trunk, a ZZ plant's dense, glossy upright stems, a rubber plant's marbled leaves — and pair each one with a vessel chosen for it, from handmade ceramic to stone-look and designer planters.</p>
      <p>Because each plant is one of a kind, what you see is exactly what you get. When it's gone, it moves to our <a href="/collected">Collected</a> archive.</p>
    </div>
  </div>
</section>

${film()}
${roomsGallery({ heading: 'In real rooms', items: pickInteriors('china-doll-lounge', 'bottle-tree-steps', 'yucca-dining'), more: ['/installations', 'Installations'] })}

<section class="section services">
  <div class="wrap">
    <h2 class="h2" data-reveal>Beyond the single plant</h2>
    <div class="svc-grid">
      <a class="svc" href="/custom" data-reveal><h3>Custom pieces</h3><p>Tell us the space, the light and the look. We source and pot a plant to fit.</p>${arrow}</a>
      <a class="svc" href="/installations" data-reveal><h3>Installations</h3><p>Plant design and installation for homes and offices, from one corner to every room.</p>${arrow}</a>
      <a class="svc" href="/staging" data-reveal><h3>Real estate staging</h3><p>Greenery that makes listings photograph and show beautifully, quoted per property.</p>${arrow}</a>
      <a class="svc" href="/maintenance" data-reveal><h3>Maintenance</h3><p>Quarterly or yearly visits to keep plants healthy, clean and looking their best.</p>${arrow}</a>
    </div>
  </div>
</section>

<section class="section light how">
  <div class="wrap">
    <h2 class="h2" data-reveal>How it works</h2>
    <ol class="steps">
      <li data-reveal><h3>Choose</h3><p>Browse what's available, or ask us to find something specific.</p></li>
      <li data-reveal><h3>Reserve</h3><p>Text${k.telDisplay ? ' ' + k.telDisplay : ''} or send a message, and we hold the piece for you.</p></li>
      <li data-reveal><h3>Receive</h3><p>Pick up in North Tustin or choose hand delivery. Pay by Zelle or cash.</p></li>
    </ol>
  </div>
</section>

${reviewsBlock()}

${posts.length ? html`<section class="section">
  <div class="wrap">
    <div class="section-head" data-reveal><h2 class="h2">From the journal</h2><a class="more" href="/journal">All articles</a></div>
    <div class="posts">${posts.map(postCard)}</div>
  </div>
</section>` : ''}

<section class="section">
  <div class="wrap finder" data-reveal>
    <div><h2>Find a plant in Orange County</h2>${speciesLinks()}</div>
    <div><h2>Delivery by city</h2>${cityLinks()}</div>
  </div>
</section>

${faqBlock(FAQ)}
${ctaBand(c.env)}`,
  });
}

// ---------------- Shop ----------------
export async function shop(c) {
  const tagSlug = c.req.param('tag');
  const tag = tagSlug ? SHOP_TABS.find((t) => t.slug === tagSlug) : null;
  if (tagSlug && !tag) return c.notFound();
  const { results } = await c.env.DB.prepare(
    `SELECT ${PLANT_COLS} FROM plants WHERE status='available' ${tag?.field === 'pet_safety' ? "AND pet_safety='safe'" : tag ? "AND (','||tags||',') LIKE ?" : ''} ORDER BY ${SHOP_ORDER}`
  ).bind(...(tag && !tag.field ? [`%,${tag.slug},%`] : [])).all();
  const k = contact(c.env);
  const h1 = tag ? `${tag.h1} for Sale in Orange County` : 'Statement Plants for Sale in Orange County';
  return layout(c, {
    title: tag ? `${tag.h1} for Sale — Orange County` : 'Shop Statement Plants & Indoor Trees — Orange County',
    // Keep the pickup line only when the description still fits in about 160 characters.
    description: tag ? (tag.intro.length <= 90 ? `${tag.intro} Pickup in North Tustin or hand delivery across Southern California.` : tag.intro.length <= 122 ? `${tag.intro} Pickup or delivery in Orange County.` : tag.intro) : 'Shop one-of-a-kind statement plants, indoor trees and potted specimens in handmade vessels. Pickup in North Tustin or hand delivery across Orange County.',
    schema: [
      breadcrumbs(k, [['Home', '/'], ['Shop', '/shop'], ...(tag ? [[tag.h1, '/shop/' + tag.slug]] : [])]),
      { '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: results.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${k.url}/plants/${p.slug}` })) },
    ],
    body: html`
<section class="page-head wide wrap">
  <p class="eyebrow">${results.length} piece${results.length === 1 ? '' : 's'} available</p>
  <h1 class="h1">${h1}</h1>
  <p class="lede">${tag ? tag.intro : 'Each plant below is a single piece, photographed as-is. Reserve by text or message, then pick up in North Tustin or choose hand delivery.'}</p>
</section>
<section class="wrap">${tagChips(SHOP_TABS, tag?.slug)}${SITE.bundleOffer && results.length > 1 ? html`<p class="bundle">${SITE.bundleOffer}</p>` : ''}</section>
<section class="section tight" aria-labelledby="results-h"><div class="wrap"><h2 class="sr-only" id="results-h">Plants</h2>${grid(results)}</div></section>
${!tag || tag.slug === 'statement' || tag.slug === 'tall' ? roomsGallery({ heading: 'Statement plants in real rooms', intro: 'One sculptural plant gives a whole room a focal point. Pieces from our collection, photographed at golden hour.', items: pickInteriors('china-doll-dining', 'bottle-tree-steps', 'yucca-sunlit-wall'), more: ['/installations', 'More interiors'] }) : ''}
${ctaBand(c.env)}`,
  });
}

// ---------------- Plant detail ----------------
export async function plant(c) {
  const p = await c.env.DB.prepare(`SELECT * FROM plants WHERE slug=? AND status!='hidden'`).bind(c.req.param('slug')).first();
  if (!p) return c.notFound();
  const k = contact(c.env);
  const photos = photosOf(p);
  const tags = parseTags(p.tags);
  const sold = p.status === 'sold';
  const { results: related } = await c.env.DB.prepare(
    `SELECT ${PLANT_COLS} FROM plants WHERE status='available' AND id!=? ${tags[0] ? "AND (','||tags||',') LIKE ?" : ''} ORDER BY ${SHOP_ORDER} LIMIT 4`
  ).bind(p.id, ...(tags[0] ? [`%,${tags[0]},%`] : [])).all();
  const desc = p.meta_description || clip(stripMd(p.description) || `${p.name} available in Orange County.`, 155);
  const specs = [
    ...dims(p),
    p.vessel && ['Vessel style', p.vessel],
    p.light && ['Light', LIGHT[p.light]],
    p.care && ['Care', CARE[p.care]],
    p.placement && ['Placement', PLACEMENT[p.placement]],
    p.pet_safety && PET[p.pet_safety] && ['Pets', PET[p.pet_safety]],
  ].filter(Boolean);
  const clipKey = PLANT_CLIPS[p.slug];
  const ar = sold ? null : arFor(p.slug);
  const productLd = {
    '@context': 'https://schema.org', '@type': 'Product',
    name: p.name, ...(p.botanical ? { alternateName: p.botanical } : {}), sku: 'OCP-' + p.id, description: desc,
    category: 'Live plants',
    image: photos.map((x) => k.url + img(x)),
    brand: { '@type': 'Brand', name: SITE.name },
    additionalProperty: specs.map(([n, v]) => ({ '@type': 'PropertyValue', name: n, value: v })),
    offers: {
      '@type': 'Offer', url: `${k.url}/plants/${p.slug}`, priceCurrency: 'USD', price: p.price || 0,
      availability: sold ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@id': k.url + '/#business' },
    },
  };
  const smsText = `Hi! I'm interested in the ${p.name}${p.price && !sold ? ` (${money(p.price)})` : ''}: ${k.url}/plants/${p.slug}`;
  return layout(c, {
    title: plantTitle(p, sold),
    description: desc,
    image: photos[0] ? img(photos[0]) : undefined,
    track: { view_item: { id: 'OCP-' + p.id, name: p.name, price: sold ? 0 : p.price || 0 } },
    schema: [productLd, breadcrumbs(k, [['Home', '/'], [sold ? 'Collected' : 'Shop', sold ? '/collected' : '/shop'], [p.name, '/plants/' + p.slug]])],
    body: html`
<article class="pdp wrap">
  <div class="pdp-gallery">
    ${photos.length
      ? html`<div class="gallery" tabindex="0" role="region" aria-label="Photos of ${p.name}">${photos.map((x, i) => html`<img src="${img(x)}" alt="${p.name}${p.botanical ? ' (' + p.botanical + ')' : ''}, photo ${i + 1} of ${photos.length}" ${i ? raw('loading="lazy"') : raw('fetchpriority="high"')} width="800" height="1200">${clipKey && i === 0 ? html`<div class="g-clip" data-video="/img/interiors/${clipKey}.mp4"><img src="/img/interiors/${clipKey}-sm.jpg" srcset="/img/interiors/${clipKey}-sm.jpg 600w, /img/interiors/${clipKey}.jpg 720w" sizes="(min-width:900px) 26vw, 100vw" alt="Video: ${p.name} in a living room at golden hour" loading="lazy" width="720" height="1280"></div>` : ''}`)}</div>
         ${photos.length > 1 || clipKey ? html`<p class="gallery-hint">${photos.length} photos${clipKey ? ' and a video' : ''}, swipe to see more</p>` : ''}`
      : picture(p, 'lg', { cls: 'pdp-ph' })}
    ${ar ? html`<a class="ar-btn" href="${ar.href}" data-ar="${ar.file}">${raw(CUBE)}View in your room</a>` : ''}
  </div>
  <div class="pdp-info">
    <nav class="crumbs"><a href="/">Home</a> / <a href="${sold ? '/collected' : '/shop'}">${sold ? 'Collected' : 'Shop'}</a></nav>
    <h1 class="h1">${p.name}</h1>
    ${p.botanical ? html`<p class="botanical" lang="la">${raw(botanicalHtml(p.botanical))}</p>` : ''}
    <p class="pdp-price">${sold ? html`<span class="sold">Collected</span>` : money(p.price)}</p>
    ${sold
      ? html`<p>This piece has found its home. We regularly source similar plants — tell us what you're looking for.</p>
             <form class="similar" id="similar" method="post" action="/subscribe">
               <label class="similar-h" for="similar-email">Email me when a similar piece arrives</label>
               ${c.req.query('similar') === '1' ? html`<p class="similar-ok" role="status">Done. We'll email you when a similar piece arrives.</p>` : html`
               ${c.req.query('similar') === '0' ? html`<p class="similar-err" role="alert">That email address doesn't look right. Check it and try again.</p>` : ''}
               <input type="hidden" name="plant" value="${p.slug}">
               <label class="hp" aria-hidden="true">Company <input type="text" name="company" tabindex="-1" autocomplete="off"></label>
               <div class="drops-row"><input id="similar-email" type="email" name="email" autocomplete="email" placeholder="you@example.com" required maxlength="200"><button class="btn">Notify me</button></div>
               <p class="fine">You'll also get our new-arrival emails. Unsubscribe any time. <a href="/privacy">Privacy</a></p>`}
             </form>
             <div class="btns stack"><a class="btn ghost" href="/contact?kind=custom&plant=${p.slug}">Request something similar</a></div>`
      : html`<div class="btns stack" data-bar-anchor>
               <a class="btn" href="${smsHref(c.env, smsText)}">Text to reserve</a>
               <a class="btn ghost" href="#inquire">Send a message</a>
             </div>
             ${ar ? html`<p class="ar-line">Not sure it fits? <a href="${ar.href}" data-ar="${ar.file}">See it in your room at real size</a></p>` : ''}
             <p class="fine">${/pickup only/i.test(p.description || '') ? 'Pickup only, in North Tustin.' : 'Pickup in North Tustin. Hand delivery available.'} Zelle or cash. Please look the plant over before paying: sales are final once it goes home (<a href="/returns">returns</a>).</p>
             ${/pickup only/i.test(p.description || '') ? '' : zipForm('zip-pdp')}
             ${SITE.bundleOffer ? html`<p class="fine bundle-note">${SITE.bundleOffer} <a href="/shop">See what else is available</a>.</p>` : ''}`}
    <dl class="specs">${specs.map(([a, b]) => html`<div><dt>${a}</dt><dd>${b}</dd></div>`)}</dl>
    <div class="prose">${raw(md(p.description))}</div>
    ${tags.length ? html`<p class="tag-links">${tagLinks(p)}</p>` : ''}
  </div>
</article>
${sold ? '' : html`<div class="pdp-bar"><p><strong>${p.name}</strong><span>${money(p.price)}</span></p><a class="btn" href="${smsHref(c.env, smsText)}">Text to reserve</a></div>`}
${related.length ? html`<section class="section"><div class="wrap"><h2 class="h2">You may also like</h2>${grid(related)}</div></section>` : ''}
<section class="section" id="inquire"><div class="wrap narrow">${inquiryForm({ kind: sold ? 'custom' : 'purchase', plant: p, heading: sold ? 'Request something similar' : 'Ask about this piece' })}</div></section>
${ar ? raw('<script src="/js/ar.js?v=3" defer></script>') : ''}`,
  });
}

// ---------------- Collected (portfolio) ----------------
export async function collected(c) {
  const { results } = await c.env.DB.prepare(`SELECT ${PLANT_COLS} FROM plants WHERE status='sold' ORDER BY ${SHOP_ORDER}`).all();
  return layout(c, {
    title: 'Collected — Past Statement Plants & Placements',
    description: 'An archive of statement plants and indoor trees that have found homes across Orange County and Southern California. Commission something similar.',
    body: html`
<section class="page-head wrap">
  <p class="eyebrow">The archive</p>
  <h1 class="h1">Collected pieces</h1>
  <p class="lede">Plants that have found their homes. Each was one of a kind — but we source similar specimens regularly, and can find one for your space.</p>
</section>
<section class="section tight" aria-labelledby="results-h"><div class="wrap"><h2 class="sr-only" id="results-h">Collected plants</h2>${grid(results)}</div></section>
${ctaBand(c.env, { title: 'See something you missed?', text: 'Send us a screenshot or a description. We will look for a comparable plant and vessel.' })}`,
  });
}

// ---------------- Journal ----------------
const postCard = (p) => html`
<a class="post-card" href="/journal/${p.slug}" data-reveal>
  <div class="post-media">${p.cover ? html`<img src="${img(p.cover, 'sm')}" alt="" loading="lazy" width="700" height="467">` : html`<div class="ph small"><span>Journal</span></div>`}</div>
  <p class="post-date">${fmtDate(p.publish_at)}</p>
  <h3>${p.title}</h3>
  <p>${p.excerpt || ''}</p>
</a>`;
// Links to posts that aren't published yet render as plain text until their date.
const unlinkFuture = (h, live) => h.replace(/<a href="\/journal\/([a-z0-9-]+)">(.*?)<\/a>/g, (m, slug, text) => (live.has(slug) ? m : text));
// Builds FAQPage schema from a "## Frequently asked questions" section made of "### Question" + answer paragraphs.
function faqFromMarkdown(body) {
  const m = String(body || '').split(/^## Frequently asked questions\s*$/im)[1];
  if (!m) return null;
  const section = m.split(/^## /m)[0];
  const items = section.split(/^### /m).slice(1).map((blk) => {
    const [q, ...rest] = blk.split('\n');
    return { q: q.trim(), a: stripMd(rest.join(' ')).trim() };
  }).filter((x) => x.q && x.a);
  return items.length ? faqSchema(items) : null;
}
const fmtDate = (d) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '');

export async function journal(c) {
  const posts = await livePosts(c.env.DB);
  return layout(c, {
    title: 'Journal — Plant Care & Styling Guides',
    description: 'Plant care guides, styling ideas for new homes and notes on statement plants from OC Plants in Orange County.',
    body: html`
<section class="page-head wrap"><p class="eyebrow">Journal</p><h1 class="h1">Plant care &amp; styling notes</h1>
<p class="lede">Practical guides for keeping statement plants thriving — and ideas for styling them in Southern California homes.</p></section>
<section class="section tight" aria-labelledby="posts-h"><div class="wrap"><h2 class="sr-only" id="posts-h">Articles</h2><div class="posts">${posts.length ? posts.map(postCard) : html`<p class="empty">First articles coming soon.</p>`}</div></div></section>`,
  });
}

export async function post(c) {
  const p = await c.env.DB.prepare(`SELECT * FROM posts WHERE slug=? AND status='scheduled' AND publish_at<=?`).bind(c.req.param('slug'), today()).first();
  if (!p) return c.notFound();
  const k = contact(c.env);
  const all = await livePosts(c.env.DB, 1000);
  const live = new Set(all.map((x) => x.slug));
  const more = all.filter((x) => x.id !== p.id).slice(0, 3);
  return layout(c, {
    title: p.seo_title || p.title,
    description: p.meta_description || p.excerpt || clip(stripMd(p.body), 155),
    image: p.cover ? img(p.cover) : undefined,
    schema: [
      { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, datePublished: p.publish_at, dateModified: (p.updated_at || p.publish_at).slice(0, 10),
        author: { '@type': 'Organization', name: SITE.name }, publisher: { '@id': k.url + '/#business' },
        mainEntityOfPage: `${k.url}/journal/${p.slug}`, image: p.cover ? k.url + img(p.cover) : undefined, keywords: p.keywords || undefined },
      breadcrumbs(k, [['Home', '/'], ['Journal', '/journal'], [p.title, '/journal/' + p.slug]]),
      faqFromMarkdown(p.body),
    ].filter(Boolean),
    body: html`
<div class="light"><article class="article wrap narrow">
  <nav class="crumbs"><a href="/journal">Journal</a></nav>
  <h1 class="h1">${p.title}</h1>
  <p class="byline">By OC Plants, North Tustin, Orange County. ${fmtDate(p.publish_at)}</p>
  ${p.cover ? html`<img class="article-cover" src="${img(p.cover)}" alt="${p.title}" width="1200" height="800" fetchpriority="high" decoding="async">` : ''}
  <div class="prose">${raw(unlinkFuture(md(p.body), live).replace(/<table>/g, '<div class="table-scroll"><table>').replace(/<\/table>/g, '</table></div>'))}</div>
</article></div>
${ctaBand(c.env, { title: 'Want a plant picked for your space?', text: 'We help new homeowners and designers choose statement plants by room, light and style — then deliver them potted and ready.' })}
${more.length ? html`<section class="section"><div class="wrap"><h2 class="h2">Keep reading</h2><div class="posts">${more.map(postCard)}</div></div></section>` : ''}`,
  });
}

// ---------------- Service & info pages ----------------
const pairingsBlock = () => html`
<section class="section pairings" id="plants" aria-labelledby="pairings-h"><div class="wrap">
<h2 class="h2" id="pairings-h">Plants we source, matched to the vessel</h2>
<p class="lede">These are the plants clients ask for most. Some are in our collection now. We can source the rest on request, potted in the right vessel and delivered across Orange County.</p>
<div class="pair-groups">${PAIRINGS.map((g) => html`
<div class="pair-group" id="${g.id}">
<h3>${g.vessel}</h3><p class="pair-intro">${g.intro}</p>
<ul class="pair-list">${g.plants.map((p) => html`<li><p class="pair-name">${p.guide ? html`<a href="/orange-county/${p.guide}">${p.name}</a>` : p.name}${p.guide ? html` <span class="pair-tag">In our collection</span>` : ''}</p><p class="pair-bot"><i>${p.bot}</i></p><p>${p.note}</p></li>`)}</ul>
${g.caution ? html`<p class="pair-caution"><strong>Good to know.</strong> ${g.caution}</p>` : ''}
</div>`)}</div>
<p class="pair-more"><strong>Also on request:</strong> ${ALSO_SOURCED.join(', ')}. If it grows well indoors in Southern California, ask us.</p>
</div></section>`;

// Installations and staging: text on the left, photos on the right, then larger photos, then process and form side by side.
const photoBody = ({ eyebrow, h1, lede, sections, steps, kind, faq, photos, gallery }) => html`
<section class="duo-sec duo-head"><div class="wrap duo">
  <div><p class="eyebrow">${eyebrow}</p><h1 class="h1">${h1}</h1><p class="lede">${lede}</p>
  <div class="btns"><a class="btn" href="#inquire">Start a conversation</a></div></div>
  ${photoPair(photos.head, true)}
</div></section>
<section class="duo-sec light"><div class="wrap duo">
  <div class="prose">${raw(md(sections))}</div>
  ${photoPair(photos.text)}
</div></section>
${roomsGallery({ ...gallery, large: true })}
<section class="duo-sec duo-end" id="inquire"><div class="wrap duo">
  <div><h2 class="h2">The process</h2><ol class="steps">${steps.map(([h, t]) => html`<li><h3>${h}</h3><p>${t}</p></li>`)}</ol>
  ${faq.length ? html`<div class="faq"><h2 class="h2">Questions</h2>${faq.map((f) => html`<details><summary>${f.q}</summary><p>${f.a}</p></details>`)}</div>` : ''}</div>
  <div>${inquiryForm({ kind, heading: 'Tell us about your space' })}</div>
</div></section>`;

const svcPage = (c, { path, title, description, eyebrow, h1, lede, sections, steps, kind, faq = [], gallery = null, photos = null, pairings = false }) =>
  layout(c, {
    title, description, path,
    schema: [
      { '@context': 'https://schema.org', '@type': 'Service', name: h1, serviceType: h1, provider: { '@id': contact(c.env).url + '/#business' }, areaServed: Object.keys(SERVICE_AREAS).map((n) => ({ '@type': 'AdministrativeArea', name: n })) },
      ...(faq.length ? [faqSchema(faq)] : []),
    ],
    body: photos ? photoBody({ eyebrow, h1, lede, sections, steps, kind, faq, photos, gallery }) : html`
<section class="page-head wrap"><p class="eyebrow">${eyebrow}</p><h1 class="h1">${h1}</h1><p class="lede">${lede}</p>
<div class="btns"><a class="btn" href="#inquire">Start a conversation</a></div></section>
<section class="section light"><div class="wrap narrow prose">${raw(md(sections))}</div></section>
${gallery ? roomsGallery(gallery) : ''}
${pairings ? pairingsBlock() : ''}
${steps ? html`<section class="section how"><div class="wrap"><h2 class="h2">The process</h2><ol class="steps">${steps.map(([h, t]) => html`<li><h3>${h}</h3><p>${t}</p></li>`)}</ol></div></section>` : ''}
${faq.length ? faqBlock(faq) : ''}
<section class="section" id="inquire"><div class="wrap narrow">${inquiryForm({ kind, heading: 'Tell us about your space' })}</div></section>`,
  });

export const custom = (c) => svcPage(c, {
  path: '/custom', kind: 'custom', eyebrow: 'Custom pieces',
  pairings: true,
  title: 'Custom Statement Plants & Planters — Orange County',
  description: 'Custom-sourced olive trees, fiddle leaf figs, Ficus Audrey, kentia palms and bottle trees, matched to the right pot and hand-delivered across Orange County.',
  h1: 'A plant chosen for your room',
  lede: 'Tell us the space, the light and the look you are after. We source a plant with the right scale and character, pair it with a vessel and deliver it ready to place.',
  sections: `## What to send us\n\n- **A photo of the spot** — even a quick phone picture helps us judge scale and light.\n- **Rough dimensions** — ceiling height and the floor or table space you have.\n- **The feeling you want** — sculptural and spare, lush and soft, or somewhere in between.\n- **A budget range** — so we can suggest the right size and vessel.\n\n## What we look for\n\nWe choose plants for silhouette first: a strong trunk, a clean upright form, an interesting branch structure. Then we match a vessel — handmade ceramic, limestone-style stone, terracotta or a modern planter — to your interior.`,
  steps: [['Share', 'Send photos, measurements and a few words about the style you like.'], ['Source', 'We find options and send photos for you to approve.'], ['Pot & deliver', 'Your plant is potted in its vessel and hand delivered, or ready for pickup.']],
  faq: [
    { q: 'Can you find a plant that is not in your shop?', a: 'Yes. Olive trees, fiddle leaf figs, Ficus Audrey, kentia palms, bird of paradise and many others are sourced on request. Send us the plant, the size and the spot, and we will send options with photos and pricing.' },
    { q: 'Which plants look best in a low bowl?', a: 'Plants with a swollen base or shallow, spreading roots: Queensland bottle trees, ponytail palms, ZZ plants, agaves, desert rose, Pachypodium and bonsai-style ficus. Tall, top-heavy plants belong in a deeper urn.' },
    { q: 'Which plants suit a tall urn or tapered planter?', a: 'Upright, tree-shaped plants with deep roots: olive trees, Ficus Audrey, fiddle leaf figs, kentia palms, bird of paradise, dracaena, yucca, rubber trees and tall money trees.' },
  ],
});

export const installations = (c) => svcPage(c, {
  path: '/installations', kind: 'installation', eyebrow: 'Installations',
  photos: { head: pickInteriors('china-doll-lounge', 'bottle-tree-steps'), text: pickInteriors('yucca-dining', 'china-doll-dining') },
  gallery: { heading: 'Recent interiors and patios', intro: 'Plants from our collection, styled and photographed in real rooms and patios.', items: pickInteriors('audrey-column', 'philodendron-pool', 'bottle-tree-corner', 'majesty-palm-patio', 'money-tree-lounge', 'ponytail-pool') },
  title: 'Plant Installation for Homes & Offices — Orange County',
  description: 'Plant design and installation for homes and offices in Orange County, LA and San Diego: statement plants, indoor trees and vessels, plus maintenance.',
  h1: 'Plant installations for homes & offices',
  lede: 'From a single statement tree in an entry to a full set of plants for a new home or office, we design, source, pot and install — then keep it thriving if you like.',
  sections: `## For homes\n\nMoving into a new home is the best moment to add greenery. We walk through the space, read the light in each room and propose plants and vessels that suit the architecture — tall indoor trees for double-height rooms, sculptural pieces for consoles and entries, low-light plants for hallways and bedrooms.\n\n## For offices & hospitality\n\nReception areas, conference rooms and open workspaces all benefit from plants that are hard to kill and easy to maintain. We favor durable, low-light-tolerant species and pair them with an optional [maintenance plan](/maintenance). See [the plants we source and the vessels they suit](/custom#plants).\n\n## Where we work\n\nAcross Orange County, north to Malibu, south to La Jolla and inland to Menifee.`,
  steps: [['Consult', 'A walkthrough or photo review of your space, light and style.'], ['Proposal', 'A plant and vessel plan with pricing for your approval.'], ['Install', 'We deliver, place and style every piece, and clean up after.'], ['Care', 'Optional quarterly or yearly maintenance visits.']],
  faq: [{ q: 'How much does a plant installation cost?', a: 'It depends on the number and size of plants and the vessels chosen. After a quick review of your space we send a fixed proposal.' }, { q: 'Do you offer maintenance after installation?', a: 'Yes — quarterly or yearly maintenance visits are available for homes and offices.' }],
});

export const staging = (c) => svcPage(c, {
  path: '/staging', kind: 'staging', eyebrow: 'Real estate staging',
  photos: { head: pickInteriors('yucca-dining-room', 'china-doll-dining'), text: pickInteriors('bottle-tree-steps', 'bottle-tree-living-room') },
  gallery: { heading: 'How it reads on camera', intro: 'A single sculptural plant gives a room a focal point in wide listing photos.', items: pickInteriors('audrey-dining', 'china-doll-lounge', 'yucca-lounge', 'bottle-tree-dining', 'bottle-tree-corner', 'audrey-piano') },
  title: 'Plant Staging for Real Estate — Orange County',
  description: 'Plants and greenery for real estate staging in Orange County and Southern California, so listings photograph and show beautifully. Quoted per property.',
  h1: 'Plant staging for real estate',
  lede: 'Greenery makes rooms feel finished and alive — in listing photos and at open houses. We supply and place statement plants for agents, stagers and sellers.',
  sections: `## Built for listings\n\nWe know how listings are shot and shown. Plants are chosen to frame rooms in wide-angle photos, soften empty corners and add height without blocking sightlines.\n\n## How pricing works\n\nStaging is priced differently from retail: each property is quoted based on the number of pieces and the length of the listing. Send the address, square footage and photo date to get a quote.\n\n## Who we work with\n\nListing agents, home stagers, interior designers and homeowners preparing to sell across Orange County, Los Angeles and San Diego.`,
  steps: [['Send details', 'Address, rooms to stage, photo or open-house date.'], ['Quote', 'A per-property quote with the plants we suggest.'], ['Place', 'We deliver and style before photos.'], ['Pickup or purchase', 'Plants are collected after the listing — or the buyer can keep them.']],
});

export const maintenance = (c) => svcPage(c, {
  path: '/maintenance', kind: 'maintenance', eyebrow: 'Maintenance',
  title: 'Indoor Plant Maintenance Plans — Orange County',
  description: 'Quarterly and yearly indoor plant maintenance for homes and offices in Orange County. Watering guidance, cleaning, pruning, repotting and health checks.',
  h1: 'Plant care, handled',
  lede: 'Quarterly or yearly visits that keep statement plants healthy, clean and looking the way they did on day one.',
  sections: `## What a visit includes\n\n- Health check for pests, root issues and watering problems\n- Leaf cleaning and pruning to keep shape\n- Soil top-up, feeding and repotting when needed\n- Rotating plants for even growth and adjusting placement for light\n- A simple watering schedule for each plant\n\n## Plans\n\nChoose **quarterly** visits for most homes and offices, or a **yearly** refresh for low-maintenance collections. Plans are quoted by the number of plants and location.`,
  steps: [['Walkthrough', 'We review each plant and set a care schedule.'], ['Visits', 'Scheduled quarterly or yearly visits.'], ['Support', 'Text a photo anytime something looks off.']],
});

export async function delivery(c) {
  let est = null;
  if (c.req.method === 'POST') { try { est = estimate((await c.req.parseBody()).zip); } catch (e) { est = estimate(''); } }
  return layout(c, {
    title: 'Plant Pickup & Hand Delivery — Orange County',
    description: 'Pick up your plant in North Tustin or choose hand delivery across Orange County, Los Angeles, the Inland Empire and San Diego County. Zelle or cash.',
    body: html`
<section class="page-head wrap"><p class="eyebrow">Pickup &amp; delivery</p><h1 class="h1">Pickup &amp; hand delivery</h1>
<p class="lede">We do not ship. Every plant is picked up in North Tustin or hand delivered — so it arrives safely and is placed where it looks best.</p></section>
<section class="section"><div class="wrap narrow prose">
<h2>Pickup</h2><p>Pick up in North Tustin by appointment. We share the exact address when your pickup is confirmed. Larger pieces fit best in an SUV or truck — ask if you are unsure.</p>
<h2 id="estimate">Hand delivery</h2><p>Delivery starts at $${DELIVERY.base} within ${DELIVERY.ring} miles of North Tustin and adds $${DELIVERY.step} for each further ${DELIVERY.ring} miles, up to $${DELIVERY.cap} at most: about $${feeFor(2)} at 10 miles, $${feeFor(4)} at 20 miles and $${feeFor(8)} at 40 miles. Enter your ZIP code for an estimate. We confirm the fee when you reserve.</p>
${zipForm('zip-delivery', est)}
<h2>Payment</h2><p>Zelle or cash at pickup or delivery.</p>
<h2>Areas we deliver to</h2>
${Object.entries(SERVICE_AREAS).map(([r, cities]) => html`<h3>${r}</h3><p>${cities.join(', ')}</p>`)}
<p>Not listed? <a href="/contact">Ask us</a> — we deliver anywhere between Malibu, La Jolla and Menifee.</p>
</div></section>
${faqBlock(FAQ.slice(0, 3))}
${ctaBand(c.env)}`,
  });
}

export function about(c) {
  return layout(c, {
    title: 'About Us — Statement Plant Studio, North Tustin',
    description: 'OC Plants is a small statement plant studio in North Tustin, Orange County, sourcing one-of-a-kind plants and vessels for homes, offices and listings.',
    body: html`
<section class="page-head wrap"><p class="eyebrow">About</p><h1 class="h1">A small studio for statement plants</h1>
<p class="lede">OC Plants began with a simple idea: the right plant, in the right vessel, can change how a room feels.</p></section>
<section class="section"><div class="wrap narrow prose">
<p>We are based in North Tustin and work across Southern California. Rather than stocking rows of identical plants, we look for individual specimens with presence — strong silhouettes, interesting trunks, unusual foliage — and pot each one in a vessel chosen for it, from handmade ceramic to stone-look and designer planters.</p>
<p>Every listing is photographed as-is, so what you see is the exact plant you will take home. Past pieces live on in our <a href="/collected">Collected</a> archive, and we are always happy to find something similar.</p>
<p>Beyond individual pieces, we design plant installations for homes and offices, stage listings for agents and sellers, and offer ongoing maintenance.</p>
</div></section>
${reviewsBlock()}
${ctaBand(c.env)}`,
  });
}

export async function contactPage(c) {
  const k = contact(c.env);
  const slug = c.req.query('plant');
  const p = slug ? await c.env.DB.prepare('SELECT id, name, slug, status FROM plants WHERE slug=?').bind(slug).first() : null;
  const sent = c.req.query('sent');
  const lid = Number(c.req.query('lid')) || 0;
  return layout(c, {
    track: sent && lid ? { lead: lid } : null,
    noindex: !!sent,
    title: 'Contact OC Plants — Reserve a Plant or Request a Quote',
    description: 'Text, call or message OC Plants to reserve a plant, request a custom piece, or get a quote for installation, staging or maintenance in Orange County.',
    body: html`
<section class="duo-sec"><div class="wrap duo duo-top">
<div class="duo-head"><p class="eyebrow">Contact</p><h1 class="h1">Let's talk plants</h1>
<p class="lede">The fastest way to reach us is by text. You can also call or send a message here.</p>
<div class="btns">
  ${k.tel ? html`<a class="btn" href="${smsHref(c.env, 'Hi! I found you on ocplants.com.')}">Text ${k.telDisplay}</a><a class="btn ghost" href="tel:${k.tel}">Call</a>` : ''}
  ${k.email ? html`<a class="btn ghost" href="mailto:${k.email}">Email</a>` : ''}
  ${SITE.instagram ? html`<a class="btn ghost" href="${SITE.instagram}" target="_blank" rel="noopener">Instagram ${SITE.instagramHandle}</a>` : ''}
</div>
${photoPair(pickInteriors('ponytail-pool', 'money-tree-lounge'))}</div>
<div>${sent ? html`<div class="notice" role="status">Thank you — your message was sent. We'll be in touch shortly.</div>` : inquiryForm({ kind: c.req.query('kind') || 'purchase', plant: p })}</div>
</div></section>`,
  });
}

export async function submitContact(c) {
  const f = await c.req.parseBody();
  if (f.website) return c.redirect('/contact?sent=1', 303); // honeypot
  const v = (k, n = 500) => String(f[k] || '').trim().slice(0, n);
  if (!v('name') || !v('message') || (!v('phone') && !v('email'))) {
    const missing = [!v('name') && 'your name', !v('message') && 'a message', !v('phone') && !v('email') && 'a phone number or email'].filter(Boolean);
    c.status(400);
    return layout(c, { title: 'Contact', noindex: true, body: html`
<section class="page-head wrap"><h1 class="h1">Contact</h1></section>
<section class="section light"><div class="wrap narrow">
<div class="notice error" role="alert" tabindex="-1" id="form-error">Please add ${missing.join(' and ')} so we can reply.</div>
${inquiryForm({ kind: v('kind', 30) || 'purchase', values: { name: v('name'), phone: v('phone'), email: v('email'), city: v('city'), message: v('message', 4000) } })}
</div></section>
<script>document.getElementById('form-error').focus()</script>` });
  }
  const row = { name: v('name', 120), email: v('email', 200), phone: v('phone', 40), city: v('city', 80), kind: v('kind', 30), plant_id: Number(f.plant_id) || null, message: v('message', 4000), source: v('src', 300) };
  const { id, spam } = await saveInquiry(c, row);
  // Filtered messages stay in the Inbox (under Filtered) but send no alert and no Lead event to Google or Meta.
  if (spam) return c.redirect('/contact?sent=1', 303);
  c.executionCtx.waitUntil(addToList(c.env.DB, row.email, 'inquiry'));
  return c.redirect('/contact?sent=1&lid=' + id, 303);
}

// Saves a lead to the Inbox, matches it to its ad, and (unless it looks like spam) sends the alerts and Meta's Lead event.
// Also used by the consultation and quiz pages (src/funnels.js).
export async function saveInquiry(c, row) {
  await ensureSourceColumn(c.env.DB);
  const spam = spamReason(c, row);
  // An ad link names its ad (utm_content), so the lead can be tied to that ad on its own.
  const ad = spam ? null : adByTag(await listAds(c.env.DB), tagOf(row.source)), ua = c.req.header('user-agent') || '';
  const adApp = !ad ? null : /Instagram/.test(ua) ? 'Instagram ad' : /FBAN|FBAV|FB_IAB/.test(ua) ? 'Facebook ad' : null;
  const ins = await c.env.DB.prepare('INSERT INTO inquiries (name,email,phone,city,kind,plant_id,message,source,spam,handled,lead_source,ad_id,ad_sure) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(row.name, row.email, row.phone, row.city, row.kind, row.plant_id, row.message, row.source || null, spam, spam ? 1 : 0, adApp, ad ? ad.id : null, ad ? 1 : null).run();
  const id = ins.meta.last_row_id;
  if (!spam) c.executionCtx.waitUntil(Promise.all([notify(c.env, row), sendMetaLead(c.env, c.req, row, id)]).then(([a, b]) =>
    c.env.DB.prepare('UPDATE inquiries SET notify_status=? WHERE id=?').bind([a, b].filter(Boolean).join(' | ').slice(0, 500), id).run().catch(() => {})));
  return { id, spam };
}

let sourceReady = false;
async function ensureSourceColumn(db) {
  if (sourceReady) return;
  try { await db.prepare('ALTER TABLE inquiries ADD COLUMN source TEXT').run(); } catch (e) { /* already there */ }
  try { await db.prepare('ALTER TABLE inquiries ADD COLUMN spam TEXT').run(); } catch (e) { /* already there */ }
  await ensureLead(db, 'inquiries');
  sourceReady = true;
}

// Why a contact-form message looks like spam or a test (null = a real inquiry).
const SPAM_WORDS = /search index|\bseo\b|search engine|backlink|guest post|first page|rank(?:ing)? (?:on|higher|#?1)|chatgpt|gemini|visibility|web ?design|website (?:design|traffic|audit)|marketing (?:services|agency)|lead generation|digital marketing|crypto|bitcoin|unsubscribe/i;
export function spamReason(c, row) {
  if (/(?:^|;\s*)(?:ocp_admin=|ocp_nt=1)/.test(c.req.header('cookie') || '')) return 'test (sent from your own browser)';
  const domain = (row.email.split('@')[1] || '').toLowerCase();
  if (/ocplants/.test(domain) && domain !== 'ocplants.com') return 'look-alike email domain';
  if (SPAM_WORDS.test(row.message) || SPAM_WORDS.test(row.name)) return 'sales or SEO pitch';
  if (/https?:\/\/|www\./i.test(row.name)) return 'link in name';
  if (!row.source) return 'sent without a browser (no page script ran)';
  return null;
}

// Returns a short status string (saved on the inquiry) so delivery problems are visible in the admin Inbox.
export async function notify(env, r) {
  const h = (x) => String(x || '').replace(/[\r\n<>"]/g, ' ').trim();
  const text = `New ${r.kind} inquiry from ${r.name}${r.city ? ' (' + r.city + ')' : ''}\nPhone: ${r.phone || '-'}\nEmail: ${r.email || '-'}\n\n${r.message}\n\n${r.source ? 'Found us via: ' + r.source + '\n\n' : ''}Reply from the admin Inbox: ${(env.SITE_URL || 'https://ocplants.com').replace(/\/$/, '')}/admin/inquiries`;
  const out = [];
  if (hasPush(env)) {
    // Phone alert (src/push.js). It carries no name, phone number or message: tapping it opens the admin Inbox, where the inquiry is.
    const ascii = (x) => h(x).replace(/[^\x20-\x7E]/g, '').slice(0, 60);
    out.push(await pushAlert(env, 'OC Plants: new inquiry', `New ${ascii(r.kind) || 'website'} inquiry${r.city ? ' from ' + ascii(r.city) : ''}. Tap to open your Inbox.`, { priority: 'high', email: false })); // the inquiry gets its own email below
  }
  if (env.MAILER && env.CONTACT_EMAIL) {
    try {
      const msg = {
        from: { email: env.MAIL_FROM || 'website@ocplants.com', name: 'OC Plants Website' },
        to: env.CONTACT_EMAIL,
        subject: `New inquiry: ${h(r.name)}${r.city ? ' — ' + h(r.city) : ''}`,
        text,
      };
      if (r.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)) msg.replyTo = h(r.email);
      const res = await env.MAILER.send(msg);
      out.push('email:sent' + (res && res.messageId ? ' ' + res.messageId : ''));
    } catch (e) {
      console.error('email send failed', e);
      out.push('email:' + (e.code || '') + ' ' + (e.message || e));
    }
  } else out.push('email:not configured');
  return out.join(' | ');
}

// ---------------- Privacy ----------------
const POLICY_DATE = 'January 1, 2027';

export function privacy(c) {
  const k = contact(c.env);
  const reach = html`email ${k.email ? html`<a href="mailto:${k.email}">${k.email}</a>` : 'us'}${k.telDisplay ? html` or call or text ${k.tel ? html`<a href="tel:${k.tel}">${k.telDisplay}</a>` : k.telDisplay}` : ''}`;
  return layout(c, {
    title: 'Privacy Policy',
    description: 'What OC Plants collects on ocplants.com and at purchase, who it is shared with, how privacy signals are honored, and how to see or delete your information.',
    body: html`
<section class="page-head wrap"><h1 class="h1">Privacy policy</h1><p class="lede">Effective ${POLICY_DATE}.</p></section>
<section class="section light"><div class="wrap narrow prose">
<p>OC Plants is a small plant studio in North Tustin, California. This policy explains what we collect through ocplants.com and when you buy from us, why we collect it, who else receives it, and the choices you have.</p>

<h2>What we collect</h2>
<ul>
<li><strong>Messages you send us.</strong> Your name, phone number, email, city and message, the plant you asked about, your answers if you take our plant quiz, and how you found the site (for example a search engine or an ad).</li>
<li><strong>Purchases.</strong> When you buy a plant we keep a receipt: your name, the phone number or email you want it sent to, your city, what you bought, the price, the payment method (such as cash or Zelle) and whether it was picked up or delivered. We never take card or bank details on this site.</li>
<li><strong>Estimates.</strong> If we prepare an estimate for you, we keep the plan, any photos of your space used in it, notes you send us, and when it was opened. If you approve it, we keep your typed name, the date and time, and your IP address and browser type as a record of your signature.</li>
<li><strong>Email updates.</strong> Your email address, if you join our list for new arrivals at the bottom of any page.</li>
<li><strong>Emails we send to businesses.</strong> When we write to a business to introduce ourselves, we record whether that email was opened and whether its links were used, so we know who may be interested. The email contains a tiny picture and links made for that one email. We keep the time and what happened, not an IP address or location, for up to a year.</li>
<li><strong>Use of the site.</strong> Pages you view, links you click, your browser and device type, approximate location from your IP address, and the page that sent you here. This comes from the analytics and advertising tools described below and from our hosting provider's security logs. We also keep our own count of page views and a record of taps on the Text, Call, Email and View in your room buttons and of delivery estimates (the time, the page, how the visit reached us and, for an estimate, the ZIP code entered, with no name, phone number or IP address), and we get a phone alert when someone visits, taps one of these buttons or asks for an estimate, showing only the page, the approximate city, how the visit reached us and the ZIP code entered.</li>
</ul>

<h2>How we use it</h2>
<p>To reply to you, arrange pickup or delivery, send your receipt and care notes, ask for a review, keep business and tax records, keep the site secure, and understand which pages and ads work so we can improve them. If you joined our email list, bought from us or wrote to us with your email address, we may also send an occasional email about new arrivals. Every one of those emails has an unsubscribe link.

<h2>Who receives it</h2>
<ul>
<li><strong>Cloudflare</strong> hosts the site and stores messages and receipts. It also processes visit logs to block abuse.</li>
<li><strong>Google</strong> receives the email alert we get for each new message, and any phone alert that we receive by email instead (our inbox is Gmail). Google Analytics and the Google Ads tag measure visits and ads.</li>
<li><strong>Meta</strong> (Facebook and Instagram) receives visit data through the Meta Pixel. When you send a message, Meta may also receive a scrambled (hashed) copy of your email and phone number through its Conversions API, so it can match the message to an ad. Meta never receives what you wrote.</li>
<li><strong>Stripe</strong> handles the payment if you choose to pay a project deposit by card or bank transfer. We see that you paid, not your card or account number.</li>
<li><strong>Your receipt or estimate link</strong> is private and is not listed in search engines, but anyone you forward it to can open it.</li>
</ul>
<p>Google and Meta may collect information about your activity on this site and on other sites over time, and use it to show you ads. Their own privacy policies apply to that information. We do not sell your personal information for money, and we do not share it with anyone other than the services listed here, except where the law requires it.</p>

<h2 id="cookies">Cookies and similar technologies</h2>
<p>A cookie is a small file a site stores in your browser. We use these:</p>
<ul>
<li><strong>Needed for the site to work:</strong> <code>ocp_ads</code> and <code>ocp_cc</code> (remember the choice you make under Your privacy choices) and, for us only, a sign-in cookie for our admin pages. We also keep the page that first brought you here in your browser's local storage, and send it with any message you write so we know how you found us.</li>
<li><strong>Analytics:</strong> Google Analytics (<code>_ga</code> cookies) measures visits and which pages are used.</li>
<li><strong>Advertising:</strong> the Meta Pixel (<code>_fbp</code>, <code>_fbc</code>) and the Google Ads tag (<code>_gcl</code> cookies) measure whether our ads lead to visits and messages, and let Google and Meta show our ads to people who visited.</li>
</ul>
<p>You can turn off the advertising cookies at any time under <a href="#choices">Your privacy choices</a>, or block or delete cookies in your browser. The site still works without them.</p>

<h2 id="california">Your California privacy rights</h2>
<p>We do not sell personal information for money. Under California law, letting Google and Meta use visit data for ads across other sites can count as "sharing" for cross-context behavioral advertising. You have the right to opt out of that sharing, to know what personal information we hold about you, to correct it, to have it deleted, and to limit the use of sensitive personal information (we do not collect any). We will not treat you differently for using these rights. To use them, use the button below or contact us as described under "See, correct or delete your information." An authorized agent can also make a request for you; we may need to confirm your identity first. We do not knowingly sell or share the information of anyone under 16.</p>

<h2 id="choices">Your privacy choices</h2>
<div class="pc-box" data-privacy-choices>
  <p class="pc-status" aria-live="polite" data-pc-status>Ad cookies are on in this browser.</p>
  <p><button type="button" class="btn" data-cc="optout">Opt out of ad cookies and sharing</button> <button type="button" class="btn ghost" data-cc="optin" hidden>Turn ad cookies back on</button></p>
  <p class="fine">This choice is saved in this browser. If you use another browser or device, or clear your cookies, set it again there. Analytics keeps running with its advertising features off.</p>
</div>
<ul>
<li><strong>Global Privacy Control and Do Not Track.</strong> If your browser sends a <a href="https://globalprivacycontrol.org/">Global Privacy Control</a> or Do Not Track signal, we turn off the Google Ads tag and the Meta Pixel, we do not send your message details to Meta, and Google Analytics runs with its advertising features off.</li>
<li>You can manage ad personalization in your <a href="https://myadcenter.google.com/">Google ad settings</a> and <a href="https://www.facebook.com/adpreferences">Meta ad preferences</a>, and opt out of Google Analytics with Google's <a href="https://tools.google.com/dlpage/gaoptout">browser add-on</a>.</li>
<li>You can block or delete cookies in your browser settings. The site still works without them.</li>
</ul>

<h2>See, correct or delete your information</h2>
<p>To see what we hold about you, correct it, or have it deleted, ${reach}. We will reply within 30 days. We may keep a purchase record where tax or accounting rules require it, and will tell you if that applies.</p>

<h2>How long we keep it</h2>
<p>Messages are kept while we are talking with you and for up to two years after, so we can look back at past requests. Receipts are kept as long as tax and accounting rules require, usually up to seven years. Analytics and advertising data is kept under Google's and Meta's own retention settings. Our own record of button taps is deleted after one year.</p>

<h2>Security</h2>
<p>The site uses encrypted connections (HTTPS), and our records are behind a password that only we hold. No system is perfectly secure, so please don't send sensitive information such as account numbers through the contact form.</p>

<h2>Children</h2>
<p>This site is not meant for children under 13, and we do not knowingly collect information from them. If you think a child has sent us information, contact us and we will delete it.</p>

<h2>Changes to this policy</h2>
<p>When we change this policy, we will post the new version here and update the effective date at the top. If a change affects how we use information you already gave us, we will tell you by email or text before it applies.</p>

<h2>Contact</h2>
<p>OC Plants, North Tustin, California. ${reach}.</p>
<p>See also our <a href="/terms">terms of use</a>, <a href="/returns">returns and refunds</a> and <a href="/accessibility">accessibility statement</a>.</p>
</div></section>`,
  });
}

export function accessibility(c) {
  const k = contact(c.env);
  const reach = html`email ${k.email ? html`<a href="mailto:${k.email}">${k.email}</a>` : 'us'}${k.telDisplay ? html` or call or text ${k.tel ? html`<a href="tel:${k.tel}">${k.telDisplay}</a>` : k.telDisplay}` : ''}`;
  return layout(c, {
    title: 'Accessibility',
    description: 'OC Plants is committed to a site everyone can use. Our accessibility standard, what we have done, and how to get help.',
    body: html`
<section class="page-head wrap"><h1 class="h1">Accessibility</h1><p class="lede">Updated ${POLICY_DATE}.</p></section>
<section class="section light"><div class="wrap narrow prose">
<p>We want everyone to be able to browse and buy from OC Plants, including people who use a screen reader, a keyboard, magnification or voice control.</p>
<h2>Our standard</h2>
<p>We aim to meet the <a href="https://www.w3.org/TR/WCAG22/">Web Content Accessibility Guidelines (WCAG) 2.2</a> at level AA. The site was last checked on ${POLICY_DATE} with automated testing and by hand with a keyboard on phone and desktop layouts.</p>
<h2>What we have done</h2>
<ul>
<li>Every page has a skip link, clear headings and labeled navigation.</li>
<li>Everything works with a keyboard, with a visible focus outline.</li>
<li>Plant photos have written descriptions, and text meets color-contrast requirements.</li>
<li>Moving content can be paused, and animation is turned off if your device is set to reduce motion.</li>
<li>Forms have labels, mark required fields, and explain how to fix a mistake.</li>
<li>Pages zoom to 200% and reflow on small screens without losing content.</li>
</ul>
<h2>Known limits</h2>
<p>Listings we post on Facebook Marketplace, OfferUp and Nextdoor follow those sites' own accessibility. Analytics and ad tools on this site come from Google and Meta.</p>
<h2>Need help or found a problem?</h2>
<p>If anything on this site is hard to use, ${reach}. Tell us the page and what happened. We will reply within two business days and can share plant details, photos described in words, or a quote by phone, text or email instead.</p>
</div></section>`,
  });
}


// ---------------- Terms of use ----------------
export function terms(c) {
  const k = contact(c.env);
  const reach = html`email ${k.email ? html`<a href="mailto:${k.email}">${k.email}</a>` : 'us'}${k.telDisplay ? html` or call or text ${k.tel ? html`<a href="tel:${k.tel}">${k.telDisplay}</a>` : k.telDisplay}` : ''}`;
  return layout(c, {
    title: 'Terms of Use',
    description: 'The terms for using ocplants.com and buying plants from OC Plants: listings, holds, payment, pickup and delivery, plant care and pet safety, and liability.',
    body: html`
<section class="page-head wrap"><h1 class="h1">Terms of use</h1><p class="lede">Effective ${POLICY_DATE}.</p></section>
<section class="section light"><div class="wrap narrow prose">
<p>These terms cover your use of ocplants.com and any purchase from OC Plants, a small plant studio in North Tustin, California. By using the site or buying from us, you agree to them. If you don't agree, please don't use the site.</p>

<h2>Listings</h2>
<ul>
<li>Each listing is one specific plant, photographed as it is. Heights and pot sizes are measured by hand and are approximate. Colors can look different on different screens.</li>
<li>Plants are living things and keep changing: a leaf may drop or a new one may open between the photo and your visit.</li>
<li>We also list plants on other marketplaces, so a plant can sell before the site updates. A listing is not a promise that the plant is still available until we confirm it with you.</li>
<li>Prices can change before you buy. The price we confirm with you by text or email is the price you pay. Delivery, installation and custom sourcing are optional and quoted separately before you agree to them.</li>
</ul>

<h2>Holds, payment and handover</h2>
<ul>
<li>A plant is held for you only when we confirm the hold in writing (text or email), for the time we agree.</li>
<li>Payment is by Zelle or cash at pickup or delivery, unless we agree otherwise in writing. We never ask for card or bank details on this site. If you choose to pay a project deposit by card or bank transfer, that happens on Stripe's secure payment page.</li>
<li>At pickup, you are responsible for having a vehicle that fits the plant safely. We are happy to help you load it, but once it leaves our hands it is in your care.</li>
<li>Please look the plant over before you pay. See <a href="/returns">returns and refunds</a> for what happens if something is wrong.</li>
</ul>

<h2>Plant care and safety</h2>
<ul>
<li>Our care notes are general guidance from experience, not a guarantee. How a plant does after it goes home depends on its light, watering and environment.</li>
<li>Some plants we sell, including ZZ plants, dracaenas and ficus (rubber plants), are toxic to cats and dogs if eaten, and some have sap that can irritate skin. Where we know it, each listing says whether a plant is generally considered pet-safe, based on the ASPCA's plant lists. Keep plants away from pets and children who might chew them, and ask your vet or doctor if one is eaten.</li>
<li>Large plants and stone or ceramic vessels are heavy. Lift with help and place them where they can't tip over.</li>
</ul>

<h2>Custom pieces, installations, staging and maintenance</h2>
<p>For these services we send a written quote or proposal. Its scope, price, schedule and any deposit terms apply alongside these terms, and the quote wins if the two differ.</p>

<h2>Content on this site</h2>
<p>The photos, text and design of ocplants.com belong to OC Plants. Please don't copy or reuse them without permission, except to share a link to a page. Links to other sites, such as Google, Facebook or Instagram, are for convenience; we are not responsible for those sites.</p>

<h2>Our responsibility</h2>
<p>We work hard to describe every plant accurately. To the extent the law allows, OC Plants is not liable for indirect or consequential losses, and our total responsibility for any purchase is limited to the amount you paid for it. Nothing in these terms limits rights you have under California consumer law that cannot be waived.</p>

<h2>Law and disputes</h2>
<p>These terms are governed by California law. If there is a problem, please contact us first so we can try to fix it. Any dispute that we can't resolve together will be handled in the courts of Orange County, California.</p>

<h2>Changes</h2>
<p>We may update these terms and will post the new version here with a new effective date. The terms in place when you bought a plant apply to that purchase.</p>

<h2>Contact</h2>
<p>OC Plants, North Tustin, California. ${reach}. See also our <a href="/privacy">privacy policy</a>.</p>
</div></section>`,
  });
}

// ---------------- Returns & refunds ----------------
export function returns(c) {
  const k = contact(c.env);
  const reach = html`${k.tel ? html`text or call <a href="tel:${k.tel}">${k.telDisplay}</a>` : ''}${k.tel && k.email ? ' or ' : ''}${k.email ? html`email <a href="mailto:${k.email}">${k.email}</a>` : ''}`;
  return layout(c, {
    title: 'Returns & Refunds',
    description: 'OC Plants returns and refunds: check your plant at pickup or delivery. Sales are final once it goes home, with refunds if we can\'t deliver what we promised.',
    body: html`
<section class="page-head wrap"><h1 class="h1">Returns &amp; refunds</h1><p class="lede">Effective ${POLICY_DATE}.</p></section>
<section class="section light"><div class="wrap narrow prose">
<p>Every plant we sell is one of a kind and photographed as it is, and you see it in person before you pay. That shapes how returns work.</p>
<h2>Check the plant before you pay</h2>
<p>At pickup or delivery, take a moment to look the plant and its vessel over. If anything doesn't match the listing, such as damage, pests or a cracked pot, tell us before you pay and we will fix it, offer a similar plant, or you can simply walk away and owe nothing.</p>
<h2>After the plant goes home</h2>
<p>Sales are final once you have paid and taken the plant home. Living plants respond to their new light, watering and environment, which we can't control, so we can't accept returns for changes after that. We are always glad to help with care questions: send us a photo any time.</p>
<h2>Refunds</h2>
<ul>
<li>If you paid in advance, for example for a hold, a delivery or a custom piece, and we can't deliver what we agreed, we refund what you paid in full.</li>
<li>Refunds go back the way you paid (Zelle or cash), usually within 5 business days.</li>
<li>Delivery fees are refunded if we cancel a delivery. Once a delivery has been made, the fee is not refundable.</li>
<li>Custom pieces, installations and maintenance follow the terms in your written quote.</li>
</ul>
<h2>Questions</h2>
<p>${reach}. See also our <a href="/terms">terms of use</a>.</p>
</div></section>`,
  });
}
