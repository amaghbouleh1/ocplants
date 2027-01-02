// Ad landing pages that collect a lead: the free consultation (/consultation) and the plant quiz (/plant-quiz).
// Both save to the same Inbox as the contact form (saveInquiry in src/pages.js), so alerts, ad matching and Lead events work the same.
import { html, raw } from 'hono/html';
import { layout, ASSET_V } from './layout.js';
import { plantCard, smsHref, photoPair, roomsGallery } from './components.js';
import { pickInteriors } from './config.js';
import { reviewsBlock, saveInquiry, PLANT_COLS } from './pages.js';
import { addToList } from './subscribers.js';

const ROOMS = [['living', 'Living room'], ['entry', 'Entry or hallway'], ['dining', 'Dining room'], ['bedroom', 'Bedroom'], ['office', 'Office'], ['patio', 'Patio or outdoors']];
export const QUESTIONS = [
  { key: 'room', q: 'Where will it live?', options: ROOMS },
  { key: 'light', q: 'How much light does that spot get?', options: [['bright', 'Bright', 'Next to a large or sunny window'], ['medium', 'Medium', 'A few steps back from a window'], ['low', 'Low', 'Far from windows, or a dim room'], ['unsure', 'Not sure']] },
  { key: 'size', q: 'How big should it be?', options: [['floor', 'A floor tree', 'About 4 ft or taller'], ['mid', 'Medium', 'About 2 to 4 ft'], ['table', 'Tabletop', 'Under 2 ft'], ['any', 'Open to ideas']] },
  { key: 'style', q: 'Which look do you like?', options: [['sculptural', 'Sculptural', 'Bold trunks and clean lines'], ['leafy', 'Lush and leafy', 'Soft, full foliage'], ['any', 'A bit of both']] },
  { key: 'pets', q: 'Any pets or small children who chew on plants?', options: [['yes', 'Yes'], ['no', 'No']] },
  { key: 'budget', q: 'What budget feels right?', options: [['100', 'Up to $100'], ['250', 'Up to $250'], ['500', 'Up to $500'], ['any', '$500 and up, or flexible']] },
];
const labelOf = (key, v) => (QUESTIONS.find((x) => x.key === key).options.find((o) => o[0] === v) || [])[1] || '';
// Keeps only answers the quiz offers, so nothing a visitor types into the address is ever shown or saved.
export const readAnswers = (get) => Object.fromEntries(QUESTIONS.map((x) => [x.key, String(get(x.key) || '')]).filter(([k, v]) => labelOf(k, v)));

const LEVEL = { low: 0, medium: 1, bright: 2 };
const sizeOf = (p) => (p.height_in >= 48 ? 2 : p.height_in >= 24 ? 1 : 0);
// Up to three available plants that fit. Pets, budget and indoor/outdoor are never bent; light, size and look decide the order.
export function matchPlants(plants, a) {
  const out = [];
  for (const p of plants) {
    if (a.pets === 'yes' && p.pet_safety !== 'safe') continue;
    if (/^\d+$/.test(a.budget || '') && !(p.price <= Number(a.budget))) continue;
    if (a.room === 'patio' ? p.placement === 'indoor' : p.placement === 'outdoor') continue;
    const tags = String(p.tags || '').split(','), why = [];
    let score = tags.includes('statement') ? 1 : 0;
    if (a.light in LEVEL && p.light in LEVEL) {
      const gap = LEVEL[p.light] - LEVEL[a.light]; // above 0: the plant wants more light than the spot has
      if (gap > 0) continue;
      score += gap === 0 ? 3 : 1;
      why.push(gap === 0 ? `suits ${a.light} light` : 'does not need your brightest spot');
    } else if (a.light === 'unsure' && p.light !== 'bright') { score += 2; why.push('flexible about light'); }
    const want = { floor: 2, mid: 1, table: 0 }[a.size];
    if (want !== undefined) {
      const off = Math.abs(sizeOf(p) - want);
      score += [4, -1, -5][off];
      if (!off) why.push(['tabletop size', 'medium height', 'real floor height'][want]);
    }
    const leafy = tags.includes('leafy');
    if (a.style === 'leafy' || a.style === 'sculptural') {
      const fits = leafy === (a.style === 'leafy');
      score += fits ? 2 : 0;
      if (fits) why.push(leafy ? 'full foliage' : 'sculptural form');
    }
    if (a.pets === 'yes') why.push('generally pet-safe');
    out.push({ p, score, why });
  }
  return out.sort((x, y) => y.score - x.score || y.p.price - x.p.price).slice(0, 3);
}

