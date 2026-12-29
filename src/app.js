import { createRoundtable } from './roundtable.js';
import { createReadingTools } from './reading-tools.js';
import { createSystems } from './systems.js';
import { createConcepts, conceptLinks } from './concepts.js';
import { createDepth, gapOf } from './depth.js';
import { createAtlas } from './atlas.js';
import { createGuides } from './guides.js';
import { createDialogue } from './dialogue.js';
import { createSyncPanel } from './sync.js';
import { createRecall } from './recall.js';
import { examine, describeClaim } from './claims.js';
import { comparison } from './comparison.js';
import { destination } from './entry.js';
import { createStudy } from './study.js';
import { createOverview, groupArguments } from './overview.js';
import {
  originalPane,
  revealSelection,
  classify,
  makeSourceMap,
  activeRun,
  nearbyReadings,
} from './reading-map.js';
import { createLearning } from './learning.js';
import passages from '../data/passages.json';
import { makeReader } from './interpret.js';
import { createJournal } from './journal.js';
import { corpusPage } from './corpus.js';
import { workbench } from './workbench.js';
import connections from '../data/connections.json';
import catalog from '../data/catalog.json';
import debates from '../data/debates.json';
import cover from '../assets/academy.webp';
import { makeIndex, fold, exportArgdown } from './search.js';
import { evidenceCheck } from './reasoning.js';

const { people, books, views } = catalog;
const byId = (rows) => new Map(rows.map((x) => [x.id, x]));
const lookup = {
  people: byId(people),
  books: byId(books),
  views: byId(views),
  topics: byId(debates),
};
const searchIndex = makeIndex(catalog, debates);
const reader = makeReader(searchIndex, catalog, debates, passages);
const main = document.querySelector('main');
const announce = document.getElementById('announcement');
const state = {
  input: '',
  draft: '',
  intent: 'auto',
  pane: 'source',
  pendingAnalysis: false,
  query: '',
  node: 0,
  jump: false,
  report: null,
  selection: 0,
  overview: false,
  depth: false,
  resumeOverview: false,
  overviewFilter: 'all',
  overviewQuery: '',
  sourceMap: null,
  sourceOffset: null,
  searchError: '',
  ticket: 0,
  lists: Object.fromEntries(
    ['thinkers', 'ideas', 'books'].map((kind) => [
      kind,
      { term: '', filter: '全部', group: '', page: 1 },
    ]),
  ),
  topicChoices: new Map(),
  matchChoices: new Map(),
};
const h = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
const url = (kind, id) => '#/' + kind + (id ? '/' + encodeURIComponent(id) : '');
const link = (kind, id, text, cls = 'text-link') =>
  '<a class="' + cls + '" href="' + url(kind, id) + '">' + h(text) + '</a>';
const ext = (href, label) =>
  '<a class="text-link ext" href="' +
  h(href) +
  '" target="_blank" rel="noopener noreferrer">' +
  h(label) +
  '</a>';
const action = (id, text, cls = 'button') =>
  '<button class="' + cls + '" type="button" data-act="' + id + '">' + h(text) + '</button>';
const viewsByAuthor = new Map(),
  booksByAuthor = new Map(),
  viewsByBook = new Map();
function addTo(map, key, item) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(item);
}
for (const view of views) {
  addTo(viewsByAuthor, view.author, view);
  if (view.book) addTo(viewsByBook, view.book, view);
}
for (const book of books) {
  addTo(booksByAuthor, book.author, book);
  if (book.coauthor) addTo(booksByAuthor, book.coauthor, book);
}
const personViews = (id) => viewsByAuthor.get(id) ?? [];
const personBooks = (id) => booksByAuthor.get(id) ?? [];
const debatesByView = new Map();
for (const topic of debates) {
  const ids = new Set(
    topic.positions.flatMap((p) => [...p.support, ...p.oppose].map((e) => e.view)),
  );
  for (const id of ids) addTo(debatesByView, id, topic);
}
const topicsFor = (v) => debatesByView.get(v.id) ?? [];
const isNew = (v) => v.edition >= 3;
const isLatest = (v) => v.edition === 6;
const latestCount = views.filter(isLatest).length;
const ideaFilters = new Map([
  ['全部', ''],
  ['最新一辑', 'latest'],
  ['历次新增', 'new'],
  ['有同题对读', 'paired'],
]);
const ideaRoute = () => ideaFilters.get(state.lists.ideas.filter);
function syncIdeaFilter() {
  // Fragment navigation also works in the standalone file, where history APIs can be restricted.
  const hash = url('ideas', ideaRoute());
  if (location.hash !== hash) location.replace(hash);
  document.title = (ideaRoute() ? state.lists.ideas.filter : '') + '观点 · 哲思图谱';
}
const parts = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
const page = () => parts()[0] || 'explore';

const journal = createJournal({ h, link, lookup });
const study = createStudy({ lookup, h, journal, announce, main });
const { bookmark } = study;
const learning = createLearning({ h, link, lookup, journal, study });
const roundtable = createRoundtable({ main, h, lookup, state, reader });
const readingTools = createReadingTools({ main, h, state, reader, lookup, announce });
const systems = createSystems({ main, h, lookup });
const concepts = createConcepts({ main, h, lookup });
function conceptNav(ids) {
  const items = conceptLinks(ids).slice(0, 5);
  return items.length
    ? '<nav class="linked-concepts" aria-label="相关概念"><span>概念对读</span>' +
        items.map((item) => link('concepts', item.id, item.title)).join('') +
        '</nav>'
    : '';
}
const atlas = createAtlas({ h, catalog, topics: debates, main });
const guides = createGuides({ h, catalog, topics: debates, main, journal, bookmark });
const dialogue = createDialogue({
  main,
  h,
  reader,
  catalog,
  debates,
  state,
  lookup,
  selectedResult,
});
const recall = createRecall({
  main,
  h,
  study,
  journal,
  lookup,
  progress: learning.progress,
  guides: guides.progress,
});
study.extend(guides.progress, recall);
const sync = createSyncPanel({
  h,
  backup: () => study.serialize(learning.progress),
  restore: (raw) => study.merge(raw, learning.progress),
});
const depth = createDepth({ h, state, choiceAt, labelAt });
const overview = createOverview({ h, lookup, state, choiceAt, labelAt });
const lab = workbench({
  reader,
  lookup,
  state,
  h,
  link,
  ext,
  viewCitation,
  passages,
  journal,
  resultLabel,
});
const library = corpusPage({
  bookmark,
  h,
  link,
  ext,
  reader,
  catalog,
  debates,
  main,
  downloadText,
  state,
  lookup,
  topicsFor,
  topicItems,
  latestCount,
  analyzeText,
});
const corpusButton = (mode, label) =>
  '<button type="button" class="text-link search-corpus" data-search-corpus="' +
  mode +
  '">' +
  h(label) +
  '</button>';
const featured = ['nature', 'justice', 'machines'];
const examples = {
  passage:
    '他赚到了第一笔钱。可他还想赚更多。朋友都在买名表，他也想买一块。他说每天开心就是幸福，但我认为一时的快乐不等于生活得好。',
  nature: '人天生就有向善的萌芽。',
  justice: '贫富差距应该有利于最穷的人。',
  machines: '答对问题不等于理解。',
};
function collectionStats() {
  return `<p class="hero-meta">${link('thinkers', null, people.length + ' 位思想家', 'hero-stat')}<span>／</span>${link('ideas', null, views.length + ' 条观点', 'hero-stat')}<span>／</span>${link('books', null, books.length + ' 条书目', 'hero-stat')}</p>`;
}
function artwork() {
  return `<figure><img src="${cover}" alt="拉斐尔《雅典学院》局部，中央的柏拉图与亚里士多德边走边讨论" width="1277" height="920" fetchpriority="high"><figcaption>拉斐尔《雅典学院》局部，1511 年</figcaption></figure>`;
}
function editor(mode) {
  const explore = mode === 'explore',
    logic = mode === 'logic';
  const caption = explore
    ? '输入问题、书名、哲学家，或粘贴一段话。'
    : logic
      ? '粘贴原文，检查前提、结论和推理。'
      : '点选分析结果中的原句，比较哲学家的理由。';
  return `<form id="read-form" class="${explore ? 'single-entry' : ''}">
 <label for="passage">${caption}</label>
 <div class="entry-field">
 <textarea id="passage" rows="${explore ? 3 : 5}" aria-describedby="input-note" placeholder="${explore ? '例如，爱一个人就想拥有他吗？' : '写一句自己的判断，或贴入影评、随笔和对话……'}">${h(explore ? state.draft : state.input)}</textarea>
 <div class="form-actions">
 ${
   explore
     ? `<select id="entry-mode" aria-label="探索方式">${[
         ['auto', '自动识别'],
         ['analyze', '逐句分析'],
         ['search', '查中文观点'],
       ]
         .map(
           ([id, name]) =>
             `<option value="${id}" ${state.intent === id ? 'selected' : ''}>${name}</option>`,
         )
         .join('')}</select>`
     : ''
 }
 ${action('clear', '清空', 'quiet')}
 <button class="button primary" type="submit">${explore ? '开始探索' : logic ? '审查逻辑' : '分析文本'}<span aria-hidden="true">　→</span></button></div></div>
 <p id="input-note">默认在本机分析<span>Ctrl / ⌘ + 回车提交</span></p>
 <div id="search-feedback" role="status">${explore ? '' : h(state.searchError)}</div></form>`;
}
function explorePage() {
  const samples = ['爱是占有吗？', '弗洛姆', '《爱的艺术》'];
  return `<section class="hero front-door" aria-labelledby="hero-title">
 <div class="hero-copy">${collectionStats()}<h1 id="hero-title">今天，你在思考什么？</h1>
 ${editor('explore')}
 <div class="quick-tries"><span>试一试</span>${samples.map((x) => `<button type="button" data-try="${h(x)}">${h(x)}</button>`).join('')}<button type="button" data-example="passage">整段示例</button></div></div>
 ${artwork()}</section>
 <nav class="start-links" aria-label="查阅资料">${link('topics', null, '哲学辩论') + link('concepts', null, '概念图谱') + link('ideas', null, '观点索引') + link('corpus', null, '中文观点与原文') + link('logic', null, '逻辑审查') + link('passages', null, '原典选读')}</nav>
 <div id="rd-continue" hidden></div>
 <section class="today-question"><a href="#/topic/${debates[Math.floor(Date.now() / 86400000) % debates.length].id}"><span>每日一问</span><strong>${h(debates[Math.floor(Date.now() / 86400000) % debates.length].question)}</strong><b aria-hidden="true">↗</b></a></section>
 <a class="rt-home" href="#/roundtable"><span class="rt-mark" aria-hidden="true"><i></i><i></i><i></i></span><span><b>哲学圆桌 · 6 个视角</b><strong>爱情是本能，还是自由的选择？</strong></span><span aria-hidden="true">↗</span></a>
 ${guides.home()}
 ${learning.home()}
 <section class="explore-today"><div class="section-top"><h2>从一个问题读起</h2>${link('topics', null, '全部 ' + debates.length + ' 个问题 →')}</div>
 ${topicItems(['wealth', 'possession', 'freewill', 'recognition', 'guilt', 'solitude'].map((id) => lookup.topics.get(id)))}</section>`;
}
function desk(logic = false) {
  const samples = `<aside class="examples" aria-labelledby="examples-title"><p class="minor-title" id="examples-title">选一段试读</p>
    <button type="button" class="example-row" data-example="passage"><span class="category">整段示例</span><strong>赚得越多，就越快乐吗？</strong></button>
    ${featured
      .map((id) => {
        const t = lookup.topics.get(id);
        return `<button type="button" class="example-row" data-example="${id}"><span class="category">${h(t.field)}</span><strong>${h(t.question)}</strong></button>`;
      })
      .join('')}
    ${link('topics', null, '浏览全部 ' + debates.length + ' 个问题')}</aside>`;
  return `<section class="hero analysis-banner">
   <div class="hero-copy">${collectionStats()}<h1>${logic ? '逻辑审查' : '文本分析'}</h1><p>${logic ? '看清一句话如何从前提走向结论。' : '读原句，辨认判断，再比较支持、质疑与限定。'}</p></div>${artwork()}</section>
 <section id="desk" class="desk" aria-labelledby="desk-title"><div class="desk-grid"><div class="editor"><div class="editor-head">
 <h2 id="desk-title">${logic ? '输入文本' : '逐句对读'}</h2>${logic ? link('compare', null, '文本分析') : link('logic', null, '逻辑审查')}</div>${editor(logic ? 'logic' : 'compare')}</div>${samples}</div><div id="matches"></div></section>`;
}

