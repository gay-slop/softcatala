// Downloads Softcatalà's data from its GitHub repositories, builds the search indexes once,
// keeps them in IndexedDB and answers the app's searches.

import { ConjBuilder, Conjugator, Lexicon } from './conj.js';
import { Dictionary, fileRank, parseXml } from './dict.js';
import { Search } from './search.js';

// Bump when the stored format or the way it is built changes.
const FORMAT = 1;
const CHECK_EVERY = 6 * 3600 * 1000;

const REPOS = {
  tools: { name: 'catalan-dict-tools', branch: 'master' },
  conj: { name: 'conjugador', branch: 'master' },
  dict: { name: 'diccionari-angles-catala', branch: 'main' },
};
const FILES = {
  diccionari: ['tools', 'resultats/lt/diccionari.txt', 39_300_000],
  exclusions: ['tools', 'fdic-to-hunspell/dades/exclusions-conjugador.txt', 700],
  freq: ['tools', 'frequencies/frequencies-dict-lemmas.txt', 1_030_000],
  diacritics: ['conj', 'extractor/replace_diacritics_iec.txt', 2_300],
  reflexius: ['conj', 'extractor/reflexius.txt', 4_100],
  notes: ['conj', 'extractor/notes.json', 11_000],
};
const DICT_DIR = 'diccionari/';
const DICT_SIZE = 18_500_000;

let search = null;
let waiting = [];
let building = false;

const status = (s) => postMessage({ status: s });

// ---------- Storage ----------

const db = new Promise((resolve, reject) => {
  const req = indexedDB.open('softcatala', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('kv');
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const tx = async (mode, fn) => {
  const t = (await db).transaction('kv', mode);
  const store = t.objectStore('kv');
  const out = fn(store);
  await new Promise((resolve, reject) => {
    t.oncomplete = resolve;
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('aborted'));
  });
  return out;
};
const get = async (key) => {
  let req;
  await tx('readonly', (s) => { req = s.get(key); });
  return req.result;
};

// ---------- Sources ----------

// Path → { url, sha, size } of every file the app reads, at the repositories' latest commits.
async function latestSources() {
  const out = {};
  await Promise.all(Object.entries(REPOS).map(async ([id, repo]) => {
    const r = await fetch(`https://api.github.com/repos/Softcatala/${repo.name}/git/trees/${repo.branch}?recursive=1`);
    if (!r.ok) throw new Error(`GitHub ${r.status}`);
    const tree = await r.json();
    for (const f of tree.tree) {
      if (f.type !== 'blob') continue;
      const wanted = Object.values(FILES).some(([rid, p]) => rid === id && p === f.path)
        || (id === 'dict' && f.path.startsWith(DICT_DIR) && f.path.endsWith('.xml') && !f.path.slice(DICT_DIR.length).includes('/'));
      if (wanted) {
        out[`${id}:${f.path}`] = { url: `https://raw.githubusercontent.com/Softcatala/${repo.name}/${tree.sha}/${f.path}`, sha: f.sha, size: f.size };
      }
    }
  }));
  for (const [id, p] of Object.values(FILES)) if (!out[`${id}:${p}`]) throw new Error(`missing ${p}`);
  return out;
}

const versionOf = (sources) => Object.keys(sources).sort().map((k) => `${k}=${sources[k].sha}`).join('\n');

// Streams a file, reporting its bytes; `onText` gets the decoded text piece by piece.
async function download(url, progress, onText) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    progress(value.length);
    onText(decoder.decode(value, { stream: true }));
  }
  onText(decoder.decode());
}

async function fetchText(url, progress) {
  let text = '';
  await download(url, progress, (t) => { text += t; });
  return text;
}