const hidden = html`<input type="hidden" name="src" value=""><div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>`;
const contactFields = (v = {}) => html`
  <label>Name <span class="req" aria-hidden="true">*</span><input name="name" required aria-required="true" autocomplete="name" maxlength="120" value="${v.name || ''}"></label>
  <div class="row2">
    <label>Phone<input name="phone" type="tel" autocomplete="tel" maxlength="40" aria-describedby="lead-need" value="${v.phone || ''}"></label>
    <label>Email<input name="email" type="email" autocomplete="email" maxlength="200" aria-describedby="lead-need" value="${v.email || ''}"></label>
  </div>
  <p class="fine lead-need" id="lead-need">A phone number or an email is enough.</p>
  <p class="form-err" role="alert" hidden></p>`;
const consent = html`
  <label class="tick"><input type="checkbox" name="list" value="1"><span>Also email me when new plants arrive (optional)</span></label>`;
const agree = html`<p class="fine" id="lead-consent">By sending this, you agree that OC Plants may reply by phone, text or email about your request. Message and data rates may apply. See our <a href="/privacy">privacy policy</a>.</p>`;

// Reads the shared contact fields. Returns null when there is no name, or no phone and no email.
function readLead(f) {
  const v = (k, n) => String(f[k] || '').trim().slice(0, n);
  const row = { name: v('name', 120), phone: v('phone', 40), email: v('email', 200), city: v('city', 80), source: v('src', 300), plant_id: null };
  return { row, ok: !!(row.name && (row.phone || row.email)) };
}
// The contact form adds every inquiry to the email list; these pages add only people who ticked the box.
async function save(c, f, row) {
  const r = await saveInquiry(c, row);
  if (!r.spam && f.list === '1') c.executionCtx.waitUntil(addToList(c.env.DB, row.email, 'site'));
  return r;
}

// ---------------- Free consultation ----------------
const STEPS = [['Tell us the room', 'Leave your name and a way to reach you.'], ['Send a photo', 'A quick phone picture shows us the light and the scale.'], ['Get your ideas', 'We suggest plants and pots that fit the spot, with prices. You decide.']];

export function consultation(c, { error = '', values = {} } = {}) {
  const sent = c.req.query('sent'), lid = Number(c.req.query('lid')) || 0;
  const photo = smsHref(c.env, 'Hi! I just asked for a free plant consultation. Here is a photo of my space:');
  return layout(c, {
    path: '/consultation',
    track: sent && lid ? { lead: lid, form: 'consultation' } : null,
    noindex: !!sent || !!error,
    title: 'Free Plant Consultation — Orange County',
    description: 'Send us a photo of your room and get free plant and pot suggestions with prices, from a statement plant studio in North Tustin, Orange County.',
    body: html`
<section class="duo-sec"><div class="wrap duo duo-top">
<div class="duo-head"><p class="eyebrow">Free consultation</p><h1 class="h1">Find the right plant for your room</h1>
<p class="lede">Show us the spot. We'll suggest statement plants and pots that suit its light, size and style, with prices. It's free, and there's no obligation to buy.</p>
<ol class="steps lead-steps">${STEPS.map(([h, t]) => html`<li><h3>${h}</h3><p>${t}</p></li>`)}</ol>
${photoPair(pickInteriors('china-doll-lounge', 'yucca-lounge'), true)}</div>
<div id="done">${sent ? html`<div class="form lead-done" role="status"><h2>Thank you. We have your request.</h2>
<p>Next, text us a photo of the spot. It's the quickest way for us to judge the light and the scale.</p>
<div class="btns"><a class="btn" href="${photo}">Text a photo</a><a class="btn ghost" href="/plant-quiz">Take the plant quiz</a></div></div>` : html`
<form class="form" method="post" action="/consultation" data-inquiry>
  <h2>Get your free consultation</h2>
  ${error ? html`<div class="notice error" role="alert" tabindex="-1" id="form-error">${error}</div>` : ''}
  ${hidden}
  ${contactFields(values)}
  <div class="row2">
    <label>City<input name="city" autocomplete="address-level2" maxlength="80" placeholder="e.g. Irvine" value="${values.city || ''}"></label>
    <label>Room<select name="room"><option value="">Choose one</option>${ROOMS.map(([v, l]) => html`<option value="${v}" ${v === values.room ? raw('selected') : ''}>${l}</option>`)}<option value="whole">Whole home or office</option></select></label>
  </div>
  <label>Anything we should know? (optional)<textarea name="note" rows="3" maxlength="2000" placeholder="The look you like, pets, budget">${values.note || ''}</textarea></label>
  ${consent}
  <button class="btn" type="submit" aria-describedby="lead-consent">Get my free consultation</button>
  ${agree}
</form>`}</div>
</div></section>
${error ? html`<script>document.getElementById('form-error').focus()</script>` : ''}
${roomsGallery({ heading: 'Our plants in real rooms', items: pickInteriors('bottle-tree-steps', 'china-doll-dining', 'money-tree-lounge'), large: true })}
${reviewsBlock()}`,
  });
}