function resetReadout() {
  roundtable.clear();
  dialogue.clear();
  state.sourceMap = null;
  state.sourceOffset = null;
  state.overview = false;
  state.resumeOverview = false;
  state.depth = false;
  state.resumeDepth = false;
  state.overviewQuery = '';
  state.overviewFilter = 'all';
  overview.clear();
}
function analyzeText(text) {
  state.input = text;
  state.ticket++;
  state.report = null;
  resetReadout();
  state.searchError = '';
  state.selection = 0;
  state.matchChoices.clear();
  state.pendingAnalysis = true;
  location.hash = '#/compare';
}
function exploreInput() {
  const text = document.getElementById('passage').value;
  state.draft = text;
  if (!text.trim()) {
    const input = document.getElementById('passage');
    input.setAttribute('aria-invalid', 'true');
    document.getElementById('search-feedback').textContent = '请输入内容，或选下面的示例试读。';
    input.focus();
    return;
  }
  const intent = state.intent;
  const target =
    intent === 'auto'
      ? destination(text, searchIndex)
      : intent === 'search'
        ? '#/corpus'
        : '#/compare';
  if (target === '#/compare') return analyzeText(text);
  if (target === '#/corpus') return library.open(text);
  location.hash = target;
}

function authorCard(p) {
  const vs = personViews(p.id);
  return (
    '<article class="catalog-card"><p class="catalog-meta">' +
    h(p.school) +
    '<span>' +
    h(p.dates) +
    '</span></p><h3>' +
    link('thinker', p.id, p.name, 'cover-link') +
    '</h3><p class="foreign" lang="en">' +
    h(p.latin) +
    '</p><p class="card-description">' +
    h(p.question) +
    '</p><p class="card-foot">' +
    vs
      .slice(0, 2)
      .map((v) => h(v.title))
      .join(' · ') +
    '</p>' +
    bookmark('thinker/' + p.id, true) +
    '</article>'
  );
}
function bookAuthors(book) {
  return [book.author, book.coauthor].filter(Boolean).map((id) => lookup.people.get(id));
}

function sourceLabel(person) {
  const site = new URL(person.reference).hostname;
  if (site === 'plato.stanford.edu') return '斯坦福哲学百科 · 英文';
  if (site === 'iep.utm.edu') return '互联网哲学百科 · 英文';
  if (site === 'en.wikipedia.org') return '英文维基百科';
  if (site === 'www.britannica.com') return '大英百科 · 英文';
  if (site === 'fromm-online.org') return '弗洛姆官方资料库 · 英文';
  return '延伸阅读 · ' + site.replace(/^www\./, '');
}

const directory = {
  thinkers: {
    title: '哲学家',
    unit: ' 位思想家',
    rows: people,
    label: '搜索人物、书名或观点',
    example: '例如：王阳明、正义论、现象学',
    intro: '从一道问题认识一位思想家，沿着观点、著作和思想关联继续读。',
    filters: ['全部', '古典', '中古', '近代', '现代'],
    card: authorCard,
  },
  ideas: {
    title: '观点',
    unit: ' 条观点',
    rows: views,
    label: '搜索观点、哲学家或关键词',
    example: '例如：无知之幕、存在先于本质、无为',
    intro:
      '最新一辑收录 ' +
      latestCount +
      ' 条。点开观点读解释和出处，或选「有同题对读」比较不同哲学家的理由。',
    filters: [...ideaFilters.keys()],
    card: ideaCard,
  },
  books: {
    title: '书架',
    unit: ' 条书目',
    rows: books,
    label: '搜索书名、作者或术语',
    example: '例如：利维坦、霍布斯、社会契约',
    intro: '查找著作、论文和传世残篇。书目注明相关作者和内容，合著也能从各位作者的页面找到。',
    filters: ['全部', '起步', '进阶', '深读'],
    card: bookCard,
  },
};
const pageSize = 24;
const groups = [...new Set(people.map((p) => p.group))];
const subject = (kind, item) => (kind === 'thinkers' ? item : lookup.people.get(item.author));
const namesOf = (p) => [p.name, p.latin, ...p.aliases, p.school, p.group];
const titlesOf = (row) => [row.title, row.original, ...(row.aliases ?? [])];
const searchable = (text) => fold(text).replace(/[^\p{L}\p{N}]/gu, '');
const indexes = new Map();
function directoryIndex(kind) {
  if (indexes.has(kind)) return indexes.get(kind);
  const index = directory[kind].rows.map((item) => {
    const p = subject(kind, item);
    const keys = namesOf(p);
    if (kind === 'thinkers') {
      keys.push(
        p.question,
        p.era,
        ...personBooks(p.id).flatMap(titlesOf),
        ...personViews(p.id).flatMap(titlesOf),
      );
    } else {
      keys.push(...titlesOf(item));
      if (kind === 'books') {
        if (item.coauthor) keys.push(...namesOf(lookup.people.get(item.coauthor)));
        keys.push(item.intro, item.date, ...(viewsByBook.get(item.id) ?? []).flatMap(titlesOf));
      } else {
        const book = lookup.books.get(item.book);
        if (book) keys.push(...titlesOf(book));
        keys.push(
          item.claim,
          item.reason,
          item.context,
          item.passage,
          ...topicsFor(item).flatMap((t) => [t.question, ...t.terms]),
        );
      }
    }
    return { item, group: p.group, labels: keys.filter(Boolean).map(searchable) };
  });
  indexes.set(kind, index);
  return index;
}

function bookCard(b) {
  return (
    '<article class="catalog-card book-card"><p class="catalog-meta">' +
    h(
      bookAuthors(b)
        .map((p) => p.name)
        .join('、'),
    ) +
    '<span>' +
    h(b.level) +
    '</span></p><h3>' +
    link('book', b.id, '《' + b.title + '》', 'cover-link') +
    '</h3>' +
    (b.original ? '<p class="foreign" lang="en">' + h(b.original) + '</p>' : '') +
    '<p class="card-description">' +
    h(b.intro) +
    '</p><p class="card-foot">' +
    h(b.date) +
    '</p>' +
    bookmark('book/' + b.id, true) +
    '</article>'
  );
}

function ideaCard(v) {
  const p = lookup.people.get(v.author);
  return (
    '<article class="catalog-card idea-card"><p class="catalog-meta">' +
    h(p.name) +
    (topicsFor(v).length ? '<span>同题对读</span>' : '') +
    '</p><h3>' +
    link('view', v.id, v.title, 'cover-link') +
    '</h3><p class="card-description">' +
    h(v.claim) +
    '</p><p class="card-foot">' +
    h(viewCitation(v)) +
    '</p>' +
    bookmark('view/' + v.id, true) +
    '</article>'
  );
}

function pagination(page, total) {
  const last = Math.ceil(total / pageSize);
  if (last < 2) return '';
  const firstVisible = Math.max(1, Math.min(page - 1, last - 2));
  const numbers = new Set([1, firstVisible, firstVisible + 1, firstVisible + 2, last]);
  const button = (n, label, disabled = false) =>
    '<button type="button" data-list-page="' +
    n +
    '"' +
    (disabled ? ' disabled' : '') +
    (n === page ? ' aria-current="page"' : '') +
    '>' +
    label +
    '</button>';
  let prev = 0;
  const links = [];
  for (const n of numbers) {
    if (n > last) continue;
    if (n > prev + 1) links.push('<span aria-hidden="true">…</span>');
    links.push(button(n, n));
    prev = n;
  }
  return (
    '<nav class="pager" aria-label="目录翻页">' +
    button(page - 1, '上一页', page === 1) +
    links.join('') +
    button(page + 1, '下一页', page === last) +
    '</nav>'
  );
}

