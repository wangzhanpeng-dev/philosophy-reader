// A sequence of reading questions, not a claim of historical influence.
export const paths = [
  {
    id: 'love',
    title: '爱情与亲密关系',
    question: '靠得越近，越能保留彼此的自由吗？',
    topic: 'possession',
    steps: [
      ['plato-ladder', '喜欢一个人的外貌，怎样会改变你对美的理解？'],
      ['fromm-union', '当爱从欣赏转到共同生活，哪些差异值得保留？'],
      ['sartre-love', '如果对方可以重新选择，一句承诺能保证什么？'],
      ['beauvoir-devotion', '为兑现承诺而放下自己的计划，何时会变成失去自我？'],
      ['lacan-demand', '反复追问“你爱我吗”，想得到的只是一个答案吗？'],
    ],
  },
  {
    id: 'desire',
    title: '欲望与痛苦',
    question: '得到了想要的东西，为什么还会不满足？',
    topic: 'satisfaction',
    steps: [
      ['epicurus-study-1', '把眼下的愿望分成几类。哪一项落空真的会让你受苦？'],
      ['schopenhauer-v2', '一个必要的愿望实现后，新愿望从哪里来？'],
      ['nietzsche-study-1', '当一种冲动无处释放，责备自己会给它什么出路？'],
      ['freud-guilt', '内疚是对已做之事的反应，还是对自己想过什么的惩罚？'],
      ['freud-relief', '如释重负的快乐渐渐消失，能说明愿望又落空了吗？'],
    ],
  },
  {
    id: 'freedom',
    title: '自由与选择',
    question: '有些事情由不得我，我还要为选择负责吗？',
    topic: 'choice',
    steps: [
      ['necessity', '了解自己生气的原因，能增加哪一种行动的可能？'],
      ['kant-v4', '如果同样的理由也适用于别人，你还会作相同的选择吗？'],
      ['sartre-student', '留下照料母亲和参加抵抗都能讲出理由。最后由谁决定？'],
      ['absurd', '没有最终答案时，你愿意为哪项行动继续投入？'],
    ],
  },
  {
    id: 'power',
    title: '权力与服从',
    question: '服从能证明一个人真心认同吗？',
    topic: 'recognition',
    steps: [
      ['hobbes-study-1', '一个人出于恐惧而照做，他在哪种意义上仍能行动？'],
      ['hegel-v3', '被迫给出的承认，为什么可能让支配者失望？'],
      ['foucault-v1', '当机构有权定义什么算正常，谁有机会质疑标准？'],
      ['watch', '即使看守已经离开，人为什么仍然按规矩行事？'],
    ],
  },
  {
    id: 'wealth',
    title: '财富与幸福',
    question: '多少才够用，谁来决定？',
    topic: 'wealth',
    steps: [
      ['aristotle-wealth', '为生活赚钱与把赚钱当成目标，会在何处停下来？'],
      ['smith-wealth', '假如没人能看见你的收入，你还会追求一样多的财富吗？'],
      ['marx-circuit', '即使经营者已经知足，资本循环会停止吗？'],
      ['rawls-v3', '从个人转向制度，怎样判断财富差距能否得到辩护？'],
    ],
  },
];
export function createLearning({ h, link, lookup, journal }) {
  const key = 'philosophy-atlas.reading.v1';
  const completed = new Set(),
    allowed = new Set(paths.flatMap((p) => p.steps.map(([id]) => id)));
  let persistent = true,
    origin = null;
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(stored)) for (const id of stored) if (allowed.has(id)) completed.add(id);
  } catch {
    persistent = false;
  }
  const number = (n) => String(n).padStart(2, '0');
  const count = (p) => p.steps.filter(([id]) => completed.has(id)).length;
  const next = (p) =>
    Math.max(
      0,
      p.steps.findIndex(([id]) => !completed.has(id)),
    );
  const address = (p, i) => '#/path/' + p.id + '/' + (i + 1);
  function indexCards() {
    return `<div class="path-grid">${paths
      .map((p, i) => {
        const progress = count(p);
        return `<a class="path-card" href="${address(p, next(p))}"><span>${number(i + 1)}　${progress ? (p.steps.length === progress ? '已读完' : '继续阅读') : p.steps.length + ' 讲'}</span>
      <h3>${p.title}</h3><p>${p.question}</p>
      <div>${progress ? `<progress aria-label="${p.title}" value="${progress}" max="${p.steps.length}"></progress> ${progress}/${p.steps.length}` : '开始阅读'} <b aria-hidden="true">→</b></div></a>`;
      })
      .join('')}</div>`;
  }
  function resume() {
    const last = Array.from(completed)
      .reverse()
      .map((id) => paths.find((p) => p.steps.some(([v]) => v === id)))
      .find((p) => p && count(p) < p.steps.length);
    if (!last) return '';
    const i = next(last),
      v = lookup.views.get(last.steps[i][0]);
    return `<a class="resume-path" href="${address(last, i)}"><span>继续阅读 · ${last.title}</span><strong>${h(v.title)} →</strong></a>`;
  }
  function home() {
    const ids = paths.flatMap((p) => p.steps.map(([id]) => id));
    const today = lookup.views.get(ids[Math.floor(Date.now() / 86400000) % ids.length]);
    return `${resume()}<section class="path-home"><div class="section-top"><h2>专题阅读</h2>${link('paths', null, '全部路径 →')}</div>${indexCards()}</section>
      <section class="daily"><p class="category">今日观点 · ${h(lookup.people.get(today.author).name)}</p><h2>${link('view', today.id, today.title, 'daily-title')}</h2><p>${h(today.claim)}</p>${link('book', today.book, '《' + lookup.books.get(today.book).title + '》')} ${link('view', today.id, '读理由与出处 →')}</section>`;
  }
  function summary() {
    return `<section class="learning-summary"><div class="section-top"><h1>我的学习</h1>${link('paths', null, '浏览全部路径 →')}</div>
      <p class="small-note">已读 ${completed.size} / ${allowed.size} 讲 · ${persistent ? '标为已读的进度保存在当前浏览器。' : '进度只在当前页面保留。'}</p>
      ${resume()}${indexCards()}</section>`;
  }
  function page(id, step) {
    const path = paths.find((p) => p.id === id);
    if (!path) {
      origin = null;
      return {
        title: '专题阅读',
        html: `<section class="list-page"><div class="page-heading"><h1>专题阅读</h1><p class="intro">每条路线从一个问题出发。按顺序读，或直接选择感兴趣的一讲。连线表示阅读顺序。</p></div>${resume()}${indexCards()}${paths.map((p) => `<section class="path-outline"><h2>${p.title}</h2><div>${p.steps.map(([id], i) => `<a href="${address(p, i)}">${h(lookup.people.get(lookup.views.get(id).author).name)}</a>`).join('<span aria-hidden="true">→</span>')}</div></section>`).join('')}</section>`,
      };
    }
    const i =
      Number(step) >= 1 && Number(step) <= path.steps.length && Number.isInteger(Number(step))
        ? Number(step) - 1
        : next(path);
    const [view, ask] = path.steps[i],
      v = lookup.views.get(view),
      author = lookup.people.get(v.author),
      b = lookup.books.get(v.book);
    const topic = lookup.topics.get(path.topic);
    origin = { path, i };
    const finished = completed.has(view);
    return {
      title: path.title + ' · ' + v.title,
      html: `<section class="list-page path-detail">
      <div class="section-top">${link('paths', null, '← 全部专题')}${link('journal', null, '我的学习')}</div>
      <h1>${path.title}</h1><p class="intro">${path.question}</p>
      <div class="path-layout"><nav class="lesson-map" aria-label="阅读顺序"><div class="lesson-n">阅读进度　<b data-progress>${count(path)}</b> / ${path.steps.length}</div>${path.steps
        .map(([vId], j) => {
          const item = lookup.views.get(vId);
          return `<a href="${address(path, j)}" ${j === i ? 'aria-current="step"' : ''}><span>${number(j + 1)}　${h(lookup.people.get(item.author).name)} <i data-check="${vId}">${completed.has(vId) ? '✓' : ''}</i></span>${h(item.title)}</a>`;
        })
        .join('')}</nav>
      <article class="lesson"><div class="category">第 ${i + 1} 讲　${link('thinker', author.id, author.name)}</div><h2>${h(v.title)}</h2>
      <p class="lead-question">${h(v.claim)}</p><p>${h(v.reason)}</p>
      <div class="lesson-source">${link('book', b.id, '《' + b.title + '》')} ${h(v.passage ?? '')}　${link('view', v.id, '细读观点')}</div>
      ${v.limit ? `<p><b>适用范围</b>　${h(v.limit)}</p>` : ''}
      <section class="lesson-ask"><h3>想一想</h3><p>${ask}</p>${link('topic', topic.id, '同题对读 · ' + topic.question)}</section>
      ${journal.form({ view })}
      <div class="lesson-actions">
      ${i ? `<a href="${address(path, i - 1)}">上一讲</a>` : ''}
      <button class="outline" data-complete="${view}" aria-pressed="${finished}">${finished ? '已读 ✓' : '标为已读'}</button>
      ${i + 1 < path.steps.length ? `<a class="button primary" href="${address(path, i + 1)}">下一讲 →</a>` : link('journal', null, '回顾学习', 'button primary')}</div>
      <p class="small-note" role="status" data-lesson-save>${persistent ? '仅手动标记的进度会保存在当前浏览器。' : '浏览器无法保存进度，关闭页面后会清除。'}</p>
      </article></div></section>`,
    };
  }
  function act(b) {
    const id = b.dataset.complete;
    if (!allowed.has(id) || !origin) return false;
    if (completed.has(id)) completed.delete(id);
    else completed.add(id);
    try {
      localStorage.setItem(key, JSON.stringify([...completed]));
    } catch {
      persistent = false;
    }
    const read = completed.has(id);
    b.textContent = read ? '已读 ✓' : '标为已读';
    b.setAttribute('aria-pressed', String(read));
    document.querySelector('[data-progress]').textContent = count(origin.path);
    document.querySelector('[data-check="' + id + '"]').textContent = read ? '✓' : '';
    document.querySelector('[data-lesson-save]').textContent = persistent
      ? read
        ? '已保存本讲进度。'
        : '已取消已读标记。'
      : '进度只在当前页面保留。';
    return true;
  }
  function returnLink() {
    return origin
      ? `<a class="text-link back-result" href="${address(origin.path, origin.i)}">← ${origin.path.title} · 第 ${origin.i + 1} 讲</a>`
      : '';
  }
  function lessonLink(view) {
    const path = paths.find((p) => p.steps.some(([id]) => id === view));
    if (!path || origin?.path === path) return '';
    const i = path.steps.findIndex(([id]) => id === view);
    return `<p><a class="text-link" href="${address(path, i)}">专题 · ${path.title} · 第 ${i + 1} 讲 →</a></p>`;
  }
  return {
    home,
    summary,
    page,
    act,
    returnLink,
    lessonLink,
    leave() {
      origin = null;
    },
  };
}
