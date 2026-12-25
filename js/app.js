import { backGesture } from '../phone-ui/back.js';
import { tabHistory } from '../phone-ui/history.js';
import { searchBar } from '../phone-ui/search.js';
import { shell } from '../phone-ui/shell.js';
import { tabBar } from '../phone-ui/tabs.js';

const ICONS = {
  conj: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 9v12M13 13h4M13 17h4"/></svg>',
  dict: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/><path d="M8.5 7.5h7M8.5 11h5"/></svg>',
  corr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 16 7 5l4 11M4.5 12h5"/><path d="M13 15.5l3 3 6-7"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5 10-11"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="13" height="13" rx="2.5"/><path d="M16 8V5.5A2.5 2.5 0 0 0 13.5 3h-8A2.5 2.5 0 0 0 3 5.5v8A2.5 2.5 0 0 0 5.5 16H8"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  none: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21M8 8.5l5 4m0-4-5 4"/></svg>',
  retry: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4.5h-4.5"/></svg>',
  spin: '<svg class="spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 3a9 9 0 1 0 9 9"/></svg>',
  speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  hide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-2.6 3.3M6.6 6.7C4.3 8.3 3 12 3 12s4 6 9 6a9 9 0 0 0 4.4-1.2"/></svg>',
};

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => s.trim().toLowerCase().replace(/[’ʼ`´]/g, "'").replace(/\s+/g, ' ');
// Notes and corrector messages may carry <i>/<b>/<suggestion>; everything else is escaped.
const richText = (s) => esc(s).replace(/&lt;(\/?)(i|b|suggestion)&gt;/g, (_, slash, tag) => `<${slash}${tag === 'suggestion' ? 'b' : tag}>`);
const gram = (g) => (g || '').replace(/_/g, ' ');

const store = JSON.parse(localStorage.getItem('catala') || '{}');
const state = {
  tab: store.tab || 'conj',
  corr: { text: '', ...store.corr },
  stacks: store.stacks || {},
};
const save = () => localStorage.setItem('catala', JSON.stringify(state));

// ---------- Data ----------

// Searches run in a worker that holds Softcatalà's data (see worker.js).
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const pending = new Map();
let nextId = 0;
worker.onmessage = (e) => {
  const d = e.data;
  if (d.status) return showStatus(d.status);
  const p = pending.get(d.id);
  if (!p) return;
  pending.delete(d.id);
  if (d.error) p.reject(new Error(d.error));
  else p.resolve(d.result);
};
function ask(op, q, signal) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    signal?.addEventListener('abort', () => {
      if (pending.delete(id)) reject(new DOMException('aborted', 'AbortError'));
    });
    worker.postMessage({ id, op, q });
  });
}
navigator.storage?.persist?.();

const load = document.createElement('div');
load.id = 'load';
load.hidden = true;
$('#screens').append(load);
const updateBar = document.createElement('div');
updateBar.id = 'update-bar';
updateBar.hidden = true;
document.body.append(updateBar);
let dataPhase = 'open';
let openTimer = setTimeout(() => { openTimer = null; showLoad(); }, 300);

function showStatus(st) {
  dataPhase = st.phase;
  if (st.update) {
    updateBar.hidden = false;
    updateBar.style.width = st.phase === 'download' ? `${(100 * st.loaded) / st.total}%` : '100%';
    return;
  }
  updateBar.hidden = true;
  if (st.phase === 'download') {
    const pct = Math.min(100, (100 * st.loaded) / st.total);
    load.innerHTML = `<div class="bar"><div style="width:${pct}%"></div></div><div class="num">${Math.floor(pct)}%</div>`;
  } else if (st.phase === 'build' || st.phase === 'open') {
    load.innerHTML = ICONS.spin;
  } else if (st.phase === 'error') {
    load.innerHTML = `<div class="num">${esc(st.message)}</div><button type="button" class="ibtn" id="retry" aria-label="Torna-ho a provar">${ICONS.retry}</button>`;
    $('#retry', load).addEventListener('click', () => {
      load.innerHTML = ICONS.spin;
      worker.postMessage({ op: 'retry' });
    });
  }
  showLoad();
}
function showLoad() {
  load.hidden = dataPhase === 'ready' || (dataPhase === 'open' && openTimer !== null) || state.tab === 'corr';
  if (dataPhase === 'open' && !load.innerHTML) load.innerHTML = ICONS.spin;
}

shell();

const screens = { conj: $('#conj'), dict: $('#dict'), corr: $('#corr') };
const emptyView = () => `<div class="empty">${ICONS.none}</div>`;
const spinner = () => `<div class="empty">${ICONS.spin}</div>`;
const errorView = (e) => `<div class="error">${esc(e.message)}</div>`;

// ---------- Page stacks ----------

// The history keeps a trail of pages per tab. A page is a layer with its own scroller. Pages below
// the top one stay in the DOM, hidden, so going back is instant and keeps their scroll position.
// Pages restored from storage are only built when they are first shown.
class Stack {
  constructor(name, render, onShow = () => {}) {
    this.name = name;
    this.layer = $('.pages', screens[name]);
    this.render = render;
    this.onShow = onShow;
  }

  get entries() { return history.trail(this.name); }
  get top() { return this.entries.at(-1); }

  page(entry) {
    if (!entry.el) {
      const el = document.createElement('div');
      el.className = 'page';
      el.hidden = true;
      el.innerHTML = '<div class="scroll"><div class="content"></div></div>';
      this.layer.append(el);
      entry.el = el;
      entry.content = $('.content', el);
      this.render(entry);
    }
    return entry.el;
  }

  show() {
    for (const e of this.entries) if (e.el) e.el.hidden = e !== this.top;
    this.page(this.top).hidden = false;
    this.persist();
    this.onShow(this.top);
  }

  persist() {
    if (this.name === 'corr') return;
    state.stacks[this.name] = this.entries.slice(-30).map(({ kind, q, inf, live }) => ({ kind, q, inf, live }));
    save();
  }

  drop(entry) {
    entry.ctl?.abort();
    entry.el?.remove();
  }

  // `slide`: the page comes in from the right; not for results that change while typing.
  push(entry, { slide = false } = {}) {
    pages.finish();
    const under = this.top;
    history.push(entry, this.name);
    if (!slide || history.tab !== this.name) { this.show(); return; }
    this.page(entry).hidden = false;
    this.persist();
    this.onShow(entry);
    pages.enter(entry.el, this.page(under), () => this.show());
  }

  replace(entry) {
    pages.finish();
    this.drop(this.top);
    history.replace(entry, this.name);
    this.show();
  }

  back() {
    pages.finish();
    const left = this.top;
    if (!history.pop(1, this.name)) return;
    this.drop(left);
    this.show();
  }
}

const scrollerOf = (entry) => $('.scroll', entry.el);

// ---------- Tabs ----------

// Softcatalà's names for its three tools.
const TAB_NAMES = { conj: 'Conjugador', dict: 'Diccionari', corr: 'Corrector' };

const tabs = tabBar($('#tabs'), Object.entries(TAB_NAMES).map(([id, label]) => ({ id, label, icon: ICONS[id] })), (id) => {
  if (state.tab !== id) { showTab(id); return; }
  const scroller = scrollerOf(stacks[id].top);
  if (scroller.scrollTop > 0) scroller.scrollTo({ top: 0, behavior: 'smooth' });
  else bars[id]?.open();
});

function showTab(tab) {
  queueMicrotask(showLoad);
  pages.finish();
  history.select(tab);
  state.tab = tab;
  save();
  for (const [name, el] of Object.entries(screens)) el.hidden = name !== tab;
  tabs.select(tab);
  closeSheet();
}

// ---------- Speech ----------

const sayButton = (text, lang) => `<button type="button" class="ibtn say" data-say="${esc(text)}" data-lang="${lang}" aria-label="Escolta">${ICONS.speaker}</button>`;
const player = new Audio();
let speaking = null;
const stopSpeaking = () => { speaking?.classList.remove('speaking'); speaking = null; };
player.addEventListener('ended', stopSpeaking);
player.addEventListener('error', stopSpeaking);
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-say]');
  if (!el) return;
  player.pause();
  stopSpeaking();
  player.src = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${el.dataset.lang}&q=${encodeURIComponent(el.dataset.say)}`;
  player.play().catch(stopSpeaking);
  speaking = el;
  el.classList.add('speaking');
});

