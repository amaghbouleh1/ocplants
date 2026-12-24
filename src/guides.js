import { SHOP_ORDER } from './lib.js';
// "Where to buy X in Orange County" plant pages and city pages.
// Each page pulls live inventory, so it never promises a plant that is not actually listed.
import { html, raw } from 'hono/html';
import { SITE } from './config.js';
import { layout, contact } from './layout.js';
import { grid, inquiryForm, ctaBand, breadcrumbs } from './components.js';

const COLS = 'id, slug, name, botanical, price, status, height_in, vessel, photos, tags, featured';

// "ZZ plant" -> "ZZ Plant" for page titles.
const titleCase = (s) => s.replace(/\b[a-z]/g, (m) => m.toUpperCase());

export const SPECIES = [
  {
    slug: 'queensland-bottle-tree', name: 'Queensland bottle tree', plural: 'Queensland bottle trees', botanical: 'Brachychiton rupestris',
    match: ['%bottle tree%', '%brachychiton%'],
    intro: 'A sculptural Australian tree with a swollen, water-storing trunk and a fine, airy canopy. Grown bonsai-style in a wide bowl, it reads as living sculpture on a patio, in a courtyard or beside a bright window.',
    facts: [['Light', 'Full sun to very bright light. Best outdoors or at a sunny window.'], ['Water', 'Drought tolerant. Water deeply, then let the soil dry before watering again.'], ['Placement', 'Patios, courtyards, entries and bright interiors. Well suited to the Southern California climate.'], ['Why it works', 'The trunk is the feature: every tree has its own curve, taper and exposed root line.']],
    faq: [
      ['Can a Queensland bottle tree live indoors?', 'It can in a very bright room, close to a south or west window. Most of our clients in Orange County keep them on a patio, balcony or in a courtyard, where they thrive with little care.'],
      ['How often do I water a bottle tree in a pot?', 'Let the soil dry between waterings. The swollen trunk stores water, so overwatering is a bigger risk than underwatering. Water less in winter.'],
      ['How big do potted bottle trees get?', 'In a bowl or planter they stay compact and grow slowly, which is why they are grown as living sculpture. The pieces we offer are usually 2 to 4 feet tall.'],
    ],
  },
  {
    slug: 'zz-plant', name: 'ZZ plant', plural: 'ZZ plants', botanical: 'Zamioculcas zamiifolia',
    match: ['%zz plant%', '%zamioculcas%'],
    intro: 'Dense, glossy, upright stems that hold their shape in almost any room. A mature ZZ plant in a stone or ceramic vessel is one of the most reliable statement plants for low-light interiors and offices.',
    facts: [['Light', 'Low to bright indirect light. One of the best plants for rooms away from windows.'], ['Water', 'Every two to four weeks, once the soil is fully dry. Underground rhizomes store water.'], ['Placement', 'Hallways, bedrooms, offices, reception areas and north-facing rooms.'], ['Pets', 'Not pet-safe if chewed. Keep out of reach of cats and dogs.']],
    faq: [
      ['Is a ZZ plant good for low light?', 'Yes. ZZ plants tolerate low light better than most houseplants, which makes them a strong choice for hallways, offices and rooms with small windows. They grow faster in bright indirect light.'],
      ['How large are the ZZ plants you sell?', 'We look for mature, full specimens, typically 20 to 36 inches tall, potted in limestone-style, ceramic or stone vessels. Current sizes and prices are listed above.'],
      ['Are ZZ plants safe for pets?', 'No. ZZ plants are toxic to cats and dogs if eaten, so place them where pets cannot chew the leaves.'],
    ],
  },
  {
    slug: 'dracaena-marginata', name: 'dracaena marginata', plural: 'dracaena and dragon trees', botanical: 'Dracaena marginata',
    match: ['%dracaena%', '%dragon tree%'],
    intro: 'Slim, curving trunks topped with spiky rosettes. Tricolor dracaena marginata adds cream and pink striping to each leaf. Tall specimens with trained, bending trunks are some of the most architectural indoor trees you can place in a room.',
    facts: [['Light', 'Bright, indirect light keeps the color strong. Tolerates medium light.'], ['Water', 'When the top inch or two of soil is dry. Filtered water helps prevent brown leaf tips.'], ['Placement', 'Living rooms, entries and corners that need height without bulk.'], ['Pets', 'Not pet-safe if chewed. Keep away from cats and dogs.']],
    faq: [
      ['How tall do dracaena marginata get indoors?', 'Indoors they commonly reach 5 to 8 feet over several years. We offer specimens from about 3.5 feet to 6 feet and taller, including curved, sculptural trunks.'],
      ['Why are the tips of my dracaena turning brown?', 'The usual causes are tap water high in fluoride or salts, or soil that stays too dry or too wet. Switch to filtered water and water when the top of the soil is dry.'],
      ['Is dracaena safe for cats and dogs?', 'No. Dracaena is toxic to cats and dogs if eaten.'],
    ],
  },
  {
    slug: 'ponytail-palm', name: 'ponytail palm', plural: 'ponytail palms', botanical: 'Beaucarnea recurvata',
    match: ['%ponytail%', '%beaucarnea%'],
    intro: 'A swollen, sculptural base with fountains of long, curling leaves. Multi-head ponytail palms are rare and make a strong focal point indoors or on a covered patio. Despite the name, it is a succulent rather than a true palm.',
    facts: [['Light', 'Bright light. Handles direct sun once acclimated.'], ['Water', 'Sparingly. The bulbous base stores water, so let the soil dry fully.'], ['Placement', 'Bright living rooms, sunrooms and covered patios.'], ['Pets', 'Generally considered pet-safe.']],
    faq: [
      ['Is a ponytail palm easy to care for?', 'Yes. It is one of the most forgiving statement plants: give it bright light and water only when the soil is completely dry.'],
      ['Is a ponytail palm safe for pets?', 'Ponytail palms are generally listed as non-toxic to cats and dogs, which makes them a popular choice for pet owners.'],
      ['What is a multi-head ponytail palm?', 'A plant whose base has branched into several growing points, each with its own fountain of leaves. They take many years to form and are harder to find than single-head plants.'],
    ],
  },
  {
    slug: 'money-tree', name: 'money tree', plural: 'money trees', botanical: 'Pachira aquatica',
    match: ['%money tree%', '%pachira%'],
    intro: 'Bonsai-style money trees with thick, aged trunks and broad, hand-shaped leaves. Potted in a stone or ceramic bowl, they are a classic housewarming and office gift with real presence.',
    facts: [['Light', 'Bright to medium indirect light.'], ['Water', 'When the top inch or two of soil is dry. Avoid letting the pot sit in water.'], ['Placement', 'Consoles, desks, kitchen islands and entry tables.'], ['Pets', 'Generally considered pet-safe.']],
    faq: [
      ['Is a money tree a good housewarming gift?', 'Yes. Money trees are traditionally given for good fortune, and a bonsai-style specimen in a handmade bowl arrives ready to place. We hand deliver across Orange County.'],
      ['How much light does a money tree need?', 'Bright, indirect light is ideal. It tolerates medium light but grows slowly and may drop leaves in dark rooms.'],
      ['Are money trees safe for pets?', 'Money trees are generally listed as non-toxic to cats and dogs.'],
    ],
  },
  {
    slug: 'rubber-plant', name: 'variegated rubber plant', plural: 'rubber plants', botanical: 'Ficus elastica',
    match: ['%rubber plant%', '%ficus elastica%'],
    intro: 'Large, glossy leaves marbled in cream, sage and deep green. A variegated rubber plant brings color and a soft, painterly quality to a bright room.',
    facts: [['Light', 'Bright, indirect light. Variegated leaves need more light than plain green ones.'], ['Water', 'When the top inch or two of soil is dry.'], ['Placement', 'Bright living rooms, dining rooms and offices.'], ['Pets', 'Not pet-safe if chewed. The sap can also irritate skin.']],
    faq: [
      ['Do variegated rubber plants need more light?', 'Yes. The cream sections of each leaf cannot photosynthesize, so variegated plants need bright, indirect light to keep their pattern and grow well.'],
      ['Is a rubber plant safe for pets?', 'No. Ficus elastica is toxic to cats and dogs if eaten.'],
    ],
  },
  {
    slug: 'agave', name: 'sculptural agave', plural: 'agaves and architectural succulents', botanical: 'Agave and Furcraea',
    match: ['%agave%', '%furcraea%'],
    intro: 'Sharp, symmetrical rosettes with strong lines: compact variegated agaves and furcraea, an agave relative. In a terracotta or ceramic vessel they suit modern, Spanish and Mediterranean homes, indoors by a sunny window or outside.',
    facts: [['Light', 'Full sun to very bright light.'], ['Water', 'Very little. Let the soil dry completely between waterings.'], ['Placement', 'Sunny windows, patios, entries and outdoor tables.'], ['Good to know', 'Leaf tips and edges are sharp. Place away from walkways, children and pets.']],
    faq: [
      ['Can agave be kept indoors?', 'Yes, at a very bright, sunny window. Most agaves are happiest outdoors in Southern California, in full sun or bright shade.'],
      ['How often should I water a potted agave?', 'Rarely. Water thoroughly, then wait until the soil is fully dry. In winter, monthly or less is usually enough.'],
    ],
  },
];