function filteredSection(kind) {
  const cfg = state.lists[kind],
    info = directory[kind];
  const words = cfg.term.trim().split(/\s+/u).map(searchable).filter(Boolean);
  const filtered = directoryIndex(kind).filter(({ item, group, labels }) => {
    if (cfg.group && group !== cfg.group) return false;
    if (cfg.filter !== '全部') {
      if (cfg.filter === '最新一辑' && !isLatest(item)) return false;
      if (cfg.filter === '历次新增' && !isNew(item)) return false;
      if (cfg.filter === '有同题对读' && !topicsFor(item).length) return false;
      if (kind !== 'ideas' && cfg.filter !== (kind === 'books' ? item.level : item.era))
        return false;
    }
    return words.every((word) => labels.some((x) => x.includes(word)));
  });
  const total = filtered.length;
  const start = (cfg.page - 1) * pageSize;
  const results = filtered.slice(start, start + pageSize);
  const range = total > pageSize ? ' · 当前 ' + (start + 1) + '–' + (start + results.length) : '';
  const cards = results.length
    ? results.map(({ item }) => info.card(item)).join('')
    : '<div class="empty"><p>没有匹配的条目。</p>' +
      action('reset-list', '清除筛选', 'text-link') +
      '</div>';
  return (
    '<p class="counts" id="list-count" role="status" tabindex="-1">' +
    total +
    info.unit +
    range +
    '</p>' +
    '<div id="catalog-cards" class="catalog-grid">' +
    cards +
    '</div>' +
    pagination(cfg.page, total)
  );
}

function catalogPage(kind) {
  const info = directory[kind],
    cfg = state.lists[kind];
  const options = groups
    .map(
      (group) =>
        '<option' + (group === cfg.group ? ' selected' : '') + '>' + h(group) + '</option>',
    )
    .join('');
  const filters = info.filters
    .map(
      (f) =>
        '<button type="button" data-filter="' +
        h(f) +
        '" aria-pressed="' +
        (f === cfg.filter) +
        '">' +
        h(f) +
        '</button>',
    )
    .join('');
  return (
    '<section class="list-page"><div class="page-heading"><p class="overline">' +
    info.rows.length +
    info.unit +
    '</p><h1>' +
    info.title +
    '</h1><p class="intro">' +
    info.intro +
    '</p></div>' +
    (kind === 'books'
      ? '<div class="catalog-extra">' +
        link('passages', null, '查阅 ' + passages.length + ' 则原典选段') +
        '</div>'
      : '') +
    '<div class="catalog-tools"><label class="search-label"><span>' +
    info.label +
    '</span><input id="catalog-search" type="search" value="' +
    h(cfg.term) +
    '" placeholder="' +
    info.example +
    '"></label>' +
    '<label class="search-label group-label"><span>思想脉络</span><select id="catalog-group"><option value="">全部脉络</option>' +
    options +
    '</select></label>' +
    '<div class="chips" role="group" aria-label="' +
    { books: '阅读难度', thinkers: '时代', ideas: '观点范围' }[kind] +
    '">' +
    filters +
    '</div></div>' +
    '<div id="directory-results">' +
    filteredSection(kind) +
    '</div></section>'
  );
}
function topicItems(rows, view) {
  return (
    '<div class="topic-list">' +
    rows
      .map(
        (t) =>
          '<a href="' +
          (view ? comparison(t, view).href : url('topic', t.id)) +
          '"><span class="category">' +
          h(t.field) +
          '</span><strong>' +
          h(t.question) +
          '</strong></a>',
      )
      .join('') +
    '</div>'
  );
}
function topicIndex() {
  return (
    '<section class="list-page"><div class="page-heading"><p class="overline">' +
    debates.length +
    ' 个问题 · ' +
    debates.length * 2 +
    ' 项主张</p><h1>哲学辩论</h1><p class="intro">提出一个问题，或写下你的判断。选择相近的议题，比较双方的理由和适用范围。</p></div>' +
    link('roundtable', null, '进入哲学圆桌，挑选参与者 →') +
    lab.searchBox() +
    '<div class="topics-header"><h2>全部议题</h2>' +
    link('passages', null, '浏览原典选段') +
    '</div>' +
    topicItems(debates) +
    '</section>'
  );
}
function crumb(kind, label) {
  return '<nav class="crumb" aria-label="当前位置">' + link(kind, null, label) + '</nav>';
}
function detailBlock(label, text) {
  return '<div class="detail-block"><h2>' + h(label) + '</h2><p>' + h(text) + '</p></div>';
}
function viewCitation(view) {
  const book = lookup.books.get(view.book);
  const pieces = book ? ['《' + book.title + '》'] : [];
  if (view.passage) pieces.push(view.passage);
  return pieces.join(' · ') || lookup.people.get(view.author).start;
}

function viewSummary(v) {
  return (
    '<article class="view-summary"><h3>' +
    link('view', v.id, v.title, 'cover-link') +
    (isNew(v) ? '<span class="new-label">新增</span>' : '') +
    '</h3><p>' +
    h(v.claim) +
    '</p><small>' +
    h(viewCitation(v)) +
    '</small>' +
    bookmark('view/' + v.id, true) +
    '</article>'
  );
}

function authorLinks(p) {
  const byRelation = { i: [], c: [], r: [] };
  for (const [a, b, type] of connections) {
    if (a !== p.id && b !== p.id) continue;
    const other = lookup.people.get(a === p.id ? b : a);
    byRelation[type].push(link('thinker', other.id, other.name));
  }
  const categories = { i: '影响线索', c: '批评与争论', r: '回应与讨论' };
  return (
    '<h2>思想关联</h2>' +
    Object.entries(byRelation)
      .map(([type, links]) =>
        links.length
          ? '<div class="network"><h3>' +
            categories[type] +
            '</h3><p>' +
            links.join('、') +
            '</p></div>'
          : '',
      )
      .join('') +
    '<p class="small-note">关联来自 The Philosophy Web。可沿链接比较两人的观点和阅读线索。</p>'
  );
}

function authorPage(p) {
  const nearby = relatedThinkers(p);
  const works = personBooks(p.id);
  const ideas = personViews(p.id);
  const debateLinks = nearby.length
    ? '<h2>同题对读</h2>' +
      nearby
        .map(
          ({ author, t }) =>
            '<div class="pairing">' +
            link('thinker', author.id, author.name, 'person-link') +
            link('topic', t.id, t.question) +
            '</div>',
        )
        .join('')
    : '';
  return (
    '<section class="detail-page">' +
    crumb('thinkers', '哲学家索引') +
    '<header class="detail-title"><p class="overline">' +
    h(p.school) +
    ' · ' +
    h(p.dates) +
    '</p><h1>' +
    h(p.name) +
    '</h1><p class="foreign large" lang="en">' +
    h(p.latin) +
    '</p><p class="lead-question">' +
    h(p.question) +
    '</p><p>' +
    h(p.intro) +
    '</p>' +
    '<div class="detail-actions">' +
    bookmark('thinker/' + p.id) +
    link('systems', p.id, '思想体系与研读路径') +
    link('atlas', p.id, '关系图谱与人物对比') +
    corpusButton('person', '在语料库查找这位哲学家') +
    '</div>' +
    '</header><div class="detail-layout"><div><h2>主要观点 <small>' +
    ideas.length +
    '</small></h2>' +
    '<div class="stack">' +
    ideas.map(viewSummary).join('') +
    '</div><h2>' +
    (works.length ? '从哪本书开始' : '从见证与研究读起') +
    '</h2><p class="start-reading">' +
    h(p.start) +
    '</p>' +
    (works.length ? '<div class="stack">' + works.map(bookCard).join('') + '</div>' : '') +
    '</div><aside class="aside-panel">' +
    debateLinks +
    (p.supplement ? '' : authorLinks(p)) +
    '<h2>延伸资料</h2>' +
    ext(p.reference, sourceLabel(p)) +
    '</aside></div></section>'
  );
}

function bookPage(b) {
  const author = lookup.people.get(b.author);
  const authors = bookAuthors(b);
  const cited = viewsByBook.get(b.id) ?? [];
  return (
    '<section class="detail-page">' +
    crumb('books', '全部书架') +
    '<header class="detail-title"><p class="overline">' +
    h(b.level) +
    ' · ' +
    h(b.date) +
    '</p><h1>《' +
    h(b.title) +
    '》</h1>' +
    (b.original ? '<p class="foreign large" lang="en">' + h(b.original) + '</p>' : '') +
    '<p class="byline">' +
    authors.map((p) => link('thinker', p.id, p.name)).join('、') +
    '</p><p>' +
    h(b.intro) +
    '</p>' +
    '<div class="detail-actions">' +
    bookmark('book/' + b.id) +
    guides.book(b.id) +
    corpusButton('book', '在语料库查找这部作品') +
    '</div>' +
    '</header>' +
    '<div class="detail-layout"><div>' +
    (b.first ? detailBlock('从这里读起', b.first) : '') +
    (b.ask ? detailBlock('带着问题读', b.ask) : '') +
    systems.book(b.id) +
    lab.byBook(b) +
    '<h2>书中的观点</h2><div class="stack">' +
    cited.map(viewSummary).join('') +
    '</div></div>' +
    '<aside class="aside-panel"><h2>版本与资料</h2>' +
    ext(b.url, b.source) +
    (author.reference !== b.url
      ? '<p>' + ext(author.reference, sourceLabel(author)) + '</p>'
      : '') +
    '<h2>作者</h2>' +
    authors.map((p) => '<p>' + link('thinker', p.id, p.name + '的观点与书目') + '</p>').join('') +
    '</aside></div></section>'
  );
}