// ---------- Search bars ----------

function searchIn(screen, onInput, onSubmit) {
  const bar = searchBar({ label: 'Cerca', clearLabel: 'Esborra', onInput, onSubmit });
  screen.append(bar.el);
  return bar;
}

// Typing refines the page it started on (a live search page); after a search is submitted or
// another page is opened, typing starts a new page, so back returns to what was there before.
function typed(stack, q) {
  const entry = { kind: 'search', q, live: true };
  if (stack.top.kind === 'search' && stack.top.live) stack.replace(entry);
  else stack.push(entry);
}

// ---------- Conjugator ----------

const conjBar = searchIn(screens.conj, (q) => typed(conjStack, q), (q) => conjSubmit(q));

function renderConj(entry) {
  if (entry.kind === 'verb') loadVerb(entry);
  else loadConjResults(entry);
}

function loadConjResults(entry) {
  if (!norm(entry.q)) { entry.results = Promise.resolve(null); return; }
  entry.ctl = new AbortController();
  entry.results = ask('conjSearch', entry.q, entry.ctl.signal).then(
    (r) => { renderConjResults(entry, r); return r; },
    (e) => { if (e.name !== 'AbortError') entry.content.innerHTML = errorView(e); return null; },
  );
}

async function conjSubmit(q) {
  if (!norm(q)) return;
  let entry = conjStack.top;
  if (entry.kind !== 'search' || entry.q !== q) {
    typed(conjStack, q);
    entry = conjStack.top;
  }
  entry.live = false;
  conjStack.persist();
  const r = await entry.results;
  if (!r || conjStack.top !== entry) return;
  const first = r.cat[0]?.conj ?? r.eng[0]?.senses.flatMap((s) => s.cats).find((c) => c.conj)?.conj;
  const total = r.cat.length + r.eng.reduce((n, g) => n + g.senses.length, 0);
  if (first && (r.cat.length > 0 || total === 1)) openVerb(first, q);
}

