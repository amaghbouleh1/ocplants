import { html, raw } from 'hono/html';
import { money, photosOf, img, tagLabel, parseTags, botanicalHtml } from './lib.js';
import { contact, fronds } from './layout.js';

export function picture(p, size = 'sm', { eager = false, cls = '' } = {}) {
  const key = photosOf(p)[0];
  if (!key) return html`<div class="ph ${cls}" role="img" aria-label="${p.name}"><span>${p.botanical || p.name}</span></div>`;
  return html`<img class="${cls}" src="${img(key, size)}" alt="${p.name}${p.vessel ? ' in ' + p.vessel.toLowerCase() : ''}" loading="${eager ? 'eager' : 'lazy'}" decoding="async" width="800" height="1200">`;
}

export const plantCard = (p, i = 0) => html`
<a class="card" href="/plants/${p.slug}" data-reveal>
  <div class="card-media">${picture(p, 'sm', { eager: i < 2 })}${p.status === 'sold' ? html`<span class="badge">Collected</span>` : ''}</div>
  <div class="card-body">
    <h3>${p.name}</h3>
    ${p.botanical ? html`<p class="card-bot" lang="la">${raw(botanicalHtml(p.botanical))}</p>` : ''}
    <p class="card-meta">${[p.height_in && `${+p.height_in}″ tall`, p.vessel].filter(Boolean).join(' · ')}</p>
    <p class="price">${p.status === 'sold' ? 'Sold' : money(p.price)}</p>
  </div>
</a>`;

export const grid = (items) =>
  items.length ? html`<div class="grid">${items.map((p, i) => plantCard(p, i))}</div>` : html`<p class="empty">New pieces are on the way. <a href="/contact">Ask what's coming</a>.</p>`;

export const tagChips = (tags, active) => html`
<nav class="chips" aria-label="Filter plants">
  <a href="/shop" class="${!active ? 'on' : ''}">All</a>
  ${tags.map((t) => html`<a href="/shop/${t.slug}" class="${active === t.slug ? 'on' : ''}">${t.label}</a>`)}
</nav>`;

export function smsHref(env, text) {
  const k = contact(env);
  return k.tel ? `sms:${k.tel}?&body=${encodeURIComponent(text)}` : '/contact';
}

export const ctaBand = (env, { title = 'Looking for something specific?', text = 'Tell us the room, the light and the feeling you want. We source, pot and deliver pieces made for the space.' } = {}) => {
  const k = contact(env);
  return html`
<section class="band">
  ${fronds}
  <div class="wrap band-inner" data-reveal>
    <h2>${title}</h2>
    <p>${text}</p>
    <div class="btns">
      <a class="btn" href="/contact?kind=custom">Request a custom piece</a>
      ${k.tel ? html`<a class="btn ghost" href="${smsHref(env, 'Hi! I found you on ocplants.com and have a question.')}">Text ${k.telDisplay}</a>` : ''}
    </div>
  </div>
</section>`;
};

const KINDS = [
  ['purchase', 'Reserve or buy a plant'],
  ['custom', 'Custom piece'],
  ['installation', 'Home or office installation'],
  ['staging', 'Real estate staging'],
  ['maintenance', 'Plant maintenance'],
  ['other', 'Something else'],
];

export const inquiryForm = ({ kind = 'purchase', plant = null, heading = 'Send a message', values = {} } = {}) => html`
<form class="form" method="post" action="/contact" data-inquiry>
  <h2>${heading}</h2>
  <p class="fine" id="form-req">Fields marked <span aria-hidden="true">*</span><span class="sr-only">with an asterisk</span> are required. Include a phone number or an email so we can reply.</p>
  <input type="hidden" name="plant_id" value="${plant ? plant.id : ''}">
  <input type="hidden" name="src" value="">
  <div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
  <label>Name <span class="req" aria-hidden="true">*</span><input name="name" required aria-required="true" autocomplete="name" value="${values.name || ''}"></label>
  <div class="row2">
    <label>Phone<input name="phone" type="tel" autocomplete="tel" aria-describedby="form-req" value="${values.phone || ''}"></label>
    <label>Email<input name="email" type="email" autocomplete="email" aria-describedby="form-req" value="${values.email || ''}"></label>
  </div>
  <div class="row2">
    <label>City<input name="city" autocomplete="address-level2" placeholder="e.g. Irvine" value="${values.city || ''}"></label>
    <label>I'm interested in
      <select name="kind">${KINDS.map(([v, l]) => html`<option value="${v}" ${v === kind ? raw('selected') : ''}>${l}</option>`)}</select>
    </label>
  </div>
  <p class="form-err" role="alert" hidden></p>
  <label>Message <span class="req" aria-hidden="true">*</span><textarea name="message" rows="4" required aria-required="true">${values.message ? values.message : plant ? `I'm interested in the ${plant.name}${plant.status === 'sold' ? ' (or something similar)' : ''}.` : ''}</textarea></label>
  <p class="fine" id="form-consent">By sending this form, you agree that OC Plants may reply by phone, text or email about your request. Message and data rates may apply. We don't add you to a mailing list. See our <a href="/privacy">privacy policy</a>.</p>
  <button class="btn" type="submit" aria-describedby="form-consent">Send message</button>
  <p class="fine">We usually reply the same day.</p>
</form>`;

export const breadcrumbs = (k, items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: k.url + path })),
});

export const tagLinks = (p) => html`${parseTags(p.tags).map((t) => html`<a href="/shop/${t}">${tagLabel(t)}</a>`)}`;

// Interior photo URL without extension: { r2: true } entries live in R2 (/img/interiors/), older ones in public/photos/interiors/.
export const interiorBase = (r) => (r.r2 ? '/img/interiors/' : '/photos/interiors/') + r.key;

// "In real rooms" gallery of interior photos (portrait, 2:3).
// Two interior photos side by side, set beside a column of text.
export const photoPair = (items, eager = false) => html`<div class="duo-photos">${items.map((r) => html`<a href="${r.href}"><img src="${interiorBase(r)}-sm.jpg" srcset="${interiorBase(r)}-sm.jpg 600w, ${interiorBase(r)}.jpg 1200w" sizes="(min-width: 900px) 25vw, 50vw" alt="${r.alt}" ${eager ? raw('fetchpriority="high"') : raw('loading="lazy"')} decoding="async" width="600" height="900"></a>`)}</div>`;

export function roomsGallery({ heading = 'In real rooms', intro = '', items = [], more = null, light = false, large = false } = {}) {
  if (!items.length) return '';
  return html`<section class="section rooms${light ? ' light' : ''}${large ? ' rooms-large' : ''}"><div class="wrap">
  <div class="section-head" data-reveal><h2 class="h2">${heading}</h2>${more ? html`<a class="more" href="${more[0]}">${more[1]}</a>` : ''}</div>
  ${intro ? html`<p class="rooms-intro">${intro}</p>` : ''}
  <div class="rooms-grid rooms-${items.length}">${items.map((r, i) => html`<figure data-reveal>
    <a href="${r.href}"><img src="${interiorBase(r)}-sm.jpg" srcset="${interiorBase(r)}-sm.jpg 600w, ${interiorBase(r)}.jpg 1200w" sizes="${large ? '(min-width: 1600px) 27vw, (min-width: 700px) 46vw, 100vw' : '(min-width: 960px) 30vw, 50vw'}" alt="${r.alt}" loading="lazy" decoding="async" width="600" height="900"></a>
    <figcaption>${r.caption}</figcaption></figure>`)}</div>
</div></section>`;
}
