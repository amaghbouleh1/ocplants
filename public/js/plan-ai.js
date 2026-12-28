// Plan studio: the two AI requests, as plain functions (no page, no network), so they can be tested and reused.
//   planRequest()   -> Claude reads the room photos and the inventory and returns the numbered plan.
//   renderRequest() -> OpenAI's image model adds the planned plants to one room photo.
export const PLAN_MODEL = 'claude-sonnet-5-6';
export const RENDER = { // quality: what you pay for. "standard" is the everyday choice.
  draft: { model: 'gpt-image-2.6-flare', quality: 'low', edge: 1536, label: 'Quick draft' },
  standard: { model: 'gpt-image-2.6-sunburst', quality: 'medium', edge: 1536, label: 'Standard' },
  best: { model: 'gpt-image-2.6-sunburst', quality: 'high', edge: 2048, label: 'Best' },
};

const SYSTEM = `You are the plant designer for OC Plants, a statement-plant studio in Orange County, California (mild coastal climate, USDA zone 10). You are given photos of a client's rooms and the studio's current inventory. Reply with the planting plan as JSON.

How to design
- Read each photo: what room it is, where daylight comes from and how strong it is, what is already there, where people walk, and which view is worth protecting. If a note about windows or light is given for a photo, trust it over your own reading.
- Give each physical spot one number, starting at 1. A spot that is visible in two photos keeps the same number in both, with a pin in each.
- Use the inventory first. Every inventory piece is one of a kind, so use each plant_id at most once. Pieces marked draft are in stock but not listed yet, and you may use them.
- Match light honestly. Inventory light levels: bright means direct sun or right at a sunny window, medium means bright indirect light, low means a few metres from a window. Never put a plant where its light needs are not met. If a good spot is dim, choose something that tolerates it or leave it empty.
- Match scale. Tall pieces go where there is height and floor space. Table pieces go on tables, ledges and counters. Keep walkways, doors, drawers and cabinet fronts clear, and keep plants at least 3 ft from a fireplace opening.
- One statement per sightline. Where there is a view, keep accents below eye level so it stays open. Repeat a species or a vessel finish to tie rooms together.
- Outdoors, use only pieces whose placement allows it, and think about full sun, wind and salt air near the coast.
- If the brief says pet-safe only: use only inventory marked pet-safe, and for plants to source suggest only species the ASPCA lists as non-toxic to cats and dogs. If you are not sure, do not suggest it.
- Where the inventory has nothing right for a good spot, suggest a plant to source: set plant_id to 0 and give the common name, botanical name, a size and a vessel finish that suits the room.
- Fewer, better pieces beat many small ones. Follow the brief.

Positions
- x and y are percentages of the photo's width and height, measured from the top-left corner. They mark the point where the base of the planter meets the floor or surface.
- place: one phrase that locates the spot in that photo using things visible in it, for example "on the floor at the right end of the glass wall, beside the sofa". If an existing plant or object should be replaced, say so.

Wording
- room: a short room name ("Living room"). Use the room name given for a photo if there is one. view: a few words on what this photo shows ("Ocean view").
- light (photo): one sentence on the light you read in that photo.
- size: the real height, like "87 in" or "6 ft". For inventory, use its height.
- vessel: the pot, in a few words. For inventory, describe its own vessel.
- look: one sentence on how the plant itself looks, so an image model that has never heard its name can draw it (overall form, trunk, leaves, colour).
- why: one short sentence for the designer on why this piece suits this spot, including anything to check on site (measure the light, confirm a ledge depth, ceiling anchoring).
- logic: 3 to 5 short sentences on the ideas that tie the plan together, written for the client.
- Plain words. No sales language.`;

const S = (description) => ({ type: 'string', description });
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['logic', 'photos', 'spots'],
  properties: {
    logic: { type: 'array', items: { type: 'string' } },
    photos: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'room', 'view', 'light', 'pins'], properties: {
      id: S('The photo id exactly as given'), room: { type: 'string' }, view: { type: 'string' }, light: { type: 'string' },
      pins: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['no', 'x', 'y', 'place'], properties: { no: { type: 'integer' }, x: { type: 'number' }, y: { type: 'number' }, place: { type: 'string' } } } },
    } } },
    spots: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['no', 'room', 'plant_id', 'name', 'botanical', 'size', 'vessel', 'look', 'why'], properties: {
      no: { type: 'integer' }, room: { type: 'string' }, plant_id: { type: 'integer', description: 'Inventory plant_id, or 0 for a plant to source' },
      name: { type: 'string' }, botanical: { type: 'string' }, size: { type: 'string' }, vessel: { type: 'string' }, look: { type: 'string' }, why: { type: 'string' },
    } } },
  },
};

const inventoryLine = (p) => JSON.stringify({ plant_id: p.id, name: p.name, botanical: p.botanical || undefined, height_in: p.height || undefined, width_in: p.width || undefined, vessel: p.vessel || undefined,
  light: p.light || undefined, placement: p.placement || undefined, pet_safe: p.pets === 'safe' ? true : p.pets === 'toxic' ? false : undefined, style: p.tags || undefined, price: p.price || undefined, draft: p.draft || undefined });