function renderConjResults(entry, r) {
  const q = entry.q;
  let html = '';
  if (r.cat.length) {
    html += '<div class="rows ui-list plain">';
    for (const c of r.cat) {
      const sub = norm(c.form) !== norm(c.title) ? `<span class="sub">${esc(c.form)}</span>` : '';
      html += `<button type="button" class="row" data-conj="${esc(c.conj)}"><span class="main">${esc(c.title)}</span>${sub}<span class="go">${ICONS.right}</span></button>`;
    }
    html += '</div>';
  }
  for (const g of r.eng) {
    html += `<div class="headword"><h2 class="eng">to ${esc(g.key)}</h2>${g.typed ? '' : `<span class="via">← ${esc(q.trim())}</span>`}</div>`;
    for (const s of g.senses) {
      const meta = [s.eng !== `to ${g.key}` ? esc(s.eng) : '', esc(gram(s.grammar)), esc(s.tags), s.area ? `<i>${esc(s.area)}</i>` : '']
        .filter(Boolean).join(' · ') + (s.also.length ? ` <span class="also">= ${s.also.map(esc).join(', ')}</span>` : '');
      html += `<div class="sense">${meta ? `<div class="meta">${meta}</div>` : ''}<div class="chips">`;
      for (const c of s.cats) {
        const tags = c.tags ? `<small>${esc(c.tags)}</small>` : '';
        html += c.conj
          ? `<button type="button" class="chip cat" data-conj="${esc(c.conj)}">${esc(c.text)}${tags}</button>`
          : `<span class="chip">${esc(c.text)}${tags}</span>`;
      }
      html += '</div></div>';
    }
  }
  if (r.more.length) {
    html += '<div class="chips">';
    for (const m of r.more) {
      html += m.conj
        ? `<button type="button" class="chip cat" data-conj="${esc(m.conj)}">${esc(m.text)}</button>`
        : `<button type="button" class="chip eng" data-q="${esc(m.text)}">${esc(m.text)}</button>`;
    }
    html += '</div>';
  }
  entry.content.innerHTML = html || emptyView();
}

