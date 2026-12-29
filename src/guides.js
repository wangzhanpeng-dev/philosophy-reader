import tracks from '../data/guides.json' with { type: 'json' };
import { localIds } from './study.js';

const lessons = new Map(
  tracks.flatMap((track) => track.books.map((lesson, i) => [lesson.book, { track, lesson, i }])),
);
export const guideBookIds = [...lessons.keys()];
const number = (n) => String(n).padStart(2, '0');
const path = (id) => '#/guides' + (id ? '/' + id : '');
const motifs = [
  '<path d="M5 32h46M11 32a17 17 0 0 1 34 0M17 32a11 11 0 0 1 22 0M23 32a5 5 0 0 1 10 0M28 3v7M6 15l6 4M50 15l-6 4"/>',
  '<circle cx="20" cy="21" r="15"/><circle cx="36" cy="21" r="15"/><path d="M28 9v24"/>',
  '<path d="M3 34a25 25 0 0 1 50 0H3m8 0a21 21 0 0 1 42 0m-34 0a17 17 0 0 1 34 0m-26 0a13 13 0 0 1 26 0m-18 0a9 9 0 0 1 18 0"/>',
  '<path d="M4 14L28 4l24 10H4zM7 18h42M7 34h42M4 38h48M12 18v16m5-16v16m9-16v16m5-16v16m8-16v16m5-16v16"/>',
  '<ellipse cx="28" cy="21" rx="24" ry="9" transform="rotate(-30 28 21)"/><ellipse cx="28" cy="21" rx="24" ry="9" transform="rotate(30 28 21)"/><circle cx="28" cy="21" r="4"/>',
  '<path d="M3 33l15-19 8 11 8-15 19 23M8 33h41M21 33l5-8m4 8 9-14m-23 4 3 3"/><circle cx="21" cy="7" r="4"/>',
];
function symbol(i) {
  return `<svg class="gd-seal" aria-hidden="true" viewBox="0 0 56 42" width="56" height="42" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${motifs[i]}</svg>`;
}
export function createGuides({ h, catalog, topics, main, journal, bookmark }) {
  const map = (items) => new Map(items.map((x) => [x.id, x]));
  const books = map(catalog.books),
    views = map(catalog.views),
    people = map(catalog.people),
    debates = map(topics);
  const progress = localIds('philosophy-atlas.guides.v1', (id) => lessons.has(id));
  const done = (id) => progress.ids.has(id);
  const count = (t) => t.books.filter((l) => done(l.book)).length;
  const next = (t) => t.books.find((l) => !done(l.book));
  const title = (id) => '《' + h(books.get(id).title) + '》';
  const author = (id) => h(people.get(books.get(id).author).name);
  function links() {
    return '<nav class="gd-links" aria-label="阅读索引"><a href="#/books">全部书架</a><a href="#/passages">原典选读</a><a href="#/paths">专题短课</a><a href="#/review">复习卡</a><a href="#/systems">人物研读</a></nav>';
  }
  function resume() {
    const recent = [...progress.ids]
      .reverse()
      .map((id) => lessons.get(id).track)
      .find(next);
    const target = recent || tracks.find(next);
    if (!target) return '<a href="#/review" class="gd-resume">已完成全部精读　去复习 →</a>';
    const id = next(target).book;
    return `<a href="${path(id)}" class="gd-resume"><span>${recent ? '继续精读' : '从这里读起'} · ${h(target.title)}</span><strong>${title(id)} →</strong></a>`;
  }
  function home() {
    const read = progress.ids.size;
    return `<a class="gd-home" href="#/guides">${symbol(3)}<div><strong>经典精读</strong><span>${read ? '已读 ' + read + ' / ' + lessons.size + ' 本' : '六条路线，循着问题读 ' + lessons.size + ' 本书'}</span></div><b aria-hidden="true">→</b></a>`;
  }
  function book(id) {
    return lessons.has(id)
      ? `<a class="text-link" href="${path(id)}">${done(id) ? '重读精读指南' : '打开精读指南'} →</a>`
      : '';
  }
  function index() {
    return {
      title: '经典精读',
      html: `<section class="list-page gd"><header class="gd-head"><div><p class="category">READING　 /　${lessons.size} 本经典</p><h1>经典精读</h1></div>${links()}</header>${resume()}
  <div class="gd-cards">${tracks
    .map(
      (t, i) => `<a href="${path(t.id)}" class="gd-card">
  <div><span class="category">${number(i + 1)}　${t.books.length} 本</span>${symbol(i)}</div>
  <h2>${h(t.title)}</h2><p>${h(t.goal)}</p><div><span>${count(t) ? '已读 ' + count(t) + ' / ' + t.books.length : '起读 ' + title(t.books[0].book)}</span><b aria-hidden="true">↗</b></div></a>`,
    )
    .join('')}</div>
  <p class="small-note">阅读顺序可自行调整。每讲的论证、例子和练习均为中文导读，核对原文时请参照所列篇章和版本。</p></section>`,
    };
  }
  function course(t) {
    const upcoming = next(t);
    return {
      title: t.title,
      html: `<section class="list-page gd gd-course"><a href="#/guides" class="text-link">← 全部精读路线</a>
   <header class="gd-intro"><div class="category">路线 ${number(tracks.indexOf(t) + 1)}　已读 ${count(t)} / ${t.books.length} 本</div><h1>${h(t.title)}</h1><p>${h(t.goal)}</p>
   ${upcoming ? `<a class="button ivory" href="${path(upcoming.book)}">${count(t) ? '继续阅读' : '开始阅读'} →</a>` : '<a class="button ivory" href="#/review">复习本机卡片 →</a>'}</header>
   <ol class="gd-list">${t.books.map((l, i) => `<li><a href="${path(l.book)}"><span>${number(i + 1)}</span><div><b>${title(l.book)}</b> <small>${author(l.book)}</small><p>${h(l.question)}</p></div>${done(l.book) ? '<span>已读</span>' : '<b aria-hidden="true">→</b>'}</a></li>`).join('')}</ol>
   <aside class="gd-task"><h2>读完后，试着回答</h2><p>${h(t.task)}</p><a href="#/journal" class="text-link">去记笔记 →</a></aside></section>`,
    };
  }
  function lessonPage(item) {
    const { track: t, lesson: l, i } = item;
    const id = l.book,
      b = books.get(id),
      v = views.get(l.view),
      topic = debates.get(l.topic);
    const before = t.books[i - 1],
      after = t.books[i + 1];
    const by = [b.author, b.coauthor]
      .filter(Boolean)
      .map((pid) => `<a class="text-link" href="#/thinker/${pid}">${h(people.get(pid).name)}</a>`)
      .join('、');
    return {
      title: b.title + ' · 精读',
      html: `<section class="list-page gd gd-lesson"><div class="gd-head"><a class="text-link" href="${path(t.id)}">← ${h(t.title)}</a><span>第 ${i + 1} / ${t.books.length} 讲</span></div>
   <header class="gd-title"><h1>${title(id)}</h1><div>${by}　${h(b.date)} · ${h(b.level)}</div><p>${h(b.intro)}</p>
   <div class="gd-actions"><a href="#/book/${id}" class="text-link">查看书目与出处 ↗</a>${bookmark('book/' + id)}</div></header>
   <div class="gd-main"><aside class="gd-map"><h2>篇章路标</h2><ol>${l.location
     .split(/\s*→\s*/)
     .map((place) => '<li>' + h(place) + '</li>')
     .join('')}</ol><p>译本的章名可能不同。下面的论证和例子是导读，阅读时请回到原文。</p></aside>
   <article class="gd-text" data-lesson-view="${l.view}"><p class="category">核心问题</p><h2>${h(l.question)}</h2><ol>${l.steps.map((s) => '<li>' + h(s) + '</li>').join('')}</ol>
   <a href="#/view/${l.view}" class="text-link">相关观点 · ${h(v.title)} →</a>
   <section class="gd-case"><h3>放回日常</h3><p>${h(l.example)}</p><h3>试着反驳</h3><p>${h(l.objection)}</p>
   <a class="text-link" href="#/topic/${topic.id}">正反对读 · ${h(topic.question)}</a></section>
   <section class="gd-check"><h3>合上书，想一想</h3><p>${h(l.check)}</p>
   <details><summary>展开参考思路</summary><p>${h(l.answer)}</p></details></section>
   ${journal.form({ view: l.view })}
   <div class="gd-actions">${before ? `<a href="${path(before.book)}" class="text-link">上一讲</a>` : ''}
   <button class="outline" type="button" aria-pressed="${done(id)}" data-guide-read="${id}">${done(id) ? '已读 ✓' : '标为已读'}</button>
   ${after ? `<a class="button primary" href="${path(after.book)}">下一讲 →</a>` : `<a class="button primary" href="${path(t.id)}">回顾本路线 →</a>`}</div>
   <p class="small-note" data-guide-status role="status">${progress.persistent ? '仅在手动标记后记录精读进度。' : '当前无法保存进度，请及时导出备份。'}</p>
   ${after ? `<p>下一讲　${title(after.book)} · ${h(after.question)}</p>` : `<div class="gd-task"><h3>整条路线的追问</h3><p>${h(t.task)}</p><a class="text-link" href="#/guides">换一条路线 →</a></div>`}
   </article></div></section>`,
    };
  }
  main.addEventListener('click', (e) => {
    const b = e.target.closest('[data-guide-read]');
    if (!b || !lessons.has(b.dataset.guideRead)) return;
    const id = b.dataset.guideRead;
    progress.toggle(id);
    b.textContent = done(id) ? '已读 ✓' : '标为已读';
    b.setAttribute('aria-pressed', String(done(id)));
    main.querySelector('[data-guide-status]').textContent = progress.persistent
      ? done(id)
        ? '已记录，复习卡已加入「我的」。'
        : '已移除这条精读进度。'
      : '无法持久保存，请导出学习备份。';
  });
  function page(id) {
    if (lessons.has(id)) return lessonPage(lessons.get(id));
    const t = tracks.find((t) => t.id === id);
    return t ? course(t) : index();
  }
  return { page, home, book, progress };
}