// Downloads every source and builds what is stored; reports { loaded, total } bytes.
async function build(sources, update) {
  const total = Object.values(sources).reduce((n, s) => n + s.size, 0) || DICT_SIZE + FILES.diccionari[2];
  let loaded = 0;
  let last = 0;
  const progress = (n) => {
    loaded += n;
    const now = Date.now();
    if (now - last > 100) {
      last = now;
      status({ phase: 'download', loaded, total, update });
    }
  };
  status({ phase: 'download', loaded, total, update });
  const src = (key) => sources[`${FILES[key][0]}:${FILES[key][1]}`].url;
  const [exclusions, diacritics, reflexius, notes] = await Promise.all(
    ['exclusions', 'diacritics', 'reflexius', 'notes'].map((k) => fetchText(src(k), progress)),
  );
  const builder = new ConjBuilder(exclusions, diacritics);
  let rest = '';
  const lines = download(src('diccionari'), progress, (t) => {
    const text = rest + t;
    let i = 0;
    for (let j = text.indexOf('\n'); j >= 0; i = j + 1, j = text.indexOf('\n', i)) builder.line(text.slice(i, j));
    rest = text.slice(i);
  }).then(() => { if (rest) builder.line(rest); });
  const freq = fetchText(src('freq'), progress);
  const dictFiles = Object.keys(sources).filter((k) => k.startsWith(`dict:${DICT_DIR}`));
  const xml = new Map();
  const queue = [...dictFiles];
  const workers = [0, 1, 2].map(async () => {
    while (queue.length) {
      const k = queue.shift();
      xml.set(k, await fetchText(sources[k].url, progress));
    }
  });
  await Promise.all([lines, freq, ...workers]);
  status({ phase: 'build', update });

  const conj = builder.finish();
  const verbs = new Conjugator(conj.verbs, '', {});
  const name = (k) => k.slice(k.lastIndexOf('/') + 1);
  const dict = dictFiles
    .sort((a, b) => fileRank(name(a)) - fileRank(name(b)) || (name(a) < name(b) ? -1 : 1))
    .flatMap((k) => parseXml(xml.get(k), (v) => verbs.contains(v)));
  return { lex: conj.lex, lemmas: conj.lemmas, verbs: conj.verbs, reflexius, notes: JSON.parse(notes), freq: await freq, dict };
}

const KEYS = ['lex', 'lemmas', 'verbs', 'reflexius', 'notes', 'freq', 'dict'];
const JSON_KEYS = ['verbs', 'notes', 'dict'];

function open(stored) {
  const data = Object.fromEntries(KEYS.map((k) => [k, typeof stored[k] === 'string' && JSON_KEYS.includes(k) ? JSON.parse(stored[k]) : stored[k]]));
  const freq = new Map();
  for (const l of data.freq.split('\n')) {
    const k = l.lastIndexOf(', ');
    const n = Number(l.slice(k + 2).trim());
    if (k >= 0 && Number.isFinite(n)) freq.set(l.slice(0, k), n);
  }
  return new Search(
    new Lexicon(data.lex, data.lemmas),
    new Conjugator(data.verbs, data.reflexius, data.notes),
    new Dictionary(data.dict),
    freq,
  );
}

async function store(data, version) {
  await tx('readwrite', (s) => {
    for (const k of KEYS) s.put(typeof data[k] === 'string' ? data[k] : JSON.stringify(data[k]), k);
    s.put({ format: FORMAT, version, checked: Date.now() }, 'meta');
  });
}

function ready(s) {
  search = s;
  status({ phase: 'ready' });
  for (const m of waiting) answer(m);
  waiting = [];
}

async function update(sources, isUpdate) {
  building = true;
  try {
    const data = await build(sources, isUpdate);
    const s = open(data);
    await store(data, versionOf(sources));
    ready(s);
  } finally {
    building = false;
  }
}

async function start() {
  const meta = await get('meta').catch(() => null);
  const stored = meta?.format === FORMAT;
  if (stored) {
    status({ phase: 'open' });
    const data = {};
    await tx('readonly', (s) => { for (const k of KEYS) { const r = s.get(k); r.onsuccess = () => { data[k] = r.result; }; } });
    ready(open(data));
    if (Date.now() - meta.checked < CHECK_EVERY) return;
  }
  try {
    const sources = await latestSources();
    if (stored && versionOf(sources) === meta.version) {
      await tx('readwrite', (s) => s.put({ ...meta, checked: Date.now() }, 'meta'));
      return;
    }
    await update(sources, stored);
  } catch (e) {
    // An update that fails keeps the stored data; it is tried again on the next launch.
    if (stored) status({ phase: 'ready' });
    else status({ phase: 'error', message: String(e.message || e) });
  }
}

// ---------- Requests ----------

function answer({ id, op, q }) {
  try {
    const result = op === 'conjSearch' ? search.conjSearch(q) : op === 'conjVerb' ? search.conjVerb(q) : search.dictSearch(q);
    postMessage({ id, result });
  } catch (e) {
    postMessage({ id, error: String(e.message || e) });
  }
}

onmessage = (e) => {
  if (e.data.op === 'retry') {
    if (!search && !building) start();
    return;
  }
  if (search) answer(e.data);
  else waiting.push(e.data);
};

start();