screens.conj.addEventListener('click', (e) => {
  const t = e.target.closest('.page [data-conj], .page [data-q], .page [data-mode]');
  if (!t) return;
  if (t.dataset.conj) openVerb(t.dataset.conj, conjStack.top.q);
  else if (t.dataset.q) conjStack.push({ kind: 'search', q: t.dataset.q, live: false }, { slide: true });
  else if (t.dataset.mode) {
    const page = t.closest('.page');
    const target = $(`[data-mode-title="${t.dataset.mode}"]`, page);
    const scroller = $('.scroll', page);
    scroller.scrollTo({ top: target.offsetTop - $('.content', page).offsetTop + 4, behavior: 'smooth' });
  }
});

function openVerb(inf, q = '') {
  conjBar.input.blur();
  conjStack.push({ kind: 'verb', inf, q }, { slide: true });
}

async function loadVerb(entry) {
  entry.content.innerHTML = spinner();
  entry.ctl = new AbortController();
  try {
    const verb = await ask('conjVerb', entry.inf, entry.ctl.signal);
    if (!verb) throw new Error('404');
    renderVerb(entry, verb);
  } catch (e) {
    if (e.name !== 'AbortError') entry.content.innerHTML = errorView(e);
  }
}

function highlighter(typedText) {
  const q = norm(typedText || '').replace(/^to /, '');
  if (!q || q.includes(' ')) return (s) => esc(s);
  return (s) => esc(s).replace(/[^\s/(),]+/gu, (w) => (w.toLowerCase() === q ? `<mark>${w}</mark>` : w));
}

function renderVerb(entry, v) {
  const hl = highlighter(entry.q);
  const form = (f) => `${hl(f.w)}${f.v ? ` <span class="v">(${esc(f.v)})</span>` : ''}`;
  let html = `<div class="verb-head"><div class="say-row"><h1>${esc(v.title)}</h1>${sayButton(v.title, 'ca')}</div>`;
  if (v.eng.length) {
    const shown = v.eng.slice(0, 10);
    html += `<div class="glosses">${shown.map((g) => `<span>${esc(g.eng)}${g.cat !== v.title && g.cat !== v.infinitive ? ` <small>(${esc(g.cat)})</small>` : ''}</span>`).join('')}</div>`;
  }
  html += '</div>';
  if (v.note) html += `<div class="note">${richText(v.note)}</div>`;

  const modes = [];
  for (const t of v.tenses) {
    let m = modes.find((x) => x.name === t.mode);
    if (!m) modes.push((m = { name: t.mode, tenses: [] }));
    m.tenses.push(t);
  }
  html += `<div class="modes">${modes.map((m, i) => `<button type="button" data-mode="${i}">${esc(m.name)}</button>`).join('')}</div>`;
  modes.forEach((m, i) => {
    html += `<h2 class="mode-title" data-mode-title="${i}">${esc(m.name)}</h2><div class="tenses">`;
    for (const t of m.tenses) {
      const long = t.rows.some((r) => r.reduce((n, f) => n + f.w.length + (f.v?.length ?? 0), 0) > 24);
      html += `<div class="tense${long ? ' wide' : ''}"><h3>${esc(t.tense)}</h3><ol>`;
      for (const r of t.rows) {
        const plain = r.filter((f) => !f.v);
        const say = (plain.length ? plain : r).map((f) => f.w.replace(/\s*\/\s*/g, ', ')).join(', ');
        html += r.length ? `<li data-say="${esc(say)}" data-lang="ca">${r.map(form).join(', ')}</li>` : '<li></li>';
      }
      html += '</ol></div>';
    }
    html += '</div>';
  });
  entry.content.innerHTML = html;
  const mark = $('mark', entry.content);
  if (mark && !entry.el.hidden) {
    const scroller = scrollerOf(entry);
    const top = mark.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    if (top > scroller.clientHeight * 0.6) scroller.scrollTop = top - scroller.clientHeight * 0.35;
  }
}

// ---------- Dictionary ----------

