import { initialGrowth, renderGrowth } from './growth.js';
const day = 86400000,
  intervals = [1, 3, 7, 14, 30, 60, 120];
const storeKey = 'philosophy-atlas.review.v1';
const stamp = (ms) =>
  new Date(ms).toLocaleDateString('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });
const url = (id) => '#/' + id;
export function nextCard(previous, success, at) {
  const stage = success ? Math.min((previous?.stage || 0) + 1, intervals.length) : 0;
  return { stage, at, due: at + (stage ? intervals[stage - 1] * day : 600000) };
}
function acceptable([id, v]) {
  return (
    /^(?:topic|view|book|thinker|note)\/[a-zA-Z0-9_-]{1,128}(?:\/[01])?$/.test(id) &&
    v &&
    Number.isSafeInteger(v.stage) &&
    v.stage >= 0 &&
    v.stage <= intervals.length &&
    Number.isSafeInteger(v.at) &&
    v.at > 0 &&
    v.at < 8640000000000000 &&
    v.due < 8640000000000000 &&
    v.due === nextCard({ stage: v.stage - 1 }, v.stage > 0, v.at).due
  );
}
export function createRecall({ main, h, study, journal, lookup, progress, guides }) {
  const win = main.ownerDocument.defaultView;
  const entries = () => JSON.parse(journal.serialize()).entries;
  const reviews = new Map();
  const growthState = initialGrowth();
  let active = false,
    excluded = new Set(),
    manual = new Set(),
    persistence = true;
  function validate(rows) {
    if (
      !Array.isArray(rows) ||
      !rows.every(
        (pair) =>
          Array.isArray(pair) &&
          pair.length === 2 &&
          typeof pair[0] === 'string' &&
          acceptable(pair),
      )
    )
      throw Error('无法识别复习日期。');
  }
  function save() {
    try {
      win.localStorage.setItem(storeKey, JSON.stringify([...reviews]));
      persistence = true;
    } catch {
      persistence = false;
    }
  }
  function merge(rows) {
    let n = 0;
    for (const [k, v] of rows)
      if ((reviews.get(k)?.at || 0) < v.at) {
        reviews.set(k, { stage: v.stage, at: v.at, due: v.due });
        n++;
      }
    if (n) save();
    return n;
  }
  try {
    const raw = JSON.parse(win.localStorage.getItem(storeKey) || '[]');
    validate(raw);
    for (const [id, v] of raw) reviews.set(id, v);
  } catch {
    persistence = false;
  }
  const header = (name, desc) =>
    `<a class="text-link" href="#/journal">← 我的学习</a><h1>${name}</h1><p>${desc}</p>`;
  function info(key, note) {
    if (note && !note.topic && !note.view)
      return { q: note.claim, a: note.note || note.position, path: 'journal' };
    const [kind, id, side] = key.split('/');
    if (kind === 'topic') {
      const t = lookup.topics.get(id),
        p = t.positions[side];
      const argument = [...p.support, ...p.oppose].filter((x) => x.part !== '适用范围');
      const counter = p.oppose.find((x) => x.part !== '适用范围');
      return {
        q: t.question + '　' + p.claim,
        a:
          [argument[0]?.why, counter?.why]
            .filter(Boolean)
            .filter((x, i, all) => all.indexOf(x) === i)
            .join('\n') || t.focus,
        path: key,
      };
    }
    if (kind === 'view') {
      const v = lookup.views.get(id);
      return {
        q: lookup.people.get(v.author).name + ' · ' + v.title,
        a: v.claim + '\n' + v.reason,
        path: key,
      };
    }
    if (kind === 'book') {
      const b = lookup.books.get(id);
      return {
        q: '《' + b.title + '》讨论了什么问题？',
        a: b.intro,
        path: guides.ids.has(id) ? 'guides/' + id : key,
      };
    }
    const p = lookup.people.get(id);
    return { q: p.name + ' · ' + p.question, a: p.intro, path: key };
  }
  const ref = (r) => (r.topic ? 'topic/' + r.topic + '/' + r.side : r.view ? 'view/' + r.view : '');
  function deck() {
    const rows = new Map();
    for (const key of [
      ...study.saved.ids,
      ...[...progress.ids].map((id) => 'view/' + id),
      ...[...guides.ids].map((id) => 'book/' + id),
    ])
      rows.set(key, info(key));
    for (const r of entries()) {
      const f = info(ref(r), r);
      rows.set('note/' + r.id, {
        ...f,
        a:
          '当时选择了「' +
          r.position +
          '」' +
          (r.note ? '\n' + r.note : '') +
          (ref(r) ? '\n' + f.a : ''),
      });
    }
    return rows;
  }
  const due = (rows) =>
    [...rows.keys()]
      .filter((id) => !manual.has(id) && (reviews.get(id)?.due || 0) <= Date.now())
      .sort((a, b) => (reviews.get(a)?.due || 0) - (reviews.get(b)?.due || 0));
  function menu() {
    const n = due(deck()).length;
    return `<nav class="study-actions" aria-label="长期学习"><a href="#/review">复习 <b>${n} 张待回顾</b></a><a href="#/profile">思想画像 <b>按需回看变化</b></a><a href="#/sync">账号与同步 <b>加密备份</b></a><a href="#/guides">经典精读 <b>已读 ${guides.ids.size} 本</b></a></nav>`;
  }
  function review() {
    const rows = deck(),
      queue = due(rows),
      id = queue[0],
      card = rows.get(id);
    const soon = [...rows.keys()].reduce(
      (soon, k) => Math.min(soon, reviews.get(k)?.due || Infinity),
      Infinity,
    );
    return `<section class="studio scene">${header('回想，再翻开', '收藏、笔记和已读内容会成为复习卡。先试着回答，再对照记录。')}
  <div class="studio-box" aria-live="polite"><span class="category">${queue.length} 张待回顾　 /　共 ${rows.size} 张</span>
  ${
    card
      ? `<h2>${h(card.q)}</h2><details><summary>查看回答与理由</summary><p>${h(card.a)}</p><a class="text-link" href="${h(url(card.path))}">回到出处 →</a>
  <div class="flow"><button class="outline" data-recall="again" data-key="${h(id)}">还没掌握 · 10 分钟</button><button class="button primary" data-recall="pass" data-key="${h(id)}">已掌握 · ${nextCard(reviews.get(id), true, 0).due / day} 天后</button></div></details>
  ${queue.length > 1 ? '<button class="text-link" data-recall="later" data-key="' + h(id) + '">这次先跳过</button>' : ''}`
      : `<h2>${rows.size ? '本轮已完成' : '还没有卡片'}</h2>${manual.size ? '<button class="outline" data-recall="resume">查看跳过的卡片</button>' : Number.isFinite(soon) ? '<p>下次复习　' + new Date(soon).toLocaleString('zh-CN') + '</p>' : ''}<a class="text-link" href="#/guides">去读一本书 →</a>`
  }
  </div><p>${persistence ? '答对后间隔依次为 1、3、7、14、30、60、120 天。需要加强时，10 分钟后再试。到期后重新打开复习页即可。' : '当前无法保存复习进度，请先导出学习备份。'}</p></section>`;
  }
  // Extract only source identifiers, timestamps and explicit choices.
  const judgments = () =>
    entries()
      .filter((r) => ref(r))
      .map(({ id, at, position, topic, side, view }) => ({ id, at, position, topic, side, view }))
      .sort((a, b) => b.at - a.at);
  function profile() {
    const rows = judgments(),
      opening = header(
        '我的思想画像',
        '只使用你明确保存的观点和立场。原始输入、笔记正文和未保存的练习不参与统计。',
      );
    if (!active || !rows.length)
      return `<section class="studio scene">${opening}<div class="studio-box"><h2>${rows.length ? '让观点有据可查' : '先记录一次判断'}</h2>
   <p>${rows.length ? '本机有 ' + rows.length + ' 次可用判断。生成后可回看态度变化、待解问题与下一步阅读。仅在本页展示，可逐条排除或停止。结果描述你对具体论证的态度，不推断人格或现实身份。' : '在一个辩题或观点下选择「记入我的思想」，留下自己的态度。自由笔记不会被归类。'}</p>
   ${rows.length ? '<button class="button primary" data-recall="profile">同意在本机生成</button>' : '<a class="text-link" href="#/topics">选一个辩题 →</a>'}</div></section>`;
    const selected = rows.filter((r) => !excluded.has(r.id));
    const latest = new Map(),
      past = new Map(),
      agree = new Map(),
      differ = new Map(),
      reading = new Map();
    for (const r of selected) {
      const id = r.topic ? 't/' + r.topic : ref(r);
      if (latest.has(id)) {
        const prev = latest.get(id);
        if ((r.position !== prev.position || r.side !== prev.side) && !past.has(id))
          past.set(id, r);
        continue;
      }
      latest.set(id, r);
    }
    for (const [id, r] of latest) {
      if (r.position === '保留意见') continue;
      const pos = r.topic ? lookup.topics.get(r.topic).positions[r.side] : null;
      const plus = pos ? pos.support : [{ view: r.view }],
        minus = pos ? pos.oppose : [];
      for (const [bucket, edges] of r.position === '赞同'
        ? [
            [agree, plus],
            [differ, minus],
          ]
        : [[differ, plus]]) {
        for (const edge of edges.filter((e) => e.part !== '适用范围')) {
          const v = lookup.views.get(edge.view);
          if (!bucket.has(v.author)) bucket.set(v.author, new Map());
          bucket.get(v.author).set(id, v);
          if (bucket === differ && v.book) reading.set(v.book, v);
        }
      }
    }
    function names(bucket, title) {
      const html = [...bucket]
        .sort((a, b) => b[1].size - a[1].size)
        .slice(0, 6)
        .map(
          ([id, items]) =>
            `<details><summary>${h(lookup.people.get(id).name)} · ${items.size} 项</summary>${[...items].map(([k, v]) => `<p><a class="text-link" href="#/view/${v.id}">${h(v.title)}</a>　出自你对「${h(info(ref(latest.get(k))).q)}」的记录</p>`).join('')}</details>`,
        )
        .join('');
      return html ? '<h2>' + title + '</h2>' + html : '';
    }
    const lens = [...latest]
      .map(([id, r]) => {
        const topic = r.topic && lookup.topics.get(r.topic),
          v = r.view && lookup.views.get(r.view),
          prev = past.get(id);
        const claim = (r) =>
          r.topic
            ? lookup.topics.get(r.topic).positions[r.side].claim
            : lookup.views.get(r.view).claim;
        return `<article><b>${h(topic?.field || lookup.people.get(v.author).group)} · ${r.position}</b><p><a href="#/${h(ref(r))}">${h(claim(r))}</a></p><small>${stamp(r.at)}${prev ? '　更早于 ' + stamp(prev.at) + ' ' + prev.position + '「' + h(claim(prev)) + '」' : ''}</small></article>`;
      })
      .join('');
    return `<section class="studio scene">${opening}<button class="text-link" data-recall="stop">停止并清除本次画像</button>
   <details class="growth-controls"><summary>核对或排除记录 · ${selected.length} / ${rows.length}</summary>${rows.map((r) => `<label class="record-switch"><input type="checkbox" data-include="${h(r.id)}" ${excluded.has(r.id) ? '' : 'checked'}>${stamp(r.at)}　${r.position}　${h(info(ref(r)).q)}</label>`).join('')}</details>
   <div id="growth-content">${renderGrowth(selected, lookup, h, growthState)}</div>
   ${latest.size ? '<details class="studio-box"><summary>' + latest.size + ' 个问题 · 最近的立场</summary>' + lens + '</details>' : ''}
   ${
     agree.size || differ.size
       ? `<div class="studio-box"><p>每题只计算最新态度。赞同一个主张时列出直接支持与反驳的观点，反对时只列出受质疑的一方。作者名指向相关论证，不代表对其全部思想的态度。</p>${names(agree, '与你的判断相近')}${names(differ, '值得与之辩论')}
   ${
     reading.size
       ? '<h2>换个角度读</h2>' +
         [...reading]
           .slice(0, 4)
           .map(
             ([id, v]) =>
               '<p><a class="text-link" href="#/book/' +
               id +
               '">《' +
               h(lookup.books.get(id).title) +
               '》</a>　' +
               h(v.title) +
               '</p>',
           )
           .join('')
       : ''
   }</div>`
       : ''
   }</section>`;
  }
  function redrawGrowth(focus) {
    const root = main.querySelector('#growth-content');
    if (!active || !root) return;
    const rows = judgments().filter((r) => !excluded.has(r.id));
    root.innerHTML = renderGrowth(rows, lookup, h, growthState);
    const control = root.querySelector(focus);
    control?.focus({ preventScroll: true });
    control?.scrollIntoView({ block: 'nearest' });
  }
  main.addEventListener('change', (e) => {
    if (!active) return;
    if (e.target.id === 'growth-claim') {
      growthState.path = e.target.value;
      redrawGrowth('#growth-claim');
      return;
    }
    if (e.target.id === 'growth-question') {
      growthState.key = e.target.value;
      growthState.path = '';
      growthState.limit = initialGrowth().limit;
      redrawGrowth('#growth-question');
      return;
    }
    if (!e.target.dataset.include) return;
    const k = e.target.dataset.include;
    if (e.target.checked) excluded.delete(k);
    else excluded.add(k);
    main.innerHTML = profile();
    const check = main.querySelector('[data-include="' + k + '"]');
    check.closest('details').open = true;
    check.focus();
  });
  main.addEventListener('click', (e) => {
    const change = e.target.closest('[data-growth-mode],[data-growth-go],[data-growth-older]');
    if (change && active) {
      if (change.hasAttribute('data-growth-older')) {
        const start = growthState.limit;
        growthState.limit += initialGrowth().limit;
        redrawGrowth('.growth-event:nth-child(' + (start + 1) + ') a');
      } else {
        Object.assign(growthState, initialGrowth());
        if (change.dataset.growthGo) growthState.key = change.dataset.growthGo;
        else growthState.mode = change.dataset.growthMode;
        redrawGrowth(
          change.dataset.growthGo ? '#growth-question' : '[data-growth-mode][aria-pressed=true]',
        );
      }
      return;
    }
    const b = e.target.closest('[data-recall]');
    if (!b) return;
    const op = b.dataset.recall,
      id = b.dataset.key;
    if (op === 'profile' || op === 'stop') {
      active = op === 'profile';
      Object.assign(growthState, initialGrowth());
      excluded.clear();
      main.innerHTML = profile();
    } else {
      if (op === 'later') manual.add(id);
      else if (op === 'resume') manual.clear();
      else if (deck().has(id)) {
        reviews.set(id, nextCard(reviews.get(id), op === 'pass', Date.now()));
        save();
      }
      main.innerHTML = review();
    }
    main.focus();
    win.scrollTo(0, 0);
  });
  return {
    profile,
    review,
    menu,
    get persistent() {
      return persistence;
    },
    leave() {
      active = false;
      Object.assign(growthState, initialGrowth());
      excluded.clear();
      manual.clear();
    },
    validate,
    merge,
    serialize() {
      const rows = deck();
      return [...reviews].filter(([k]) => rows.has(k));
    },
    get size() {
      return this.serialize().length;
    },
  };
}
