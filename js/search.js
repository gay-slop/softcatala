// The app's searches: verbs by Catalan form or English meaning, verb tables, and the
// English–Catalan dictionary in both directions.

import { bases } from './english.js';
import { T, engKey } from './dict.js';
import { norm, verbKey } from './text.js';

const pushUnique = (v, x, same = (a, b) => a === b) => { if (!v.some((y) => same(y, x))) v.push(x); };

export class Search {
  // `freq`: Catalan lemma → how common it is.
  constructor(lexicon, conj, dict, freq) {
    Object.assign(this, { lexicon, conj, dict, freq });
  }

  // Orders dictionary hits for one looked-up word so that main senses come first. The data
  // has no sense order, so a translation scores by how many of the word's entries repeat it,
  // weighted by how common the Catalan word is; an entry scores by its best translation.
  rankHits(side, hits) {
    const entries = this.dict.entries;
    const others = (e) => (side === 'eng' ? entries[e].cat : entries[e].eng);
    const otherKey = (t) => (side === 'eng' ? t[T.conj] ?? norm(t[T.text]) : engKey(t));
    const repeats = new Map();
    for (const [e] of hits) {
      for (const k of new Set(others(e).map(otherKey))) repeats.set(k, (repeats.get(k) || 0) + 1);
    }
    const score = ([e]) => {
      let best = 0;
      for (const t of others(e)) {
        const k = otherKey(t);
        const weight = side === 'eng' ? Math.log((this.freq.get(k) || 0) + 2) ** 2 : 1;
        best = Math.max(best, Math.sqrt(repeats.get(k) || 0) * weight);
      }
      return best;
    };
    const len = ([e]) => (side === 'eng' ? entries[e].eng.length : entries[e].cat.length);
    return hits
      .map((h) => [h, score(h)])
      .sort(([a, sa], [b, sb]) => sb - sa || (a[1] !== 0) - (b[1] !== 0) || len(a) - len(b) || a[0] - b[0])
      .map(([h]) => h);
  }

  // English verb senses for `key`: each English verb with the Catalan verbs translating it.
  englishVerbSenses(key) {
    const out = [];
    const seen = [];
    for (const [e, t] of this.rankHits('eng', this.dict.lookup('eng', key))) {
      const entry = this.dict.entries[e];
      const term = entry.eng[t];
      if (term[T.class] !== 'v') continue;
      const cats = entry.cat.filter((c) => c[T.class] === 'v');
      if (!cats.length) continue;
      const texts = cats.map((c) => c[T.text]);
      if (seen.some((s) => texts.every((x) => s.includes(x)))) continue;
      seen.push(texts);
      const also = entry.eng.filter((o) => o[T.class] === 'v' && o[T.text] !== term[T.text]).map((o) => o[T.text]).slice(0, 3);
      out.push({
        eng: term[T.text], grammar: term[T.grammar], tags: term[T.tags], area: entry.area, also,
        cats: cats.map((c) => ({ text: c[T.text], conj: c[T.conj], tags: c[T.tags] })),
      });
    }
    return out;
  }

  hasEnglishVerb(key) {
    return this.dict.lookup('eng', key).some(([e, t]) => this.dict.entries[e].eng[t][T.class] === 'v');
  }

  conjSearch(q) {
    const n = norm(q);
    if (!n) return { cat: [], eng: [], more: [] };
    const { conj, dict } = this;

    // Catalan: the infinitive itself, then verbs having `n` among their forms.
    const cat = [];
    const same = (a, b) => a[0] === b[0] && a[1] === b[1];
    const key = n.includes(' ') ? n : verbKey(n);
    if (conj.contains(key)) pushUnique(cat, [n, key], same);
    for (const lemma of this.lexicon.lemmasOf(n, true)) {
      if (conj.contains(lemma)) pushUnique(cat, [n, lemma], same);
    }
    if (!cat.length) for (const inf of conj.folded(key)) pushUnique(cat, [inf, inf], same);

    // English: the verb as typed, else its base forms ("went" → "go").
    const engQ = n.startsWith('to ') ? n.slice(3) : n;
    const keys = [engQ, ...bases(engQ)];
    const eng = [];
    for (const k of keys.filter((k) => this.hasEnglishVerb(k))) {
      const senses = this.englishVerbSenses(k);
      if (senses.length) {
        eng.push({ key: k, typed: k === engQ, senses });
        if (k === engQ) break;
      }
    }

    // Suggestions for incomplete words: infinitives and English verbs starting with `n`.
    const more = [];
    if (!cat.length && !eng.length && (!n.includes(' ') || n.startsWith('to '))) {
      for (const inf of conj.prefixed(key, 8)) {
        if (!cat.some(([, i]) => i === inf)) more.push({ side: 'cat', text: conj.title(inf), conj: inf });
      }
    }
    let engMore = 0;
    for (const [side, term] of dict.folded(engQ, false, 400)) {
      if (engMore >= 8 || cat.length || eng.length) break;
      if (side === 'eng' && term !== engQ && !keys.includes(term) && this.hasEnglishVerb(term)) {
        more.push({ side: 'eng', text: term });
        engMore++;
      }
    }
    return { cat: cat.map(([form, inf]) => ({ form, conj: inf, title: conj.title(inf) })), eng, more };
  }