export const CITIES = [
  { slug: 'newport-beach', name: 'Newport Beach', drive: '25', hoods: 'Corona del Mar, Newport Coast, Crystal Cove, Balboa Island and Lido Isle', note: 'Coastal homes here tend to have large windows and soft marine-layer light, which suits tall indoor trees and sculptural pieces near glass. Salt air and wind matter on open decks, so we suggest tougher plants such as bottle trees and agaves for exposed patios.' },
  { slug: 'laguna-beach', name: 'Laguna Beach', drive: '35', hoods: 'Emerald Bay, Three Arch Bay, Top of the World and the village', note: 'Hillside homes with ocean views call for plants that frame a view rather than block it: open, airy canopies and low, wide bowls. We hand carry pieces up stairs and steep drives.' },
  { slug: 'irvine', name: 'Irvine', drive: '15', hoods: 'Shady Canyon, Turtle Rock, Orchard Hills, Woodbridge and the Great Park neighborhoods', note: 'New-build homes in Irvine often have double-height entries and great rooms that need plants with real height. Low-light ZZ plants work well in offices and interior rooms.' },
  { slug: 'tustin', name: 'Tustin and North Tustin', drive: '10', hoods: 'Lemon Heights, Cowan Heights, Red Hill, Tustin Ranch and Old Town Tustin', note: 'This is home. Pickup is by appointment in North Tustin, and local delivery is the quickest we offer.' },
  { slug: 'orange', name: 'Orange and Villa Park', drive: '10', hoods: 'Old Towne Orange, Orange Park Acres and Villa Park', note: 'From historic bungalows in Old Towne to estate lots in Villa Park and Orange Park Acres, we match plants to the architecture: classic vessels for traditional homes, clean stone and ceramic for modern ones.' },
  { slug: 'costa-mesa', name: 'Costa Mesa', drive: '20', hoods: 'Eastside Costa Mesa, Mesa Verde and South Coast Metro', note: 'Design-forward homes, studios and offices in Costa Mesa suit compact sculptural pieces: bonsai-style money trees, agaves and multi-head ponytail palms.' },
  { slug: 'huntington-beach', name: 'Huntington Beach', drive: '30', hoods: 'Huntington Harbour, Seacliff and downtown', note: 'Bright coastal light is ideal for bottle trees, ponytail palms and agaves on patios and decks. For interiors away from the windows, ZZ plants stay handsome year-round.' },
  { slug: 'yorba-linda', name: 'Yorba Linda and Anaheim Hills', drive: '25', hoods: 'Vista del Verde, Hidden Hills and Anaheim Hills', note: 'Larger inland homes with warm summers and strong sun. Outdoor pieces need to handle heat, and tall indoor trees fill high-ceilinged great rooms.' },
  { slug: 'dana-point', name: 'Dana Point and Laguna Niguel', drive: '35', hoods: 'Monarch Beach, The Strand, Lantern Village and Laguna Niguel', note: 'Ocean-view homes and resort-style patios pair naturally with sculptural, coastal-tolerant plants in stone and ceramic vessels.' },
  { slug: 'san-clemente', name: 'San Clemente', drive: '40', hoods: 'Talega, Sea Summit, the Pier Bowl and southwest San Clemente', note: 'Spanish Colonial architecture is the signature here. Terracotta, agaves, bottle trees and dracaena suit white stucco walls and tiled courtyards.' },
  { slug: 'mission-viejo', name: 'Mission Viejo, Ladera Ranch and Coto de Caza', drive: '30', hoods: 'Coto de Caza, Ladera Ranch, Rancho Mission Viejo and Mission Viejo', note: 'Family homes and estates in South County often need a mix: one or two statement pieces for the entry and great room, and easy-care plants elsewhere.' },
];

