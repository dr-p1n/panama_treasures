// Shared by the Worker (src/lib/content.js imports it) and the editor in the browser, so the live warnings and the
// saved ones are the same rules. Hard-rule checks for copy. They WARN after a save and never block it (the owner decides), and they run
// on Spanish and English text alike. Pure, so they are tested without a server.
//
// The rules come from the project brief: restrained and specific, no hype; never state a certification,
// valuation guarantee, provenance or review that Dario has not confirmed; no Review / AggregateRating
// markup anywhere; both languages change together.
const RULES = [
  {
    code: 'guarantee_claim',
    re: /garantiz|garant[ií]a|guarante|warrant(y|ies)\b|certificad[oa]s?\b|certificaci[oó]n|certified|certification/gi,
    negatable: true, // "no appreciation is ever guaranteed" is a disclaimer, not a claim
    message: 'Parece una garantía o certificación. Solo se publica lo que Dario haya confirmado.',
  },
  {
    code: 'review_markup',
    re: /aggregaterating|reviewrating|ratingvalue|"@type"\s*:\s*"review"/gi,
    message: 'Contiene marcado de reseñas o calificaciones. El sitio nunca lo usa.',
  },
  {
    code: 'hype',
    re: /world[- ]class|de clase mundial|unparalleled|inigualable|n[uú]mero uno|number one|#1\b|the best (price|prices|in|dealer|watches|selection)|(el|la|los|las) mejor(es)? (precio|precios|tienda|selecci[oó]n|casa|relojes)|mejores precios|best prices|l[ií]der en|market leader/gi,
    message: 'Suena a exageración. El tono del sitio es sobrio y específico.',
  },
];

const NEGATION = /\b(no|nunca|ni|ninguna?|never|not|without|sin)\b|n't/i;

/** Does `text` match the rule? For negatable rules a match with a negation just before it (same sentence, within 40 characters) is a disclaimer, not a claim. */
function matches(rule, text) {
  rule.re.lastIndex = 0;
  for (const m of text.matchAll(rule.re)) {
    if (!rule.negatable) return true;
    // Only the same sentence counts: "…is not guaranteed. We guarantee X" is still a claim.
    const sentence = text.slice(0, m.index).split(/[.!?;\n]/).pop();
    if (!NEGATION.test(sentence.slice(-40))) return true;
  }
  return false;
}

export const CONFIRM_RE = /\[\[\s*CONFIRM\b/i;

/**
 * Warnings for one bilingual pair (or one single-language text, pass `en` as undefined).
 * Returns [{ code, field, message }]; `field` is 'es', 'en' or 'both'.
 */
export function lintPair(es, en, { bilingual = true } = {}) {
  const out = [];
  const texts = { es: String(es ?? ''), en: String(en ?? '') };
  if (bilingual) {
    const hasEs = texts.es.trim() !== '';
    const hasEn = texts.en.trim() !== '';
    if (hasEs !== hasEn) {
      out.push({ code: 'missing_half', field: hasEs ? 'en' : 'es', message: `Falta la versión en ${hasEs ? 'inglés' : 'español'}. Ambos idiomas cambian juntos.` });
    }
  }
  for (const lang of bilingual ? ['es', 'en'] : ['es']) {
    for (const rule of RULES) {
      if (matches(rule, texts[lang])) out.push({ code: rule.code, field: lang, message: rule.message });
    }
    if (CONFIRM_RE.test(texts[lang])) {
      out.push({ code: 'confirm_pending', field: lang, message: 'Tiene un pendiente por confirmar ([[CONFIRM]]). No se publica hasta resolverlo.' });
    }
  }
  return out;
}

/** Lint every `xxxEs` / `xxxEn` pair (and string-array bodies) of a record. Returns [{ code, field, message }] with `field` = the base name. */
export function lintRecord(data) {
  const out = [];
  const seen = new Set();
  for (const key of Object.keys(data || {})) {
    const m = key.match(/^(.*)(Es|En)$/);
    if (!m || seen.has(m[1])) continue;
    seen.add(m[1]);
    const base = m[1];
    const es = data[`${base}Es`];
    const en = data[`${base}En`];
    const flat = (v) => (Array.isArray(v) ? v.join('\n\n') : v);
    for (const w of lintPair(flat(es), flat(en))) out.push({ ...w, field: base, lang: w.field });
    // An array body must have the same number of paragraphs in both languages.
    if (Array.isArray(es) && Array.isArray(en) && es.length !== en.length) {
      out.push({ code: 'paragraph_mismatch', field: base, lang: 'both', message: `El texto tiene ${es.length} párrafos en español y ${en.length} en inglés.` });
    }
  }
  return out;
}