function readingExample(view, related) {
  if (!related.length) return '';
  const topic = related[0];
  const { position, own, role, response, href } = comparison(topic, view);
  let reply = '';
  if (response) {
    const v = lookup.views.get(response.view),
      p = lookup.people.get(v.author);
    reply = `<p><b>另一种看法 · ${link('view', v.id, p.name)}</b>　${h(response.why)}</p>`;
  }
  return `<h2>参与对读</h2><section class="reading-example">
  <p class="category">以这个主张为例</p><h3>${h(position.claim)}</h3>
  <p><b>${h(role)}</b>　${h(own.why)}</p>${reply}
  <a class="text-link" href="${href}">对照完整论证 →</a>
  </section>${topicItems(related, view)}`;
}
function viewPage(v) {
  const p = lookup.people.get(v.author),
    book = lookup.books.get(v.book);
  const related = topicsFor(v);
  const citation = book
    ? link('book', book.id, '《' + book.title + '》', 'person-link') +
      (v.passage ? '<p>' + h(v.passage) + '</p>' : '') +
      '<p>' +
      ext(book.url, book.source) +
      '</p>'
    : '<p>' + h(v.passage || p.start) + '</p>';
  const additional = personViews(p.id).filter((item) => item.id !== v.id);
  return (
    '<section class="detail-page"><nav class="crumb" aria-label="当前位置">' +
    link('ideas', ideaRoute(), '观点索引') +
    ' / ' +
    link('thinker', p.id, p.name) +
    '</nav><header class="detail-title"><p class="overline">' +
    h(p.school) +
    '</p><h1>' +
    h(v.title) +
    '</h1>' +
    (v.original ? '<p class="foreign" lang="en">' + h(v.original) + '</p>' : '') +
    '<p class="lead-question">' +
    h(v.claim) +
    '</p>' +
    '<div class="detail-actions">' +
    bookmark('view/' + v.id) +
    corpusButton('view', '用这条观点查找语料') +
    '</div>' +
    '</header><div class="detail-layout"><div>' +
    detailBlock('怎样理解', v.reason) +
    conceptNav([v.id]) +
    lab.citation(v) +
    journal.form({ view: v.id }) +
    (v.context ? detailBlock('进一步读', v.context) : '') +
    (v.limit ? detailBlock('适用范围', v.limit) : '') +
    (v.ask ? detailBlock('想一想', v.ask) : '') +
    readingExample(v.id, related) +
    '</div><aside class="aside-panel"><h2>阅读线索</h2>' +
    citation +
    learning.lessonLink(v.id) +
    (v.reading ? '<p>' + ext(v.reading.url, v.reading.label) + '</p>' : '') +
    (book?.url !== p.reference ? '<p>' + ext(p.reference, sourceLabel(p)) + '</p>' : '') +
    (additional.length
      ? '<h2>这位作者的其他观点</h2>' +
        additional.map((item) => '<p>' + link('view', item.id, item.title) + '</p>').join('')
      : '') +
    '</aside></div></section>'
  );
}
function relatedThinkers(p) {
  const ownIds = new Set(personViews(p.id).map((v) => v.id)),
    pairings = new Map();
  for (const t of debates)
    for (const position of t.positions) {
      for (const [myLane, otherLane] of [
        [position.support, position.oppose],
        [position.oppose, position.support],
      ]) {
        if (!myLane.some((e) => ownIds.has(e.view))) continue;
        for (const e of otherLane) {
          const author = lookup.people.get(lookup.views.get(e.view).author);
          if (author.id !== p.id && !pairings.has(author.id))
            pairings.set(author.id, { author, t });
        }
      }
    }
  return [...pairings.values()].slice(0, 4);
}
function edgeCard(edge, stance) {
  const v = lookup.views.get(edge.view),
    p = lookup.people.get(v.author),
    b = lookup.books.get(v.book);
  const role =
    edge.part === '适用范围'
      ? stance === 'support'
        ? '部分呼应'
        : '限定范围'
      : (stance === 'support' ? '支持' : '质疑') + edge.part;
  return (
    '<article class="edge" data-edge-view="' +
    h(v.id) +
    '"><div class="edge-top">' +
    link('thinker', p.id, p.name, 'author-name') +
    '<span class="role">' +
    h(role) +
    '</span></div><h4>' +
    link('view', v.id, v.title, 'cover-link') +
    '</h4><p>' +
    h(edge.why) +
    '</p>' +
    '<div class="edge-source">' +
    (b ? link('book', b.id, '《' + b.title + '》') : link('view', v.id, '阅读线索')) +
    '<span>' +
    h(v.passage || (!b ? p.start : '')) +
    '</span></div>' +
    lab.citation(v) +
    bookmark('view/' + v.id) +
    '</article>'
  );
}
function lanes(support, oppose) {
  const groups = groupArguments(support, oppose);
  const limited = groups.qualify;
  const cols = [
    [support, '赞同的理由', 'support', '＋'],
    [oppose, '质疑的理由', 'oppose', '−'],
  ];
  const sides = cols
    .map(([items, title, cls, sign]) => {
      const direct = groups[cls];
      const names = items
        .filter((e) => e.part === '适用范围')
        .map((e) => lookup.people.get(lookup.views.get(e.view).author).name);
      const note = names.length
        ? h([...new Set(names)].join('、')) + '只讨论了主张的部分条件，见「补充与限定」。'
        : '暂未收录直接' + (cls === 'support' ? '支持' : '反对') + '这项主张的论证。';
      return (
        '<section class="lane ' +
        cls +
        '"><h3><i aria-hidden="true">' +
        sign +
        '</i>' +
        title +
        '</h3>' +
        (direct.length
          ? direct.map((e) => edgeCard(e, cls)).join('')
          : '<p class="lane-empty">' + note + '</p>') +
        '</section>'
      );
    })
    .join('');
  const middle = limited.length
    ? '<section class="lane qualify"><h3><i aria-hidden="true">≈</i>补充与限定</h3><div class="qualified-grid">' +
      limited.map(([edge, cls]) => edgeCard(edge, cls)).join('') +
      '</div></section>'
    : '';
  return '<div class="lanes">' + sides + middle + '</div>';
}
function topicAnalysis(t, side, context) {
  const entry = side === null ? null : t.positions[side];
  const heading = context === 'topic' ? 'h1' : 'h2';
  return (
    '<section class="analysis"><p class="category">' +
    h(t.field) +
    '</p><' +
    heading +
    '>' +
    h(context === 'result' && entry?.heading ? entry.heading : t.question) +
    '</' +
    heading +
    '><p class="focus">' +
    h(t.focus) +
    '</p>' +
    (context === 'result'
      ? '<p class="small-note scope-note">以下比较的是库内的相关主张。请核对原句与主张的范围是否一致。</p>'
      : '') +
    conceptNav(t.positions.flatMap((p) => [...p.support, ...p.oppose].map((e) => e.view))) +
    '<fieldset class="position-select"><legend>' +
    (side === null ? '你想检验哪项主张？' : '当前对读的主张') +
    '</legend>' +
    t.positions
      .map(
        (p, i) =>
          '<button type="button" data-side="' +
          i +
          '" data-context="' +
          context +
          '" aria-pressed="' +
          (i === side) +
          '">' +
          h(p.claim) +
          '</button>',
      )
      .join('') +
    '</fieldset>' +
    (context === 'result'
      ? '<div class="flow"><small class="decomp-warn">' +
        h(gapOf(examine(selectedResult().hit, state.input, t), t, side)) +
        '</small>' +
        (entry
          ? '<button type="button" data-unset-choice class="text-link">暂不选立场</button>'
          : '') +
        '</div>'
      : '') +
    (context === 'topic'
      ? corpusButton('topic', entry ? '用当前主张查找语料' : '用这个问题查找语料')
      : '') +
    (entry
      ? '<a class="text-link rt-link" href="#/roundtable/' +
        t.id +
        '/' +
        side +
        '">把这项主张带到圆桌 →</a><p class="small-note stance-key">以下是用哲学观点检验这项主张的导读。质疑可能只针对前提或推论，不代表作者否定整句话。</p>' +
        lanes(entry.support, entry.oppose) +
        bookmark('topic/' + t.id + '/' + side) +
        journal.form({ topic: t.id, side }) +
        '<div class="analysis-foot">' +
        action('export', '下载 Argdown 论证文件', 'outline') +
        '</div>'
      : '<p class="choose-note">选定主张后，会显示相关理由和阅读线索。</p>') +
    '</section>'
  );
}
function topicPage(t) {
  return (
    '<section class="detail-page">' +
    crumb('topics', '全部哲学辩论') +
    (state.report
      ? '<button data-back-to-text class="text-link back-result">回到我的分析</button>'
      : '') +
    '<div id="topic-panel">' +
    topicAnalysis(t, state.topicChoices.get(t.id) ?? 0, 'topic') +
    '</div></section>'
  );
}
function viewLanes(hit) {
  const v = hit.item;
  const row = { view: v.id, part: '结论', why: v.reason };
  const related = topicsFor(v);
  return (
    '<section class="analysis"><p class="category">匹配到观点</p><h2>' +
    h(v.title) +
    '</h2><p class="focus">' +
    h(v.claim) +
    '</p>' +
    lanes(hit.reverse ? [] : [row], hit.reverse ? [row] : []) +
    (related.length ? '<h3>同题的其他论证</h3>' + topicItems(related.slice(0, 3)) : '') +
    '</section>'
  );
}
function resourceLinks(hit) {
  if (hit.related) return relatedReadings(hit.items);
  const single = hit.items.length === 1 && hit.items[0].kind === 'view' ? hit.items[0].item : null;
  const discussions = single ? topicsFor(single) : [];
  return (
    '<section class="analysis"><h2>' +
    (single ? '相关观点' : '相关人物、观点与著作') +
    '</h2><p class="focus">' +
    (single ? h(single.claim) : '选一项阅读论证，或把想检验的判断写成一句话。') +
    '</p><ul class="resource-list">' +
    hit.items
      .map((r) => {
        if (r.kind === 'person') return '<li>' + link('thinker', r.item.id, r.item.name) + '</li>';
        if (r.kind === 'book')
          return (
            '<li>' +
            link(
              'book',
              r.item.id,
              '《' + r.item.title + '》 · ' + lookup.people.get(r.item.author).name,
            ) +
            '</li>'
          );
        return (
          '<li>' +
          link('view', r.item.id, lookup.people.get(r.item.author).name + ' · ' + r.item.title) +
          '</li>'
        );
      })
      .join('') +
    '</ul>' +
    (discussions.length
      ? '<h3 class="related-heading">同题对读</h3>' + topicItems(discussions)
      : '') +
    '</section>'
  );
}
function relatedReadings(items) {
  if (!items?.length) return '';
  return (
    '<section class="analysis related-readings"><h2>延伸阅读</h2>' +
    '<p class="focus">这些观点与原文有相近的用词或概念，尚不足以判断赞同或反对。</p>' +
    items
      .map(
        ({ item, segment, clues }) =>
          '<article>' +
          link('view', item.id, lookup.people.get(item.author).name + ' · ' + item.title) +
          '<p>' +
          h(item.claim) +
          '</p><p class="small-note">相关原文　' +
          markClues(segment.text, clues) +
          '</p></article>',
      )
      .join('') +
    '</section>'
  );
}