const dictBar = searchIn(screens.dict, (q) => typed(dictStack, q), (q) => dictSubmit(q));

function dictSubmit(q) {
  if (dictStack.top.q !== q) typed(dictStack, q);
  dictStack.top.live = false;
  dictStack.persist();
}

async function renderDictPage(entry) {
  if (!norm(entry.q)) return;
  entry.ctl = new AbortController();
  try {
    renderDict(entry, await ask('dictSearch', entry.q, entry.ctl.signal));
  } catch (e) {
    if (e.name !== 'AbortError') entry.content.innerHTML = errorView(e);
  }
}

function termInfo(t) {
  const bits = [];
  if (t.class && t.class !== 'v') bits.push(t.class);
  if (t.grammar) bits.push(gram(t.grammar));
  if (t.tags) bits.push(t.tags);
  return bits;
}

function renderTerm(t, side) {
  const extra = [];
  if (t.before) extra.push(`${t.before} …`);
  if (t.after) extra.push(`… ${t.after}`);
  const info = [...termInfo(t), ...extra].map(esc).join(' · ');
  const text = `<b>${esc(t.text)}${t.feminine ? `, ${esc(t.feminine)}` : ''}</b>${info ? ` <small>${info}</small>` : ''}`;
  if (side === 'cat' && t.conj) return `<span class="t cat"><button type="button" data-conj="${esc(t.conj)}">${text}</button></span>`;
  return `<span class="t ${side}"><button type="button" data-q="${esc(t.text.replace(/^to /, ''))}" style="text-decoration:none">${text}</button></span>`;
}

function renderDict(entry, r) {
  const q = entry.q;
  let html = '';
  for (const g of r.groups) {
    const side = g.side;
    const other = side === 'eng' ? 'cat' : 'eng';
    const first = g.entries[0];
    const hitTerm = first[side][first.hit];
    const key = side === 'eng' && hitTerm.class === 'v' ? `to ${g.key}` : g.key;
    const ipa = side === 'eng' && (hitTerm.ipa_uk || hitTerm.ipa_us)
      ? `<span class="ipa">/${esc(hitTerm.ipa_uk || hitTerm.ipa_us)}/${hitTerm.ipa_us && hitTerm.ipa_us !== hitTerm.ipa_uk && hitTerm.ipa_uk ? ` · US /${esc(hitTerm.ipa_us)}/` : ''}</span>`
      : '';
    const via = g.how !== 'exact' ? `<span class="via">← ${esc(q.trim())}</span>` : '';
    html += `<div class="headword"><h2 class="${side}">${esc(key)}</h2>${sayButton(key, side === 'eng' ? 'en' : 'ca')}${ipa}${via}</div>`;
    for (const e of g.entries) {
      const hit = e[side][e.hit];
      const meta = [hit.class === 'v' ? 'v' : '', ...termInfo(hit), hit.remark].filter(Boolean).map(esc);
      if (e.area) meta.push(`<span class="area">${esc(e.area)}</span>`);
      const also = e[side].filter((_, i) => i !== e.hit).map((t) => `<b>${esc(t.text)}</b>`);
      html += '<div class="entry">';
      if (meta.length) html += `<div class="meta">${meta.join(' · ')}</div>`;
      if (also.length) html += `<div class="also ${side}">= ${also.join(', ')}</div>`;
      html += `<div class="tr">${e[other].map((t) => renderTerm(t, other)).join('')}</div>`;
      const def = side === 'eng' ? e.def_eng || e.def_cat : e.def_cat || e.def_eng;
      if (def) html += `<div class="def">${esc(def)}</div>`;
      for (const x of (e.examples || []).slice(0, 2)) {
        html += `<div class="ex"><div class="e">${esc(x.eng)}</div><div class="c">${esc(x.cat)}</div></div>`;
      }
      html += '</div>';
    }
  }
  if (r.more.length) {
    html += `<div class="chips">${r.more.map((m) => `<button type="button" class="chip ${m.side}" data-q="${esc(m.text)}">${esc(m.text)}</button>`).join('')}</div>`;
  }
  entry.content.innerHTML = html || emptyView();
}