const faqLd = (items) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const faqHtml = (items) => html`<section class="section faq"><div class="wrap narrow"><h2 class="h2">Questions</h2>${items.map(([q, a]) => html`<details><summary>${q}</summary><p>${a}</p></details>`)}</div></section>`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

async function matching(db, sp, status) {
  const where = sp.match.map(() => '(name LIKE ? OR botanical LIKE ?)').join(' OR ');
  const { results } = await db.prepare(`SELECT ${COLS} FROM plants WHERE status=? AND (${where}) ORDER BY ${SHOP_ORDER} LIMIT 12`)
    .bind(status, ...sp.match.flatMap((m) => [m, m])).all();
  return results;
}

// Per-city light/climate notes and plant picks, so each city page has its own content
// (pages that only swap the city name can be treated as thin by Google). Picks are SPECIES slugs.
const CITY_EXTRA = {
  'newport-beach': { climate: 'Newport Beach stays mild all year. Late spring and early summer often start under a marine layer that burns off by afternoon, so rooms facing the water get bright, soft light rather than harsh sun.', picks: ['queensland-bottle-tree', 'dracaena-marginata', 'agave'] },
  'laguna-beach': { climate: 'Laguna Beach homes sit on bluffs and canyon slopes, with cool ocean air, salt spray close to the water and strong reflected light on terraces. Wind on open decks favors plants with tough leaves.', picks: ['queensland-bottle-tree', 'ponytail-palm', 'agave'] },
  'irvine': { climate: 'A few miles inland, Irvine is a little warmer and sunnier than the beach cities. Air conditioning dries indoor air in summer, which suits plants that store water in their stems and trunks.', picks: ['zz-plant', 'dracaena-marginata', 'rubber-plant'] },
  'tustin': { climate: 'The foothill neighborhoods of North Tustin get more sun and summer heat than the coast, with cooler evenings. Bright windows here can handle sun-loving pieces year-round.', picks: ['queensland-bottle-tree', 'ponytail-palm', 'zz-plant'] },
  'orange': { climate: 'Orange and Villa Park have warm inland summers and mild winters. Mature street trees shade many older homes, so interiors are often lower in light than newer builds.', picks: ['zz-plant', 'money-tree', 'dracaena-marginata'] },
  'costa-mesa': { climate: 'Costa Mesa is close enough to the coast for mild temperatures and an afternoon sea breeze, without the salt spray of the beachfront. Compact pieces suit studios, condos and offices.', picks: ['money-tree', 'ponytail-palm', 'agave'] },
  'huntington-beach': { climate: 'Huntington Beach is flat and open to the ocean, with strong afternoon sun and onshore wind. Patios and decks here call for plants that like full light and shrug off a breeze.', picks: ['queensland-bottle-tree', 'ponytail-palm', 'agave'] },
  'yorba-linda': { climate: 'Yorba Linda and Anaheim Hills are among the warmer parts of Orange County, with hot, dry summer days and Santa Ana winds in the fall. Outdoor pieces need to handle heat and dry air.', picks: ['queensland-bottle-tree', 'agave', 'dracaena-marginata'] },
  'dana-point': { climate: 'Dana Point and Laguna Niguel have a mild coastal climate, with ocean breezes and salt air near the harbor and bluffs, and a little more warmth inland.', picks: ['agave', 'queensland-bottle-tree', 'ponytail-palm'] },
  'san-clemente': { climate: 'San Clemente is coastal and mild near the pier, and warmer and sunnier in the inland canyons around Talega. Courtyards and tiled patios get plenty of light.', picks: ['agave', 'queensland-bottle-tree', 'dracaena-marginata'] },
  'mission-viejo': { climate: 'Inland South County runs warmer and drier than the coast, with hot summer afternoons and cooler nights. Easy-care plants that tolerate dry indoor air do well here.', picks: ['zz-plant', 'queensland-bottle-tree', 'money-tree'] },
};
const firstSentence = (t) => t.split(/(?<=\.)\s/)[0];

