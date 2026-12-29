import connections from '../data/connections.json' with { type: 'json' };
import readings from '../data/atlas.json' with { type: 'json' };
import { fold } from './search.js';

const webSource =
  'https://github.com/MichaelMillerman/philosophyweb/blob/0ac88a2d3d4e27857c56c7545f6648a5930ab794/data.js';
const tags = { i: '影响线索', c: '批评与争论', r: '回应与讨论' };
const breaks = [0, 1000, 1500, 1700, 1800, 1900, Infinity];
const periods = [
  '公元前',
  '1—999',
  '1000—1499',
  '1500—1699',
  '1700—1799',
  '1800—1899',
  '1900 至今',
];
const shortNames = {
  diogenes: '第欧根尼',
  hildegard: '希尔德加德',
  ockham: '奥卡姆',
  erasmus: '伊拉斯谟',
  cusanus: '库萨努斯',
  pico: '皮科',
  levistrauss: '列维-斯特劳斯',
};
const short = (p) => shortNames[p.id] || p.name.split('·').at(-1);
const key = (value) => fold(value).replace(/[^\p{L}\p{N}]/gu, '');
const pairId = (a, b) => [a, b].sort().join('/');
const perPage = 6;

// A century is only a sorting aid. Display the catalogue's actual wording,
// including uncertain dates, without synthesizing a birth date or a lifespan.
function orderKey(dates) {
  const first = Number(dates.match(/\d+/)[0]);
  const estimate = dates.includes('世纪')
    ? first * 100 - (dates.includes('世纪末') ? 90 : 50)
    : first;
  return /前\d/.test(dates) ? -estimate : estimate;
}

export function atlasIndex(catalog, topics) {
  const { people, books, views } = catalog;
  const index = (rows) => new Map(rows.map((item) => [item.id, item]));
  const person = index(people),
    book = index(books),
    view = index(views);
  const records = new Map();
  const forAuthor = new Map(people.map((p) => [p.id, []]));
  const relations = new Map(people.map((p) => [p.id, new Map()]));
  const time = people.slice().sort((a, b) => orderKey(a.dates) - orderKey(b.dates));
  const periodOf = (p) => breaks.findIndex((bound) => orderKey(p.dates) < bound);
  const eras = periods.map((name, i) => ({ name, items: time.filter((p) => periodOf(p) === i) }));
  const names = time.map((p) => [p, [p.name, p.latin, ...(p.aliases ?? []), p.school].map(key)]);
  function search(text) {
    const q = key(text);
    if (!q) return [];
    const matching = names.filter(([, list]) => list.some((n) => n.includes(q)));
    const score = ([, list]) => (list.includes(q) ? 0 : list.some((n) => n.startsWith(q)) ? 1 : 2);
    return matching.sort((a, b) => score(a) - score(b)).map(([p]) => p);
  }
  function relation(a, b) {
    const id = pairId(a, b);
    if (!records.has(id)) {
      const record = { types: [], topics: [] };
      records.set(id, record);
      relations.get(a).set(b, record);
      relations.get(b).set(a, record);
    }
    return records.get(id);
  }
  for (const v of views) forAuthor.get(v.author).push(v);
  // Curated readings bind an argument to a concrete work. Index links below
  // are deliberately undirected: they are leads, not claims about causality.
  for (const [left, right, label, question, note, source] of readings) {
    const v1 = view.get(left),
      v2 = view.get(right);
    relation(v1.author, v2.author).reading = { label, question, note, source, v1, v2 };
  }
  for (const [a, b, type] of connections) {
    const { types } = relation(a, b);
    if (!types.includes(type)) types.push(type);
  }
  // Two authors quoted in the same debate need never have met, nor taken
  // opposite sides. Keep that editorial connection in a separate lens.
  for (const topic of topics) {
    const authors = new Map();
    for (const pos of topic.positions)
      for (const edge of [...pos.support, ...pos.oppose]) {
        const v = view.get(edge.view);
        if (!authors.has(v.author)) authors.set(v.author, v);
      }
    const ids = [...authors.keys()];
    for (const [i, a] of ids.entries())
      for (const b of ids.slice(i + 1)) {
        relation(a, b).topics.push({ topic, authors });
      }
  }
  function neighbors(id, lens = 'map') {
    const entries = [...relations.get(id)].map(([other, record]) => ({
      other: person.get(other),
      ...record,
    }));
    return lens === 'questions'
      ? entries.filter((e) => e.topics.length).sort((a, b) => b.topics.length - a.topics.length)
      : entries.filter((e) => e.reading || e.types.length);
  }
  return {
    person,
    view,
    book,
    forAuthor,
    search,
    neighbors,
    eras,
    time,
    periodOf,
    between: (a, b) => records.get(pairId(a, b)),
  };
}

