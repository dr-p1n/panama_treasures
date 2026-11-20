/** "santos LARGE" and "SANTOS" both print as "Santos"; a word with a digit (a reference), a short all-caps one with no vowel (GMT, XL) or a roman numeral (II) is left as typed. Print only; the data is untouched. */
export function printModel(model: string): string {
  return model
    .split(/\s+/)
    .map((w) => (/\d/.test(w) || /^[IVX]+$/.test(w) || (w.length <= 3 && w === w.toUpperCase() && !/[AEIOU]/.test(w)) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}