export const speciesLinks = () => html`<div class="link-list">${SPECIES.map((s) => html`<a href="/orange-county/${s.slug}">${cap(s.plural)} <i lang="la">${s.botanical}</i></a>`)}</div>`;
export const cityLinks = () => html`<div class="link-list">${CITIES.map((s) => html`<a href="/areas/${s.slug}">${s.name}</a>`)}</div>`;

// /orange-county  (hub)
export async function speciesHub(c) {
  const k = contact(c.env);
  return layout(c, {
    title: 'Statement Plants by Type — Orange County',
    description: 'Bottle trees, ZZ plants, dracaena, ponytail palms, money trees, rubber plants and agaves for sale in Orange County. Pickup in North Tustin or delivery.',
    schema: [breadcrumbs(k, [['Home', '/'], ['Plants by type', '/orange-county']])],
    body: html`
<section class="page-head wide wrap"><p class="eyebrow">Orange County</p><h1 class="h1">Where to buy statement plants in Orange County</h1>
<p class="lede">OC Plants is a statement plant studio in North Tustin. Choose a plant type to see what is available now, past pieces and care notes. Everything is picked up by appointment or hand delivered.</p></section>
<section class="section tight"><div class="wrap">
<div class="svc-grid">${SPECIES.map((s) => html`<a class="svc" href="/orange-county/${s.slug}"><h3>${cap(s.plural)}</h3><p class="svc-bot" lang="la"><i>${s.botanical}</i></p><p>${s.intro.split('. ')[0]}.</p>${arrow}</a>`)}</div>
</div></section>
<section class="section"><div class="wrap"><h2 class="h2">Delivery by city</h2>${cityLinks()}</div></section>
${ctaBand(c.env)}`,
  });
}

