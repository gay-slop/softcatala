// Verb conjugations built from Softcatalà's spelling dictionary (catalan-dict-tools),
// following the conjugador's extractor (github.com/Softcatala/conjugador, extractor/extract.py).

import { fold, norm } from './text.js';

const DIACRITIC = 'D';
// Variant codes (last postag letter) of the forms shown, in Softcatalà's order. Codes
// 3, 4, 6, 7, V, B and Z are Valencian and/or Balearic forms, which the app leaves out.
const VARIANTS = ['0', '1', '2', '5', 'C', 'X', 'Y'];
const REGIONAL = new Set(['3', '4', '6', '7', 'V', 'B', 'Z']);

const isRegional = (postag) => postag.length === 8 && REGIONAL.has(postag[7]);
const lines = (text) => text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const pad = (n) => String(n).padStart(7, '0');

// Reads diccionari.txt ("form lemma postag" lines) as it arrives and builds what the app stores.
export class ConjBuilder {
  constructor(exclusionsText, diacriticsText) {
    this.exclusions = new Set(lines(exclusionsText).map((l) => l.toLowerCase()));
    this.diacritics = new Set(lines(diacriticsText).filter((l) => l.includes('=')).map((l) => l.split('=')[0]));
    this.lemmaIds = new Map();
    this.lemmas = [];
    this.forms = [];
    this.verbLines = new Map();
  }

  line(line) {
    const [form, lemma0, postag] = line.split(/\s+/).filter(Boolean);
    if (postag === undefined) return;
    const isVerb = postag[0] === 'V';
    const lemma = lemma0 === 'anar' && postag.startsWith('VA') ? 'anar_aux' : lemma0;
    let id = this.lemmaIds.get(lemma);
    if (id === undefined) {
      id = this.lemmas.length;
      this.lemmas.push(lemma);
      this.lemmaIds.set(lemma, id);
    }
    // Valencian and Balearic verb forms are left out, so searching them finds nothing.
    if (!(isVerb && isRegional(postag))) this.forms.push(`${form}\t${pad(id)}\t${isVerb ? 1 : 0}`);
    if (isVerb && !this.exclusions.has(lemma.toLowerCase())) {
      let v = this.verbLines.get(lemma);
      if (!v) this.verbLines.set(lemma, (v = []));
      v.push([postag, form]);
    }
  }

  // { lex, lemmas, verbs }: sorted "form\tlemma id\tverb flag" lines, lemma names, and per
  // infinitive the "postag\tform / form" lines of its conjugation.
  finish() {
    this.line('anar anar_aux VAN00000');
    this.forms.sort();
    const forms = this.forms.filter((f, i, a) => i === 0 || a[i - 1] !== f);
    const verbs = {};
    for (const [lemma, entries] of this.verbLines) {
      if (!entries.some(([p]) => p === 'VMN00000' || p === 'VAN00000' || p === 'VSN00000')) continue;
      markValencian(entries, 'VMP00SM0', 'ès', 'és');
      markValencian(entries, 'VMN00000', 'èixer', 'éixer');
      const sub = new Map();
      for (let [postag, form] of entries) {
        if (this.diacritics.has(form)) postag += DIACRITIC;
        sub.set(postag, sub.has(postag) ? `${sub.get(postag)} / ${form}` : form);
      }
      verbs[lemma] = [...sub].map(([p, f]) => `${p}\t${f}\n`).join('');
    }
    return { lex: forms.join('\n'), lemmas: this.lemmas.join('\n'), verbs };
  }
}

// The dictionary doesn't tag some Valencian forms (e.g. participles in -és next to
// central -ès); like the conjugador, tag them with the V variant.
function markValencian(entries, tag, central, valencia) {
  const same = entries.map((e, i) => (e[0] === tag ? i : -1)).filter((i) => i >= 0);
  if (same.length < 2 || !same.some((i) => entries[i][1].endsWith(central))) return;
  const i = same.find((j) => entries[j][1].endsWith(valencia));
  if (i !== undefined) entries[i][0] = `${tag.slice(0, -1)}V`;
}

