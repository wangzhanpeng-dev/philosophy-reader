import { comparison } from './comparison.js';
// Render the authored readings separately from any translated foreign sources.
export function chineseResults({ bookmark, h, link, lookup, topicsFor, btn, perPage }) {
  const keyLabels = {
    exact: '直接匹配',
    scope: '相关著作',
    title: '相关概念',
    claim: '主张相关',
    notes: '阅读线索',
    debate: '同题对读',
    near: '语义相近',
  };
  function comparisons(v, topics) {
    const related = topicsFor(v);
    if (!related.length) return '';
    const current = topics[0]?.item;
    const active = related.includes(current) ? current : null;
    function topicLink(t, label) {
      return `<a class="text-link" href="${comparison(t, v.id).href}">${h(label)}</a>`;
    }
    const others = related.filter((t) => t !== active);
    const primary = active ? topicLink(active, '比较正反理由') : '';
    if (!others.length) return primary;
    if (!active && others.length === 1) return topicLink(others[0], '对读 · ' + others[0].question);
    return (
      primary +
      `<details class="other-topics"><summary>${active ? '还可比较' : '相关辩题'} · ${others.length}</summary>${others.map((t) => topicLink(t, t.question)).join('')}</details>`
    );
  }
  function viewCard({ item: v, kind }, order, topics) {
    const p = lookup.people.get(v.author);
    const b = lookup.books.get(v.book);
    const details = [
      ['进一步读', v.context],
      ['适用范围', v.limit],
      ['想一想', v.ask],
    ].filter(([, value]) => value);

    return `<article class="cn-view" data-cn="${v.id}">
      <div class="cn-meta"><span>${String(order + 1).padStart(2, '0')}　${link('thinker', p.id, p.name, 'cn-author')}</span>
        <span>${kind === 'scope' ? h(p.school) : keyLabels[kind]}</span></div>
      <h3>${link('view', v.id, v.title, 'cn-title')}</h3>
      <p class="cn-claim">${h(v.claim)}</p>
      <p class="cn-reason">${h(v.reason)}</p>
      ${details.length ? `<details><summary>${details.map(([key]) => key).join(' · ')}</summary>${details.map(([key, value]) => `<p><b>${key}</b>　${h(value)}</p>`).join('')}</details>` : ''}
      <div class="cn-source">${b ? link('book', b.id, '《' + b.title + '》') : ''}${h(v.passage || (!b ? p.start : ''))}</div>
      <div class="source-row">${link('view', v.id, '细读观点')}${bookmark('view/' + v.id)}${comparisons(v, topics)}${btn('lookup-' + v.id, '用这条主张查原文')}</div>
    </article>`;
  }

  function debate(t) {
    return `<section class="cn-debate">
      <p class="category">同题对读</p><h3>${h(t.question)}</h3>
      <p>${h(t.focus)}</p>
      <div class="cn-pair">${t.positions.map((pos, i) => `<a href="#/topic/${encodeURIComponent(t.id)}/${i}"><span>检验主张${i ? '二' : '一'} →</span>${h(pos.claim)}</a>`).join('')}</div>
    </section>`;
  }

  function render(s, pager) {
    const { views, topics, author, work, works } = s.found;
    const name = work
      ? '《' + work.title + '》'
      : works.length > 1
        ? works.length + ' 部相关作品'
        : author?.name;
    const head = name ? name + ' · ' + views.length + ' 条观点' : views.length + ' 条中文观点';
    const start = s.page * perPage;
    if (!views.length)
      return `<div class="corpus-notice" role="status">${name ? '在' + h(name) + '的导读中' : '中文观点库中'}暂未找到足够相关的观点。可以换用更短的概念或作者名，也可以${btn('passages', '用原问题查找英文段落')}。</div>`;
    return `<div class="corpus-summary"><div><h2 role="status">${h(head)}</h2>
      <p>以下是中文导读。相近的观点可能得出不同结论。</p></div>
      ${btn('passages', '同题查原文', 'outline')}</div>
      ${works.length > 1 ? `<div class="source-row cn-also"><span>按作者区分</span>${works.map((b) => link('book', b.id, lookup.people.get(b.author).name + '《' + b.title + '》')).join('')}</div>` : ''}
      ${topics.length ? debate(topics[0].item) : ''}
      ${
        topics.length > 1 && !start
          ? `<div class="source-row cn-also"><span>也可以问</span>${topics
              .slice(1)
              .map(({ item: t }) => link('topic', t.id, t.question))
              .join('')}</div>`
          : ''
      }
      <div class="cn-views">${views
        .slice(start, start + perPage)
        .map((v, i) => viewCard(v, start + i, topics))
        .join('')}</div>
      ${pager(views.length)}`;
  }
  return render;
}