  conjVerb(inf) {
    const verb = this.conj.verb(inf);
    if (!verb) return null;
    const lookup = verb.infinitive === 'anar_aux' ? '' : verb.infinitive;
    const eng = [];
    const seen = new Set();
    for (const [e, t] of this.rankHits('cat', this.dict.catVerb(lookup))) {
      const entry = this.dict.entries[e];
      const cat = entry.cat[t][T.text];
      for (const term of entry.eng.filter((x) => x[T.class] === 'v')) {
        const pair = `${cat}\t${term[T.text]}`;
        if (!seen.has(pair)) {
          seen.add(pair);
          eng.push({ cat, eng: term[T.text], tags: term[T.tags] });
        }
      }
    }
    verb.eng = eng;
    return verb;
  }

  dictSearch(q) {
    const MAX_ENTRIES = 60;
    const n = norm(q);
    if (!n) return { groups: [], more: [] };
    const { dict } = this;
    // [side, key looked up, how it was reached from the typed word]
    const lookups = [];
    const engQ = n.startsWith('to ') ? n.slice(3) : n;
    if (dict.has('eng', engQ)) lookups.push(['eng', engQ, 'exact']);
    else for (const b of bases(engQ)) if (dict.has('eng', b)) lookups.push(['eng', b, 'base']);
    if (dict.has('cat', n)) lookups.push(['cat', n, 'exact']);
    for (let lemma of this.lexicon.lemmasOf(n, false)) {
      if (lemma === 'anar_aux') lemma = 'anar';
      if (lemma !== n && dict.has('cat', lemma)) lookups.push(['cat', lemma, 'base']);
    }
    const verbLemmas = [];
    for (const lemma of this.lexicon.lemmasOf(n, true)) if (dict.catVerb(lemma).length) pushUnique(verbLemmas, lemma);
    if (!lookups.length && !verbLemmas.length) for (const [side, term] of dict.folded(n, true, 6)) lookups.push([side, term, 'fold']);

    const groups = [];
    const shown = [];
    const isLookedUp = (l) => lookups.some(([s, k]) => s === 'cat' && k === l);
    const perGroup = Math.floor(MAX_ENTRIES / Math.max(1, lookups.length + verbLemmas.filter((l) => !isLookedUp(l)).length));
    const addGroup = (side, key, how, hits0) => {
      const hits = this.rankHits(side, hits0).filter(([e]) => !shown.includes(e)).slice(0, Math.min(perGroup, Math.max(0, MAX_ENTRIES - shown.length)));
      if (!hits.length) return;
      const entries = hits.map(([e, t]) => {
        shown.push(e);
        return { ...JSON.parse(dict.entries[e].json), hit: t };
      });
      groups.push({ side, key, how, entries });
    };
    for (const [side, key, how] of lookups) {
      const hits = [...dict.lookup(side, key)];
      if (side === 'cat') {
        const extra = dict.catVerb(key).filter((h) => !hits.some((x) => x[0] === h[0] && x[1] === h[1]));
        hits.push(...extra);
      }
      addGroup(side, key, how, hits);
    }
    for (const lemma of verbLemmas) if (!isLookedUp(lemma)) addGroup('cat', lemma, 'base', dict.catVerb(lemma));

    const more = dict.folded(n, false, 14).filter(([, t]) => t !== n && t !== engQ).slice(0, 12).map(([side, text]) => ({ side, text }));
    return { groups, more };
  }
}
