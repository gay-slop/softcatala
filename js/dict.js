// Softcatalà's English–Catalan dictionary, read from the XML sources of
// github.com/Softcatala/diccionari-angles-catala (CC BY 4.0).

import { fold, isSingleVerb, norm, verbKey } from './text.js';

// Files of rarer or unreviewed material go last, so common senses come first.
export function fileRank(name) {
  const LATE = ['notcommon', 'to-check', 'termcat', 'scientific', 'dacco', 'groups', 'proper', 'sentences', 'expressions'];
  if (name.startsWith('verbs-done') || (name.includes('common') && !name.includes('notcommon'))) return 0;
  if (LATE.some((l) => name.includes(l))) return 2;
  return 1;
}

const TERM_ATTRS = ['class', 'grammar', 'tags', 'ipa_uk', 'ipa_us', 'feminine', 'plural', 'before', 'after', 'remark', 'inflection', 'variants', 'def'];
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  return ENTITIES[e] ?? m;
});
function attrs(s) {
  const out = {};
  for (const m of s.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) out[m[1]] = unescape(m[2]).replace(/[\t\n\r]/g, ' ');
  return out;
}

// Entries of one XML file, as stored: [json, eng terms, cat terms, area], where a term is
// [text, class, grammar, tags, conj] and `json` is the whole entry as the app shows it.
export function parseXml(xml, isVerb) {
  const out = [];
  for (const e of xml.matchAll(/<e\b([^>]*?)(?:\/>|>([\s\S]*?)<\/e>)/g)) {
    const ea = attrs(e[1]);
    const area = (ea.area || '').replace(/^_+|_+$/g, '').replace(/_/g, ' ');
    const eng = [];
    const cat = [];
    const engJson = [];
    const catJson = [];
    const examples = [];
    for (const c of (e[2] || '').matchAll(/<(eng|cat|example)\b([^>]*?)(?:\/>|>([^<]*)<\/\1>)/g)) {
      const a = attrs(c[2]);
      if (c[1] === 'example') {
        examples.push({ eng: a.sent_eng || '', cat: a.sent_cat || '' });
        continue;
      }
      if (c[1] === 'cat' && a.tags !== undefined && a.tags.split(' ').some((w) => w === 'valencià' || w === 'balear')) continue;
      const text = unescape(c[3] || '').trim();
      const obj = { text };
      for (const k of TERM_ATTRS) {
        const v = (a[k] || '').trim();
        if (v) obj[k] = v;
      }
      if (a.primary === 'yes') obj.primary = true;
      const cls = (a.class || '').trim();
      let conj = null;
      if (c[1] === 'cat') {
        const key = verbKey(text).toLowerCase();
        if (cls === 'v' && isVerb(key)) conj = key;
      }
      if (conj) obj.conj = conj;
      const slim = [text, cls, (a.grammar || '').trim(), (a.tags || '').trim(), conj];
      if (c[1] === 'eng') { engJson.push(obj); eng.push(slim); } else { catJson.push(obj); cat.push(slim); }
    }
    if (!eng.length || !cat.length) continue;
    const obj = { eng: engJson, cat: catJson };
    if (examples.length) obj.examples = examples;
    if (area) obj.area = area;
    for (const k of ['remark', 'def_eng', 'def_cat']) {
      const v = (ea[k] || '').trim();
      if (v) obj[k] = v;
    }
    out.push([JSON.stringify(obj), eng, cat, area]);
  }
  return out;
}

const T = { text: 0, class: 1, grammar: 2, tags: 3, conj: 4 };
export { T };

// Index key of an English term: lowercase, without the "to" of infinitives.
export function engKey(t) {
  const n = norm(t[T.text]);
  return t[T.class] === 'v' && n.startsWith('to ') ? n.slice(3) : n;
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export class Dictionary {
  // `entries` as made by parseXml, all files concatenated in fileRank order.
  constructor(entries) {
    this.entries = entries.map(([json, eng, cat, area]) => ({ json, eng, cat, area }));
    this.eng = new Map();
    this.cat = new Map();
    this.catVerbs = new Map();
    const add = (map, key, hit) => {
      const v = map.get(key);
      if (v) v.push(hit);
      else map.set(key, [hit]);
    };
    this.entries.forEach((e, i) => {
      e.eng.forEach((t, j) => add(this.eng, engKey(t), [i, j]));
      e.cat.forEach((t, j) => {
        add(this.cat, norm(t[T.text]), [i, j]);
        if (t[T.conj] && isSingleVerb(t[T.text])) add(this.catVerbs, t[T.conj], [i, j]);
      });
    });
    this.sorted = [...[...this.eng.keys()].map((k) => [fold(k), 'eng', k]), ...[...this.cat.keys()].map((k) => [fold(k), 'cat', k])]
      .sort((a, b) => cmp(a[0], b[0]) || cmp(a[2], b[2]));
  }

  lookup(side, key) {
    return (side === 'eng' ? this.eng : this.cat).get(key) || [];
  }

  has(side, key) {
    return this.lookup(side, key).length > 0;
  }

  // Entries translating the Catalan verb `infinitive` (as itself or a pronominal form).
  catVerb(infinitive) {
    return this.catVerbs.get(infinitive) || [];
  }

  // Terms whose accent-free form starts with `prefix` (or equals it with `exact`).
  folded(prefix, exact, limit) {
    const f = fold(prefix);
    if (!f) return [];
    let lo = 0;
    let hi = this.sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.sorted[mid][0] < f) lo = mid + 1;
      else hi = mid;
    }
    let out = [];
    const max = exact ? limit : 5000;
    for (let i = lo; i < this.sorted.length && out.length < max; i++) {
      const [k, side, t] = this.sorted[i];
      if (exact ? k !== f : !k.startsWith(f)) break;
      out.push([side, t]);
    }
    if (!exact) {
      out.sort((a, b) => [...a[1]].length - [...b[1]].length || cmp(a[1], b[1]));
      out = out.filter((x, i) => i === 0 || out[i - 1][1] !== x[1]);
    }
    return out.slice(0, limit);
  }
}
