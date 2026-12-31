// Central site settings. Edit these values, then redeploy.
export const SITE = {
  name: 'OC Plants',
  tagline: 'Statement plants & living sculpture for Southern California homes',
  locality: 'North Tustin',
  region: 'CA',
  // Phone and email come from wrangler.jsonc vars (PHONE_E164, PHONE_DISPLAY, CONTACT_EMAIL)
  instagram: 'https://www.instagram.com/oc_plants/',
  instagramHandle: '@oc_plants',
  // Google Business Profile: review form link (Ask for reviews) and the Maps listing
  googleReview: 'https://g.page/r/CcWqYe7lnEUyEBM/review',
  googleMaps: 'https://maps.google.com/?cid=3622473986650254021',
  facebook: '',
  nextdoor: 'https://nextdoor.com/page/oc-plants-santa-ana-ca/',
  // Homepage hero photo (leave empty to use the first featured plant's cover)
  // Homepage hero photos: one is shown per visit, each linking to its plant.
  // The entry marked first: true is the hero on every visit while its plant is available; if it sells, visits rotate through the rest.
  // tall: an optional full-height crop (R2, interiors/) used on phones so the whole crown shows; the pot may be cut off.
  // video: an optional looping clip (R2: interiors/<name>.mp4, with <name>.jpg and <name>-sm.jpg as its first frame). The photo paints first;
  //        the clip is fetched only after the page has finished loading, and not at all on Save-Data, 2G or reduced-motion.
  // New hero photos: upload at /admin/media (folder "interiors", 1200 px is plenty) and add { key, r2: true, ... }.
  // needs: every plant shown in the clip; the entry is used only while all of them are available.
  // Plants left out of the scrolling "The collection" strip on the homepage (they keep their page and stay in Collected).
  stripHide: ['chinese-money-plant-pilea-12-inch'],
  heroImages: [
    { key: 'yucca-wide', video: 'hero-collection', first: true, needs: ['yucca-elephantipes-multi-trunk-stone-planter', 'money-tree-multi-trunk-lava-glaze-pot'], alt: 'Seven-foot multi-trunk yucca in a pale stone planter at golden hour, in a living room with a tufted banquette', href: '/shop' },
    { key: 'ficus-audrey-column', video: 'hero-duo', first: true, alt: 'Ficus Audrey tree in a cream pot beside a blue plaster column, its leaf shadows cast in golden-hour light, with a yucca and dining room behind', href: '/plants/ficus-audrey-cream-ceramic-pot' },
    { key: 'yucca-wide', alt: 'Multi-trunk yucca elephantipes in a stone planter against a sunlit plaster wall', href: '/plants/yucca-elephantipes-multi-trunk-stone-planter' },
    { key: 'ficus-audrey', alt: 'Ficus Audrey tree in a cream ceramic pot beside a blue plaster column in golden-hour light', href: '/plants/ficus-audrey-cream-ceramic-pot' },
    { key: 'bottle-tree-corner', alt: 'Floor-standing Queensland bottle tree with a twisting trunk in a concrete planter in a lounge corner', href: '/plants/queensland-bottle-tree-concrete-planter' },
    { key: 'ficus-audrey-piano', alt: 'Slender Ficus Audrey beside a grand piano and windows at dusk', href: '/plants/ficus-audrey-single-trunk-speckled-pot' },
    { key: 'money-tree-lounge', alt: 'Multi-trunk money tree in a cream lava-glaze pot in a warmly lit lounge', href: '/plants/money-tree-multi-trunk-lava-glaze-pot' },
    { key: 'bottle-tree-dining', alt: 'Slender Queensland bottle tree in a stone bowl with a dining room behind it', href: '/plants/queensland-bottle-tree-slender-stone-bowl' },
    { key: 'bottle-tree-caudex', alt: 'Young Queensland bottle tree with a gnarled golden base in a charcoal bowl', href: '/plants/queensland-bottle-tree-caudex-charcoal-bowl' },
  ],
  // Shown on the shop page and on every available plant.
  bundleOffer: 'Buy two pieces and take 10% off. Buy three and take 15% off.',
  // count: every five-star review received so far (21 from marketplace buyers + 8 on Google, read 2026-12-30). Raise it as new ones arrive.
  reviewSummary: { rating: 5.0, count: 29 },
};

