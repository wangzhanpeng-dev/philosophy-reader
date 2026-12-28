import { fold } from './search.js';

// Store only stable catalogue keys. In particular, a match's source text
// never becomes part of a bookmark or a progress backup.
export function localIds(key, valid) {
  const ids = new Set();
  let persistent = true;
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(stored)) throw Error('Unexpected local format');
    for (const id of stored) if (valid(id)) ids.add(id);
  } catch {
    persistent = false;
  }
  function save() {
    if (!persistent) return;
    try {
      localStorage.setItem(key, JSON.stringify([...ids]));
    } catch {
      persistent = false;
    }
  }
  return {
    ids,
    get persistent() {
      return persistent;
    },
    validate(values) {
      if (!Array.isArray(values) || !values.every((v) => typeof v === 'string' && valid(v)))
        throw Error('Unknown item');
    },
    merge(values) {
      const before = ids.size;
      for (const id of values) ids.add(id);
      if (ids.size !== before) save();
      return ids.size - before;
    },
    toggle(id) {
      if (!valid(id)) return;
      if (ids.has(id)) ids.delete(id);
      else ids.add(id);
      save();
    },
  };
}

const labels = new Map([
  ['all', '全部'],
  ['view', '观点'],
  ['book', '书目'],
  ['thinker', '思想家'],
  ['topic', '主张'],
]);
const icon =
  '<svg aria-hidden="true" width="16" height="19" viewBox="0 0 16 20"><path d="M2 3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v15l-6-4-6 4Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
