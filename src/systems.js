import systems from '../data/systems.json' with { type: 'json' };
import connections from '../data/connections.json' with { type: 'json' };
import passages from '../data/passages.json' with { type: 'json' };
import { guideBookIds } from './guides.js';
import { comparison } from './comparison.js';
import { fold } from './search.js';

const features = new Map(systems.profiles.map((entry) => [entry.id, entry]));
const guided = new Set(guideBookIds);
const clips = new Map(passages.map((clip) => [clip.view, clip]));
const levels = ['起步', '进阶', '深读'];
const searchKey = (s) => fold(s).replace(/[^\p{L}\p{N}]/gu, '');
const number = (n) => String(n).padStart(2, '0');
const group = (map, id, item) => {
  if (!map.has(id)) map.set(id, []);
  map.get(id).push(item);
};

// Everything in a study path refers to a specific view. The catalogue can supply a
// witness or a scholarly reference instead of a book written by the thinker.
export function createSystems({ main, h, lookup }) {
  const { people, views, books, topics } = lookup;
  const byAuthor = new Map(),
    byWork = new Map(),
    works = new Map(),
    linked = new Map();
  const uses = new Map(),
    index = [];
  let term = '',
    mode = 'all',
    limit = 24;
  for (const v of views.values()) {
    group(byAuthor, v.author, v);
    if (v.book) group(byWork, v.book, v);
  }
  for (const b of books.values()) {
    group(works, b.author, b);
    if (b.coauthor) group(works, b.coauthor, b);
  }
  for (const [a, b] of connections) {
    group(linked, a, b);
    group(linked, b, a);
  }
  for (const t of topics.values()) {
    const seen = new Set(
      t.positions.flatMap((p) => [...p.support, ...p.oppose].map((e) => e.view)),
    );
    for (const v of seen) group(uses, v, t);
  }
  // Editorial features first. All other authors remain searchable by their own
  // concepts, even if they have no standalone work in the catalogue.
  for (const id of new Set([...features.keys(), ...people.keys()])) {
    const p = people.get(id),
      topic = features.get(id);
    const names = [p.name, p.latin, ...(p.aliases || [])].map(searchKey);
    const related = [
      p.school,
      p.group,
      p.question,
      topic?.title,
      ...byAuthor.get(id).map((v) => v.title),
      ...(works.get(id) || []).map((b) => b.title),
    ]
      .filter(Boolean)
      .map(searchKey);
    index.push({ p, topic, names, related });
  }
  function link(path, title, cls = 'sy-link') {
    return `<a class="${cls}" href="#/${h(path)}">${h(title)}</a>`;
  }
  function reference(url, label) {
    return `<a class="sy-link" href="${h(url)}" target="_blank" rel="noopener noreferrer">${h(label)} ↗</a>`;
  }
  function source(v) {
    const book = books.get(v.book);
    const cue = v.passage || (book && systems.books[book.id]?.[0]);
    return `<div class="sy-source">${book ? link('book/' + book.id, '《' + book.title + '》') : ''}${cue ? '<span>' + h((v.passage ? '' : '检索主题 · ') + cue) + '</span>' : ''}${link('view/' + v.id, '核对观点 ↗')}</div>`;
  }
  function passage(v) {
    const c = clips.get(v.id);
    return c
      ? `<figure class="sy-quote"><blockquote>${h(c.quote)}</blockquote><figcaption>${reference(c.url, c.source + ' · ' + c.edition)}</figcaption></figure>`
      : '';
  }
  const exercises = Object.keys(systems.books).map((id) => {
    const book = books.get(id);
    const author = [book.author, book.coauthor].filter(Boolean).map((k) => people.get(k));
    const [theme, question] = systems.books[id];
    const words = [
      book.title,
      book.original,
      theme,
      question,
      ...author.flatMap((a) => [a.name, a.latin, ...(a.aliases || [])]),
    ]
      .filter(Boolean)
      .map(searchKey);
    return { book, byline: author.map((a) => a.name).join('、'), question, words };
  });
  function exerciseList(key) {
    const hits = exercises.filter(({ words }) => !key || words.some((w) => w.includes(key)));
    return `<p role="status" class="sy-total">${hits.length ? '共 ' + hits.length + ' 本' + (hits.length > limit ? ' · 已显示 ' + limit + ' 本' : '') : '没有匹配的练习。试试书名、作者或问题中的词。'}</p>
      <ul class="sy-index">${hits
        .slice(0, limit)
        .map(
          ({ book, byline, question }) => `<li><a href="#/book/${h(book.id)}">
          <span>《${h(book.title)}》</span>
          <strong>${h(question)}</strong>
          <small>${h(byline)}<b aria-hidden="true">↗</b></small>
        </a></li>`,
        )
        .join('')}</ul>
      ${hits.length > limit ? '<button class="outline" data-system-more type="button">再看 ' + Math.min(24, hits.length - limit) + ' 本</button>' : ''}`;
  }
  function list() {
    const key = searchKey(term);
    if (mode === 'books') return exerciseList(key);
    const hits = index.filter(
      (r) =>
        (mode === 'all' || r.topic) &&
        (!key || r.names.some((n) => n.includes(key)) || r.related.some((n) => n.includes(key))),
    );
    if (key)
      hits.sort(
        (a, b) =>
          Number(b.names.some((n) => n.includes(key))) -
          Number(a.names.some((n) => n.includes(key))),
      );
    return `<p role="status" class="sy-total">${hits.length ? '共 ' + hits.length + ' 位' + (hits.length > limit ? ' · 已显示 ' + limit + ' 位' : '') : '没有匹配的人物。可以尝试更短的名称。'}</p>
      <ul class="sy-index">${hits
        .slice(0, limit)
        .map(
          ({ p, topic }) => `<li><a href="#/systems/${h(p.id)}">
        <span>${h(p.name)}</span>
        <strong>${h(topic?.title || p.question)}</strong>
        <small>${topic ? '情境专题' : '目录导读'} · ${h(p.school)}<b aria-hidden="true">↗</b></small>
      </a></li>`,
        )
        .join(
          '',
        )}</ul>${hits.length > limit ? '<button class="outline" data-system-more type="button">再看 ' + Math.min(24, hits.length - limit) + ' 位</button>' : ''}`;
  }
  function directory() {
    return `<section class="list-page sy">
      <div class="sy-row"><span class="sy-kicker">研读路径　/　${people.size} 位思想家</span>${link('thinkers', '人物索引 →')}</div>
      <h1>思想体系</h1>
      <p class="sy-intro">从一件日常小事出发，沿着三个观点追问。也可以查找任一思想家，按问题、作品和分歧展开阅读。</p>
      <div class="sy-toolbar">
        <input id="sy-query" type="search" aria-label="查找人物、学派、观点或书名" value="${h(term)}" placeholder="搜索姓名、学派、观点或书名">
        <div class="chips" role="group" aria-label="导读类型">${[
          ['all', '全部人物'],
          ['cases', '情境专题 ' + features.size],
          ['books', '书目练习 ' + exercises.length],
        ]
          .map(
            ([id, label]) =>
              `<button type="button" aria-pressed="${mode === id}" data-system-mode="${id}">${label}</button>`,
          )
          .join('')}</div>
      </div>
      <div id="sy-results">${list()}</div>
    </section>`;
  }
  main.addEventListener('input', (event) => {
    if (event.target.id !== 'sy-query') return;
    term = event.target.value;
    limit = 24;
    main.querySelector('#sy-results').innerHTML = list();
  });
  main.addEventListener('click', (event) => {
    const button = event.target.closest('[data-system-mode],[data-system-more]');
    if (!button) return;
    const next = button.dataset.systemMode;
    const prior = limit;
    if (next) {
      mode = next;
      limit = 24;
      for (const el of main.querySelectorAll('[data-system-mode]'))
        el.setAttribute('aria-pressed', String(el.dataset.systemMode === mode));
    } else limit += 24;
    const host = main.querySelector('#sy-results');
    host.innerHTML = list();
    if (!next) host.querySelectorAll('.sy-index a')[prior]?.focus();
  });

  function step(v, lesson, i) {
    return `<li>
      <span class="sy-n" aria-hidden="true">${number(i + 1)}</span>
      <article>
        <h3>${h(v.title)}</h3>
        <p>${h(lesson || v.claim)}</p>
        ${source(v)}
        <details><summary>${lesson ? '展开理论依据' : '查看论证与边界'}</summary>
        ${lesson ? '<p>' + h(v.claim) + '</p>' : ''}
        <p>${h(v.reason)}</p>${v.limit ? '<p>' + h(v.limit) + '</p>' : ''}${passage(v)}
        </details>
      </article>
    </li>`;
  }
  function counterpoint(p, feature) {
    const [id, question] = feature.contrast;
    const lens = views.get(id),
      other = people.get(lens.author);
    return `<section class="sy-alt">
      <span class="sy-kicker">换个立场　/　编辑对读</span>
      <h2>${h(other.name)} · ${h(lens.title)}</h2>
      <p>${h(lens.claim)}</p>${source(lens)}
      <p class="sy-question">${h(question)}</p>
      <div class="sy-row">${link('atlas/' + p.id + '/pair/' + other.id, '比较两位思想家 →')}${link('systems/' + other.id, '读另一条路径 →')}</div>
    </section>
    <section class="sy-change">
      <span class="sy-kicker">改变一个条件</span>
      <h2>${h(feature.variation[0])}</h2>
      <details><summary>想好之后，查看一种分析</summary><p>${h(feature.variation[1])}</p></details>
    </section>`;
  }

  function compare(p, ordered) {
    const matches = new Map();
    for (const v of ordered)
      for (const t of uses.get(v.id) || []) {
        if (matches.has(t.id)) continue;
        const c = comparison(t, v.id);
        const other = views.get(c.response?.view);
        if (!other || other.author === p.id) continue;
        matches.set(t.id, { v, c, other, t });
      }
    if (!matches.size) {
      const ids = [...new Set(linked.get(p.id))].slice(0, 3);
      return `<section class="sy-pairs"><h2>并读其他人物</h2>
      <p class="sy-muted">人物索引提供阅读线索。若想比较分歧，先核对两人是否讨论同一个问题。</p>
      ${ids.map((id) => link('atlas/' + p.id + '/pair/' + id, '与' + people.get(id).name + '比较 →')).join('')}</section>`;
    }
    return `<section class="sy-pairs"><h2>同题对读</h2>
      <p class="sy-muted">以下是对同一主张的不同解读。它们可以只涉及一个前提，未必是作者间的直接争论。</p>
      ${[...matches.values()]
        .slice(0, 4)
        .map(
          ({ v, c, other, t }) => `<details>
        <summary>${h(t.question)}</summary>
        <p class="sy-question">${h(c.position.claim)}</p>
        ${link('view/' + v.id, p.name + ' · ' + c.role)}<p>${h(c.own.why)}</p>
        ${link('view/' + other.id, people.get(other.author).name + ' · ' + other.title)}<p>${h(c.response.why)}</p>
        <a href="${h(c.href)}" class="sy-link">展开完整对读 →</a>
      </details>`,
        )
        .join('')}
    </section>`;
  }
  function trail(p) {
    const rows = (works.get(p.id) || []).slice();
    const rank = (b) =>
      p.start.includes('《' + b.title + '》')
        ? p.start.indexOf('《' + b.title + '》')
        : 1000 + levels.indexOf(b.level);
    rows.sort((a, b) => rank(a) - rank(b));
    const sources = [
      ...new Set(
        byAuthor
          .get(p.id)
          .filter((v) => !v.book && v.passage)
          .map((v) => v.passage),
      ),
    ];
    return `<section class="sy-works">
    <h2>${rows.length ? '阅读顺序' : '见证与研究'}</h2><p>${h(p.start)}</p>
    ${
      rows.length
        ? `<ol>${rows
            .map(
              (b) => `<li>
       ${link('book/' + b.id, '《' + b.title + '》')}<small>${h(b.level)}${b.coauthor ? ' · 合著' : ''}</small>
       ${guided.has(b.id) ? link('guides/' + b.id, '精读 →') : ''}
    </li>`,
            )
            .join('')}</ol>`
        : ''
    }
    ${sources.length ? `<details><summary>${rows.length ? '书架外的资料' : '材料位置'} · ${sources.length}</summary><ul>${sources.map((s) => '<li>' + h(s) + '</li>').join('')}</ul></details>` : ''}
    ${reference(p.reference, '查阅人物资料')}</section>`;
  }

  function page(id) {
    if (!id) return directory();
    const p = people.get(id);
    if (!p)
      return `<section class="list-page sy"><h1>未找到这位思想家</h1>${link('systems', '返回研读路径')}</section>`;
    const feature = features.get(id);
    const byPage = byAuthor.get(p.id);
    // Catalogue mode uses material with confirmed locators first. Never attribute
    // the editorial sequence or the modern example to the original author.
    const reading = feature
      ? feature.steps.map(([id, lesson]) => [views.get(id), lesson])
      : byPage
          .slice()
          .sort((a, b) => Number(!!b.passage) - Number(!!a.passage))
          .map((v) => [v, null]);
    const remainder = byPage.filter((v) => !reading.some(([r]) => r.id === v.id));
    return `<section class="list-page sy">
      <div class="sy-row">${link('systems', '← 思想体系')}${link('thinker/' + p.id, p.name + '的人物页 →')}</div>
      <header class="sy-head">
        <div class="sy-kicker">${h(p.name)}　/　${h(p.dates)}　·　${h(p.school)}</div>
        <h1>${h(feature?.title || p.question)}</h1>
        <p class="sy-intro">${h(feature?.scene || p.intro)}</p>
      </header>
      <div class="sy-layout"><div>
      <div class="sy-lead"><span class="sy-kicker">${feature ? '情境专题　/　三步研读' : '目录导读　/　' + byPage.length + ' 条观点'}</span>
      ${feature ? '<h2>' + h(p.question) + '</h2><p class="sy-muted">情境与分析由编者设计。下方列出各步所依据的观点和资料。</p>' : '<p class="sy-muted">按目录整理，优先展示有篇章线索的观点。排列次序仅供阅读参考。</p>'}</div>
      <ol class="sy-track">${reading.map(([v, lesson], i) => step(v, lesson, i)).join('')}</ol>
      ${feature ? counterpoint(p, feature) : ''}
      ${remainder.length ? `<details class="sy-rest"><summary>继续读其他观点 · ${remainder.length}</summary>${remainder.map((v) => link('view/' + v.id, v.title)).join('')}</details>` : ''}
      </div>
      <aside>${trail(p)}${compare(p, [...reading.map(([v]) => v), ...remainder])}
      ${link('atlas/' + id, '人物图谱与时间线 →')}</aside></div>
      <nav class="sy-row sy-foot" aria-label="继续阅读">${link('systems', '查看全部研读路径')}${link('thinker/' + id, '回到人物页')}</nav>
    </section>`;
  }

  function book(id) {
    const b = books.get(id);
    if (!b || guided.has(b.id)) return '';
    const related = byWork.get(b.id);
    const base =
      related.find((v) => clips.has(v.id)) ||
      related.find((v) => v.ask && v.passage) ||
      related.find((v) => v.passage) ||
      related[0];
    const task = systems.books[id];
    const [location, ask, check] = task || [
      base.passage,
      base.ask || people.get(base.author).question,
      base.limit || base.reason,
    ];
    const debate = uses.get(base.id)?.[0],
      c = debate && comparison(debate, base.id);
    return `<section class="sy-book">
      <span class="sy-kicker">${task ? '主题研读　/　编辑练习' : '目录导读　/　从观点读起'}</span>
      <h2>${h(ask)}</h2>
      <p>${task ? '从这个主题找起' : '从这里读起'}　${h(location)}</p>
      ${task && base.passage && base.passage !== location ? '<p class="sy-locator">篇章定位　' + h(base.passage) + '</p>' : ''}
      ${passage(base)}
      <details><summary>${task ? '展开思考提示' : '查看这条观点的理由'}</summary>
        <p>${h(check)}</p>${task ? '<p>' + h(base.claim) + '</p>' : ''}
        <div class="sy-row">${link('view/' + base.id, '读「' + base.title + '」 →')}${c ? '<a class="sy-link" href="' + h(c.href) + '">同题对读 →</a>' : ''}</div>
      </details>
      ${link('systems/' + base.author, '回到' + people.get(base.author).name + '的思想体系 →')}
    </section>`;
  }

  return { page, book };
}