// Short silent clips of the real plant, shown after the first photo on its page. R2: interiors/<key>.mp4, with <key>.jpg and <key>-sm.jpg as the first frame.
export const PLANT_CLIPS = {
  'yucca-elephantipes-multi-trunk-stone-planter': 'clip-yucca-2',
  'money-tree-multi-trunk-lava-glaze-pot': 'clip-money-tree-2',
  'queensland-bottle-tree-concrete-planter': 'clip-bottle-tree-2',
  'queensland-bottle-tree-with-exposed-roots-32-inch': 'clip-bottle-exposed-roots',
  'queensland-bottle-tree-caudex-charcoal-bowl': 'clip-bottle-sculptural-base',
};

// Filterable tags. slug -> label + SEO copy for its own landing page (/shop/<slug>).
export const TAGS = [
  { slug: 'statement', label: 'Statement', h1: 'Statement Plants', intro: 'Architectural, sculptural specimens chosen to anchor a room — each one a single piece, potted in a vessel selected to match.' },
  { slug: 'tall', label: 'Tall (4 ft+)', h1: 'Tall Indoor Plants', intro: 'Floor plants and indoor trees with real height, for entryways, double-height living rooms and empty corners.' },
  { slug: 'low-light', label: 'Low Light', h1: 'Low Light Indoor Plants', intro: 'Plants that stay handsome away from windows — for hallways, offices and north-facing rooms.' },
  { slug: 'bright-light', label: 'Bright Light', h1: 'Plants for Bright Rooms', intro: 'Sun-loving plants for bright windows, patios and California light.' },
  { slug: 'leafy', label: 'Leafy', h1: 'Lush, Leafy Plants', intro: 'Soft, full foliage that brings warmth and movement into a space.' },
  { slug: 'spiky', label: 'Spiky', h1: 'Spiky & Architectural Plants', intro: 'Sharp silhouettes and strong lines — agaves, dracaenas and sculptural forms.' },
  { slug: 'trees', label: 'Indoor Trees', h1: 'Indoor Trees', intro: 'Bottle trees, money trees, ficus and more, potted and ready to place.' },
  { slug: 'tabletop', label: 'Tabletop', h1: 'Tabletop Plants', intro: 'Smaller pieces for consoles, desks, shelves and dining tables.' },
  { slug: 'easy-care', label: 'Easy Care', h1: 'Easy Care Plants', intro: 'Forgiving, drought-tolerant plants for busy households and offices.' },
  { slug: 'variegated', label: 'Variegated', h1: 'Variegated Plants', intro: 'Marbled, cream-edged and patterned foliage.' },
  { slug: 'indoor-outdoor', label: 'Indoor / Outdoor', h1: 'Indoor & Outdoor Plants', intro: 'Pieces suited to covered patios and Southern California outdoor living as well as interiors.' },
  { slug: 'gift', label: 'Gift Ready', h1: 'Plant Gifts', intro: 'Housewarming, holiday and corporate gifts that arrive potted and styled.' },
];

// Shop tabs. Pet-safe is not a tag: it lists plants whose Pets field is set to "Pet-safe" in admin.
export const SHOP_TABS = [
  ...TAGS.slice(0, 1),
  { slug: 'pet-safe', field: 'pet_safety', label: 'Pet Safe', h1: 'Pet-Safe Plants', intro: 'Plants generally listed as non-toxic to cats and dogs. Chewing any plant can still upset a stomach, so ask your vet if unsure.' },
  ...TAGS.slice(1),
];

export const VESSEL_PRESETS = [
  'Handmade ceramic bowl', 'Distressed limestone-style planter', 'Imported handmade vessel',
  'Terracotta pot', 'Concrete planter', 'Fiberglass planter', 'Woven basket',
];