export async function submitConsultation(c) {
  const f = await c.req.parseBody();
  if (f.website) return c.redirect('/consultation?sent=1', 303); // honeypot
  const { row, ok } = readLead(f);
  const note = String(f.note || '').trim().slice(0, 2000), room = f.room === 'whole' ? 'Whole home or office' : labelOf('room', String(f.room || ''));
  if (!ok) { c.status(400); return consultation(c, { error: `Please add ${row.name ? 'a phone number or email' : 'your name'} so we can reply.`, values: { ...row, note, room: String(f.room || '') } }); }
  const r = await save(c, f, { ...row, kind: 'consultation', message: [`Free consultation request.`, room && `Room: ${room}`, note].filter(Boolean).join('\n') });
  return c.redirect('/consultation?sent=1' + (r.spam ? '' : '&lid=' + r.id) + '#done', 303);
}

// ---------------- Plant quiz ----------------
export function quiz(c) {
  const n = QUESTIONS.length;
  return layout(c, {
    path: '/plant-quiz',
    title: 'Plant Quiz: Which Statement Plant Fits Your Room?',
    description: 'Answer six quick questions about your room, light and style, and see which plants in our Orange County studio fit your space.',
    body: html`
<section class="duo-sec"><div class="wrap duo duo-top">
<div class="duo-head quiz-head"><p class="eyebrow">Plant quiz</p><h1 class="h1">Which plant belongs in your room?</h1>
<p class="lede">Six quick questions. We'll match you with one-of-a-kind plants that are in our studio right now.</p>
${photoPair(pickInteriors('bottle-tree-steps', 'china-doll-dining'), true)}</div>
<form class="form quiz" method="post" action="/plant-quiz" data-inquiry data-quiz>
  ${hidden}
  <p class="quiz-count" data-quiz-count aria-live="polite" hidden></p>
  <div class="quiz-bar" data-quiz-bar hidden><i></i></div>
  ${QUESTIONS.map((x) => html`<fieldset data-step><legend>${x.q}</legend><div class="quiz-opts">${x.options.map(([v, l, d]) => html`<label><input type="radio" name="${x.key}" value="${v}" required><span><b>${l}</b>${d ? html`<small>${d}</small>` : ''}</span></label>`)}</div></fieldset>`)}
  <div data-step class="quiz-last"><h2 tabindex="-1">Your matches are ready</h2>
  <p>Tell us where to reach you and we'll follow up with ideas for your room. Your matches show on the next page.</p>
  ${contactFields()}
  ${consent}
  <button class="btn" type="submit" aria-describedby="lead-consent">Show my matches</button>
  ${agree}
  <p class="quiz-skip"><button type="submit" name="skip" value="1" formnovalidate>Skip and just show my matches</button></p></div>
  <p class="quiz-back" data-quiz-back hidden><button type="button">Back</button></p>
</form>
</div></section>
<script src="/js/quiz.js?v=${ASSET_V}" defer></script>`,
  });
}

