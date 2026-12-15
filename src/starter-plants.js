// One-time import of the December 2026 Marketplace collection (runs once; tracked in the meta table).
// Photos live in public/photos/<slug>/. Edit listings afterwards in /admin — this file is not re-applied.
const P = (slug, n) => Array.from({ length: n }, (_, i) => `photos/${slug}/${i + 1}.jpg`);

export const EXISTING_PHOTOS = {
  'variegated-rubber-plant-12-inch': { photos: P('variegated-rubber-plant-12-inch', 4), pet_safety: 'toxic' },
  'large-zz-plant-34-inch': { photos: P('large-zz-plant-34-inch', 5), pet_safety: 'toxic' },
};

export default [
  {
    slug: 'queensland-bottle-tree-33-inch-beige-ceramic-bowl', featured: 2, status: 'available',
    name: 'Queensland Bottle Tree', botanical: 'Brachychiton rupestris', price: 150,
    height_in: 33, pot_diameter_in: 10, pot_height_in: 4.5, vessel: 'Beige ceramic bowl',
    light: 'bright', care: 'easy', placement: 'indoor-outdoor', pet_safety: null,
    tags: 'statement,trees,bright-light,indoor-outdoor', photos: P('queensland-bottle-tree-33-inch-beige-ceramic-bowl', 7),
    seo_title: '33-inch Queensland Bottle Tree in Ceramic Bowl | OC Plants',
    meta_description: 'Sculptural Queensland bottle tree, 33" tall with a 2.5" exposed curving trunk, in a beige ceramic bowl. $150 — pickup or delivery in Orange County.',
    description: `A sculptural Queensland bottle tree standing 33 inches tall, its 2.5-inch exposed trunk sweeping in a long, graceful curve out of a low beige ceramic bowl. A fine, airy canopy of narrow leaves sits above, so the trunk itself becomes the centerpiece.

The bottle tree stores water in its swollen base, which makes it unusually forgiving: give it bright light with some direct sun and water only once the soil has dried out. It suits a sunny console, a bright corner or a covered patio.

Pickup in North Tustin, or hand delivery across Orange County.`,
  },
  {
    slug: 'mature-zz-plant-34-inch-limestone-planter', featured: 1, status: 'available',
    name: 'Mature ZZ Plant', botanical: 'Zamioculcas zamiifolia', price: 75,
    height_in: 34, pot_diameter_in: 6, pot_height_in: 8, vessel: 'Grey distressed limestone-style planter',
    light: 'low', care: 'easy', placement: 'indoor-outdoor', pet_safety: 'toxic',
    tags: 'statement,low-light,easy-care', photos: P('mature-zz-plant-34-inch-limestone-planter', 3),
    seo_title: '34-inch ZZ Plant in Limestone-Style Planter | Orange County',
    meta_description: 'Mature 34" ZZ plant (Zamioculcas zamiifolia) in a grey distressed limestone-style planter. Low light, low care. $75 — pickup or delivery in Orange County.',
    description: `A mature ZZ plant reaching 34 inches, with tall, upright stems of glossy deep-green leaves rising from a grey distressed limestone-style planter. The weathered stone texture is a quiet counterpoint to the polished foliage.

ZZ plants are among the most forgiving plants you can bring indoors. This one handles low light and needs water only when the soil is completely dry, which makes it an easy choice for an entry, bedroom or office.

Pickup in North Tustin, or hand delivery across Orange County.`,
  },
  {
    slug: 'tricolor-dracaena-marginata-45-inch-navy-bowl', featured: 1, status: 'available',
    name: 'Tricolor Dracaena Marginata', botanical: "Dracaena marginata 'Tricolor'", price: 75,
    height_in: 45, pot_diameter_in: 10, pot_height_in: 4, vessel: 'Shallow dark navy ceramic bowl',
    light: 'medium', care: 'easy', placement: 'indoor-outdoor', pet_safety: 'toxic',
    tags: 'statement,spiky,variegated,indoor-outdoor', photos: P('tricolor-dracaena-marginata-45-inch-navy-bowl', 5),
    seo_title: '45-inch Tricolor Dracaena Marginata in Navy Bowl | OC Plants',
    meta_description: 'Sculptural 45" tricolor dracaena marginata with pink and red variegation in a shallow navy ceramic bowl. $75 — pickup or delivery in Orange County.',
    description: `A sculptural tricolor dracaena marginata standing 45 inches tall, its slender cane curving up to a burst of fine leaves edged in soft pink and red. Set in a shallow dark navy ceramic bowl, the plant reads like a line drawing against a wall.

Dracaenas are tolerant and slow to complain: place this one in medium to bright indirect light and let the top of the soil dry between waterings. It works beautifully beside a sofa, in an entry or on a covered patio.

Pickup in North Tustin, or hand delivery across Orange County.`,
  },
  {
    slug: 'ponytail-palm-23-inch-five-head', featured: 1, status: 'available',
    name: 'Five-Headed Ponytail Palm', botanical: 'Beaucarnea recurvata', price: 75,
    height_in: 23, pot_diameter_in: 6, pot_height_in: 6, vessel: 'Cream ceramic pot',
    light: 'bright', care: 'easy', placement: 'indoor-outdoor', pet_safety: 'safe',
    tags: 'statement,easy-care,bright-light,indoor-outdoor,gift', photos: P('ponytail-palm-23-inch-five-head', 4),
    seo_title: 'Five-Headed Ponytail Palm, 23 inch | Pet-Safe | OC Plants',
    meta_description: 'Sculptural five-headed ponytail palm (Beaucarnea recurvata), 23" tall with a thick trunk, in a ceramic pot. Pet-safe. $75 — Orange County pickup or delivery.',
    description: `A five-headed ponytail palm with a thick, well-developed trunk, each head spilling a fountain of long, fine leaves. At 23 inches in a cream ceramic pot, it has the presence of a much larger plant.

Despite the name, the ponytail palm is a drought-tolerant succulent that stores water in its swollen base. Give it bright light and water sparingly. It is listed by the ASPCA as non-toxic to cats and dogs, which makes it an easy choice for homes with pets.

Pickup in North Tustin, or hand delivery across Orange County.`,
  },
  {
    slug: 'zz-plant-20-inch-white-ceramic-bowl', status: 'available',
    name: 'Sculptural ZZ Plant', botanical: 'Zamioculcas zamiifolia', price: 50,
    height_in: 20, pot_diameter_in: 6, pot_height_in: 3, vessel: 'White ceramic bowl',
    light: 'low', care: 'easy', placement: 'indoor', pet_safety: 'toxic',
    tags: 'low-light,easy-care,tabletop,gift', photos: P('zz-plant-20-inch-white-ceramic-bowl', 4),
    seo_title: '20-inch ZZ Plant in White Ceramic Bowl | Orange County',
    meta_description: 'Healthy 20" ZZ plant in a white ceramic bowl — a low-light plant for bedrooms, desks and offices. $50 — pickup or delivery in Orange County.',
    description: `A healthy 20-inch ZZ plant with upright, glossy stems set in a clean white ceramic bowl. The low, minimal vessel keeps the look crisp and modern.

ZZ plants thrive on little attention. This one is happy in low to medium light and needs water only when its soil is completely dry, so it suits a bedroom, desk or office without a sunny window.

Pickup in North Tustin, or hand delivery across Orange County.`,
  },
  {
    slug: 'bonsai-money-tree-16-inch-ceramic-pot', status: 'available',
    name: 'Bonsai-Style Money Tree', botanical: 'Pachira aquatica', price: 50,
    height_in: 16, pot_diameter_in: 4, pot_height_in: 3, vessel: 'Handmade beige and blue ceramic pot',
    light: 'medium', care: 'easy', placement: 'indoor', pet_safety: 'safe',
    tags: 'tabletop,trees,leafy,gift', photos: P('bonsai-money-tree-16-inch-ceramic-pot', 5),
    seo_title: '16-inch Bonsai Money Tree in Handmade Pot | Pet-Safe',
    meta_description: 'Single-cane bonsai-style money tree (Pachira aquatica), 16" tall, in a handmade beige and blue ceramic pot. Pet-safe. $50 — Orange County.',
    description: `A single-cane money tree trained in a bonsai style, 16 inches tall, with a clean trunk topped by a canopy of glossy, hand-shaped leaves. It sits in a small handmade ceramic pot glazed in beige and soft blue.

Money trees prefer medium to bright indirect light and water when the top couple of inches of soil are dry. The ASPCA lists the money tree as non-toxic to cats and dogs. A natural fit for a desk, nightstand or office shelf.

Pickup in North Tustin, or hand delivery across Orange County.`,
  },
  {
    slug: 'variegated-agave-kissho-kan-9-inch', status: 'available',
    name: "Variegated Agave 'Kissho Kan'", botanical: "Agave potatorum 'Kissho Kan'", price: 35,
    height_in: 9, pot_diameter_in: 6, pot_height_in: 6, vessel: 'Aged terracotta planter',
    light: 'bright', care: 'easy', placement: 'indoor-outdoor', pet_safety: null,
    tags: 'spiky,variegated,tabletop,bright-light,indoor-outdoor,easy-care,gift', photos: P('variegated-agave-kissho-kan-9-inch', 3),
    seo_title: "Variegated Agave 'Kissho Kan' in Terracotta | OC Plants",
    meta_description: "Variegated Agave potatorum 'Kissho Kan' in an aged terracotta planter, 9\" tall, grows to about 2 ft wide. $35 — pickup or delivery in Orange County.",
    description: `A compact variegated Agave potatorum 'Kissho Kan', its blue-green leaves edged in cream and tipped with fine dark spines, set in an aged terracotta planter with a hand-striated finish. It stands 9 inches tall and grows to about two feet across with time.

Agaves love sun and very little water. Give this one bright light — a sunny window or patio — and let the soil dry fully between waterings. A small, sculptural piece for a table, shelf or outdoor setting.

Pickup in North Tustin, or hand delivery across Orange County.`,
  },
  {
    slug: 'furcraea-macdougallii-15-inch', status: 'available',
    name: 'Furcraea Macdougallii', botanical: 'Furcraea macdougallii', price: 50,
    height_in: 15, pot_diameter_in: 6, pot_height_in: 5.5, vessel: 'Distressed terracotta pot',
    light: 'bright', care: 'easy', placement: 'indoor-outdoor', pet_safety: null,
    tags: 'spiky,tabletop,bright-light,indoor-outdoor,easy-care', photos: P('furcraea-macdougallii-15-inch', 4),
    seo_title: 'Furcraea Macdougallii Succulent, 15 inch | OC Plants',
    meta_description: 'Striking Furcraea macdougallii (Macdougall century plant), 15" tall in a distressed terracotta pot. $50 — pickup or delivery in Orange County.',
    description: `A striking Furcraea macdougallii, also known as Macdougall's century plant, with a tight rosette of upright blue-grey leaves. At 15 inches it sits in a distressed terracotta pot that suits its architectural form.

This is a sun-loving succulent: give it bright light, fast-draining soil and water only when the soil has dried out. Planted in the ground in a warm climate, it develops a trunk and grows into a far larger specimen over time.

Pickup in North Tustin, or hand delivery across Orange County.`,
  },
  {
    slug: 'chinese-money-plant-pilea-12-inch', status: 'available',
    name: 'Chinese Money Plant', botanical: 'Pilea peperomioides', price: 25,
    height_in: 12, pot_diameter_in: 4, pot_height_in: 4, vessel: 'Textured white ceramic pot',
    light: 'medium', care: 'easy', placement: 'indoor', pet_safety: 'safe',
    tags: 'tabletop,leafy,gift,easy-care', photos: P('chinese-money-plant-pilea-12-inch', 3),
    seo_title: 'Chinese Money Plant (Pilea) in Ceramic Pot | OC Plants',
    meta_description: 'Chinese money plant (Pilea peperomioides), 12" tall, in a textured white ceramic pot. Pet-friendly and easy. $25 — pickup or delivery in Orange County.',
    description: `A Chinese money plant, also called the coin plant, with round, coin-shaped leaves floating on slender stems. It stands 12 inches tall in its nursery pot, set inside a textured white ceramic pot.

Pileas like medium to bright indirect light and water when the top inch of soil is dry. Rotate it now and then to keep it growing evenly. It is widely considered pet-friendly, and it makes an easy gift for a bedroom, kitchen or desk.

Pickup in North Tustin, or hand delivery across Orange County.`,
  },
  // ----- Collected (sold) -----
  {
    slug: 'tricolor-dracaena-marginata-6-ft-curved', status: 'sold',
    name: 'Massive Tricolor Dracaena Marginata', botanical: "Dracaena marginata 'Tricolor'", price: 275,
    height_in: 60, pot_diameter_in: 11, pot_height_in: 11, vessel: 'Handmade ceramic vessel topped with lava rock',
    light: 'medium', care: 'easy', placement: 'indoor-outdoor', pet_safety: 'toxic',
    tags: 'statement,tall,spiky,variegated,indoor-outdoor', photos: P('tricolor-dracaena-marginata-6-ft-curved', 6),
    seo_title: '6 ft Curved Tricolor Dracaena Marginata | Collected',
    meta_description: 'A 6-foot curved tricolor dracaena marginata in a handmade ceramic vessel — collected. Ask OC Plants to source a similar statement plant.',
    description: `A dramatic tricolor dracaena marginata whose cane arches across a span of six feet — 72 inches from crown to the top of the planter, and 60 inches high from crown to ground. Pink and red variegation lines the green leaves, and a small pup is forming about 30 inches up the cane. It was set in a handmade ceramic vessel topped with lava rock.

This piece has found its home. We regularly source large statement dracaenas — ask about something similar.`,
  },
  {
    slug: 'queensland-bottle-tree-34-inch-limestone-planter', status: 'sold',
    name: 'Queensland Bottle Tree, Multi-Branch', botanical: 'Brachychiton rupestris', price: 150,
    height_in: 34, pot_diameter_in: 10, pot_height_in: 6, vessel: 'Grey distressed limestone-style planter',
    light: 'bright', care: 'easy', placement: 'indoor-outdoor', pet_safety: null,
    tags: 'statement,trees,bright-light,indoor-outdoor', photos: P('queensland-bottle-tree-34-inch-limestone-planter', 4),
    seo_title: '34-inch Queensland Bottle Tree, Limestone Planter | Collected',
    meta_description: 'A 34" Queensland bottle tree with a 3" exposed trunk in a limestone-style planter — collected. Ask OC Plants to source a similar piece.',
    description: `An elegant 34-inch Queensland bottle tree with a large 3-inch exposed trunk and multiple branches, set in a grey distressed limestone-style planter.

This piece has found its home. We regularly source bottle trees with sculptural trunks — ask about current availability.`,
  },
  {
    slug: 'queensland-bottle-tree-34-inch-curved-trunk', status: 'sold',
    name: 'Queensland Bottle Tree, Curved Trunk', botanical: 'Brachychiton rupestris', price: 150,
    height_in: 34, pot_diameter_in: 10, pot_height_in: 6, vessel: 'Grey distressed limestone-style planter',
    light: 'bright', care: 'easy', placement: 'indoor-outdoor', pet_safety: null,
    tags: 'statement,trees,bright-light,indoor-outdoor', photos: P('queensland-bottle-tree-34-inch-curved-trunk', 7),
    seo_title: '34-inch Curved Queensland Bottle Tree | Collected',
    meta_description: 'A 34" Queensland bottle tree with a long curving 3" trunk in a limestone-style vessel — collected. Ask OC Plants to source a similar piece.',
    description: `A 34-inch Queensland bottle tree with a large 3-inch exposed trunk that rises in a long, graceful curve, set in a grey distressed limestone-style planter.

This piece has found its home. We regularly source bottle trees with sculptural trunks — ask about current availability.`,
  },
  {
    slug: 'dracaena-fragrans-multi-branch-42-inch', status: 'sold',
    name: 'Multi-Branch Dracaena Fragrans', botanical: 'Dracaena fragrans', price: 80,
    height_in: 42, pot_diameter_in: 8, pot_height_in: 8, vessel: 'Handmade ceramic planter',
    light: 'medium', care: 'easy', placement: 'indoor-outdoor', pet_safety: 'toxic',
    tags: 'statement,trees,easy-care,leafy', photos: P('dracaena-fragrans-multi-branch-42-inch', 5),
    seo_title: '42-inch Multi-Branch Dracaena Fragrans | Collected',
    meta_description: 'A 42" five-branched Dracaena fragrans in a handmade ceramic planter — collected. Ask OC Plants to source a similar statement plant.',
    description: `An elegant 42-inch Dracaena fragrans with five branches rising from a 3-inch trunk — several carrying multiple heads — in a handmade ceramic planter.

This piece has found its home. Ask us about similar branching dracaenas.`,
  },
  {
    slug: 'money-tree-bonsai-14-inch-stone-bowl', status: 'sold',
    name: 'Bonsai-Style Money Tree, Stone Bowl', botanical: 'Pachira aquatica', price: 80,
    height_in: 14, pot_diameter_in: 6, pot_height_in: 4, vessel: 'Handmade stone bowl',
    light: 'medium', care: 'easy', placement: 'indoor', pet_safety: 'safe',
    tags: 'tabletop,trees,gift', photos: P('money-tree-bonsai-14-inch-stone-bowl', 4),
    seo_title: '14-inch Bonsai Money Tree in Stone Bowl | Collected',
    meta_description: 'A single-cane bonsai-style money tree in a handmade stone bowl — collected. Ask OC Plants to source a similar piece.',
    description: `A striking single-cane money tree, 14 inches tall, styled as a bonsai in a handmade stone bowl.

This piece has found its home. We regularly have bonsai-style money trees — ask about what's available.`,
  },
  {
    slug: 'money-tree-trio-16-inch-wood-vessel', status: 'sold',
    name: 'Money Tree Trio in Wood Vessel', botanical: 'Pachira aquatica', price: 80,
    height_in: 16, pot_diameter_in: 10, pot_height_in: 4, vessel: 'Handmade wood vessel',
    light: 'medium', care: 'easy', placement: 'indoor', pet_safety: 'safe',
    tags: 'tabletop,trees,leafy,gift', photos: P('money-tree-trio-16-inch-wood-vessel', 5),
    seo_title: 'Money Tree Trio in Handmade Wood Vessel | Collected',
    meta_description: 'A bonsai-style money tree grouping with three stems in a handmade wood vessel — collected. Ask OC Plants about similar pieces.',
    description: `A sculptural bonsai-style grouping of three money tree stems, each producing fresh growth, planted together in a handmade wood vessel — 16 inches tall.

This piece has found its home. Ask us about similar money tree arrangements.`,
  },
];