export const SERVICE_AREAS = {
  'Orange County': ['Irvine', 'Newport Beach', 'Laguna Beach', 'Tustin', 'North Tustin', 'Orange', 'Villa Park', 'Anaheim Hills', 'Yorba Linda', 'Costa Mesa', 'Huntington Beach', 'Dana Point', 'San Clemente', 'Mission Viejo', 'Ladera Ranch', 'Coto de Caza', 'Fullerton', 'Santa Ana'],
  'Los Angeles': ['Long Beach', 'Palos Verdes', 'Manhattan Beach', 'Santa Monica', 'Beverly Hills', 'Pasadena', 'Malibu'],
  'Inland Empire': ['Corona', 'Riverside', 'Temecula', 'Murrieta', 'Menifee'],
  'San Diego County': ['Oceanside', 'Carlsbad', 'Encinitas', 'Del Mar', 'La Jolla'],
};

// Reviews posted publicly on our Google profile, word for word. Shown in this order; the first two are shown larger.
export const REVIEWS = [
  { name: 'Andrea Olson', quote: 'Absolutely beautiful bottle tree plants and an incredible experience from start to finish. Arash knowledge is fantastic, and he was so helpful, friendly, and responsive-not just at the time of purchase, but even weeks later when I had questions. OC plants truly went above and beyond and made a Christmas miracle happen! You can tell he genuinely cares about his plants and his customers. Highly recommend!' },
  { name: 'Ulises Vega', quote: 'I had a great experience shopping at OC Plants! Arash was incredibly helpful and made the entire experience even better. He helped me choose the exact style I was looking for and made sure everything came together perfectly. His eye for detail, knowledge, and genuine attention to what I wanted really made a difference. The plants look amazing, and I couldn’t be happier with how everything turned out.' },
  { name: 'Parsa Z', quote: 'I had an amazing experience purchasing plants from OC Plants. The quality of the plants is hands down the best I’ve ever seen. You can really tell how much care and attention goes into them. Arash, the owner, was an absolute pleasure to do business with, and it’s honestly refreshing to see someone who genuinely takes pride in what they do. I couldn’t be happier with my purchase and will definitely be coming back. If you’re looking for beautiful, high-quality plants, I can’t recommend OC Plants enough!' },
  { name: 'DTG LBC', quote: 'Phenomenal selection, outstanding service. I got a split leaved philodendron in a striking ceramic vessel for an impeccable, unbeatable price. Highly recommend!' },
  { name: 'Andrew A Aoun', quote: 'I would definitely recommend buying from OC Plants! Really good quality plants, and you can tell they put a lot of care into what they do. Highly recommend!' },
  { name: 'Chris P', quote: 'Bought a bottle tree, I was struggling to find a someone who would process shipping carefully and get it on time. These guys set me up with a perfect order no issues.' },
  { name: 'Bob Mag', quote: 'Arash was able to source me a large Ficus Audrey which ties together my living room' },
  { name: 'Tre Rainwaters', quote: 'I was able to get a bottle tree for my wife, saved me a headache and the price was preferable compared to other choices.' },
];

export const FAQ = [
  { q: 'Do you ship plants?', a: 'No — every piece is picked up in North Tustin or hand delivered. Large plants travel best by hand, and it lets us place them where they look best.' },
  { q: 'Where do you deliver?', a: 'Throughout Orange County and nearby Southern California — north to Malibu, south to La Jolla and inland to Menifee. Delivery starts at $20 near North Tustin, rises with distance and is never more than $100; enter your ZIP code on any plant page for an estimate.' },
  { q: 'How do I pay?', a: 'Zelle or cash at pickup or delivery. Reserve a piece by message and we will hold it for you.' },
  { q: 'Can you find a specific plant or size?', a: 'Yes. Custom requests are a large part of what we do — tell us the room, the light and the look you want, and we will source and pot a piece to match.' },
  { q: 'Do you install plants in homes and offices?', a: 'Yes. We design and install plants for homes, offices and real estate listings, and offer quarterly or yearly maintenance.' },
];