export async function submitQuiz(c) {
  const f = await c.req.parseBody(), a = readAnswers((k) => f[k]);
  const q = new URLSearchParams(a);
  const go = (extra = {}) => { for (const [k, v] of Object.entries(extra)) q.set(k, v); return c.redirect('/plant-quiz/matches?' + q, 303); };
  if (f.website || f.skip) return go();
  const { row, ok } = readLead(f);
  if (!ok) return go({ need: 1 });
  const { results } = await matchRows(c, a);
  const message = ['Plant quiz.', ...QUESTIONS.filter((x) => a[x.key]).map((x) => `${x.q} ${labelOf(x.key, a[x.key])}`), `Matches shown: ${results.map((m) => m.p.name).join(', ') || 'none in stock'}`].join('\n');
  const r = await save(c, f, { ...row, kind: 'quiz', message });
  return go(r.spam ? { sent: 1 } : { sent: 1, lid: r.id });
}

async function matchRows(c, a) {
  const { results } = await c.env.DB.prepare(`SELECT ${PLANT_COLS}, light, pet_safety, placement FROM plants WHERE status='available'`).all();
  return { results: matchPlants(results, a) };
}

export async function quizMatches(c) {
  const a = readAnswers((k) => c.req.query(k));
  if (!Object.keys(a).length) return c.redirect('/plant-quiz', 302);
  const { results } = await matchRows(c, a);
  const sent = c.req.query('sent'), lid = Number(c.req.query('lid')) || 0, n = results.length;
  const spot = [a.room && labelOf('room', a.room).toLowerCase(), a.light && a.light !== 'unsure' && `${a.light} light`].filter(Boolean).join(', ');
  const text = smsHref(c.env, `Hi! I took your plant quiz${spot ? ` (${spot})` : ''}. Here is a photo of my space:`);
  return layout(c, {
    path: '/plant-quiz', noindex: true,
    track: sent && lid ? { lead: lid, form: 'quiz' } : null,
    title: 'Your plant matches',
    description: 'Plants from our studio that fit your answers.',
    body: html`
<section class="page-head wrap"><p class="eyebrow">Your matches</p>
<h1 class="h1">${n ? (n === 1 ? 'One plant fits your room' : `${n === 2 ? 'Two' : 'Three'} plants for your room`) : "Let's find yours"}</h1>
<p class="lede">${n ? 'Each one is in our studio now, and there is only one of each.' : 'Nothing in our studio right now fits every answer. We source plants to order, so tell us about the spot and we will look for the right one.'}${a.pets === 'yes' && n ? " We only included plants generally listed as pet-safe. If a pet or child chews plants often, check with your vet or doctor first." : ''}</p></section>
<section class="section tight"><div class="wrap${n < 3 && n ? ' duo duo-top' : ''}">
${n ? html`<div class="matches matches-${n}">${results.map(({ p, why }) => html`<div>${plantCard(p)}${why.length ? html`<p class="why">Why it fits: ${why.join(', ')}.</p>` : ''}</div>`)}</div>` : ''}
<div id="next" class="match-next">
${sent ? html`<div class="form lead-done" role="status"><h2>Want a second opinion on your spot?</h2>
<p>We have your answers and will be in touch. Text us a photo of the room and we'll tell you which of these suits it best.</p>
<div class="btns"><a class="btn" href="${text}">Text a photo</a><a class="btn ghost" href="/shop">See all plants</a></div></div>` : html`
<form class="form" method="post" action="/plant-quiz" data-inquiry>
  <h2>Get free advice on your room</h2>
  <p>Leave your name and a way to reach you. We'll help you choose, with no obligation to buy.</p>
  ${c.req.query('need') ? html`<div class="notice error" role="alert">Please add your name and a phone number or email so we can reply.</div>` : ''}
  ${Object.entries(a).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}
  ${hidden}
  ${contactFields()}
  ${consent}
  <button class="btn" type="submit" aria-describedby="lead-consent">Get free advice</button>
  ${agree}
</form>`}
<p class="fine"><a href="/plant-quiz">Retake the quiz</a></p>
</div></div></section>`,
  });
}