// Match only fixed vocabulary. Escape all of the original, including highlights.
function markClues(text, clues = []) {
  if (!clues.length) return h(text);
  const terms = clues.slice(0, 8).map((word) => word.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&'));
  const re = new RegExp('(' + terms.join('|') + ')', 'giu');
  return text
    .split(re)
    .map((s, i) => (i % 2 ? '<mark>' + h(s) + '</mark>' : h(s)))
    .join('');
}

function excerpt(hit) {
  const sources = hit.evidence ?? [hit.segment];
  const books = new Map(sources.flatMap((s) => s.books ?? []).map((b) => [b.id, b]));
  const mixed = sources.some(
    (s) => s.reported !== hit.segment.reported || s.question !== hit.segment.question,
  );
  const quote = (s) =>
    (mixed && (s.reported || s.question)
      ? '<span class="source-type">' + (s.question ? '提问' : '转述') + '</span>'
      : '') +
    '<blockquote>' +
    markClues(s.text, s.clues) +
    '</blockquote>';
  const note = mixed
    ? '原文依据'
    : hit.segment.question
      ? '原文提问'
      : hit.segment.reported
        ? '原文转述'
        : hit.connected
          ? '联系上下文'
          : '原文依据';
  return (
    '<div class="excerpt" id="evidence" tabindex="-1"><span>' +
    note +
    (sources.length > 1 ? ' · ' + sources.length + ' 处' : '') +
    '</span>' +
    sources.slice(0, 3).map(quote).join('') +
    (sources.length > 3
      ? '<details><summary>另有 ' +
        (sources.length - 3) +
        ' 处原文</summary>' +
        sources.slice(3).map(quote).join('') +
        '</details>'
      : '') +
    (books.size
      ? '<div class="mentioned-books">原文提及　' +
        [...books.values()]
          .map(
            (b) =>
              link('thinker', b.author, lookup.people.get(b.author).name) +
              ' ' +
              link('book', b.id, '《' + b.title + '》'),
          )
          .join('、') +
        '<p>这里识别了书名。原文的转述和引语仍需对照相应版本核实。</p></div>'
      : '') +
    '</div>'
  );
}

function reasoningGuide(hit) {
  if (hit.check)
    return (
      '<aside class="reasoning-note caution"><strong>需要核实 · ' +
      h(hit.check.label) +
      '</strong><p>' +
      h(hit.check.note) +
      '</p><p>下方只比较哲学解释，不能用来证实这项经验判断。</p></aside>'
    );
  if (hit.kind !== 'topic' || !hit.reasoning) return '';
  return (
    '<aside class="reasoning-note"><strong>推理检查 · ' +
    h(hit.reasoning.label) +
    '</strong><span>' +
    h(hit.reasoning.question) +
    '</span></aside>'
  );
}

function argumentReading(hit) {
  const r = hit.reasoning;
  return (
    '<section class="analysis related-readings"><p class="category">推理检查 · ' +
    h(r.label) +
    '</p><h2>' +
    h(r.question) +
    '</h2><p class="focus">' +
    h(r.test) +
    '</p><p class="method-limit">还没有直接对应的正反论证。以下观点提供检验这段推理的方法。</p>' +
    r.views
      .map((id) => {
        const v = lookup.views.get(id);
        return (
          '<article>' +
          link('view', id, lookup.people.get(v.author).name + ' · ' + v.title) +
          '<p>' +
          h(v.claim) +
          '</p></article>'
        );
      })
      .join('') +
    '</section>'
  );
}
function factNote(facts) {
  if (!facts.length) return '';
  return (
    '<details class="fact-note"><summary>经验说法 · 有 ' +
    facts.length +
    ' 处说法需要另行核实</summary>' +
    facts
      .map((s, i) => {
        const check = evidenceCheck(s);
        return (
          '<article tabindex="-1" data-fact-row="' +
          i +
          '"><strong>' +
          h(check.label) +
          '</strong><blockquote>' +
          h(s) +
          '</blockquote><p>' +
          h(check.note) +
          '</p>' +
          (state.report.hits.length
            ? `<button type="button" class="text-link" data-locate-fact="${i}">回看这句原文 ↑</button>`
            : '') +
          '</article>'
        );
      })
      .join('') +
    '</details>'
  );
}
function resultLabel(hit) {
  if (hit.kind === 'topic') return hit.item.positions[hit.side]?.heading ?? hit.item.question;
  if (hit.kind === 'view') return hit.item.title;
  if (hit.kind === 'argument') return hit.reasoning.question;
  const first = hit.items[0].item;
  return first.name ?? first.title;
}
function readingPicker(report, options) {
  const count = report.hits.length;
  if (count < 2) return '';
  const nav = (step, text) => {
    const target = state.selection + step;
    return (
      '<button type="button" data-step="' +
      step +
      '"' +
      (target < 0 || target >= count ? ' disabled' : '') +
      '>' +
      text +
      '</button>'
    );
  };
  return (
    '<div class="fragment-picker"><label for="piece">当前对读</label><select id="piece">' +
    options +
    '</select><div class="reading-steps">' +
    nav(-1, '上一条') +
    '<span>' +
    (state.selection + 1) +
    ' / ' +
    count +
    '</span>' +
    nav(1, '下一条') +
    '</div></div>'
  );
}
function readingHint(m) {
  if (m.semantic) return m.side != null ? '语义匹配 · 建议主张' : '语义相关 · 待核对';
  if (m.check) return '需核实 · ' + m.check.label;
  if (m.segment.question) return '原文提问';
  if (m.segment.reported) return '原文转述';
  if (m.kind === 'argument') return '推理检查 · ' + m.reasoning.label;
  if (m.kind !== 'topic') return '相关条目';
  if (m.side === null) return '立场待选';
  return m.reasoning?.label ?? m.item.field;
}
function outline(report) {
  if (report.hits.length < 2) return '';
  const cards = report.hits
    .map((m, i) => {
      const { topic, side } = choiceAt(i);
      const thesis = topic?.positions[side]?.claim;
      const hint = state.matchChoices.has(i)
        ? side == null
          ? '待选主张'
          : '手动选择'
        : readingHint(m);
      const info = thesis ?? m.segment.text;
      return (
        '<button type="button" data-reading="' +
        i +
        '" aria-pressed="' +
        (i === state.selection) +
        '" aria-controls="reading-detail"><span class="reading-index">' +
        String(i + 1).padStart(2, '0') +
        '　' +
        h(hint) +
        (m.evidence?.length > 1 ? ' · ' + m.evidence.length + ' 处原文' : '') +
        '</span><strong>' +
        h(labelAt(i)) +
        '</strong><span>' +
        h(info.length > 64 ? info.slice(0, 64) + '…' : info) +
        '</span></button>'
      );
    })
    .join('');
  return (
    '<p class="outline-intro">按原文顺序列出线索。选一条核对原文，查看论证和阅读出处。</p>' +
    '<div class="reading-map" role="group" aria-label="全文线索">' +
    cards +
    '</div>'
  );
}
function selectedResult() {
  return choiceAt(state.selection);
}
function labelAt(i) {
  const { topic, side, hit } = choiceAt(i);
  return topic ? (topic.positions[side]?.heading ?? topic.question) : resultLabel(hit);
}
function choiceAt(i) {
  const hit = state.report?.hits[i];
  if (!hit || hit.kind !== 'topic') return { hit };
  const manual = state.matchChoices.get(i);
  return { hit, topic: manual?.topic ?? hit.item, side: manual ? manual.side : hit.side };
}
function renderMatches() {
  const box = document.getElementById('matches');
  if (!box) return;
  const report = state.report;
  if (!report) {
    box.innerHTML = '';
    return;
  }
  if (!report.hits.length) {
    box.innerHTML =
      '<div class="no-matches" tabindex="-1"><h2>可以先从分句与推理入手</h2>' +
      link('dialogue', null, '追问练习与 AI 分析 →') +
      lab.logicSummary(report) +
      factNote(report.facts) +
      '<p>没有足够依据匹配正反观点。可以打开逻辑审查逐句核对，或补充你对这件事的判断。</p>' +
      corpusButton('text', '用这段话查中文观点与原文') +
      lab.suggestions(state.input.slice(0, 400), true) +
      link('topics', null, '浏览哲学问题') +
      '</div>';
    return;
  }
  const head = `<div id="result-head" class="results-head" tabindex="-1"><h2>对读结果</h2><span>${report.distinct} 个不同片段 · ${report.hits.length} 条线索</span>${overview.header()}</div>`;
  const showFacts = box.querySelector('.fact-note')?.open;
  const expandedComparisons = box.querySelector('.together')?.open;
  const common = head + (state.overview ? '' : lab.logicSummary(report)) + factNote(report.facts);
  const exportAction = `<div class="report-export"><button class="text-link" type="button" data-download-report>导出全文对读 ↓</button><span>TXT 包含全部线索、相关原句、理由和出处。</span></div>`;
  if (state.depth) {
    box.innerHTML = head + depth.page() + exportAction;
    return;
  }
  if (state.overview) {
    box.innerHTML = common + overview.page() + lab.logicSummary(report) + exportAction;
    if (showFacts && box.querySelector('.fact-note')) box.querySelector('.fact-note').open = true;
    if (expandedComparisons && box.querySelector('.together'))
      box.querySelector('.together').open = true;
    return;
  }
  const { hit, topic, side } = selectedResult();
  const savedScroll = box.querySelector('.reading-map')?.scrollTop;
  const savedTextScroll = box.querySelector('.source-text')?.scrollTop;
  const pane = originalPane({
    sourceMap: state.sourceMap,
    report,
    selected: state.selection,
    h,
    label: labelAt,
    outline: outline(report),
    mode: state.pane,
  });
  const options = report.hits
    .map(
      (m, i) =>
        '<option value="' +
        i +
        '"' +
        (i === state.selection ? ' selected' : '') +
        '>' +
        (i + 1) +
        '　' +
        h(labelAt(i)) +
        '</option>',
    )
    .join('');
  const alt =
    hit.kind === 'topic'
      ? [hit.item, ...hit.alternatives.map((a) => a.item)].filter((t) => t.id !== topic.id)
      : [];
  const peerLinks = nearbyReadings({
    source: state.sourceMap,
    selected: state.selection,
    offset: state.sourceOffset,
    label: labelAt,
    h,
  });
  box.innerHTML =
    common +
    '<div class="parallel-reading">' +
    pane +
    '<div id="reading-detail" tabindex="-1">' +
    readingPicker(report, options) +
    '<div class="reading-caption"><span class="reading-type">' +
    h(classify(hit)) +
    '</span>' +
    (state.resumeDepth
      ? '<button class="text-link" data-mode="depth" data-resume-depth>返回拆解</button>'
      : state.resumeOverview
        ? '<button type="button" class="text-link" data-mode="overview" data-resume-overview>回到总览</button>'
        : '') +
    '<button type="button" class="text-link" data-locate>定位原句 ↑</button></div>' +
    peerLinks +
    describeClaim(examine(hit, state.input, topic), h) +
    (hit.unsure ? '<p class="small-note">原句有明确保留，暂不推定立场。</p>' : '') +
    (hit.related ? '' : excerpt(hit) + reasoningGuide(hit)) +
    '<div class="flow dialogue-entry">' +
    link('dialogue', null, '追问练习与 AI 分析 →', 'button primary') +
    corpusButton('selected', '用这段话查中文观点与原文') +
    '</div>' +
    (hit.semantic
      ? '<p class="match-note">这条线索来自语义检索。' +
        (side == null ? '相近不代表立场相同。' : '当前主张为建议，请对照原句核对方向。') +
        '</p>'
      : '') +
    lab.audit(hit) +
    (hit.kind === 'argument'
      ? argumentReading(hit)
      : hit.kind === 'topic'
        ? topicAnalysis(topic, side, 'result') + (hit.resources ? resourceLinks(hit.resources) : '')
        : hit.kind === 'view'
          ? viewLanes(hit)
          : resourceLinks(hit)) +
    (alt.length
      ? '<div class="alternatives"><span>也可以换个问题读</span>' +
        alt
          .map(
            (t) =>
              '<button type="button" data-alternative="' +
              t.id +
              '">' +
              h(t.question) +
              '</button>',
          )
          .join('') +
        '</div>'
      : '') +
    lab.suggestions(hit.segment.text, hit.kind === 'argument' || hit.kind === 'resources') +
    relatedReadings(report.related) +
    `<div class="reading-return"><button type="button" data-locate>↑ 回看原句</button>
    <button type="button" data-mode="overview" data-resume-overview>全文总览</button>
    ${state.selection + 1 < report.hits.length ? '<button type="button" data-step="1">下一条 →</button>' : ''}
    </div></div></div>` +
    exportAction;
  if (savedTextScroll) box.querySelector('.source-text').scrollTop = savedTextScroll;
  if (savedScroll) box.querySelector('.reading-map').scrollTop = savedScroll;
  if (showFacts && box.querySelector('.fact-note')) box.querySelector('.fact-note').open = true;
  if (expandedComparisons && box.querySelector('.together'))
    box.querySelector('.together').open = true;
  revealSelection(state.sourceOffset);
}
function setActiveTab(type) {
  const tab =
    {
      systems: 'atlas',
      concepts: 'atlas',
      thinker: 'atlas',
      thinkers: 'atlas',
      books: 'guides',
      profile: 'journal',
      sync: 'journal',
      review: 'journal',
      roundtable: 'compare',
      dialogue: 'compare',
      view: 'atlas',
      ideas: 'atlas',
      path: 'journal',
      paths: 'journal',
      logic: 'compare',
      corpus: 'explore',
      book: 'guides',
      topic: 'explore',
      topics: 'explore',
      passages: 'guides',
    }[type] ?? type;
  for (const a of document.querySelectorAll('[data-tab]')) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}
function render(move = false) {
  const [type = 'explore', id] = parts();
  roundtable.leave();
  if (type !== 'dialogue') dialogue.leave();
  if (type !== 'sync') sync.leave();
  recall.leave();
  const options = {
    thinker: [lookup.people, authorPage],
    book: [lookup.books, bookPage],
    view: [lookup.views, viewPage],
    topic: [lookup.topics, topicPage],
  };
  let html, title;
  const detail = ['topic', 'thinker', 'book', 'view', 'passages', 'concepts', 'systems'].includes(
    type,
  );
  if (!detail) {
    learning.leave();
    if (type !== 'corpus') library.leave();
  }
  if (type === 'explore') {
    html = explorePage();
    title = '探索';
  } else if (type === 'paths' || type === 'path') {
    const course = learning.page(id, parts()[2]);
    title = course.title;
    html = course.html;
  } else if (type === 'systems') {
    html = systems.page(id);
    title = '人物研读';
  } else if (type === 'concepts') {
    html = concepts.page(id);
    title = '概念图谱';
  } else if (type === 'atlas') {
    html = atlas.page(id);
    title = '思想图谱';
  } else if (type === 'guides') {
    const out = guides.page(id);
    html = out.html;
    title = out.title;
  } else if (type === 'roundtable') {
    html = roundtable.page(id, parts()[2]);
    title = '哲学圆桌';
  } else if (type === 'dialogue') {
    html = dialogue.page();
    title = '追问与分析';
  } else if (type === 'sync') {
    html = sync.page();
    title = '账号与同步';
  } else if (type === 'profile' || type === 'review') {
    html = recall[type]();
    title = type === 'profile' ? '思想画像' : '复习';
  } else if (type === 'compare') {
    html = desk();
    title = '文本分析';
  } else if (type === 'logic') {
    html = state.report ? lab.logicPage(state.report) : desk(true);
    title = '逻辑审查';
  } else if (type === 'journal') {
    html =
      learning.summary(recall.menu()) +
      (state.annotation && (id !== 'write' || state.noteDraft)
        ? '<a class="text-link" href="#/journal/write">继续未保存的批注 →</a>'
        : '') +
      study.collection() +
      journal.page();
    title = '我的学习';
  } else if (type === 'corpus') {
    html = library.page();
    title = '语料检索';
  } else if (type === 'passages') {
    html = lab.sourcesPage();
    title = '原典选读';
  } else if (Object.hasOwn(directory, type)) {
    if (type === 'ideas') {
      const filter = [...ideaFilters].find(([, path]) => path === id)?.[0] ?? '全部';
      if (state.lists.ideas.filter !== filter) {
        state.lists.ideas.filter = filter;
        state.lists.ideas.page = 1;
      }
    }
    html = catalogPage(type);
    title =
      type === 'ideas' && ideaRoute() ? state.lists.ideas.filter + '观点' : directory[type].title;
  } else if (type === 'topics') {
    html = topicIndex();
    title = '哲学辩论';
  } else if (Object.hasOwn(options, type) && options[type][0].has(id)) {
    if (type === 'topic' && ['0', '1'].includes(parts()[2]))
      state.topicChoices.set(id, Number(parts()[2]));
    const [map, renderer] = options[type],
      item = map.get(id);
    html = renderer(item);
    title = item.title ?? item.name ?? item.question;
  } else {
    title = '找不到这个条目';
    html =
      '<div class="list-page"><h1>' +
      title +
      '</h1>' +
      link('compare', null, '回到文本对读') +
      '</div>';
  }
  const back = detail
    ? [
        library.returnLink(),
        learning.returnLink(),
        state.report && type !== 'topic'
          ? '<button type="button" class="text-link back-result" data-back-to-text>回到我的分析</button>'
          : '',
      ].filter(Boolean)
    : [];
  main.innerHTML =
    (back.length ? '<div class="return-links">' + back.join('') + '</div>' : '') + html;
  document.title = title + ' · 哲思图谱';
  setActiveTab(type);
  readingTools.mount();
  document.getElementById('study-toast')?.remove();
  const draft = state.noteDraft || state.annotation;
  if (type === 'journal' && id === 'write' && draft) {
    const f = main.querySelector('#notebook > .write-note .journal-form');
    f.closest('details').open = true;
    f.elements.claim.value = draft.claim;
    if (draft.origin) {
      f.dataset.origin = draft.origin;
      f.elements.claim.readOnly = true;
      f.elements.claim.closest('label').hidden = true;
      f.insertAdjacentHTML(
        'afterbegin',
        '<p class="category">批注 · 保存后可以返回原句</p><blockquote>' +
          h(draft.claim) +
          '</blockquote><button type="button" class="text-link" data-drop-annotation>放弃批注</button>',
      );
      if (draft.position) f.elements.position.value = draft.position;
    }
    f.elements.note.value = draft.note;
    state.noteDraft = null;
    (draft.origin ? f.elements.note : f.elements.claim).focus({ preventScroll: true });
    f.scrollIntoView({ block: 'center' });
    return;
  }
  if (type === 'journal' && id === 'saved') {
    const target = document.getElementById('saved');
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
    return;
  }
  if (type === 'compare') renderMatches();
  if (type === 'path') {
    const map = main.querySelector('.lesson-map'),
      current = map?.querySelector('[aria-current=step]');
    if (current && map.scrollWidth > map.clientWidth) {
      map.scrollLeft = current.getBoundingClientRect().left - map.getBoundingClientRect().left;
    }
  }
  if (type === 'corpus' && library.mount()) return;
  if (type === 'topic' && parts()[3]) {
    const focus = Array.from(main.querySelectorAll('[data-edge-view]')).find(
      (el) => el.dataset.edgeView === parts()[3],
    );
    if (focus) {
      focus.classList.add('edge-selected');
      focus.tabIndex = -1;
      focus.insertAdjacentHTML(
        'afterbegin',
        '<div class="chosen-nav"><span class="chosen-mark">选中的观点</span>' +
          library.returnLink() +
          '</div>',
      );
      focus.focus({ preventScroll: true });
      focus.scrollIntoView({ block: 'center' });
      return;
    }
  }
  if (type === 'compare' && state.pendingAnalysis) {
    state.pendingAnalysis = false;
    submitPassage();
    return;
  }
  if (type === 'compare' && state.jump) {
    const target =
      (state.jump === 'edit'
        ? document.querySelector('#passage')
        : document.querySelector('#reading-detail, .no-matches, .overview, .decomposition')) ??
      document.querySelector('#passage');
    state.jump = false;
    if (target?.id === 'reading-detail') target.setAttribute('tabindex', '-1');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
    return;
  }
  if (move) {
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}
function setChoices(side, context) {
  if (context === 'topic') {
    const t = lookup.topics.get(parts()[1]);
    if (!t) return;
    state.topicChoices.set(t.id, side);
    if (parts()[2] !== undefined) location.replace(url('topic', t.id) + '/' + side);
    document.getElementById('topic-panel').innerHTML = topicAnalysis(t, side, 'topic');
    readingTools.save();
  } else {
    const { topic } = selectedResult();
    if (!topic) return;
    state.matchChoices.set(state.selection, { topic, side });
    renderMatches();
  }
  document
    .querySelector('[data-context="' + context + '"][data-side="' + side + '"]')
    ?.focus({ preventScroll: true });
}
function download() {
  const choice =
    page() === 'topic'
      ? { topic: lookup.topics.get(parts()[1]), side: state.topicChoices.get(parts()[1]) ?? 0 }
      : selectedResult();
  if (!choice.topic || choice.side === null) return;
  const p = choice.topic.positions[choice.side];
  downloadText(
    choice.topic.id + '-' + (choice.side + 1) + '.argdown',
    exportArgdown(p.claim, p.support, p.oppose, lookup),
  );
}
function downloadText(name, contents, mime = 'text/plain') {
  const a = document.createElement('a');
  const blob = new Blob([contents], { type: mime + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}
main.addEventListener('submit', (event) => {
  const f = event.target;
  if (f.id === 'meaning-search') {
    event.preventDefault();
    const query = f.querySelector('input').value.trim();
    state.query = query;
    document.getElementById('meaning-results').innerHTML = lab.searchResults(query, true);
  }
  if (f.classList.contains('journal-form')) {
    event.preventDefault();
    if (journal.record(f) && page() === 'journal') {
      if (f.dataset.origin) state.annotation = null;
      render(true);
      announce.textContent = '已添加记录';
    }
  }
});
main.addEventListener('change', async (event) => {
  if (event.target.hasAttribute('data-depth-select')) return depth.jump(event.target.value);
  if (event.target.id !== 'notes-file') return;
  const file = event.target.files[0];
  if (!file) return;
  const status = document.getElementById('notes-message');
  try {
    if (
      file.size > 16 * 1024 * 1024 &&
      !window.confirm('这份备份超过 16 MB，导入时可能占用较多内存。确认文件来自可信设备并继续？')
    ) {
      event.target.value = '';
      return;
    }
    const raw = await file.text();
    const imported = study.merge(raw, learning.progress);
    if (page() === 'journal') {
      render(true);
      announce.textContent = imported;
      const message = document.getElementById('notes-message');
      if (!announce.textContent.includes(message.textContent))
        message.prepend(announce.textContent);
      else message.textContent = announce.textContent;
      message.scrollIntoView({ block: 'center' });
    }
  } catch {
    status.textContent = '无法导入。请使用本站导出的完整 JSON 备份。';
  }
  event.target.value = '';
});
main.addEventListener('click', (event) => {
  const b = event.target.closest('button');
  if (!b) return;
  if (study.act(b)) return;
  if (b.dataset.conceptQuery) return library.open(b.dataset.conceptQuery, 'passages');
  if (b.dataset.searchCorpus) {
    const id = parts()[1],
      t = lookup.topics.get(id);
    const choice = state.topicChoices.get(id) ?? 0;
    const queries = {
      text: state.input,
      selected: selectedResult().hit?.segment.text,
      person: lookup.people.get(id)?.name,
      view: lookup.views.get(id)?.claim,
      book: lookup.books.has(id) ? '《' + lookup.books.get(id).title + '》' : '',
      topic: t?.positions[choice]?.claim ?? t?.question,
      search: document.getElementById('meaning-query')?.value,
    };
    library.open(queries[b.dataset.searchCorpus] ?? '');
    return;
  }
  if (b.dataset.notes === 'export')
    downloadText('哲思图谱-我的学习.json', study.serialize(learning.progress), 'application/json');
  if (b.dataset.notes === 'import') document.getElementById('notes-file').click();
  if (b.dataset.remove) {
    if (b.dataset.confirm) {
      journal.remove(b.dataset.remove);
      render();
      announce.textContent = '已删除这条记录。';
    } else {
      b.dataset.confirm = 'true';
      b.textContent = '确认删除';
      b.insertAdjacentHTML(
        'afterend',
        '<button type="button" class="small-note" data-keep-note>取消</button>',
      );
    }
    return;
  }
  if (b.hasAttribute('data-keep-note')) {
    const remove = b.previousElementSibling;
    delete remove.dataset.confirm;
    remove.textContent = '删除这条记录';
    b.remove();
    remove.focus();
  }
  if (b.hasAttribute('data-edit-passage')) {
    state.jump = 'edit';
    location.hash = '#/compare';
    return;
  }
  if (b.hasAttribute('data-logic-export'))
    downloadText('逻辑审查.txt', lab.exportLogic(state.report));
  if (b.dataset.node !== undefined) {
    state.node = Number(b.dataset.node);
    for (const node of main.querySelectorAll('[data-node]'))
      node.setAttribute('aria-pressed', String(Number(node.dataset.node) === state.node));
    const detail = document.getElementById('logic-detail');
    detail.innerHTML = lab.logicDetail(state.report);
    const dest = detail.firstElementChild;
    dest.focus({ preventScroll: true });
    dest.scrollIntoView({ block: 'start' });
    const nav = main.querySelector('.logic-outline [aria-pressed="true"]');
    if (nav) {
      const panel = nav.closest('ol');
      if (panel.scrollWidth > panel.clientWidth)
        panel.scrollLeft += nav.getBoundingClientRect().left - panel.getBoundingClientRect().left;
      else
        panel.scrollTop +=
          nav.getBoundingClientRect().top -
          panel.getBoundingClientRect().top -
          panel.clientHeight / 3;
    }
  }
  if (b.hasAttribute('data-back-to-text') || b.dataset.returnReading !== undefined) {
    if (b.dataset.returnReading !== undefined) {
      state.depth = false;
      state.selection = Number(b.dataset.returnReading);
      state.overview = false;
      state.sourceOffset = null;
    }
    state.jump = true;
    location.hash = '#/compare';
  }
});
async function submitPassage() {
  const input = document.getElementById('passage'),
    form = document.getElementById('read-form'),
    feedback = document.getElementById('search-feedback');
  if (!input || !form) return;
  const ticket = ++state.ticket;
  state.input = input.value;
  state.pane = 'source';
  state.selection = 0;
  state.report = null;
  resetReadout();
  state.matchChoices.clear();
  renderMatches();
  if (!state.input.trim()) {
    state.searchError = '请先输入一段文字，或选一个问题试读。';
    feedback.textContent = state.searchError;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    return;
  }
  input.removeAttribute('aria-invalid');
  state.searchError = '';
  form.setAttribute('aria-busy', 'true');
  feedback.textContent = '正在分析文本…';
  let report;
  try {
    report = await reader.analyze(state.input, () => ticket === state.ticket);
  } catch (error) {
    if (ticket !== state.ticket) return;
    state.searchError = '本次分析未完成。请缩短文本或刷新页面重试。';
    form.removeAttribute('aria-busy');
    feedback.textContent = state.searchError;
    console.error(error);
    return;
  }
  if (ticket !== state.ticket || !report) return;
  state.report = report;
  state.sourceMap = makeSourceMap(state.input, report);
  state.node = report.graph.edges[0]?.to ?? report.graph.checks[0]?.ids.at(-1) ?? 0;
  if (page() === 'logic') {
    render(true);
    return;
  }
  if (page() !== 'compare') return;
  document.getElementById('read-form')?.removeAttribute('aria-busy');
  document.getElementById('search-feedback').textContent = '';
  renderMatches();
  announce.textContent = report.hits.length
    ? '找到了 ' + report.hits.length + ' 条对读线索。'
    : '没有找到相近的观点。';
  const target = document.querySelector('#result-head, .no-matches');
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'start' });
}
function refreshList(pageNumber = 1) {
  const kind = page();
  if (!Object.hasOwn(state.lists, kind)) return;
  state.lists[kind].page = pageNumber;
  document.getElementById('directory-results').innerHTML = filteredSection(kind);
}
main.addEventListener('input', (event) => {
  const note = event.target.closest('.journal-form');
  if (note) {
    if (note.dataset.origin && state.annotation) {
      state.annotation.note = note.elements.note.value;
      state.annotation.position = note.elements.position.value;
    } else journal.remember(note);
    return;
  }
  if (event.target.id === 'saved-search') return study.search(event.target.value);
  if (event.target.id === 'overview-search') {
    state.overviewQuery = event.target.value;
    document.getElementById('overview-list').innerHTML = overview.list();
    return;
  }
  if (event.target.id === 'meaning-query') {
    state.query = event.target.value;
    document.getElementById('meaning-results').innerHTML = '';
  }
  if (event.target.id === 'catalog-search') {
    state.lists[page()].term = event.target.value;
    refreshList();
  }
  if (event.target.id === 'passage') {
    if (page() === 'explore') {
      state.draft = event.target.value;
      event.target.removeAttribute('aria-invalid');
      document.getElementById('search-feedback').textContent = '';
      return;
    }
    state.input = event.target.value;
    state.ticket++;
    state.report = null;
    resetReadout();
    state.searchError = '';
    state.matchChoices.clear();
    event.target.removeAttribute('aria-invalid');
    document.getElementById('read-form').removeAttribute('aria-busy');
    document.getElementById('search-feedback').textContent = '';
    renderMatches();
  }
});
main.addEventListener('submit', (event) => {
  if (event.target.id === 'read-form') {
    event.preventDefault();
    if (page() === 'explore') exploreInput();
    else submitPassage();
  }
});
main.addEventListener('keydown', (event) => {
  if (
    event.target.matches('.source-text [role=button]') &&
    ['Enter', ' '].includes(event.key) &&
    !event.isComposing
  ) {
    event.preventDefault();
    event.target.click();
    return;
  }
  if (
    event.target.id === 'passage' &&
    event.key === 'Enter' &&
    (event.ctrlKey || event.metaKey) &&
    !event.isComposing
  ) {
    event.preventDefault();
    document.getElementById('read-form').requestSubmit();
  }
});
main.addEventListener('change', (event) => {
  if (event.target.id === 'entry-mode') state.intent = event.target.value;
  if (event.target.id === 'catalog-group') {
    state.lists[page()].group = event.target.value;
    refreshList();
    return;
  }
  if (event.target.id === 'piece') {
    state.selection = Number(event.target.value);
    state.sourceOffset = null;
    renderMatches();
    document.getElementById('piece')?.focus({ preventScroll: true });
  }
});
main.addEventListener('click', (event) => {
  const b = event.target.closest('button, .source-text [role=button]');
  if (!b) return;
  if (b.hasAttribute('data-drop-annotation')) {
    state.annotation = null;
    render(true);
    return;
  }
  if (b.dataset.try) {
    document.getElementById('passage').value = b.dataset.try;
    state.intent = 'auto';
    document.getElementById('entry-mode').value = 'auto';
    exploreInput();
    return;
  }
  if (b.hasAttribute('data-download-report')) {
    downloadText('哲思图谱-全文对读.txt', overview.exportReport() + '\n' + depth.exportText());
    return;
  }
  if (b.hasAttribute('data-unset-choice')) {
    setChoices(null, 'result');
    document.querySelector('.position-select button')?.focus({ preventScroll: true });
    return;
  }
  if (b.dataset.depthJump !== undefined) return depth.jump(b.dataset.depthJump);
  if (b.dataset.depthEdit !== undefined) {
    const s = state.report.hits[Number(b.dataset.depthEdit)].segment;
    const f = document.getElementById('passage');
    f.focus();
    f.setSelectionRange(s.start, s.end ?? s.start + s.text.length);
    f.scrollIntoView({ block: 'center' });
    return;
  }
  if (b.dataset.mode) {
    state.depth = b.dataset.mode === 'depth';
    state.overview = b.dataset.mode === 'overview';
    renderMatches();
    if (b.hasAttribute('data-resume-depth')) return depth.jump(state.selection);
    const line =
      b.hasAttribute('data-resume-overview') && main.querySelector('.overview-row[aria-current]');
    if (line) {
      line.querySelector('[data-open-reading]').focus({ preventScroll: true });
      line.scrollIntoView({ block: 'center' });
      return;
    }
    const target = document.getElementById('result-head');
    target.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
    return;
  }
  if (b.dataset.overviewFilter || b.hasAttribute('data-reset-overview')) {
    state.overviewFilter = b.dataset.overviewFilter ?? 'all';
    if (!b.dataset.overviewFilter) {
      state.overviewQuery = '';
      document.getElementById('overview-search').value = '';
      document.getElementById('overview-search').focus({ preventScroll: true });
    }
    for (const btn of main.querySelectorAll('[data-overview-filter]'))
      btn.setAttribute('aria-pressed', String(btn.dataset.overviewFilter === state.overviewFilter));
    document.getElementById('overview-list').innerHTML = overview.list();
    return;
  }
  if (b.hasAttribute('data-locate') || b.hasAttribute('data-locate-fact')) {
    const i = Number(b.dataset.locateFact);
    const back = Number(b.closest('[data-fact-row]')?.dataset.returnOffset);
    const offset = Number.isInteger(back)
      ? back
      : Number.isInteger(i)
        ? state.sourceMap.runs.find((r) => r.matches.includes(-1 - i) && r.text.trim())?.start
        : activeRun(state.sourceMap, state.selection, state.sourceOffset)?.start;
    if (state.overview || state.pane !== 'source') {
      state.overview = false;
      state.pane = 'source';
      renderMatches();
    }
    const elem = main.querySelector('.source-text [data-offset="' + offset + '"]');
    if (elem) {
      elem.focus({ preventScroll: true });
      elem.scrollIntoView({ block: 'center' });
    } else main.querySelector('.source-panel').scrollIntoView({ block: 'start' });
    return;
  }
  if (b.dataset.pane) {
    state.pane = b.dataset.pane;
    for (const btn of main.querySelectorAll('[data-pane]'))
      btn.setAttribute('aria-pressed', String(btn === b));
    document.getElementById('source-panel-text').hidden = state.pane !== 'source';
    document.getElementById('source-panel-list').hidden = state.pane !== 'list';
    revealSelection(state.sourceOffset);
    return;
  }
  if (b.hasAttribute('data-fact')) {
    const fact = main.querySelector('.fact-note');
    if (fact) {
      fact.open = true;
      const row = fact.querySelector('[data-fact-row="' + b.dataset.fact + '"]');
      for (const item of fact.querySelectorAll('article'))
        item.classList.toggle('fact-current', item === row);
      const target = row ?? fact.querySelector('summary');
      if (row) row.dataset.returnOffset = b.dataset.offset;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center' });
    }
    return;
  }
  if (learning.act(b)) return;
  if (
    b.dataset.peer !== undefined ||
    b.dataset.openReading !== undefined ||
    b.dataset.span !== undefined ||
    b.dataset.reading !== undefined ||
    b.dataset.pairReading !== undefined ||
    b.dataset.step
  ) {
    if (b.dataset.openReading !== undefined) {
      state.resumeOverview = state.overview;
      state.resumeDepth = state.depth;
    }
    state.depth = false;
    state.selection = b.dataset.step
      ? state.selection + Number(b.dataset.step)
      : Number(
          b.dataset.openReading ??
            b.dataset.peer ??
            b.dataset.span ??
            b.dataset.reading ??
            b.dataset.pairReading,
        );
    state.overview = false;
    state.sourceOffset = b.hasAttribute('data-offset') ? Number(b.dataset.offset) : null;
    renderMatches();
    const target =
      (b.dataset.step && document.querySelector('[data-step="' + b.dataset.step + '"]:enabled')) ||
      document.getElementById('evidence') ||
      document.getElementById('piece');
    target?.focus({ preventScroll: true });
    const panel = document.getElementById('reading-detail');
    const top = panel?.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.52) panel.scrollIntoView({ block: 'start' });
    announce.textContent = labelAt(state.selection);
    return;
  }
  if (b.dataset.example) {
    if (page() === 'explore') return analyzeText(examples[b.dataset.example]);
    document.getElementById('passage').value = examples[b.dataset.example];
    submitPassage();
    return;
  }
  if (b.dataset.side !== undefined) {
    setChoices(Number(b.dataset.side), b.dataset.context);
    return;
  }
  if (b.dataset.alternative) {
    const t = lookup.topics.get(b.dataset.alternative);
    if (t) {
      state.matchChoices.set(state.selection, { topic: t, side: null });
      renderMatches();
      document.querySelector('.position-select button')?.focus();
    }
    return;
  }
  if (b.dataset.listPage) {
    refreshList(Number(b.dataset.listPage));
    const status = document.getElementById('list-count');
    status.focus({ preventScroll: true });
    status.scrollIntoView({ block: 'start' });
    return;
  }
  if (b.dataset.act === 'reset-list') {
    state.lists[page()] = { term: '', filter: '全部', group: '', page: 1 };
    if (page() === 'ideas') syncIdeaFilter();
    render();
    document.getElementById('catalog-search').focus();
    return;
  }
  if (b.dataset.filter) {
    state.lists[page()].filter = b.dataset.filter;
    if (page() === 'ideas') syncIdeaFilter();
    for (const x of main.querySelectorAll('[data-filter]'))
      x.setAttribute('aria-pressed', String(x === b));
    refreshList();
    return;
  }
  const input = document.getElementById('passage');
  if (b.dataset.act === 'focus-input') {
    input?.focus();
    input?.scrollIntoView({ block: 'center' });
    return;
  }
  if (b.dataset.act === 'clear' && input) {
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
    return;
  }
  if (b.dataset.act === 'export') download();
});
document.querySelector('.skip').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus();
});
window.addEventListener('hashchange', () => {
  // A filter button already updated the results in place. Keep its focus and scroll position.
  if (location.hash === url('ideas', ideaRoute()) && main.querySelector('[data-filter="历次新增"]'))
    return;
  render(true);
});
render();