// Interior photos of our plants styled in real rooms. Used on the homepage and service pages.
// New photos: upload at /admin/media (folder "interiors") and add an entry with r2: true. Older entries are in public/photos/interiors.
export const INTERIORS = [
  { key: 'china-doll-lounge', r2: true, alt: 'Tall china doll tree with a curved trunk beside a blue velvet armchair and a tufted banquette, its leaves throwing shadows on a plaster wall', caption: 'China doll tree, lounge corner', href: '/plants/china-doll-tree-with-curved-trunk-74-inch' },
  { key: 'china-doll-dining', r2: true, alt: 'China doll tree with a forked trunk in a speckled cream pot, in a dining room with a stained glass window and velvet chairs', caption: 'Forked china doll tree, dining room', href: '/plants/china-doll-tree-with-forked-trunk-67-inch' },
  { key: 'china-doll-reflection', r2: true, alt: 'China doll tree reflected in a glossy dining table beside a stained glass window', caption: 'China doll tree across the dining table', href: '/plants/china-doll-tree-with-forked-trunk-67-inch' },
  { key: 'bottle-tree-steps', r2: true, alt: 'Floor-standing Queensland bottle tree on exposed roots by a blue plaster column, with a cream tufted chair in the room behind', caption: 'Bottle tree with exposed roots, living room steps', href: '/plants/floor-standing-bottle-tree-with-exposed-roots-63-inch' },
  { key: 'ponytail-pool', r2: true, alt: 'Ponytail palm in an off-white textured bowl at the edge of a tiled pool, with sunset in the windows behind', caption: 'Ponytail palm, poolside', href: '/plants/ponytail-palm-in-textured-white-bowl-40-inch' },
  { key: 'philodendron-pool', r2: true, alt: 'Philodendron selloum in a ridged terracotta-toned pot on the corner of a tiled pool at sunset', caption: 'Philodendron selloum, pool corner', href: '/plants/philodendron-selloum-31-inch' },
  { key: 'philodendron-terrace', r2: true, alt: 'Philodendron selloum in a ridged pot above a tiled pool, with wicker chairs on the terrace', caption: 'Philodendron selloum, pool terrace', href: '/plants/philodendron-selloum-31-inch' },
  { key: 'majesty-palm-patio', r2: true, alt: 'Tall majesty palm in a cream urn-shaped pot in a patio corner beside a wall lantern', caption: 'Majesty palm, patio corner', href: '/plants/majesty-palm-92-inch' },
  { key: 'yucca-sunlit-wall', alt: 'Multi-trunk yucca crowns against a sunlit plaster wall and a blue-washed soffit', caption: 'Yucca elephantipes, last light', href: '/plants/yucca-elephantipes-multi-trunk-stone-planter' },
  { key: 'audrey-column', alt: 'Ficus Audrey tree in a cream ceramic pot beside a blue plaster column, its leaves throwing shadows in golden-hour sun', caption: 'Ficus Audrey by a plaster column', href: '/plants/ficus-audrey-cream-ceramic-pot' },
  { key: 'audrey-dining', alt: 'Ficus Audrey tree catching low sun at the edge of an open dining room with a vaulted wood ceiling', caption: 'Ficus Audrey, open dining room', href: '/plants/ficus-audrey-cream-ceramic-pot' },
  { key: 'audrey-piano', alt: 'Slender single-trunk Ficus Audrey beside a grand piano and floor-to-ceiling windows at dusk', caption: 'Single-trunk Ficus Audrey by the piano', href: '/plants/ficus-audrey-single-trunk-speckled-pot' },
  { key: 'bottle-tree-corner', alt: 'Floor-standing Queensland bottle tree with a twisting trunk in a concrete planter in the corner of a lounge', caption: 'Floor-standing bottle tree, lounge corner', href: '/plants/queensland-bottle-tree-concrete-planter' },
  { key: 'bottle-tree-dining', alt: 'Slender Queensland bottle tree in a stone bowl on a side table, with a dining room behind it', caption: 'Slender bottle tree, dining room', href: '/plants/queensland-bottle-tree-slender-stone-bowl' },
  { key: 'bottle-tree-living', alt: 'Young Queensland bottle tree with a gnarled golden base in a charcoal bowl on a glass coffee table', caption: 'Bottle tree with a sculptural base', href: '/plants/queensland-bottle-tree-caudex-charcoal-bowl' },
  { key: 'money-tree-lounge', alt: 'Multi-trunk money tree in a cream lava-glaze pot on a marble counter in a warmly lit lounge', caption: 'Money tree grove, lounge', href: '/plants/money-tree-multi-trunk-lava-glaze-pot' },
  { key: 'money-tree-window', alt: 'Multi-trunk money tree in a glossy amber bowl by a window at sunset', caption: 'Money tree in an amber bowl', href: '/plants/money-tree-multi-trunk-amber-glazed-bowl' },
  { key: 'yucca-dining', alt: 'Multi-trunk yucca in a stone planter reflected in a glass dining table, lit by low golden sun', caption: 'Multi-trunk yucca, dining room', href: '/plants/yucca-elephantipes-multi-trunk-stone-planter' },
  { key: 'yucca-lounge', alt: 'Tall yucca with several leafy heads behind a velvet sofa, casting long shadows on a plaster wall', caption: 'Yucca elephantipes, lounge', href: '/plants/yucca-elephantipes-multi-trunk-stone-planter' },
  { key: 'yucca-dining-room', alt: 'Yucca tree anchoring the corner of an open dining room with a vaulted wood ceiling at sunset', caption: 'Yucca anchoring an open dining room', href: '/plants/yucca-elephantipes-multi-trunk-stone-planter' },
  { key: 'bottle-tree-living-room', alt: 'Queensland bottle tree in a cream ceramic bowl on a glass table beside a white sofa', caption: 'Queensland bottle tree, living room', href: '/plants/queensland-bottle-tree-33-inch-beige-ceramic-bowl' },
  { key: 'money-tree-sunset', alt: 'Bonsai-style money tree in a stone bowl on a glass side table by a leather armchair at sunset', caption: 'Money tree in a stone bowl, lounge', href: '/plants/money-tree-bonsai-14-inch-stone-bowl' },
  { key: 'money-tree-ceramic', alt: 'Money tree with a sculpted trunk in a handmade blue and beige ceramic pot on a marble table', caption: 'Bonsai-style money tree, dining table', href: '/plants/bonsai-money-tree-16-inch-ceramic-pot' },
  { key: 'bottle-tree-lounge', alt: 'Queensland bottle tree styled on a glass coffee table in an open living room with warm evening light', caption: 'Queensland bottle tree, open-plan lounge', href: '/plants/queensland-bottle-tree-33-inch-beige-ceramic-bowl' },
  { key: 'money-tree-marble', alt: 'Money tree in a grey stone bowl beside a marble fireplace surround', caption: 'Money tree by a marble fireplace', href: '/plants/money-tree-bonsai-14-inch-stone-bowl' },
  { key: 'bottle-tree-canopy', alt: 'Fine leaves of a Queensland bottle tree against a softly lit dining room', caption: 'Bottle tree canopy, evening light', href: '/plants/queensland-bottle-tree-33-inch-beige-ceramic-bowl' },
];