screens.dict.addEventListener('click', (e) => {
  const t = e.target.closest('.page [data-conj], .page [data-q]');
  if (!t) return;
  if (t.dataset.conj) {
    showTab('conj');
    openVerb(t.dataset.conj);
  } else {
    dictStack.push({ kind: 'search', q: t.dataset.q, live: false }, { slide: true });
  }
});

// ---------- Corrector ----------

// The corrector's trail is the text being edited, and above it the checked text with its
// marks; going back from the marks returns to editing.
const corrText = document.createElement('textarea');
corrText.id = 'corr-text';
for (const [k, v] of Object.entries({ autocomplete: 'off', autocorrect: 'off', autocapitalize: 'sentences', spellcheck: 'false' })) corrText.setAttribute(k, v);
const corrView = document.createElement('div');
corrView.id = 'corr-view';
const corrGo = $('#corr-go');
const corrCount = $('#corr-count');
const sheet = $('#sheet');
let matches = [];
let checking = false;
$('#corr-copy').innerHTML = ICONS.copy;
$('#corr-copy').setAttribute('aria-label', 'Copia');

function renderCorr(entry) {
  entry.content.append(entry.kind === 'view' ? corrView : corrText);
}

function corrShown(entry) {
  corrGo.innerHTML = entry.kind === 'view' ? ICONS.edit : ICONS.check;
  corrGo.setAttribute('aria-label', entry.kind === 'view' ? 'Edita' : 'Corregeix');
  if (entry.kind !== 'view') {
    closeSheet();
    corrCount.textContent = '';
    corrCount.className = '';
  }
}

corrText.addEventListener('input', () => {
  state.corr.text = corrText.value;
  save();
});

function editText() {
  corrStack.back();
  corrText.focus();
}

corrGo.addEventListener('click', () => {
  if (corrStack.top.kind === 'view') editText();
  else check();
});

$('#corr-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(state.corr.text);
    flash($('#corr-copy'));
  } catch {
    if (corrStack.top.kind !== 'view') corrText.select();
  }
});

function flash(el) {
  el.style.color = 'var(--accent)';
  setTimeout(() => { el.style.color = ''; }, 700);
}

async function check() {
  const text = state.corr.text;
  if (!text.trim() || checking) return;
  corrText.blur();
  checking = true;
  corrCount.className = '';
  corrCount.innerHTML = ICONS.spin;
  try {
    // The public LanguageTool server, with the options Softcatalà's corrector page sends for
    // standard (central) Catalan.
    const r = await fetch('https://api.languagetool.org/v2/check', {
      method: 'POST',
      body: new URLSearchParams({
        language: 'ca-ES',
        text,
        level: 'picky',
        allowIncompleteResults: 'true',
        disabledRules: 'ESPAI_FI,ADVERBIS_MENT,TOO_LONG_SENTENCE,WHITESPACE_RULE',
      }),
    });
    if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
    const data = await r.json();
    if (state.corr.text !== text) return;
    matches = data.matches.map((m) => ({
      offset: m.offset, length: m.length, message: m.message, short: m.shortMessage,
      replacements: m.replacements.map((x) => x.value).slice(0, 8),
      type: m.rule.issueType, rule: m.rule.id,
    }));
    if (corrStack.top.kind !== 'view') corrStack.push({ kind: 'view' }, { slide: true });
    renderMarks();
  } catch (e) {
    corrCount.textContent = '!';
    corrCount.className = '';
    console.error(e);
  } finally {
    checking = false;
  }
}

const markClass = (m) => (m.type === 'misspelling' ? 'typo' : ['style', 'typographical', 'uncategorized', 'whitespace'].includes(m.type) ? 'style' : 'grammar');

function renderMarks() {
  const text = state.corr.text;
  // Offsets from LanguageTool count UTF-16 code units, like JS string indices.
  let html = '';
  let pos = 0;
  matches.forEach((m, i) => {
    if (m.offset < pos) return;
    html += esc(text.slice(pos, m.offset));
    html += `<mark class="${markClass(m)}" data-i="${i}">${esc(text.slice(m.offset, m.offset + m.length)) || '&nbsp;'}</mark>`;
    pos = m.offset + m.length;
  });
  html += esc(text.slice(pos));
  corrView.innerHTML = `${html}\n`;
  if (matches.length) {
    corrCount.textContent = String(matches.length);
    corrCount.className = '';
  } else {
    corrCount.innerHTML = ICONS.check;
    corrCount.className = 'ok';
  }
}