// Percent coordinates for a six-spoke chart. Use HTML buttons on top of
// decorative SVG so labels reflow, tap targets remain large and tab order
// continues to make sense on small screens.
const places = [
  [],
  [[78, 20]],
  [
    [18, 50],
    [82, 50],
  ],
  [
    [18, 20],
    [82, 20],
    [50, 84],
  ],
  [
    [18, 20],
    [82, 20],
    [18, 80],
    [82, 80],
  ],
  [
    [18, 17],
    [82, 17],
    [18, 50],
    [82, 50],
    [50, 84],
  ],
  [
    [18, 17],
    [82, 17],
    [18, 50],
    [82, 50],
    [18, 83],
    [82, 83],
  ],
];

export function createAtlas({ h, catalog, topics, main }) {
  const win = main.ownerDocument.defaultView;
  const anchor = (path, label, cls = 'text-link') =>
    `<a href="#/${h(path)}" class="${cls}">${h(label)}</a>`;
  const pathFor = (a, b) => 'atlas/' + a + '/pair/' + b;
  const q = (s) => main.querySelector(s);
  const atlasPath = 'atlas/';
  let db, current, peer, graph, period, pairChoice;
  const states = new Map();
  function header(mode) {
    const id = current.id,
      root = atlasPath + id;
    const selected = graph.selected;
    const tabs = [
      ['map', root, '关系图'],
      ['pair', pathFor(id, mode === 'pair' ? peer.id : selected), '人物对比'],
      ['timeline', root + '/timeline', '时间线'],
    ];
    return `<div class="at-header">
      <div><p class="overline">思想图谱　/　${catalog.people.length} 位思想家</p>
        <h1>${mode === 'timeline' ? '思想时间线' : mode === 'pair' ? '人物对比' : '思想关系图'}</h1></div>
      <div class="at-index-links">${anchor('concepts','概念图谱')}${anchor('systems','人物研读')}${anchor('thinkers', '思想家索引')}${anchor('ideas', '观点索引')}</div>
    </div>
    <div class="at-tools">
      <div class="at-tabs" role="group" aria-label="图谱视图">${tabs
        .map(
          ([kind, url, title]) =>
            `<a href="#/${url}" ${mode === kind ? 'aria-current="page"' : ''}>${title}</a>`,
        )
        .join('')}</div>
      <div class="at-finder"><form id="at-find" role="search">
        <input type="search" id="at-term" autocomplete="off" aria-label="搜索姓名或学派，打开人物关系图" aria-controls="at-results" placeholder="姓名、译名或学派">
        <button type="submit" aria-label="查找思想家"><svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg></button>
      </form></div>
    </div>
    <div id="at-results" hidden></div>`;
  }
  function matches() {
    const term = q('#at-term').value.trim(),
      box = q('#at-results');
    box.hidden = !term;
    if (!term) {
      box.innerHTML = '';
      return;
    }
    const rows = db.search(term);
    box.innerHTML = `<div class="at-row"><p role="status">${rows.length ? '选择人物打开关系图 · ' + rows.length + ' 位' : '找不到对应的人物，试试其他译名。'}</p>
      <button type="button" class="text-link" data-at-clear>收起</button></div>
      <div class="at-found">${rows.map((p) => `<a href="#/atlas/${p.id}"><strong>${h(p.name)}</strong><small>${h(p.school)}　·　${h(p.dates)}</small></a>`).join('')}</div>`;
  }

  function relationship(record, lens) {
    if (lens === 'questions') return '同题 ' + record.topics.length;
    return record.reading?.label ?? record.types.map((type) => tags[type]).join(' · ');
  }
  function kind(record, lens) {
    if (lens === 'questions') return 'topic';
    if (!record.reading) return 'index';
    return ['批评', '争论', '修正'].includes(record.reading.label) ? 'critique' : 'study';
  }
  function pairIdeas(a, entry) {
    return entry.v1.author === a.id ? [entry.v1, entry.v2] : [entry.v2, entry.v1];
  }
  function detail(record) {
    const a = current,
      b = record.other;
    const { reading, types, topics: shared } = record;
    const label = relationship(record, graph.lens);
    let body;
    if (graph.lens === 'questions') {
      body = `<h3>${h(shared[0].topic.question)}</h3><p>从同一问题出发，比较两位作者各自能解释的部分。以下配对由本书编排，不推定两人有过交往或意见相反。</p>
      <p>${anchor('topic/' + shared[0].topic.id, '查看双方的论证 →')}</p>`;
    } else if (reading) {
      body = `<h3>${h(reading.question)}</h3><p>${h(reading.note)}</p><p class="at-source">查阅　${h(reading.source)}</p>`;
    } else {
      body = `<h3>${h(short(b))}的问题</h3><p>${h(b.question)}</p>
      <p class="at-source">${h(types.map((type) => tags[type]).join('、'))}见 <a class="text-link" href="${webSource}" target="_blank" rel="noopener noreferrer">The Philosophy Web ↗</a>。此处仅列索引线索，影响方向与具体分歧有待核对原作。</p>`;
    }
    return `<div class="at-label">${h(short(a))}　／　${h(label)}</div>
      <h2>${anchor('thinker/' + b.id, b.name, 'cover-link')}</h2><p class="at-bio">${h(b.dates)} · ${h(b.school)}</p>
      ${body}
      <div class="at-actions">${anchor(pathFor(a.id, b.id), '对比两人', 'button primary')}
      ${anchor('atlas/' + b.id, '以' + short(b) + '为中心 →')}</div>`;
  }
  function chart() {
    const { lens, selected } = graph;
    const rows = db.neighbors(current.id, lens);
    const index = rows.findIndex((r) => r.other.id === selected);
    const offset = Math.floor(index / perPage) * perPage;
    const group = rows.slice(offset, offset + perPage);
    const spots = places[group.length];
    const edges = [],
      nodes = [];
    group.forEach((record, n) => {
      const b = record.other,
        [x, y] = spots[n];
      const active = b.id === selected,
        category = kind(record, lens);
      const label = relationship(record, lens);
      edges.push(
        `<path class="at-${category}${active ? ' chosen' : ''}" d="M50 50 Q${(50 + x) / 2} ${50 + (y - 50) * 0.85} ${x} ${y}" vector-effect="non-scaling-stroke"/>`,
      );
      nodes.push(`<button type="button" class="at-spoke at-${category}" style="left:${x}%;top:${y}%" data-at-node="${b.id}"
        aria-controls="at-detail" aria-pressed="${active}" aria-label="${h(b.name + '，' + label)}"><b>${h(short(b))}</b><small>${h(label)}</small></button>`);
    });
    const more = rows.length > perPage;
    return `<div class="at-layout">
      <div>
        <div class="at-row at-lenses">
          <div class="at-row" role="group" aria-label="连线依据">${[
            ['map', '人物关联'],
            ['questions', '同题对读'],
          ]
            .map(([type, label]) => {
              const count = db.neighbors(current.id, type).length;
              return count
                ? `<button type="button" data-at-lens="${type}" aria-pressed="${type === lens}">${label} ${count}</button>`
                : '';
            })
            .join('')}</div>
          ${
            more
              ? `<div class="at-pager"><button type="button" data-at-move="-1" aria-label="上一组">←</button>
          <span>${offset / perPage + 1} / ${Math.ceil(rows.length / perPage)}</span><button type="button" data-at-move="1" aria-label="下一组">→</button></div>`
              : ''
          }
        </div>
        <div class="at-sky" role="group" aria-label="${h(current.name)}的关系图，选择人物查看依据">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${edges.join('')}</svg>
          <a class="at-core" href="#/thinker/${current.id}" aria-label="阅读${h(current.name)}的人物导读">
            <b>${h(short(current))}</b><small>人物导读 ↗</small>
          </a>${nodes.join('')}
        </div>
        <div class="at-key">${lens === 'map' ? '<span>著作线索</span><span>批评与修正</span><span>关系索引</span>' : '<span>编辑配对 · 共享议题</span>'}</div>
      </div>
      <section id="at-detail" aria-live="polite" aria-atomic="true">${detail(rows[index])}</section>
    </div>`;
  }
  function mapPage() {
    return `<section id="at-graph">${chart()}</section>
      <div class="at-note"><p>选择外围人物可查看连线依据。点中央人物读导读，也可沿右侧或下方的链接切换中心。</p>
        <p>关系索引取自 <a href="${webSource}" class="text-link" target="_blank" rel="noopener noreferrer">The Philosophy Web ↗</a>。连线不表示赞同程度，距离与位置不代表历史年代。</p></div>`;
  }
  function selectPerson(person, excluded, side) {
    return `<label class="at-picker"><span>${side === 'left' ? '第一位' : '第二位'}</span><select data-at-picker="${side}">${db.eras
      .map(
        (era) =>
          `<optgroup label="${era.name}">${era.items
            .filter((p) => p !== excluded)
            .map(
              (p) =>
                `<option value="${p.id}" ${p === person ? 'selected' : ''}>${h(p.name)}</option>`,
            )
            .join('')}</optgroup>`,
      )
      .join('')}</select></label>`;
  }
  function column(person, selected) {
    const book = db.book.get(selected.book);
    const cite = [
      book && anchor('book/' + book.id, '《' + book.title + '》'),
      h(selected.passage || ''),
    ]
      .filter(Boolean)
      .join(' ');
    return `<article class="at-col">
      <h2>${anchor('thinker/' + person.id, person.name, 'cover-link')}</h2>
      <p class="at-bio">${h(person.school)}　·　${h(person.dates)}</p>
      <p class="at-q">${h(person.question)}</p>
      <label class="at-view">对读观点<select data-at-view="${person.id}" aria-label="选择${h(person.name)}的观点">${db.forAuthor
        .get(person.id)
        .map(
          (v) =>
            `<option value="${v.id}" ${v === selected ? 'selected' : ''}>${h(v.title)}</option>`,
        )
        .join('')}</select></label>
      <p class="at-claim">${h(selected.claim)}</p><p>${h(selected.reason)}</p>
      <p class="at-source">${cite || h(person.start)}</p><div class="at-row">
        ${anchor('view/' + selected.id, '观点与出处 →')}${anchor('atlas/' + person.id, '查看关系图')}</div></article>`;
  }
  function pairBody() {
    const record = db.between(current.id, peer.id);
    const note = record?.reading,
      shared = record?.topics || [];
    const { left, right, mode } = pairChoice;
    const currentTopic = shared.find((m) => m.topic.id === mode);
    const caption =
      note && mode === 'note'
        ? `<strong>${h(note.question)}</strong>
      <span>${h(note.note)}</span><small>查阅　${h(note.source)}</small>`
        : currentTopic
          ? `<strong>${anchor('topic/' + currentTopic.topic.id, currentTopic.topic.question + ' →')}</strong><span>本书选取同题的两个观点。打开议题可核对它们在论证中的具体作用。</span>`
          : '自由选读。比较两条观点分别在回答什么问题，它们的前提和适用条件是否相同？';
    return `<div class="at-brief">
      ${
        note || shared.length
          ? `<label>对读角度<select data-at-context>
        ${note ? `<option value="note" ${mode === 'note' ? 'selected' : ''}>著作线索 · ${h(note.question)}</option>` : ''}
        ${shared.map(({ topic: t }) => `<option value="${t.id}" ${mode === t.id ? 'selected' : ''}>同题 · ${h(t.question)}</option>`).join('')}
        <option value="free" ${mode === 'free' ? 'selected' : ''}>自由选读</option>
      </select></label>`
          : ''
      }
      <div aria-live="polite">${caption}</div></div>
      <div class="at-columns">${column(current, left)}${column(peer, right)}</div>`;
  }
  function choose(mode) {
    const a = current.id,
      b = peer.id;
    const record = db.between(a, b);
    const shared = record?.topics.find((e) => e.topic.id === mode);
    const [left, right] =
      mode === 'note' && record?.reading
        ? pairIdeas(current, record.reading)
        : shared
          ? [shared.authors.get(a), shared.authors.get(b)]
          : [db.forAuthor.get(a)[0], db.forAuthor.get(b)[0]];
    pairChoice = { mode, left, right };
  }
  function pairPage() {
    const record = db.between(current.id, peer.id);
    const sharedId = record?.topics[0]?.topic.id;
    choose(
      record?.reading && !(graph.lens === 'questions' && sharedId) ? 'note' : sharedId || 'free',
    );
    return `<section class="at-duo">
      <div class="at-pickers">${selectPerson(current, peer, 'left')}
        ${anchor(pathFor(peer.id, current.id), '互换 ⇄', 'text-link')}
        ${selectPerson(peer, current, 'right')}</div><div id="at-pair">${pairBody()}</div>
      </section>`;
  }
  function timeline() {
    const eras = db.eras,
      max = Math.max(...eras.map((e) => e.items.length));
    const rows = period === -1 ? db.time : eras[period].items;
    return `<div class="at-time-tools"><p>按生年或记载的活动年代排列。按世纪记载的人物粗略排序，保留原有纪年。</p>
      <button class="text-link" type="button" data-at-era="-1" aria-pressed="${period === -1}">全部 ${db.time.length} 位</button></div>
      <div class="at-histogram" role="group" aria-label="按年代查看人数和人物">${eras
        .map(
          (e, i) =>
            `<button type="button" data-at-era="${i}" aria-pressed="${period === i}"><b>${e.items.length}</b>
          <i style="height:${Math.round((64 * e.items.length) / max) + 5}px"></i><span>${e.name}</span></button>`,
        )
        .join('')}</div>
      <div class="at-row at-title"><h2 role="status">${period === -1 ? '全部年代' : eras[period].name}　·　${rows.length} 位</h2>
      ${rows.includes(current) ? `<button type="button" class="text-link" data-at-locate>定位${h(short(current))} ↓</button>` : ''}</div>
      <ol class="at-line">${rows
        .map(
          (p) =>
            `<li ${current === p ? 'class="is-center"' : ''}><div>${h(p.dates)}</div>
        <div><h3>${anchor('atlas/' + p.id, p.name, 'cover-link')} <small>${h(p.school)}</small></h3>
        <p>${h(p.question)}</p></div>
        ${p === current ? anchor('thinker/' + p.id, '人物导读 →') : anchor(pathFor(current.id, p.id), '与' + short(current) + '对比')}</li>`,
        )
        .join('')}</ol>`;
  }
  function page(id) {
    db ??= atlasIndex(catalog, topics);
    const [, , , kind, other] = win.location.hash.split('/');
    current = db.person.get(id || 'lacan');
    if (!current)
      return `<section class="list-page"><h1>未找到这位思想家</h1>${anchor('atlas', '回到思想图谱')}</section>`;
    if (!states.has(current.id)) {
      const first = db.neighbors(current.id)[0];
      states.set(current.id, { lens: 'map', selected: first.other.id });
    }
    graph = states.get(current.id);
    peer = db.person.get(other) || db.person.get(graph.selected);
    if (peer === current) peer = db.person.get(graph.selected);
    const mode = kind === 'pair' || kind === 'timeline' ? kind : 'map';
    period = db.periodOf(current);
    return `<section class="atlas-page list-page">${header(mode)}
      ${mode === 'timeline' ? `<section id="at-timeline">${timeline()}</section>` : mode === 'pair' ? pairPage() : mapPage()}</section>`;
  }

  function focus(selector) {
    q(selector)?.focus({ preventScroll: true });
  }
  main.addEventListener('input', (e) => {
    if (e.target.id === 'at-term') matches();
  });
  main.addEventListener('keydown', (e) => {
    if (e.target.id === 'at-term' && e.key === 'Escape') {
      e.preventDefault();
      q('#at-term').value = '';
      matches();
    }
  });
  main.addEventListener('submit', (e) => {
    if (e.target.id !== 'at-find') return;
    e.preventDefault();
    matches();
    const links = main.querySelectorAll('.at-found a');
    if (links.length === 1) links[0].click();
    else if (links.length) links[0].focus();
    else focus('#at-term');
  });
  main.addEventListener('click', (e) => {
    if (e.target.closest('.at-found a, [data-at-clear]')) {
      q('#at-term').value = '';
      matches();
      if (e.target.closest('[data-at-clear]')) focus('#at-term');
      return;
    }
    const b = e.target.closest('.atlas-page button');
    if (!b) return;
    const { atNode, atLens, atMove, atEra, atLocate } = b.dataset;
    if (atNode || atLens || atMove) {
      if (atLens) graph.lens = atLens;
      const rows = db.neighbors(current.id, graph.lens);
      const index = rows.findIndex((r) => r.other.id === graph.selected);
      const nextPage = Math.floor(index / perPage) + Number(atMove);
      const pages = Math.ceil(rows.length / perPage);
      graph.selected = atNode || rows[atMove ? ((nextPage + pages) % pages) * perPage : 0].other.id;
      q('#at-graph').innerHTML = chart();
      const pairTab = q('.at-tabs a:nth-child(2)');
      pairTab.href = '#/' + pathFor(current.id, graph.selected);
      focus(
        atNode
          ? '[data-at-node="' + atNode + '"]'
          : atLens
            ? '[data-at-lens="' + atLens + '"]'
            : '[data-at-move="' + atMove + '"]',
      );
    } else if (atEra !== undefined) {
      period = Number(atEra);
      q('#at-timeline').innerHTML = timeline();
      focus('[data-at-era="' + atEra + '"]');
    } else if (atLocate !== undefined) {
      const location = q('.at-line .is-center a');
      location?.focus({ preventScroll: true });
      location?.scrollIntoView({ block: 'center' });
    }
  });
  main.addEventListener('change', (e) => {
    const { atPicker, atContext, atView } = e.target.dataset;
    const selected = e.target.value;
    if (atPicker) {
      win.location.hash =
        '#/' + (atPicker === 'left' ? pathFor(selected, peer.id) : pathFor(current.id, selected));
    } else if (atContext !== undefined || atView) {
      if (atView) {
        pairChoice.mode = 'free';
        pairChoice[atView === current.id ? 'left' : 'right'] = db.view.get(selected);
      } else if (selected === 'free') pairChoice.mode = 'free';
      else choose(selected);
      q('#at-pair').innerHTML = pairBody();
      focus(atView ? '[data-at-view="' + atView + '"]' : '[data-at-context]');
    }
  });
  return { page };
}