// Plant + vessel pairing guide on /custom. `guide` links to an existing species guide (shown as "In our collection").
// Pick interiors by key, in the order given.
export const pickInteriors = (...keys) => keys.map((k) => INTERIORS.find((i) => i.key === k)).filter(Boolean);

export const PAIRINGS = [
  {
    id: 'bowls', vessel: 'Low bowls and wide, shallow planters',
    intro: 'Bowls suit plants with a swollen base, a sculptural trunk or roots that spread sideways rather than down.',
    plants: [
      { name: 'Queensland bottle tree', bot: 'Brachychiton rupestris', guide: 'queensland-bottle-tree', note: 'A bowl shows off the swollen trunk, so the pair reads like a bonsai or a sculpture. Our strongest premium pairing.' },
      { name: 'Ponytail palm', bot: 'Beaucarnea recurvata', guide: 'ponytail-palm', note: 'Same idea as the bottle tree: the bulb-shaped base becomes the centerpiece.' },
      { name: 'ZZ plant, including ZZ Raven', bot: "Zamioculcas zamiifolia 'Raven'", guide: 'zz-plant', note: 'Underground stems spread sideways, so a wide pot suits it, and the arching stems echo the curve of the bowl.' },
      { name: 'Agave, aloe and euphorbia', bot: 'Agave, Aloe, Euphorbia', guide: 'agave', note: 'Shallow roots and a need for fast-drying soil make these natural bowl plants, alone or grouped.' },
      { name: 'Cactus groupings', bot: 'Cactaceae', note: 'Several heights in one wide planter make a desert garden for a sunny table or patio.' },
      { name: 'Desert rose and Pachypodium', bot: 'Adenium obesum, Pachypodium lamerei', note: 'Fat, sculptural trunks that look best raised up in a low, wide vessel.' },
      { name: 'Ginseng ficus and bonsai-style ficus', bot: 'Ficus microcarpa', note: 'Exposed roots and a compact canopy, made for a bowl.' },
      { name: 'Bromeliads', bot: 'Bromeliaceae', note: 'Small root systems and bright rosettes for low, colorful groupings.' },
      { name: 'Bird’s nest snake plant', bot: "Dracaena trifasciata 'Hahnii'", note: 'Low, spreading snake plant varieties fill a bowl without getting top-heavy.' },
    ],
    caution: 'A shallow pot keeps more of its soil wet at the bottom, so we use a gritty mix (pumice or bark) and always a drainage hole. Nothing tall or top-heavy goes in a bowl: it looks unstable, and it is.',
  },
  {
    id: 'urns', vessel: 'Urns and tall, tapered planters',
    intro: 'Tall vessels suit upright, tree-shaped plants that need deep roots and some weight at the base to stay upright.',
    plants: [
      { name: 'Olive tree', bot: 'Olea europaea', note: 'A tall vessel continues the upward line of the trunk. A favorite for bright entries and patios.' },
      { name: 'Ficus Audrey', bot: "Ficus benghalensis 'Audrey'", note: 'Velvety leaves on a clean single trunk, and easier going than a fiddle leaf fig.' },
      { name: 'Fiddle leaf fig tree', bot: 'Ficus lyrata', note: 'Grown as a single-trunk tree, it needs a deep pot and bright, steady light.' },
      { name: 'Kentia palm', bot: 'Howea forsteriana', note: 'Fronds fan out above a narrow base. One of the best palms for lower indoor light.' },
      { name: 'Bird of paradise', bot: 'Strelitzia nicolai and S. reginae', note: 'Big paddle leaves rising from a slim urn, for bright rooms and courtyards.' },
      { name: 'Dracaena tree forms', bot: 'Dracaena marginata, D. fragrans', guide: 'dracaena-marginata', note: 'Tall, multi-trunk silhouettes that hold their shape for years.' },
      { name: 'Yucca', bot: 'Yucca gigantea', note: 'A tough, architectural cane that handles sun and dry air.' },
      { name: 'Rubber tree', bot: 'Ficus elastica', guide: 'rubber-plant', note: 'Glossy leaves on a strong trunk; variegated forms brighten a corner.' },
      { name: 'Tall money tree', bot: 'Pachira aquatica', guide: 'money-tree', note: 'Braided trunks look their best lifted up in a tall vessel.' },
      { name: 'Monstera on a moss pole', bot: 'Monstera deliciosa', note: 'Trained up a pole, monstera becomes a tall statement plant that needs a deep, stable pot.' },
    ],
  },
];
export const ALSO_SOURCED = ['Ficus Alii', 'Philodendron Hope', 'Umbrella tree (Schefflera)', 'Majesty palm', 'Areca palm', 'Snake plant', 'Pothos and trailing philodendron'];
