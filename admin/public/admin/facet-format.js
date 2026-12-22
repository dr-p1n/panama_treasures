// The filters by what a piece is: watch brand and mechanism, metal, coin grade, certificate. Pure (no DOM), so node --test can import it.
// Every value comes from what the piece already has written down; nothing new is stored.
import { MOVEMENT_LABEL } from './format.js';

const METALS = [
  ['Oro', /\boro\b|\bgold\b/], ['Plata', /\bplata\b|\bsilver\b/], ['Platino', /\bplatino\b|\bplatinum\b/], ['Paladio', /paladio/],
  ['Cobre', /\bcobre\b/], ['Bronce', /\bbronce\b/], ['Níquel', /n[ií]quel/], ['Acero', /\bacero\b/], ['Titanio', /\btitanio\b/],
];
const OTHER = 'Otro material';
const UNKNOWN = 'Sin anotar';
const NO_GRADE = 'Sin grado';

/** The metals in a material as the shop writes it ("Oro 18k", "Plata bañada en oro"). A plating is not the piece's metal. */
export function metalsOf(material) {
  const text = String(material || '').trim().toLowerCase();
  if (!text) return [UNKNOWN];
  const solid = text.replace(/(bañad[oa]|chapad[oa]|enchapad[oa]|laminad[oa]|baño|chapa) +(en|de) +\p{L}+/gu, '');
  const found = METALS.filter(([, re]) => re.test(solid)).map(([name]) => name);
  return found.length ? found : [OTHER];
}

const choices = (values) => values.map(([value, label]) => ({ value, label }));
const yesNo = (id, label, yes, no, has) => ({ id, label, values: (i) => [has(i) ? 'yes' : 'no'], options: () => choices([['yes', yes], ['no', no]]) });
/** Only the values some piece has, in the given order. */
const present = (id, label, values, order) => ({ id, label, values, options: (items) => choices([...new Set(items.flatMap(values))].sort(order).map((v) => [v, v])) });

const METAL_ORDER = [...METALS.map(([name]) => name), OTHER, UNKNOWN];
const metal = present('metal', 'Metal', (i) => metalsOf(i.material), (a, b) => METAL_ORDER.indexOf(a) - METAL_ORDER.indexOf(b));
const grade = present('grade', 'Grado', (i) => [i.grade || NO_GRADE], (a, b) => (a === NO_GRADE) - (b === NO_GRADE) || a.localeCompare(b, 'es', { numeric: true }));

const brandName = (i) => String(i.brand || '').trim().replace(/\s+/g, ' ') || 'Sin marca';
/** One entry per brand however it was typed, under the first spelling found, in alphabetical order. */
const brand = {
  id: 'brand', label: 'Marca',
  values: (i) => [brandName(i).toUpperCase()],
  options: (items) => {
    const names = new Map();
    for (const i of items) if (!names.has(brandName(i).toUpperCase())) names.set(brandName(i).toUpperCase(), brandName(i));
    return [...names].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'es'));
  },
};

export const WATCH_FACETS = [
  brand,
  { id: 'movement', label: 'Mecanismo', values: (i) => [i.movement], options: () => choices(Object.entries(MOVEMENT_LABEL)) },
  metal,
  yesNo('certificate', 'Certificado', 'Con papeles', 'Sin papeles', (i) => i.hasPapers), // a watch's certificate is its "papeles"
];
export const JEWEL_FACETS = [metal, yesNo('certificate', 'Certificado', 'Con certificado', 'Sin certificado', (i) => i.hasCertificate)];
export const COLLECTIBLE_FACETS = [grade, metal, yesNo('certificate', 'Certificado', 'Con certificado', 'Sin certificado', (i) => Boolean(i.grader) && i.grader !== 'none')];

export const NO_PLACE = 'Sin ubicación';
/** By where the piece is kept. `places()` gives the current list [{ id, name }]; `strict`: a deleted place is not left chosen. */
export const locationFacet = (places) => ({
  id: 'location', label: 'Ubicación', strict: true,
  values: (i) => [places().some((p) => p.id === i.locationId) ? String(i.locationId) : 'none'],
  options: () => [...places().map((p) => ({ value: String(p.id), label: p.name })), { value: 'none', label: NO_PLACE }],
});

/** The pieces that pass every chosen filter; an empty choice lets all through. */
export const applyFacets = (items, facets, picks) => items.filter((i) => facets.every((f) => !picks[f.id] || f.values(i).includes(picks[f.id])));

/** How many pieces each value of one filter has. */
export function facetCounts(items, facet) {
  const counts = {};
  for (const i of items) for (const v of facet.values(i)) counts[v] = (counts[v] || 0) + 1;
  return counts;
}