export const arrow = raw('<svg viewBox="0 0 18 18" fill="none" stroke-width="1.3" aria-hidden="true"><path d="M2 9h14M10 3l6 6-6 6"/></svg>');

// /orange-county/:species
export async function speciesPage(c) {
  const sp = SPECIES.find((s) => s.slug === c.req.param('species'));
  if (!sp) return c.notFound();
  const k = contact(c.env);
  const [avail, sold] = await Promise.all([matching(c.env.DB, sp, 'available'), matching(c.env.DB, sp, 'sold')]);
  const n = avail.length;
  const prices = avail.map((p) => p.price).filter(Boolean);
  const range = prices.length ? (Math.min(...prices) === Math.max(...prices) ? `$${prices[0]}` : `$${Math.min(...prices)} to $${Math.max(...prices)}`) : '';
  const answer = n
    ? `OC Plants in North Tustin has ${n} ${n === 1 ? sp.name : sp.plural} for sale right now${range ? `, priced ${range}` : ''}. Each is a one-of-a-kind plant in its own vessel. Pick up by appointment in North Tustin or have it hand delivered anywhere in Orange County. Text ${k.telDisplay} to reserve.`
    : `OC Plants in North Tustin sources ${sp.plural} for Orange County homes and offices. None are listed at this moment, but we find them regularly. Text ${k.telDisplay} with the size you want and we will source one for you.`;
  const faq = [[`Where can I buy a ${sp.name} in Orange County?`, answer], ...sp.faq,
    ['Do you deliver?', 'Yes. We hand deliver across Orange County and nearby Southern California, from Malibu to La Jolla and inland to Menifee. Delivery starts at $25 near North Tustin and rises with distance; any plant page gives an estimate by ZIP code. Pickup in North Tustin is free.']];
  const path = '/orange-county/' + sp.slug;
  return layout(c, {
    // Botanical name only when the title still fits in about 60 characters.
    title: `${titleCase(sp.name)} (${sp.botanical}) for Sale in Orange County`.length <= 60 ? `${titleCase(sp.name)} (${sp.botanical}) for Sale in Orange County` : `${titleCase(sp.name)} for Sale in Orange County`,
    description: `Buy a one-of-a-kind ${sp.name} (${sp.botanical}) in Orange County, potted in a handmade vessel. Pickup in North Tustin or hand delivery.`,
    path,
    schema: [
      breadcrumbs(k, [['Home', '/'], ['Plants by type', '/orange-county'], [cap(sp.plural), path]]),
      faqLd(faq),
      ...(n ? [{ '@context': 'https://schema.org', '@type': 'ItemList', name: `${cap(sp.plural)} for sale in Orange County`, itemListElement: avail.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.name, url: `${k.url}/plants/${p.slug}` })) }] : []),
    ],
    body: html`
<section class="page-head wide wrap">
  <nav class="crumbs"><a href="/orange-county">Plants by type</a></nav>
  <h1 class="h1">Where to buy a ${sp.name} in Orange County</h1>
  <p class="botanical" lang="la"><i>${sp.botanical}</i></p>
  <div class="answer"><p>${answer}</p></div>
</section>
<section class="section tight"><div class="wrap">
  <div class="section-head"><h2 class="h2">${n ? `${cap(sp.plural)} available now` : 'Available now'}</h2><a class="more" href="/shop">Shop all</a></div>
  ${n ? grid(avail) : html`<p class="lede">No ${sp.plural} are listed today. <a href="/contact?kind=custom">Ask us to source one</a> — tell us the size and the room.</p>`}
</div></section>
<section class="section light split"><div class="wrap split-inner">
  <div><h2 class="h2">About the ${sp.name}</h2></div>
  <div><p class="lede">${sp.intro}</p>
  <dl class="facts">${sp.facts.map(([a, b]) => html`<div><dt>${a}</dt><dd>${b}</dd></div>`)}</dl></div>
</div></section>
${sold.length ? html`<section class="section"><div class="wrap"><div class="section-head"><h2 class="h2">Past ${sp.plural}</h2><a class="more" href="/collected">The archive</a></div>${grid(sold)}</div></section>` : ''}
${faqHtml(faq)}
<section class="section"><div class="wrap finder"><div><h2>More plant types</h2>${speciesLinks()}</div><div><h2>Delivery by city</h2>${cityLinks()}</div></div></section>
<section class="section" id="inquire"><div class="wrap narrow">${inquiryForm({ kind: n ? 'purchase' : 'custom', heading: `Ask about ${sp.plural}` })}</div></section>`,
  });
}