// Every word form of the dictionary with its lemma, for looking up inflected words.
export class Lexicon {
  constructor(lex, lemmas) {
    this.lex = lex;
    this.lemmas = lemmas.split('\n');
    const starts = [0];
    for (let i = lex.indexOf('\n'); i >= 0; i = lex.indexOf('\n', i + 1)) starts.push(i + 1);
    this.starts = Uint32Array.from(starts);
  }

  formAt(i) {
    const s = this.starts[i];
    return this.lex.slice(s, this.lex.indexOf('\t', s));
  }

  // Lemmas of `form`; `verbsOnly` keeps those where it is a verb form.
  lemmasOf(form, verbsOnly) {
    let lo = 0;
    let hi = this.starts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.formAt(mid) < form) lo = mid + 1;
      else hi = mid;
    }
    const out = [];
    for (let i = lo; i < this.starts.length; i++) {
      const s = this.starts[i];
      const end = i + 1 < this.starts.length ? this.starts[i + 1] - 1 : this.lex.length;
      const [f, id, verb] = this.lex.slice(s, end).split('\t');
      if (f !== form) break;
      if (verbsOnly && verb !== '1') continue;
      const lemma = this.lemmas[Number(id)];
      if (!out.includes(lemma)) out.push(lemma);
    }
    return out;
  }
}

const PERSONS = ['1S0', '2S0', '3S0', '1P0', '2P0', '3P0'];

function formsWithVariants(sub, postag, prefix) {
  const out = [];
  for (const v of VARIANTS) {
    for (const diacritic of [false, true]) {
      const word = sub.get(diacritic ? `${postag}${v}${DIACRITIC}` : `${postag}${v}`);
      if (word !== undefined) out.push(diacritic ? { w: `${prefix}${word}`, v: 'ort. pre-2017' } : { w: `${prefix}${word}` });
    }
  }
  return out;
}

const personal = (sub, postag) => PERSONS.map((p) => formsWithVariants(sub, `${postag}${p}`, ''));
const compound = (sub, participle, auxiliaries) => auxiliaries.map((aux) => formsWithVariants(sub, `${participle}0SM`, `${aux} `));

export class Conjugator {
  constructor(verbs, reflexiusText, notes) {
    this.verbs = verbs;
    this.reflexius = new Set(reflexiusText.split('\n').map((l) => l.trim()).filter(Boolean));
    this.notes = notes;
    this.sorted = Object.keys(verbs)
      .filter((k) => k !== 'anar_aux')
      .map((k) => [fold(k), k])
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  }

  contains(infinitive) {
    return Object.hasOwn(this.verbs, infinitive);
  }

  // Infinitive as displayed, with -se/'s for verbs that are always pronominal.
  title(infinitive) {
    if (infinitive === 'anar_aux') return 'anar (auxiliar)';
    if (this.reflexius.has(infinitive)) return infinitive.endsWith('e') ? `${infinitive}'s` : `${infinitive}-se`;
    return infinitive;
  }