export function createStudy({ lookup, h, journal, announce, main }) {
  const types = new Map([
    ['thinker', lookup.people],
    ['book', lookup.books],
    ['view', lookup.views],
    ['topic', lookup.topics],
  ]);
  const valid = (key) => {
    if (typeof key !== 'string') return false;
    const [kind, id, side, ...rest] = key.split('/');
    return (
      !rest.length &&
      types.get(kind)?.has(id) &&
      (kind === 'topic' ? ['0', '1'].includes(side) : side === undefined)
    );
  };
  const saved = localIds('philosophy-atlas.saved.v1', valid);
  let filter = 'all',
    query = '',
    limit = 6,
    undo = null,
    timer;
  function describe(key) {
    const [kind, id, side] = key.split('/');
    const item = types.get(kind).get(id);
    const author = lookup.people.get(item.author);
    const title =
      kind === 'thinker'
        ? item.name
        : kind === 'topic'
          ? item.question
          : kind === 'book'
            ? '《' + item.title + '》'
            : item.title;
    const line =
      kind === 'topic'
        ? item.positions[side].claim
        : kind === 'thinker'
          ? item.question
          : kind === 'book'
            ? item.intro
            : item.claim;
    const by = kind === 'topic' ? item.field : kind === 'thinker' ? item.school : author?.name;
    const book = kind === 'view' ? lookup.books.get(item.book) : null;
    const words = [
      title,
      line,
      by,
      book?.title,
      item.original,
      item.latin,
      item.reason,
      author?.latin,
    ].join(' ');
    return { kind, title, line, by, words: fold(words) };
  }
  function bookmark(key, short = false) {
    if (!valid(key)) return '';
    const on = saved.ids.has(key);
    const info = describe(key);
    const label =
      (on ? '取消收藏' : '收藏') + ' · ' + (info.kind === 'topic' ? info.line : info.title);
    return `<button type="button" class="bookmark${short ? ' compact-bookmark' : ''}" data-save="${h(key)}" aria-label="${h(label)}" title="${h(label)}" aria-pressed="${on}">${icon}${short ? '' : '<span>' + (on ? '已收藏' : '收藏' + labels.get(info.kind)) + '</span>'}</button>`;
  }
  let reading, guides, reviews;
  function storageWarning(progress) {
    return (
      journal.problem ||
      (!saved.persistent ||
      !progress.persistent ||
      guides?.persistent === false ||
      reviews?.persistent === false
        ? '浏览器无法保存全部记录，关闭前请导出备份。'
        : '')
    );
  }
  function toolbar(progress) {
    reading = progress;
    const hasItems = !!(
      saved.ids.size ||
      progress.ids.size ||
      journal.size ||
      guides?.ids.size ||
      reviews?.size
    );
    const warning =
      storageWarning(progress) || '默认保存在当前浏览器。备份含笔记、收藏、已读进度和复习日期。';
    return `<div class="study-toolbar">
      <nav aria-label="我的学习分区">
      <button type="button" data-study-jump="reading-progress">已读 ${progress.ids.size} 讲</button>
      <button type="button" data-study-jump="saved"><span data-saved-count>收藏 ${saved.ids.size} 项</span></button>
      <button type="button" data-study-jump="notebook">笔记 ${journal.size} 篇</button>
      </nav><div class="journal-actions">
      <button type="button" class="outline" data-notes="export" ${hasItems ? '' : 'disabled'}>导出学习备份</button>
      <button type="button" class="outline" data-notes="import">导入备份</button><input hidden id="notes-file" type="file" accept=".json,application/json">
      </div></div><p class="small-note" id="notes-message" role="status">${h(warning)}</p>`;
  }
  function collection() {
    return `<section id="saved" tabindex="-1" aria-labelledby="saved-heading">
      <div class="section-top"><h2 id="saved-heading">我的收藏</h2>
      <input id="saved-search" type="search" aria-label="在收藏中检索" placeholder="搜索收藏的作者、观点或书目" value="${h(query)}"></div>
      <div class="chips" aria-label="收藏类别" role="group">${[...labels].map(([k, v]) => `<button type="button" data-saved-kind="${k}" aria-pressed="${filter === k}">${v}</button>`).join('')}</div>
      <div id="saved-results">${list()}</div></section>`;
  }
  function list() {
    const terms = fold(query.trim()).split(/\s+/u);
    const rows = [];
    for (const key of [...saved.ids].reverse()) {
      const info = describe(key);
      if ((filter !== 'all' && filter !== info.kind) || !terms.every((t) => info.words.includes(t)))
        continue;
      rows.push({ key, ...info });
    }
    const removal = undo
      ? `<p role="status" class="removed-item">已取消收藏「${h(describe(undo).title)}」<button type="button" class="text-link" data-undo-save>撤销</button></p>`
      : '';
    if (!rows.length)
      return (
        removal +
        (saved.ids.size
          ? `<p class="small-note">没有匹配的收藏。<button type="button" class="text-link" data-reset-saved>显示全部</button></p>`
          : `<p class="small-note">在对读理由、书目或人物旁点收藏，就能在这里继续读。<a href="#/ideas" class="text-link">浏览观点 →</a></p>`)
      );
    return (
      removal +
      `<p role="status" class="small-note">显示 ${Math.min(limit, rows.length)} / ${rows.length} 项</p><div class="saved-grid">${rows
        .slice(0, limit)
        .map(
          ({ key, kind, title, by, line }) => `<article class="saved-item">
      <div><p class="category">${labels.get(kind)} · ${h(by)}</p>${bookmark(key, true)}</div>
      <h3><a href="#/${h(key)}" class="cover-link">${h(title)}</a></h3><p>${h(line)}</p>
      </article>`,
        )
        .join(
          '',
        )}</div>${rows.length > limit ? '<button class="outline" data-saved-more>显示更多</button>' : ''}`
    );
  }
  function refresh() {
    const results = document.getElementById('saved-results');
    if (!results) return;
    results.innerHTML = list();
    const menu = main.querySelector('.study-actions');
    if (menu && reviews) menu.outerHTML = reviews.menu();
    const warning = storageWarning(reading);
    if (warning) main.querySelector('#notes-message').textContent = warning;
    for (const el of main.querySelectorAll('[data-saved-kind]'))
      el.setAttribute('aria-pressed', String(el.dataset.savedKind === filter));
    main.querySelector('[data-saved-count]').textContent = '收藏 ' + saved.ids.size + ' 项';
    main.querySelector('[data-notes="export"]').disabled = !(
      saved.ids.size ||
      journal.size ||
      reading.ids.size ||
      guides?.ids.size ||
      reviews?.size
    );
  }
  function notify(message, on) {
    announce.textContent = message;
    let toast = document.getElementById('study-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'study-toast';
      document.body.append(toast);
    }
    toast.innerHTML = h(message) + (on ? '<a href="#/journal/saved">查看收藏</a>' : '');
    clearTimeout(timer);
    timer = setTimeout(() => toast.remove(), 4000);
  }
  function act(b) {
    if (b.dataset.studyJump) {
      const target = document.getElementById(b.dataset.studyJump);
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
      return true;
    }
    if (b.dataset.savedKind || b.hasAttribute('data-reset-saved')) {
      if (!b.dataset.savedKind) {
        query = '';
        document.getElementById('saved-search').value = '';
        document.getElementById('saved-search').focus({ preventScroll: true });
      }
      filter = b.dataset.savedKind ?? 'all';
      limit = 6;
      refresh();
      return true;
    }
    if (b.hasAttribute('data-saved-more')) {
      const before = limit;
      limit += 6;
      refresh();
      main.querySelectorAll('.saved-item a')[before]?.focus();
      return true;
    }
    const key = b.hasAttribute('data-undo-save') ? undo : b.dataset.save;
    if (!valid(key)) return false;
    const inSaved = b.closest('#saved');
    saved.toggle(key);
    const on = saved.ids.has(key);
    undo = inSaved && !on ? key : null;
    if (inSaved) {
      refresh();
      (main.querySelector('[data-undo-save]') ?? inSaved).focus({ preventScroll: true });
    } else {
      for (const btn of main.querySelectorAll('[data-save]')) {
        if (btn.dataset.save !== key) continue;
        const label = (on ? '取消收藏' : '收藏') + btn.title.slice(btn.title.indexOf(' · '));
        btn.setAttribute('aria-pressed', String(on));
        btn.setAttribute('aria-label', label);
        btn.title = label;
        const text = btn.querySelector('span');
        if (text) text.textContent = on ? '已收藏' : '收藏' + labels.get(key.split('/')[0]);
      }
    }
    const message = (on ? '已收藏' : '已取消收藏') + (saved.persistent ? '' : '，仅本页有效');
    if (inSaved) announce.textContent = message;
    else notify(message, on);
    return true;
  }
  function serialize(progress) {
    return JSON.stringify(
      {
        ...JSON.parse(journal.serialize()),
        saved: [...saved.ids],
        completed: [...progress.ids],
        guides: [...guides.ids],
        reviews: reviews.serialize(),
      },
      null,
      2,
    );
  }
  function merge(raw, progress) {
    const {
      entries,
      saved: bookmarks = [],
      completed = [],
      guides: books = [],
      reviews: cards = [],
    } = JSON.parse(raw);
    saved.validate(bookmarks);
    progress.validate(completed);
    guides.validate(books);
    reviews.validate(cards);
    const included = new Set([
      ...bookmarks,
      ...completed.map((v) => 'view/' + v),
      ...books.map((v) => 'book/' + v),
      ...entries.map((r) => 'note/' + r.id),
    ]);
    if (cards.some(([key]) => !included.has(key))) throw Error('复习记录缺少来源。');
    const notes = journal.merge(raw);
    const newSaved = saved.merge(bookmarks);
    const newProgress = progress.merge(completed);
    const read = guides.merge(books),
      reviewed = reviews.merge(cards);
    undo = null;
    query = '';
    filter = 'all';
    limit = 6;
    return (
      `已导入 ${notes} 篇笔记、${newSaved} 项收藏、${newProgress} 讲进度、${read} 本精读、${reviewed} 条复习记录。` +
      storageWarning(progress)
    );
  }
  return {
    saved,
    extend(g, r) {
      guides = g;
      reviews = r;
    },
    bookmark,
    act,
    toolbar,
    collection,
    serialize,
    merge,
    search(text) {
      query = text;
      limit = 6;
      refresh();
    },
  };
}