// /areas (hub)
export async function cityHub(c) {
  const k = contact(c.env);
  return layout(c, {
    title: 'Plant Delivery Areas Across Orange County',
    description: 'Statement plants hand delivered to Newport Beach, Laguna Beach, Irvine, Tustin, Costa Mesa, Huntington Beach and all of Orange County.',
    schema: [breadcrumbs(k, [['Home', '/'], ['Areas', '/areas']])],
    body: html`
<section class="page-head wide wrap"><p class="eyebrow">Areas we serve</p><h1 class="h1">Statement plants, hand delivered across Orange County</h1>
<p class="lede">Pickup is by appointment in North Tustin. For everything else we deliver by hand and place each piece where it looks best.</p></section>
<section class="section tight"><div class="wrap"><div class="svc-grid">${CITIES.map((s) => html`<a class="svc" href="/areas/${s.slug}"><h3>${s.name}</h3><p>${s.hoods}</p>${arrow}</a>`)}</div>
<p class="fine">Also delivering to Los Angeles, the Inland Empire and North San Diego County. <a href="/delivery">See all delivery areas</a>.</p></div></section>
${ctaBand(c.env)}`,
  });
}

// /areas/:city
export async function cityPage(c) {
  const city = CITIES.find((s) => s.slug === c.req.param('city'));
  if (!city) return c.notFound();
  const k = contact(c.env);
  const { results: avail } = await c.env.DB.prepare(`SELECT ${COLS} FROM plants WHERE status='available' ORDER BY ${SHOP_ORDER} LIMIT 8`).all();
  const path = '/areas/' + city.slug;
  const isHome = city.slug === 'tustin';
  const extra = CITY_EXTRA[city.slug];
  const short = city.name.split(/,| and /)[0];
  const answer = `OC Plants sells one-of-a-kind statement plants and indoor trees to ${city.name} homes, offices and listings. ${isHome ? 'Pickup is by appointment in North Tustin, with local hand delivery available.' : `We hand deliver to ${city.name} from our North Tustin studio, about ${city.drive} minutes away in light traffic, or you can pick up by appointment.`} Text ${k.telDisplay} to reserve a piece.`;
  const faq = [
    [`Where can I buy statement plants in ${city.name}?`, answer],
    [`Do you deliver plants to ${city.name}?`, `Yes. Every plant is hand delivered and placed for you. Delivery starts at $25 near North Tustin and rises with distance. Enter your ZIP code on any plant page for an estimate, and we confirm the fee when you reserve.`],
    [`Do you install plants for homes and offices in ${city.name}?`, `Yes. We design and install plants for homes, offices and real estate listings in ${city.name}, and offer quarterly or yearly maintenance.`],
    ['How do I pay?', 'Zelle or cash at pickup or delivery.'],
  ];
  return layout(c, {
    title: `Statement Plants & Indoor Trees in ${city.name.split(/,| and /)[0]}`,
    description: `Statement plants and indoor trees in ${city.name}, CA. One-of-a-kind pieces in handmade vessels, hand delivered and installed.`,
    path,
    schema: [
      breadcrumbs(k, [['Home', '/'], ['Areas', '/areas'], [city.name, path]]),
      { '@context': 'https://schema.org', '@type': 'Service', name: `Statement plant delivery and installation in ${city.name}`, serviceType: 'Plant delivery and interior plant installation', provider: { '@id': k.url + '/#business' }, areaServed: { '@type': 'City', name: `${city.name.split(' and ')[0].split(',')[0]}, CA` }, url: k.url + path },
      faqLd(faq),
    ],
    body: html`
<section class="page-head wide wrap">
  <nav class="crumbs"><a href="/areas">Areas we serve</a></nav>
  <h1 class="h1">Statement plants in ${city.name}</h1>
  <div class="answer"><p>${answer}</p></div>
</section>
<section class="section tight"><div class="wrap">
  <div class="section-head"><h2 class="h2">Available for ${city.name} delivery</h2><a class="more" href="/shop">Shop all</a></div>
  ${grid(avail)}
</div></section>
<section class="section light split"><div class="wrap split-inner">
  <div><h2 class="h2">Plants for ${city.name} homes</h2></div>
  <div class="prose"><p>${city.note}</p>
  <p>We deliver throughout ${city.hoods}.</p>
  <p>Beyond single pieces, we offer <a href="/installations">plant installations</a> for homes and offices, <a href="/staging">staging for real estate listings</a>, <a href="/custom">custom sourcing</a> and <a href="/maintenance">maintenance plans</a>.</p></div>
</div></section>
${extra ? html`<section class="section"><div class="wrap narrow prose">
  <h2 class="h2">Light and climate in ${short}</h2>
  <p>${extra.climate}</p>
  <h3>Good fits for ${short} homes</h3>
  <ul>${extra.picks.map((slug) => SPECIES.find((s) => s.slug === slug)).filter(Boolean).map((sp) => html`<li><a href="/orange-county/${sp.slug}">${cap(sp.plural)}</a> (<i lang="la">${sp.botanical}</i>): ${firstSentence(sp.intro)}</li>`)}</ul>
</div></section>` : ''}
${faqHtml(faq)}
<section class="section"><div class="wrap finder"><div><h2>Shop by plant type</h2>${speciesLinks()}</div><div><h2>Nearby areas</h2>${cityLinks()}</div></div></section>
<section class="section" id="inquire"><div class="wrap narrow">${inquiryForm({ kind: 'purchase', heading: `Delivery to ${city.name}` })}</div></section>`,
  });
}

export const GUIDE_PATHS = ['/orange-county', ...SPECIES.map((s) => '/orange-county/' + s.slug), '/areas', ...CITIES.map((s) => '/areas/' + s.slug)];
export { SITE };
