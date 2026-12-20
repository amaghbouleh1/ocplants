// Basic care instructions printed on receipts. Matched by botanical name (genus, or genus + species),
// then filled from the listing's light / pet fields. Written for Southern California homes.
// Each guide: light, water, extras (array of short tips). Keep them short; they are edited per receipt if needed.

const GUIDES = [
  {
    match: /yucca/i,
    light: 'Bright light: a sunny window, a bright room with some direct sun, or outdoors in full sun to part shade.',
    water: 'Water deeply, then let the top half of the soil dry out. About every 2–3 weeks indoors, less in winter. Yucca handles drought far better than wet soil.',
    extras: ['Lower leaves dry and fall as the trunks grow taller; pull them off for a clean trunk.', 'Rotate a quarter turn every few weeks so all the heads get light.'],
  },
  {
    match: /brachychiton/i,
    light: 'As much light as you can give it: a bright window with some direct sun, or outdoors in full sun to part shade.',
    water: 'Water deeply, then let the soil dry out almost completely. About every 2–3 weeks indoors, more often outdoors in summer, much less in winter. The swollen trunk stores water.',
    extras: ['Some leaf drop after a move or in winter is normal; new growth follows in spring.', 'Feed lightly once a month in spring and summer with a balanced fertilizer at half strength.'],
  },
  {
    match: /zamioculcas/i,
    light: 'Low to bright indirect light. Keep out of hot afternoon sun, which yellows the leaves.',
    water: 'Let the soil dry out completely, then water thoroughly. Usually every 2–4 weeks; less in winter. Overwatering is the main thing that hurts a ZZ.',
    extras: ['Wipe the leaves with a damp cloth now and then to keep them glossy.', 'Feed two or three times in spring and summer at half strength.'],
  },
  {
    match: /dracaena (trifasciata|zeylanica)|sansevieria/i,
    light: 'Tolerates low light; grows best in bright indirect light.',
    water: 'Let the soil dry out completely between waterings, about every 3–4 weeks. Never let it sit in water.',
    extras: ['Feed once or twice in spring and summer at half strength.'],
  },
  {
    match: /dracaena/i,
    light: 'Medium to bright indirect light. A few hours of soft morning sun is fine; avoid harsh afternoon sun.',
    water: 'Water when the top 1–2 inches of soil are dry, about every 1–2 weeks. Brown tips usually mean uneven watering or salty water; filtered or rain water helps.',
    extras: ['Older lower leaves yellow and drop as the cane grows; that is normal.', 'Rotate a quarter turn every few weeks so it grows evenly.'],
  },
  {
    match: /beaucarnea|nolina/i,
    light: 'Bright light with some direct sun: a sunny window, or outdoors in sun to part shade.',
    water: 'Water deeply, then let the soil dry out completely, about every 2–4 weeks. The swollen base stores water, so err on the dry side.',
    extras: ['Keep it in a snug pot; it likes being a little root-bound.', 'Feed once or twice in spring and summer at half strength.'],
  },
  {
    match: /pachira/i,
    light: 'Bright indirect light. Avoid strong direct afternoon sun.',
    water: 'Water when the top 2 inches of soil are dry, about every 1–2 weeks. Empty any water left in the saucer.',
    extras: ['Mist or group with other plants in dry Santa Ana weather.', 'Rotate every few weeks; feed monthly in spring and summer at half strength.'],
  },
  {
    match: /ficus elastica/i,
    light: 'Bright indirect light. Variegated leaves keep their color best in good light.',
    water: 'Water when the top 1–2 inches of soil are dry, about every 1–2 weeks. Do not let it sit wet.',
    extras: ['Dust the leaves with a damp cloth to keep them glossy.', 'The white sap can irritate skin; rinse it off if you prune.', 'Feed monthly in spring and summer at half strength.'],
  },
  {
    match: /ficus/i,
    light: 'Bright indirect light; it dislikes being moved, so pick a spot and leave it there.',
    water: 'Water when the top 1–2 inches of soil are dry, about every 7–10 days.',
    extras: ['Some leaf drop after a move is normal while it adjusts.', 'Keep away from heater vents and cold drafts.'],
  },
  {
    match: /agave|furcraea|aloe|yucca|echeveria|crassula|euphorbia|cact/i,
    light: 'Full sun to very bright light. Indoors, the brightest window you have; outdoors it handles Orange County sun.',
    water: 'Water deeply only when the soil is completely dry, about every 2–4 weeks in summer and once a month or less in winter.',
    extras: ['Fast-draining succulent soil and a pot with a drainage hole matter more than anything else.', 'Mind the leaf tips; they can be sharp.'],
  },
  {
    match: /pilea/i,
    light: 'Bright indirect light. Rotate it weekly so it grows straight instead of leaning toward the window.',
    water: 'Water when the top inch of soil is dry, about once a week. Drooping leaves mean it is thirsty.',
    extras: ['Small offshoots ("pups") can be cut off and potted up to share.', 'Feed monthly in spring and summer at half strength.'],
  },
  {
    match: /monstera|philodendron|epipremnum|scindapsus/i,
    light: 'Bright indirect light. Avoid direct afternoon sun.',
    water: 'Water when the top 2 inches of soil are dry, about weekly.',
    extras: ['Wipe the leaves occasionally; feed monthly in spring and summer.'],
  },
  {
    match: /strelitzia/i,
    light: 'Bright light with some direct sun.',
    water: 'Water when the top 2–3 inches of soil are dry, about weekly in summer.',
    extras: ['Split leaves are natural, not a sign of trouble.'],
  },
  {
    match: /olea/i,
    light: 'Full sun. Indoors it needs your sunniest window; it is happiest outdoors.',
    water: 'Water deeply when the top 2 inches are dry; let it dry between waterings.',
    extras: ['Prune lightly in spring to keep its shape.'],
  },
];

const LIGHT_TEXT = {
  low: 'Low to medium indirect light. Keep out of hot direct sun.',
  medium: 'Medium to bright indirect light. Avoid harsh afternoon sun.',
  bright: 'Bright light; some direct morning sun is welcome.',
};
const PET_TEXT = {
  toxic: 'Not pet-safe: keep it away from cats and dogs that chew on plants.',
  safe: 'Generally considered pet-safe.',
};

// Returns plain text (one tip per line) for a plant row.
export function careFor(p = {}) {
  const g = GUIDES.find((x) => x.match.test(`${p.botanical || ''} ${p.name || ''}`));
  const lines = [];
  lines.push('Light: ' + (g ? g.light : LIGHT_TEXT[p.light] || LIGHT_TEXT.medium));
  lines.push('Water: ' + (g ? g.water : 'Water thoroughly when the top 1–2 inches of soil are dry, and empty the saucer afterwards.'));
  (g ? g.extras : []).forEach((t) => lines.push(t));
  if (PET_TEXT[p.pet_safety]) lines.push(PET_TEXT[p.pet_safety]);
  lines.push('Give it a week or two to settle into its new spot. Text us a photo anytime something looks off.');
  return lines.join('\n');
}