  #from(f) {
    let lo = 0;
    let hi = this.sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.sorted[mid][0] < f) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  // Infinitives whose accent-free spelling starts with `prefix`, shortest first.
  prefixed(prefix, limit) {
    const f = fold(prefix);
    const out = [];
    for (let i = this.#from(f); i < this.sorted.length && this.sorted[i][0].startsWith(f); i++) out.push(this.sorted[i][1]);
    out.sort((a, b) => [...a].length - [...b].length || (a < b ? -1 : a > b ? 1 : 0));
    return out.slice(0, limit);
  }

  // Infinitives spelled like `word` once accents are ignored.
  folded(word) {
    const f = fold(word);
    const out = [];
    for (let i = this.#from(f); i < this.sorted.length && this.sorted[i][0] === f; i++) out.push(this.sorted[i][1]);
    return out;
  }

  verb(infinitive0) {
    const infinitive = norm(infinitive0);
    if (!this.contains(infinitive)) return null;
    const sub = new Map();
    for (const l of this.verbs[infinitive].split('\n')) {
      const tab = l.indexOf('\t');
      if (tab >= 0) sub.set(l.slice(0, tab), l.slice(tab + 1));
    }
    let tenses = [];
    for (const t of ['M', 'A', 'S']) {
      if (!sub.has(`V${t}N00000`)) continue;
      const p = (s) => `V${t}${s}`;
      const part = p('P0');
      const push = (mode, tense, rows) => tenses.push({ mode, tense, rows });
      const IND = 'Indicatiu';
      const SUBJ = 'Subjuntiu';
      push(IND, 'Present', personal(sub, p('IP')));
      push(IND, 'Perfet', compound(sub, part, ['he', 'has', 'ha', 'hem', 'heu', 'han']));
      push(IND, 'Imperfet', personal(sub, p('II')));
      push(IND, 'Plusquamperfet', compound(sub, part, ['havia', 'havies', 'havia', 'havíem', 'havíeu', 'havien']));
      push(IND, 'Passat simple', personal(sub, p('IS')));
      push(IND, 'Passat perifràstic', ['vaig', 'vas (vares)', 'va', 'vam (vàrem)', 'vau (vàreu)', 'van (varen)'].map((aux) => formsWithVariants(sub, p('N0000'), `${aux} `)));
      push(IND, 'Passat anterior', compound(sub, part, ['haguí', 'hagueres', 'hagué', 'haguérem', 'haguéreu', 'hagueren']));
      push(IND, 'Passat anterior perifràstic', compound(sub, part, ['vaig haver', 'vas haver', 'va haver', 'vam haver', 'vau haver', 'van haver']));
      push(IND, 'Futur', personal(sub, p('IF')));
      push(IND, 'Futur perfet', compound(sub, part, ['hauré', 'hauràs', 'haurà', 'haurem', 'haureu', 'hauran']));
      push(IND, 'Condicional', personal(sub, p('IC')));
      push(IND, 'Condicional perfet', compound(sub, part, ['hauria (haguera)', 'hauries (hagueres)', 'hauria (haguera)', 'hauríem (haguérem)', 'hauríeu (haguéreu)', 'haurien (hagueren)']));
      push(SUBJ, 'Present', personal(sub, p('SP')));
      push(SUBJ, 'Perfet', compound(sub, part, ['hagi (haja)', 'hagis (hages)', 'hagi (haja)', 'hàgim (hàgem)', 'hàgiu (hàgeu)', 'hagin (hagen)']));
      push(SUBJ, 'Imperfet', personal(sub, p('SI')));
      push(SUBJ, 'Plusquamperfet', compound(sub, part, ['hagués (haguera)', 'haguessis (hagueres)', 'hagués (haguera)', 'haguéssim (haguérem)', 'haguéssiu (haguéreu)', 'haguessin (hagueren)']));
      push('Imperatiu', 'Present', personal(sub, p('M0')));

      const NP = 'Formes no personals';
      const inf = formsWithVariants(sub, p('N0000'), '');
      for (const f of inf) f.w = f.w.split(' / ').map((w) => this.title(w)).join(' / ');
      push(NP, 'Infinitiu', [inf]);
      push(NP, 'Infinitiu compost', [formsWithVariants(sub, `${part}0SM`, 'haver ')]);
      push(NP, 'Gerundi', [formsWithVariants(sub, p('G0000'), '')]);
      push(NP, 'Gerundi compost', [formsWithVariants(sub, `${part}0SM`, 'havent ')]);
      push(NP, 'Participi', ['0SM', '0SF', '0PM', '0PF'].map((g) => formsWithVariants(sub, `${part}${g}`, '')));
    }
    if (infinitive === 'anar_aux') tenses = tenses.filter((t) => t.tense !== 'Passat perifràstic' && t.tense !== 'Infinitiu');
    tenses = tenses.filter((t) => t.rows.some((r) => r.length));
    const verb = { infinitive, title: this.title(infinitive) };
    if (Object.hasOwn(this.notes, infinitive)) verb.note = this.notes[infinitive];
    verb.tenses = tenses;
    return verb;
  }
}
