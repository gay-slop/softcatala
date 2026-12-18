// Lowercases, unifies apostrophes and the middle dot, and collapses whitespace.
export function norm(s) {
  return s
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase().replace(/[’ʼ`´]/g, "'").replace(/[•∙⋅]/g, '·'))
    .join(' ');
}

const FOLD = { à: 'a', á: 'a', â: 'a', ä: 'a', ã: 'a', è: 'e', é: 'e', ê: 'e', ë: 'e', ì: 'i', í: 'i', î: 'i', ï: 'i', ò: 'o', ó: 'o', ô: 'o', ö: 'o', õ: 'o', ù: 'u', ú: 'u', û: 'u', ü: 'u', ç: 'c', ñ: 'n' };

// `norm` without accents, so "canco" finds "cançó" and "col.legi" finds "col·legi".
export function fold(s) {
  const n = norm(s);
  let out = '';
  for (let i = 0; i < n.length; i++) {
    const c = n[i];
    if (c === '·') continue;
    if (c === '.' && i > 0 && n[i - 1] === 'l' && n[i + 1] === 'l') continue;
    out += FOLD[c] ?? c;
  }
  return out;
}

// The infinitive a Catalan verb entry is conjugated as: "adonar-se" → "adonar",
// "batre's" → "batre", "posar davant" → "posar".
export function verbKey(s) {
  const first = s.split(' ')[0];
  const i = first.search(/[-']/);
  return i > 0 ? first.slice(0, i) : first;
}

// True when `s` is a single verb, possibly with pronouns attached ("adonar-se'n"),
// rather than a phrase like "posar davant".
export const isSingleVerb = (s) => !s.includes(' ');
