import connections from '../data/connections.json';
import catalog from '../data/catalog.json';
import debates from '../data/debates.json';
import cover from '../assets/academy.webp';
import { makeIndex, findReadings, fold, exportArgdown } from './search.js';
import { evidenceCheck } from './reasoning.js';

const { people, books, views } = catalog;
const byId = (rows) => new Map(rows.map((x) => [x.id, x]));
const lookup = { people: byId(people), books: byId(books), views: byId(views), topics: byId(debates) };
const searchIndex = makeIndex(catalog, debates);
const main = document.querySelector('main');
const announce = document.getElementById('announcement');
const state = {
  input: '',
  report: null,
  selection: 0,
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
  const ids = new Set(topic.positions.flatMap((p) => [...p.support, ...p.oppose].map((e) => e.view)));
  for (const id of ids) addTo(debatesByView, id, topic);
}
const topicsFor = (v) => debatesByView.get(v.id) ?? [];
const isNew = (v) => v.edition >= 3;
const addedCount = views.filter(isNew).length;
const ideaFilters = new Map([
  ['全部', ''],
  ['本次新增', 'new'],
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
const page = () => parts()[0] || 'compare';

function hero() {
  return (
    '<section class="hero" aria-labelledby="hero-title"><div class="hero-copy"><p class="hero-meta">' +
    link('thinkers', null, people.length + ' 位思想家', 'hero-stat') +
    ' <span>／</span> ' +
    link('ideas', null, views.length + ' 条观点', 'hero-stat') +
    ' <span>／</span> ' +
    link('books', null, books.length + ' 条书目', 'hero-stat') +
    '</p>' +
    '<h1 id="hero-title">同一个问题，<br>不同的哲学回答。</h1><p class="hero-desc">从你自己的一段话出发，比较哲学家的理由，再回到书中读他们如何论证。</p>' +
    '<div class="hero-actions">' +
    action('focus-input', '开始文本对读', 'button ivory') +
    link('thinkers', null, '浏览哲学家', 'hero-link') +
    '</div></div>' +
    '<figure><img src="' +
    cover +
    '" alt="拉斐尔《雅典学院》局部，中央的柏拉图与亚里士多德边走边讨论" width="1277" height="920" fetchpriority="high"><figcaption>拉斐尔《雅典学院》局部，1511 年</figcaption></figure></section>'
  );
}
const featured = ['nature', 'justice', 'machines'];
const examples = {
  passage:
    '他赚到了第一笔钱。可他还想赚更多。朋友都在买名表，他也想买一块。他说每天开心就是幸福，但我认为一时的快乐不等于生活得好。',
  nature: '人天生就有向善的萌芽。',
  justice: '贫富差距应该有利于最穷的人。',
  machines: '答对问题不等于理解。',
};
function desk() {
  return (
    hero() +
    '<section id="desk" class="desk" aria-labelledby="desk-title"><div class="desk-grid"><div class="editor">' +
    '<h2 id="desk-title">文本对读</h2><form id="read-form"><label for="passage">粘贴整段文字，逐条比较相近的哲学主张和反对理由。</label>' +
    '<textarea id="passage" rows="5" aria-describedby="input-note" placeholder="可以写一句判断，也可以贴入一段影评、随笔或对话。">' +
    h(state.input) +
    '</textarea>' +
    '<div class="form-actions"><button class="button primary" type="submit">分析文本</button>' +
    action('clear', '清空', 'quiet') +
    '<span id="input-note">文字仅在本机处理</span></div></form></div>' +
    '<aside class="examples" aria-labelledby="examples-title"><p class="minor-title" id="examples-title">选一段试读</p>' +
    '<button type="button" class="example-row" data-example="passage"><span class="category">整段示例</span><strong>赚得越多，就越快乐吗？</strong></button>' +
    featured
      .map((id) => {
        const t = lookup.topics.get(id);
        return (
          '<button type="button" class="example-row" data-example="' +
          id +
          '"><span class="category">' +
          h(t.field) +
          '</span><strong>' +
          h(t.question) +
          '</strong></button>'
        );
      })
      .join('') +
    link('topics', null, '浏览全部 ' + debates.length + ' 个问题') +
    '</aside></div>' +
    '<div id="search-feedback" role="status">' +
    h(state.searchError) +
    '</div><div id="matches"></div></section>'
  );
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
    '</p></article>'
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
      '本次新增 ' + addedCount + ' 条。点开观点读解释和出处，或选「有同题对读」比较不同哲学家的理由。',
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
    '</p></article>'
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
    '</p></article>'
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
      if (cfg.filter === '本次新增' && !isNew(item)) return false;
      if (cfg.filter === '有同题对读' && !topicsFor(item).length) return false;
      if (kind !== 'ideas' && cfg.filter !== (kind === 'books' ? item.level : item.era)) return false;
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
    .map((group) => '<option' + (group === cfg.group ? ' selected' : '') + '>' + h(group) + '</option>')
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
function topicItems(rows) {
  return (
    '<div class="topic-list">' +
    rows
      .map(
        (t) =>
          '<a href="' +
          url('topic', t.id) +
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
    ' 个问题</p><h1>哲学问题</h1><p class="intro">选择一个争论，再比较同一问题下两种主张各自的理由。</p></div>' +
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
    '</small></article>'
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
          ? '<div class="network"><h3>' + categories[type] + '</h3><p>' + links.join('、') + '</p></div>'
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
    '</p></header><div class="detail-layout"><div><h2>主要观点 <small>' +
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
    '</p></header>' +
    '<div class="detail-layout"><div>' +
    (b.first ? detailBlock('从这里读起', b.first) : '') +
    (b.ask ? detailBlock('带着问题读', b.ask) : '') +
    '<h2>书中的观点</h2><div class="stack">' +
    cited.map(viewSummary).join('') +
    '</div></div>' +
    '<aside class="aside-panel"><h2>版本与资料</h2>' +
    ext(b.url, b.source) +
    (author.reference !== b.url ? '<p>' + ext(author.reference, sourceLabel(author)) + '</p>' : '') +
    '<h2>作者</h2>' +
    authors.map((p) => '<p>' + link('thinker', p.id, p.name + '的观点与书目') + '</p>').join('') +
    '</aside></div></section>'
  );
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
    '</p></header><div class="detail-layout"><div>' +
    detailBlock('怎样理解', v.reason) +
    (v.context ? detailBlock('进一步读', v.context) : '') +
    (v.limit ? detailBlock('适用范围', v.limit) : '') +
    (v.ask ? detailBlock('想一想', v.ask) : '') +
    (related.length ? '<h2>参与对读</h2>' + topicItems(related) : '') +
    '</div><aside class="aside-panel"><h2>阅读线索</h2>' +
    citation +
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
          if (author.id !== p.id && !pairings.has(author.id)) pairings.set(author.id, { author, t });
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
    '<article class="edge"><div class="edge-top">' +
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
    '</span></div></article>'
  );
}
function lanes(support, oppose) {
  return (
    '<div class="lanes">' +
    [
      [support, '赞同的理由', 'support'],
      [oppose, '反对或限定的理由', 'oppose'],
    ]
      .map(
        ([rows, title, cls]) =>
          '<section class="lane ' +
          cls +
          '"><h3><i aria-hidden="true">' +
          (cls === 'support' ? '+' : '−') +
          '</i>' +
          title +
          '</h3>' +
          (rows.length
            ? rows.map((row) => edgeCard(row, cls)).join('')
            : '<p class="lane-empty">当前条目中还没有足够直接的' +
              (cls === 'support' ? '支持' : '反对') +
              '理由。</p>') +
          '</section>',
      )
      .join('') +
    '</div>'
  );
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
    (entry
      ? lanes(entry.support, entry.oppose) +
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
    crumb('topics', '全部哲学问题') +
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
    (discussions.length ? '<h3 class="related-heading">同题对读</h3>' + topicItems(discussions) : '') +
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
    '<details class="fact-note"><summary>有 ' +
    facts.length +
    ' 处说法需要另行核实</summary>' +
    facts
      .map((s) => {
        const check = evidenceCheck(s);
        return (
          '<article><strong>' +
          h(check.label) +
          '</strong><blockquote>' +
          h(s) +
          '</blockquote><p>' +
          h(check.note) +
          '</p></article>'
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
      const thesis = m.kind === 'topic' ? m.item.positions[m.side]?.claim : null;
      const hint = readingHint(m);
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
        h(resultLabel(m)) +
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
  const hit = state.report?.hits[state.selection];
  if (!hit || hit.kind !== 'topic') return { hit };
  const manual = state.matchChoices.get(state.selection);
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
      '<div class="no-matches" tabindex="-1"><h2>暂未找到相近的哲学判断</h2>' +
      factNote(report.facts) +
      '<p>可以补充你对这件事的看法，也可以试试相关的哲学概念。</p>' +
      link('topics', null, '浏览哲学问题') +
      '</div>';
    return;
  }
  const { hit, topic, side } = selectedResult();
  const savedScroll = box.querySelector('.reading-map')?.scrollTop;
  const showFacts = box.querySelector('.fact-note')?.open;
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
        h(resultLabel(m)) +
        '</option>',
    )
    .join('');
  const alt =
    hit.kind === 'topic'
      ? [hit.item, ...hit.alternatives.map((a) => a.item)].filter((t) => t.id !== topic.id)
      : [];
  box.innerHTML =
    '<div id="result-head" class="results-head" tabindex="-1"><h2>对读结果</h2><span>分析了 ' +
    report.distinct +
    ' 个片段 · ' +
    report.hits.length +
    ' 条线索</span></div>' +
    outline(report) +
    factNote(report.facts) +
    '<div id="reading-detail">' +
    readingPicker(report, options) +
    (hit.related ? '' : excerpt(hit) + reasoningGuide(hit)) +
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
              '<button type="button" data-alternative="' + t.id + '">' + h(t.question) + '</button>',
          )
          .join('') +
        '</div>'
      : '') +
    '</div>' +
    relatedReadings(report.related);
  if (savedScroll) box.querySelector('.reading-map').scrollTop = savedScroll;
  if (showFacts) box.querySelector('.fact-note').open = true;
}
function setActiveTab(type) {
  const tab =
    { thinker: 'thinkers', view: 'ideas', book: 'books', topic: 'compare', topics: 'compare' }[type] ??
    type;
  for (const a of document.querySelectorAll('[data-tab]')) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}
function render(move = false) {
  const [type = 'compare', id] = parts();
  const options = {
    thinker: [lookup.people, authorPage],
    book: [lookup.books, bookPage],
    view: [lookup.views, viewPage],
    topic: [lookup.topics, topicPage],
  };
  let html, title;
  if (type === 'compare') {
    html = desk();
    title = '文本对读';
  } else if (Object.hasOwn(directory, type)) {
    if (type === 'ideas') {
      const filter = [...ideaFilters].find(([, path]) => path === id)?.[0] ?? '全部';
      if (state.lists.ideas.filter !== filter) {
        state.lists.ideas.filter = filter;
        state.lists.ideas.page = 1;
      }
    }
    html = catalogPage(type);
    title = type === 'ideas' && ideaRoute() ? state.lists.ideas.filter + '观点' : directory[type].title;
  } else if (type === 'topics') {
    html = topicIndex();
    title = '哲学问题';
  } else if (Object.hasOwn(options, type) && options[type][0].has(id)) {
    const [map, renderer] = options[type],
      item = map.get(id);
    html = renderer(item);
    title = item.title ?? item.name ?? item.question;
  } else {
    title = '找不到这个条目';
    html =
      '<div class="list-page"><h1>' + title + '</h1>' + link('compare', null, '回到文本对读') + '</div>';
  }
  main.innerHTML = html;
  document.title = title + ' · 哲思图谱';
  setActiveTab(type);
  if (type === 'compare') renderMatches();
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
    document.getElementById('topic-panel').innerHTML = topicAnalysis(t, side, 'topic');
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
  const blob = new Blob([exportArgdown(p.claim, p.support, p.oppose, lookup)], {
    type: 'text/plain;charset=utf-8',
  });
  const objectURL = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = objectURL;
  a.download = choice.topic.id + '-' + (choice.side + 1) + '.argdown';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectURL), 1200);
}
async function submitPassage() {
  const input = document.getElementById('passage'),
    form = document.getElementById('read-form'),
    feedback = document.getElementById('search-feedback');
  if (!input || !form) return;
  const ticket = ++state.ticket;
  state.input = input.value;
  state.selection = 0;
  state.report = null;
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
  const report = await findReadings(state.input, searchIndex, () => ticket === state.ticket);
  if (ticket !== state.ticket || !report) return;
  state.report = report;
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
  if (event.target.id === 'catalog-search') {
    state.lists[page()].term = event.target.value;
    refreshList();
  }
  if (event.target.id === 'passage') {
    state.input = event.target.value;
    state.ticket++;
    state.report = null;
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
    submitPassage();
  }
});
main.addEventListener('keydown', (event) => {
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
  if (event.target.id === 'catalog-group') {
    state.lists[page()].group = event.target.value;
    refreshList();
    return;
  }
  if (event.target.id === 'piece') {
    state.selection = Number(event.target.value);
    renderMatches();
    document.getElementById('piece')?.focus({ preventScroll: true });
  }
});
main.addEventListener('click', (event) => {
  const b = event.target.closest('button');
  if (!b) return;
  if (b.dataset.reading !== undefined || b.dataset.step) {
    state.selection = b.dataset.step
      ? state.selection + Number(b.dataset.step)
      : Number(b.dataset.reading);
    renderMatches();
    const target =
      (b.dataset.step && document.querySelector('[data-step="' + b.dataset.step + '"]:enabled')) ||
      document.getElementById('evidence') ||
      document.getElementById('piece');
    target?.focus({ preventScroll: true });
    document.getElementById('reading-detail')?.scrollIntoView({ block: 'start' });
    announce.textContent = resultLabel(state.report.hits[state.selection]);
    return;
  }
  if (b.dataset.example) {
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
  if (location.hash === url('ideas', ideaRoute()) && main.querySelector('[data-filter="本次新增"]'))
    return;
  render(true);
});
render();