corrView.addEventListener('click', (e) => {
  const mark = e.target.closest('mark');
  if (mark) openMatch(Number(mark.dataset.i), mark);
  else editText();
});

function openMatch(i, markEl) {
  const m = matches[i];
  const text = state.corr.text;
  for (const el of corrView.querySelectorAll('mark.sel')) el.classList.remove('sel');
  markEl.classList.add('sel');
  const before = text.slice(Math.max(0, m.offset - 30), m.offset).replace(/^\S*\s/, '');
  const after = text.slice(m.offset + m.length, m.offset + m.length + 30).replace(/\s\S*$/, '');
  sheet.innerHTML = `<div class="msg">${richText(m.message)}</div>
    <div class="ctx">…${esc(before)}<mark>${esc(text.slice(m.offset, m.offset + m.length))}</mark>${esc(after)}…</div>
    <div class="reps">${m.replacements.map((r, j) => `<button type="button" data-j="${j}">${esc(r) || '&nbsp;'}</button>`).join('')}</div>
    <div class="acts"><span></span><button type="button" class="ibtn" data-ignore aria-label="Amaga">${ICONS.hide}</button></div>`;
  sheet.hidden = false;
  let scrim = $('#scrim');
  if (!scrim) {
    scrim = document.createElement('div');
    scrim.id = 'scrim';
    scrim.addEventListener('click', closeSheet);
    document.body.append(scrim);
  }
  sheet.onclick = (e) => {
    const rep = e.target.closest('[data-j]');
    if (rep) {
      const value = m.replacements[Number(rep.dataset.j)];
      state.corr.text = text.slice(0, m.offset) + value + text.slice(m.offset + m.length);
      corrText.value = state.corr.text;
      save();
      const delta = value.length - m.length;
      matches = matches.filter((x) => x !== m).map((x) => (x.offset > m.offset ? { ...x, offset: x.offset + delta } : x));
      closeSheet();
      renderMarks();
      return;
    }
    if (e.target.closest('[data-ignore]')) {
      matches = matches.filter((x) => x !== m);
      closeSheet();
      renderMarks();
    }
  };
}

function closeSheet() {
  sheet.hidden = true;
  $('#scrim')?.remove();
  for (const el of corrView.querySelectorAll('mark.sel')) el.classList.remove('sel');
}

// ---------- Start ----------

const restore = (name) => {
  const saved = (state.stacks[name] || []).filter((e) => e.kind === 'search' || (e.kind === 'verb' && e.inf));
  return saved.length ? saved : [{ kind: 'search', q: '', live: true }];
};
// While typing, the field already holds the text (and maybe more, typed since).
const syncBar = (bar) => (top) => { if (document.activeElement !== bar.input) bar.set(top.q || ''); };
const bars = { conj: conjBar, dict: dictBar };
const history = tabHistory({ conj: restore('conj'), dict: restore('dict'), corr: [{ kind: 'edit' }] }, state.tab);
const conjStack = new Stack('conj', renderConj, syncBar(conjBar));
const dictStack = new Stack('dict', renderDictPage, syncBar(dictBar));
const corrStack = new Stack('corr', renderCorr, corrShown);
const stacks = { conj: conjStack, dict: dictStack, corr: corrStack };
const pages = backGesture({
  stage: $('#screens'),
  history,
  allowed: () => sheet.hidden,
  anywhere: true,
  begin() {
    const stack = stacks[history.tab];
    const left = history.current;
    const under = stack.page(history.previous);
    under.hidden = false;
    return { over: left.el, under, stack, left };
  },
  end({ stack, left }, went) {
    if (went) stack.drop(left);
    stack.show();
  },
});

corrText.value = state.corr.text;
for (const s of Object.values(stacks)) s.show();
showTab(state.tab);