// images: [{ id, data }] where data is base64 JPEG, in the same order as doc.photos.
export function planRequest({ doc, plants, images }) {
  const content = [{ type: 'text', text: `Brief from the designer:\n${doc.brief || '(none)'}\n${doc.pets ? 'Pet-safe only: yes.\n' : ''}\nInventory (${plants.length} pieces):\n${plants.map(inventoryLine).join('\n') || '(empty: suggest plants to source)'}\n\nThe ${images.length} photos follow. Plan every photo.` }];
  for (const im of images) {
    const p = doc.photos.find((x) => x.id === im.id) || {};
    content.push({ type: 'text', text: `Photo id "${im.id}".${p.room ? ` Room: ${p.room}.` : ''}${p.level ? ` Level: ${p.level}.` : ''}${p.windows ? ` Windows and light, from the designer: ${p.windows}` : ''}` });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: im.data } });
  }
  return { model: PLAN_MODEL, max_tokens: 16000, system: SYSTEM, messages: [{ role: 'user', content }], output_config: { format: { type: 'json_schema', schema: SCHEMA } } };
}

// Claude's reply -> { logic, photos, spots }, checked against the plan it was made for.
export function readPlan(reply, { doc, plants }) {
  if (reply?.stop_reason === 'max_tokens') throw new Error('The plan came back cut off. Try again with fewer photos.');
  if (reply?.stop_reason === 'refusal') throw new Error('The AI declined to plan these photos.');
  const text = (reply?.content || []).filter((b) => b.type === 'text').map((b) => b.text).pop();
  let out; try { out = JSON.parse(text); } catch { throw new Error('The plan came back in a form the studio could not read. Try again.'); }
  const byId = new Map(plants.map((p) => [p.id, p])), used = new Set(), clamp = (v) => Math.round(Math.min(98, Math.max(2, Number(v) || 50)) * 10) / 10, t = (v) => String(v ?? '').trim();
  const spots = (out.spots || []).filter((s) => s && s.no != null && t(s.name)).map((s) => {
    const p = byId.get(Number(s.plant_id)), own = p && !used.has(p.id); if (own) used.add(p.id);
    return { no: String(s.no), room: t(s.room), plant_id: own ? p.id : null, name: own ? p.name : t(s.name), botanical: own ? p.botanical || t(s.botanical) : t(s.botanical),
      size: own && p.height ? `${+p.height} in` : t(s.size), vessel: (own && p.vessel) || t(s.vessel), look: t(s.look), why: t(s.why), light: '', ref: own ? p.photo : null, price: null };
  });
  const nos = new Set(spots.map((s) => s.no)), ids = new Set(doc.photos.map((p) => p.id));
  const photos = (out.photos || []).filter((p) => p && ids.has(p.id)).map((p) => ({ id: p.id, room: t(p.room), view: t(p.view), light: t(p.light),
    pins: (p.pins || []).filter((q) => q && nos.has(String(q.no))).map((q) => ({ no: String(q.no), x: clamp(q.x), y: clamp(q.y), place: t(q.place) })) }));
  return { logic: (out.logic || []).map(t).filter(Boolean), photos, spots };
}

// The size the room photo is sent and returned at: same shape as the photo, every edge a multiple of 16.
export function renderSize(w, h, edge) {
  let s = edge / Math.max(w, h); const fit = (v) => Math.max(16, Math.round((v * s) / 16) * 16);
  if (fit(w) * fit(h) < 655360) s *= Math.sqrt(655360 / (fit(w) * fit(h))) * 1.02;
  return { w: fit(w), h: fit(h) };
}

// room: data URL of the photo at renderSize. refs: [{ no, url }] plant photos. markup: data URL of a see-through PNG with a numbered circle per pin, or null.
export function renderRequest({ photo, spots, room, refs, markup, size, mode = 'standard' }) {
  const m = RENDER[mode] || RENDER.standard, at = new Map(refs.map((r, i) => [r.no, i + 2]));
  const lines = photo.pins.map((q) => { const s = spots.find((x) => x.no === q.no); if (!s || !s.name) return null;
    return `(${q.no}) ${s.name}${s.botanical ? ` (${s.botanical})` : ''}${s.size ? `, ${s.size} tall` : ''}${s.look ? `: ${s.look.replace(/\.$/, '')}` : ''}${s.vessel ? `, in ${s.vessel.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase())}` : ''}${q.place ? `, ${q.place.replace(/\.$/, '')}` : ''}.${at.has(q.no) ? ` Image ${at.get(q.no)} is a photo of this exact plant in its pot: match the plant and the pot exactly.` : ''}`; }).filter(Boolean);
  const prompt = `Edit image 1, a photo of a room. Keep the room, architecture, furniture, lighting, camera angle and the view outside exactly as they are. Do not restyle, relight, crop, or add text or labels.
Only add the plants listed below, at true scale for their stated height, each sitting naturally on the floor or surface with soft, realistic contact shadows that match the existing light. Remove any existing plant that a new one replaces. Photorealistic, with the same look as the original photo.
${markup ? 'The markup overlay shows where each plant goes: the centre of each numbered circle is where the base of that planter sits. The circles and numbers are guides only and must not appear in the result.\n' : ''}${refs.length ? 'The other images are reference photos of specific plants. Copy only the plant and its pot from each, never its background.\n' : ''}
Add:
${lines.join('\n')}${photo.note ? `\n\nAlso: ${photo.note}` : ''}`;
  return { model: m.model, prompt, images: [{ image_url: room }, ...refs.map((r) => ({ image_url: r.url }))], ...(markup ? { markup: { image_url: markup } } : {}), size: `${size.w}x${size.h}`, quality: m.quality, output_format: 'jpeg', output_compression: 92 };
}
export function readRender(reply) {
  const b64 = reply?.data?.[0]?.b64_json;
  if (!b64) throw new Error('The render came back empty. Try again.');
  return b64;
}
