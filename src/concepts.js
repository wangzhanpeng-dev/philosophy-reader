import concepts from '../data/concepts.json' with { type: 'json' };
import { fold } from './search.js';

// These are editorial comparisons, not claims of historical influence.
const features = new Map(concepts.items.map((item) => [item.id, item]));
const fields = [...new Set(concepts.items.map((item) => item.field))];
const viewsToConcepts = new Map();
const connections = new Map(concepts.items.map((item) => [item.id, []]));
for (const { id, title, lenses } of concepts.items) {
  for (const [view] of lenses) {
    if (!viewsToConcepts.has(view)) viewsToConcepts.set(view, []);
    viewsToConcepts.get(view).push({ id, title });
  }
}
for (const [left, right, relation, question] of concepts.links) {
  connections.get(left).push({ target: features.get(right), relation, question });
  connections.get(right).push({ target: features.get(left), relation, question });
}

// Look up actual cited views, never just a shared author, a topic or a keyword.
export function conceptLinks(viewIds) {
  const entry = new Map();
  for (const id of viewIds)
    for (const item of viewsToConcepts.get(id) ?? []) entry.set(item.id, item);
  return [...entry.values()];
}

const normalize = (text) => fold(text).replace(/[\s·、，。！？《》'’“”()[\]～–—-]+/gu, '');
const dateOrder = (p) => {
  const year = Number(p.dates.match(/\d+/)?.[0]);
  return (p.dates.includes('世纪') ? year * 100 - 50 : year) * (/前\d/.test(p.dates) ? -1 : 1);
};
const unique = (items) => [...new Set(items)];
const limit = 18;
const english = {
  desire: 'desire',
  love: 'love',
  recognition: 'recognition',
  marriage: 'marriage',
  suffering: 'suffering|pain',
  unconscious: 'unconscious',
  freedom: 'freedom|liberty',
  self: 'self',
  continuity: 'personal identity',
  body: 'body|embodiment',
  death: 'death',
  meaning: 'meaning of life',
  nature: 'human nature',
  virtue: 'virtue',
  care: 'care',
  happiness: 'happiness',
  ethics: 'ethics|moral judgment',
  responsibility: 'responsibility',
  power: 'power',
  justice: 'justice',
  wealth: 'wealth',
  labor: 'labor|labour',
  gender: 'gender',
  public: 'public life',
  knowledge: 'knowledge',
  induction: 'induction',
  science: 'science',
  language: 'language',
  promise: 'promise',
  understanding: 'understanding',
  change: 'change',
  dependent: 'dependent origination',
  time: 'time',
  governance: 'governance',
  machines: 'machine mind|artificial intelligence',
  art: 'art',
};
const aliases = {
  love: ['爱情', '相爱', '恋爱', '占有欲'],
  desire: ['欲求', '渴望'],
  unconscious: ['潜意识'],
  machines: ['人工智能', 'AI', '机器意识'],
  self: ['自我意识'],
  care: ['关心'],
  labor: ['劳动价值'],
  wealth: ['金钱'],
  public: ['公共领域'],
  gender: ['性别角色'],
  justice: ['公平'],
  science: ['可证伪性'],
  body: ['具身', '具身性'],
  suffering: ['苦', '苦难'],
  recognition: ['认可', '承认关系'],
  freedom: ['自由意志'],
  language: ['词义', '语言哲学'],
};
export function conceptIndex(lookup) {
  const list = [],
    entries = new Map(),
    byTitle = new Map(),
    authors = new Map(),
    debates = new Map();
  const { people, views, books, topics } = lookup;
  for (const item of concepts.items)
    byTitle.set(item.title, { ...item, selected: true, lenses: [...item.lenses] });
  // The Philosophy Web's original idea headings are individually identifiable in the catalogue.
  // Group exact heading duplicates and preserve each voice. Fromm is the reader's supplement.
  for (const v of views.values()) {
    if (!v.original && v.author !== 'fromm') continue;
    const current = byTitle.get(v.title) ?? { id: 'term-' + v.id, title: v.title, lenses: [] };
    if (!current.lenses.some(([key]) => key === v.id)) current.lenses.push([v.id, v.title]);
    byTitle.set(v.title, current);
  }
  for (const t of topics.values())
    for (const position of t.positions) {
      for (const edge of [...position.support, ...position.oppose]) {
        if (!debates.has(edge.view)) debates.set(edge.view, new Set());
        debates.get(edge.view).add(t.id);
      }
    }
  for (const item of byTitle.values()) {
    const citations = item.lenses
      .map(([id, caption]) => {
        const view = views.get(id),
          author = people.get(view.author),
          book = books.get(view.book);
        return { view, author, book, caption };
      })
      .sort((a, b) => dateOrder(a.author) - dateOrder(b.author));
    const stated = topics.get(item.topic);
    const topicIds = unique(
      [item.topic, ...citations.flatMap(({ view }) => [...(debates.get(view.id) || [])])].filter(
        Boolean,
      ),
    );
    const title = normalize(item.title);
    const names = [
      ...(english[item.id]?.split('|') ?? []),
      ...(aliases[item.id] || []),
      ...citations.flatMap(({ view }) => [view.original, ...(view.aliases || [])]),
    ].filter(Boolean);
    const terms = [
      item.field,
      item.question,
      item.meaning,
      item.example,
      stated?.question,
      ...citations.flatMap(({ author, view, book, caption }) => [
        caption,
        view.title,
        view.claim,
        author.name,
        author.latin,
        author.school,
        author.group,
        ...(author.aliases ?? []),
        book?.title,
        book?.original,
      ]),
    ].filter(Boolean);
    const record = {
      ...item,
      citations,
      topicIds,
      titleKey: title,
      aliases: names.map(normalize),
      // Short English terms such as AI should not match the middle of "faith".
      words: new Set(fold(terms.concat(names).join(' ')).match(/[a-z]+/g) || []),
      search: terms.concat(title, names).map(normalize).join('\n'),
    };
    for (const author of unique(citations.map((row) => row.author.id))) {
      if (!authors.has(author)) authors.set(author, []);
      authors.get(author).push(record);
    }
    entries.set(record.id, record);
    list.push(record);
  }
  function search(query, filter = '') {
    const terms = unique(query.trim().split(/\s+/u).map(normalize).filter(Boolean));
    const exact = normalize(query);
    const score = (entry) =>
      entry.titleKey === exact
        ? 0
        : entry.aliases.includes(exact)
          ? 1
          : entry.titleKey.startsWith(exact)
            ? 2
            : entry.titleKey.includes(exact)
              ? 3
              : 4;
    const rows = list.filter(
      (entry) =>
        (!filter ||
          (filter === 'featured' && entry.selected) ||
          (filter === 'terms' && !entry.selected) ||
          entry.field === filter) &&
        terms.every((term) =>
          /^[a-z]{1,3}$/.test(term) ? entry.words.has(term) : entry.search.includes(term),
        ),
    );
    return terms.length ? rows.sort((a, b) => score(a) - score(b)) : rows;
  }
  return { list, entries, authors, search };
}

// Each coordinate is shared by the SVG path endpoint and an accessible HTML control.
const spots = {
  3: [
    [50, 14],
    [18, 80],
    [82, 80],
  ],
  4: [
    [19, 18],
    [81, 18],
    [19, 82],
    [81, 82],
  ],
  5: [
    [50, 13],
    [17, 37],
    [83, 37],
    [23, 84],
    [77, 84],
  ],
  6: [
    [17, 15],
    [83, 15],
    [17, 50],
    [83, 50],
    [17, 85],
    [83, 85],
  ],
};
export function createConcepts({ main, h, lookup }) {
  let index,
    query = '',
    filter = '',
    size = limit,
    active,
    pair,
    edge;
  const q = (sel) => main.querySelector(sel);
  const link = (path, title, cls = 'text-link') =>
    `<a class="${cls}" href="#/${h(path)}">${h(title)}</a>`;
  const toItem = (item, title = item.title, cls = 'text-link') =>
    link('concepts/' + item.id, title, cls);
  const cite = ({ view, book, author }) =>
    `<div class="cp-cite">${book ? link('book/' + book.id, '《' + book.title + '》') : ''}${h(view.passage || (!book ? author.start : ''))}</div>`;
  const searchButton = (title) =>
    `<button type="button" data-concept-query="${h(title)}" class="text-link">用「${h(title)}」查原文 ↗</button>`;
  function graph(item) {
    const rows = connections.get(item.id),
      spotsFor = spots[rows.length];
    return `<div class="cp-figure">
  <div class="cp-map" role="group" aria-label="${h(item.title)}的关联概念，选择一个查看共同问题">
  <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
   ${spotsFor.map(([x, y], i) => `<line class="${i === edge ? 'is-current' : ''}" x1="50" y1="50" x2="${x}" y2="${y}"/>`).join('')}
  </svg>
  <strong class="cp-center">${h(item.title)}</strong>
  ${rows.map(({ target, relation }, i) => `<button data-cp-edge="${i}" type="button" aria-pressed="${i === edge}" style="left:${spotsFor[i][0]}%;top:${spotsFor[i][1]}%"><b>${h(target.title)}</b><small>${h(relation)}</small></button>`).join('')}
  </div>
  <div class="cp-bridge" aria-live="polite">${bridge(item)}</div>
  </div>`;
  }
  function bridge(item) {
    const { target, question } = connections.get(item.id)[edge];
    return `<p>${h(question)}</p>${toItem(target, '转到「' + target.title + '」 →')}`;
  }
  const top = () =>
    `<nav class="cp-top" aria-label="概念导航">${link('concepts', '← 全部概念')}${link('atlas', '人物图谱 ↗')}</nav>`;
  function listing() {
    const rows = index.search(query, filter);
    return `<div class="cp-count" role="status">${rows.length ? '找到 ' + rows.length + ' 项 · ' + rows.filter((item) => item.selected).length + ' 项精读' : '没有相符的词条'}</div>
  <div class="cp-list">${rows
    .slice(0, size)
    .map(
      (item) => `<a class="cp-card" href="#/concepts/${h(item.id)}">
    <span>${item.selected ? '精读 · ' + h(item.field) : '索引 · ' + h(item.citations[0].author.group)}</span>
    <h3>${h(item.title)}</h3>
    ${item.selected ? '<p>' + h(item.question) + '</p>' : ''}
    <small>${h(unique(item.citations.map(({ author }) => author.name)).join('、'))}</small>
    </a>`,
    )
    .join('')}</div>
    ${rows.length > size ? `<button class="outline cp-more" type="button" data-cp-more>再显示 ${Math.min(rows.length - size, limit)} 项</button>` : ''}
    ${!rows.length ? '<p>试试“欲望”“自由”或一位思想家的名字。</p><button class="text-link" type="button" data-cp-clear>清除筛选</button>' : ''}`;
  }
  function directory() {
    const counts = features.size;
    return `<section class="cp list-page"><header class="cp-front">
   <div><p class="category">CONCEPTS　 /　${counts} 项精读 · ${index.list.length} 个词条</p><h1>概念图谱</h1></div>${link('atlas', '人物图谱 ↗')}</header>
   <div class="cp-search">
    <input type="search" aria-label="查找概念、作者或书名" id="cp-query" value="${h(query)}" placeholder="概念、作者、书名或英文术语">
    <select id="cp-filter" aria-label="筛选词条或精读主题">
    ${[['', '全部词条'], ['featured', '全部精读'], ['terms', '普通索引'], ...fields.map((field) => [field, field])].map(([id, name]) => `<option value="${h(id)}" ${id === filter ? 'selected' : ''}>${h(name)}</option>`).join('')}</select>
   </div>
   <div class="cp-shortcut"><span>常读概念</span>${['desire', 'love', 'freedom', 'justice', 'dependent'].map((id) => toItem(features.get(id))).join('')}</div>
   <div class="cp-listing">${listing()}</div>
   <p class="small-note cp-note">精读按问题连接概念。普通索引沿用原有观点和命题标题，合并同名词条，保留各自的作者与出处。</p></section>`;
  }

  function topicLinks(item, onlyFirst = false) {
    const ids = onlyFirst ? item.topicIds.slice(0, 1) : item.topicIds;
    return ids.length
      ? `<div class="cp-more-links"><span>相关辩题</span>${ids.map((id) => link('topic/' + id, lookup.topics.get(id).question + ' →')).join('')}</div>`
      : '';
  }
  function compareColumn(item, slot) {
    const { author, view, caption } = item.citations[pair[slot]];
    const select =
      item.citations.length > 2
        ? `<select aria-label="选择第 ${slot + 1} 个读法" data-cp-slot="${slot}">
     ${item.citations.map(({ author, caption }, i) => `<option value="${i}" ${i === pair[slot] ? 'selected' : ''} ${i === pair[1 - slot] ? 'disabled' : ''}>${h(author.name + ' · ' + caption)}</option>`).join('')}
    </select>`
        : '';
    return `<article>${select}
   <h3>${h(caption)}</h3>
   <p class="cp-author">${link('thinker/' + author.id, author.name)}　·　${h(author.school)}</p>
   <p>${h(view.claim)}</p>
   <details><summary>理由与出处</summary><p>${h(view.reason)}</p>${cite(item.citations[pair[slot]])}</details>
   ${link('view/' + view.id, '读「' + view.title + '」 →')}
   </article>`;
  }
  function comparison(item) {
    const [a, b] = pair.map((i) => item.citations[i].author.id);
    return `<div class="cp-columns">${compareColumn(item, 0)}${compareColumn(item, 1)}</div>
   ${a !== b ? link('atlas/' + a + '/pair/' + b, '继续对比两位思想家 →') : ''}`;
  }
  function detail(item) {
    return `<section class="cp list-page">${top()}
   <div class="cp-hero">
   <article class="cp-intro"><p class="category">概念精读　 /　${h(item.field)} · <span lang="en">${h(english[item.id].split('|')[0])}</span></p>
    <h1>${h(item.title)}</h1><h2>${h(item.question)}</h2><p>${h(item.meaning)}</p>
    <div class="cp-ponder"><b>想一想</b><p>${h(item.example)}</p></div>
    ${searchButton(item.title)}
   </article>
   <div class="cp-chart"><p class="cp-caption">点选相邻概念，看看它们如何相连</p>${graph(item)}</div>
   </div>
   <section class="cp-section">
   <h2>沿时间读</h2><p class="small-note">按作者生年或活动年代粗排，保留不同传统各自的提问。相邻读法不表示直接影响。</p>
    <ol class="cp-line">${item.citations
      .map(
        ({ author, caption, view }) => `<li>
    <span class="cp-dates">${h(author.dates)}</span><strong>${h(author.name)}</strong><small>${h(author.school)}</small>${link('view/' + view.id, caption + ' ↗')}</li>`,
      )
      .join('')}</ol>
   </section>
   <section class="cp-section"><h2>同题对读</h2>
    <p class="small-note">${item.citations.length > 2 ? '可切换两栏中的读法。' : ''}以下为中文导读，打开理由与出处核对原作。</p>
    <div class="cp-comparison">${comparison(item)}</div></section>
   ${topicLinks(item, true)}
   </section>`;
  }
  function ordinary(item) {
    return `<section class="cp list-page">${top()}
  <div class="cp-term"><p class="category">概念与命题　 /　普通索引</p>
  <h1>${h(item.title)}</h1>${item.citations[0].view.original ? '<p class="cp-en" lang="en">' + h(item.citations[0].view.original) + '</p>' : ''}
  ${searchButton(item.title)}
  ${item.citations
    .map((row) => {
      const { view, author } = row;
      const others = index.authors.get(author.id).filter((r) => !r.selected && r !== item);
      return `<article class="cp-ordinary">
    <h2>${link('thinker/' + author.id, author.name)}</h2>
    <p class="cp-author">${h(author.school)}　·　${h(author.dates)}</p>
    <p class="cp-claim">${h(view.claim)}</p><p>${h(view.reason)}</p>
    ${cite(row)}${link('view/' + view.id, '查看完整观点 →')}
    ${others.length ? '<div class="cp-more-links"><span>同一作者的其他词条</span>' + others.map((entry) => toItem(entry)).join('') + '</div>' : ''}
    </article>`;
    })
    .join('')}
  ${topicLinks(item)}
  ${relatedFeatures(item)}
  </div></section>`;
  }
  function relatedFeatures(item) {
    const exact = conceptLinks(item.citations.map((row) => row.view.id));
    const same = exact.length
      ? exact
      : unique(
          item.citations.flatMap((row) =>
            index.authors.get(row.author.id).filter((entry) => entry.selected),
          ),
        );
    return same.length
      ? `<div class="cp-more-links"><span>${exact.length ? '引用此观点的概念精读' : '涉及这位作者的精读'}</span>${same.map((entry) => toItem(entry)).join('')}</div>`
      : '';
  }
  function page(id) {
    index ??= conceptIndex(lookup);
    active = index.entries.get(id);
    if (!id) return directory();
    if (!active) return `<section class="cp list-page">${top()}<h1>未找到这个词条</h1></section>`;
    if (!active.selected) return ordinary(active);
    edge = 0;
    pair = [
      0,
      Math.max(
        1,
        active.citations.findIndex((row) => row.author.id !== active.citations[0].author.id),
      ),
    ];
    return detail(active);
  }
  function updateList() {
    const box = q('.cp-listing');
    if (box) box.innerHTML = listing();
  }
  main.addEventListener('input', (e) => {
    if (e.target.id !== 'cp-query') return;
    query = e.target.value;
    size = limit;
    updateList();
  });
  main.addEventListener('change', (e) => {
    if (e.target.id === 'cp-filter') {
      filter = e.target.value;
      size = limit;
      updateList();
      return;
    }
    const s = e.target.dataset.cpSlot;
    if (s === undefined || !active?.selected) return;
    pair[Number(s)] = Number(e.target.value);
    q('.cp-comparison').innerHTML = comparison(active);
    q('[data-cp-slot="' + s + '"]').focus({ preventScroll: true });
  });
  main.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.hasAttribute('data-cp-clear')) {
      query = filter = '';
      size = limit;
      q('#cp-query').value = '';
      q('#cp-filter').value = '';
      updateList();
      q('#cp-query').focus();
    }
    if (btn.hasAttribute('data-cp-more')) {
      const before = size;
      size += limit;
      updateList();
      main.querySelectorAll('.cp-card')[before]?.focus({ preventScroll: true });
    }
    if (btn.dataset.cpEdge === undefined || !active?.selected) return;
    edge = Number(btn.dataset.cpEdge);
    main
      .querySelectorAll('[data-cp-edge]')
      .forEach((el, i) => el.setAttribute('aria-pressed', String(i === edge)));
    main
      .querySelectorAll('.cp-map svg line')
      .forEach((el, i) => el.classList.toggle('is-current', i === edge));
    q('.cp-bridge').innerHTML = bridge(active);
  });
  return { page };
}
