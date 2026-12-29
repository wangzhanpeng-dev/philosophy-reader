import { examine } from './claims.js';
import { fold } from './search.js';
import { evidenceCheck } from './reasoning.js';
import { classify } from './reading-map.js';

// The detail page, overview and downloaded report must agree on which
// arguments are direct objections and which only qualify a claim.
export function groupArguments(support, oppose) {
  const groups = { support: [], oppose: [], qualify: [] };
  for (const [key, edges] of [
    ['support', support],
    ['oppose', oppose],
  ]) {
    for (const e of edges) {
      if (e.part === '适用范围') groups.qualify.push([e, key]);
      else groups[key].push(e);
    }
  }
  return groups;
}

const columns = [
  ['support', '赞同'],
  ['oppose', '质疑'],
  ['qualify', '补充与限定'],
];
const number = (n) => String(n + 1).padStart(2, '0');
const filters = [
  ['all', '全部'],
  ['paired', '已选主张'],
  ['open', '待选主张'],
  ['check', '待核实'],
];
const compact = (s) => (s.length > 90 ? s.slice(0, 90) + '…' : s);

export function createOverview({ h, lookup, state, choiceAt, labelAt }) {
  function explain(edge) {
    const view = lookup.views.get(edge.view),
      person = lookup.people.get(view.author),
      book = lookup.books.get(view.book);
    const ref = [book ? '《' + book.title + '》' : '', view.passage || '']
      .filter(Boolean)
      .join(' ');
    return { name: person.name, title: view.title, why: edge.why, ref, aka: person.latin };
  }
  function row(i) {
    const { hit, topic, side } = choiceAt(i);
    const entry = topic?.positions[side];
    const sources = (hit.evidence ?? [hit.segment]).map((s) => s.text);
    const title = labelAt(i);
    const pending = !!topic && !entry;
    const reading = examine(hit, state.input, topic);
    const manual = state.matchChoices.has(i);
    const disputed = state.sourceMap.byHit[i].some((run) => run.matches.some((k) => k < 0));
    const caution = hit.check || disputed;
    const groups = entry ? groupArguments(entry.support, entry.oppose) : null;
    const lanes = groups
      ? columns.map(([key, label]) => ({
          key,
          label,
          items: groups[key].map((e) => explain(key === 'qualify' ? e[0] : e)),
        }))
      : [];
    let related = [];
    if (hit.kind === 'view') related = [hit.item];
    if (hit.kind === 'argument') related = hit.reasoning.views.map((id) => lookup.views.get(id));
    if (hit.kind === 'resources') related = hit.items.map((x) => x.item);
    const extra = related.map((r) => {
      const author = lookup.people.get(r.author);
      return [author?.name, r.name ?? r.title].filter(Boolean).join(' · ');
    });
    const caption =
      entry?.claim ??
      (pending
        ? '打开对读后，可分别检验两种主张。'
        : (hit.reasoning?.test ?? hit.item?.claim ?? '仅提供相关条目。'));
    const status = pending
      ? '待选主张'
      : entry
        ? manual
          ? '手动选择'
          : hit.semantic
            ? '语义建议'
            : classify(hit)
        : classify(hit);
    const haystack = fold(
      [
        title,
        topic?.question,
        caption,
        ...sources,
        reading.speaker,
        reading.reply,
        reading.marker,
        ...extra,
        ...lanes.flatMap((l) => l.items.flatMap((e) => [e.name, e.aka, e.title, e.why, e.ref])),
      ].join(' '),
    );
    return {
      i,
      title,
      status,
      caption,
      sources,
      reading,
      extra,
      lanes,
      haystack,
      open: pending,
      paired: !!entry,
      check: !!caution,
    };
  }
  const rows = () => state.report.hits.map((_, i) => row(i));
  function header() {
    return `<div class="result-modes" role="group" aria-label="对读方式">
    <button type="button" data-mode="detail" aria-pressed="${!state.overview && !state.depth}">逐条对读</button>
    <button type="button" data-mode="overview" aria-pressed="${state.overview}">全文总览</button><button type="button" data-mode="depth" aria-pressed="${!!state.depth}">论证拆解</button></div>`;
  }
  function card(r) {
    const reasons = r.lanes
      .map(({ key, label, items }) => {
        const names = [...new Set(items.map((x) => x.name))];
        return `<div class="names-${key}"><dt>${label}</dt><dd>${names.length ? h(names.join('、')) : '<span>暂未收录</span>'}</dd></div>`;
      })
      .join('');
    return `<article class="overview-row" data-line="${r.i}" ${r.i === state.selection ? 'aria-current="true"' : ''}>
    <div class="overview-quote"><div><b>${number(r.i)}</b> ${h(r.status)}${r.check && !r.status.includes('待核实') ? ' <span>待核实</span>' : ''}</div>
    <blockquote>${h(compact(r.sources[0]))}</blockquote>${r.reading.speaker || r.reading.marker ? '<small>' + h([r.reading.speaker, r.reading.reply, r.reading.marker && '保留「' + r.reading.marker + '」'].filter(Boolean).join(' · ')) + '</small>' : ''}${r.sources.length > 1 ? `<small>另有 ${r.sources.length - 1} 处依据</small>` : ''}</div>
    <div class="overview-thesis"><h3>${h(r.title)}</h3><p>${h(r.caption)}</p></div>
    <div class="overview-people">${reasons ? '<dl>' + reasons + '</dl>' : r.extra.length ? '<p>延伸阅读</p>' + h(r.extra.join('、')) : ''}
    <button class="text-link" type="button" data-open-reading="${r.i}">${r.open ? '选择主张' : '查看理由'} →</button></div>
    </article>`;
  }
  let snapshot = [];
  function list() {
    const terms = fold(state.overviewQuery.trim()).split(/\s+/u);
    const visible = snapshot.filter(
      (r) =>
        (state.overviewFilter === 'all' || r[state.overviewFilter]) &&
        terms.every((t) => r.haystack.includes(t)),
    );
    return (
      `<p role="status" class="overview-total">显示 ${visible.length} / ${snapshot.length} 条线索</p>` +
      (visible.length
        ? visible.map(card).join('')
        : `<div class="blank-state"><p>没有符合筛选条件的线索。</p><button type="button" class="text-link" data-reset-overview>显示全部线索</button></div>`)
    );
  }
  function page() {
    snapshot = rows();
    if (state.overviewFilter !== 'all' && !snapshot.some((r) => r[state.overviewFilter]))
      state.overviewFilter = 'all';
    const chips = filters
      .map(([key, name]) => {
        const count = key === 'all' ? snapshot.length : snapshot.filter((r) => r[key]).length;
        return count
          ? `<button type="button" data-overview-filter="${key}" aria-pressed="${state.overviewFilter === key}">${name} ${count}</button>`
          : '';
      })
      .join('');
    return `<section class="overview" aria-label="全文总览">
    <div class="overview-tools"><div class="chips" role="group" aria-label="筛选线索">${chips}</div>
    <input type="search" id="overview-search" aria-label="在总览中搜索" placeholder="搜原句、哲学家、观点或书名" value="${h(state.overviewQuery)}"></div>
    <div class="overview-note"><p class="small-note">理由针对所列主张。质疑前提或推论不等于反对整句话。</p>
    <button type="button" class="text-link" data-download-report title="包含所有线索和相关原句">导出全文对读 ↓</button></div>
    <div id="overview-list">${list()}</div></section>`;
  }
  function exportReport() {
    const lines = [
      '哲思图谱 · 全文对读',
      state.report.hits.length + ' 条线索 · ' + state.report.facts.length + ' 项经验说法待核实',
      '以下是基于原文片段的哲学导读。各方理由针对选定的主张，质疑可能只针对前提或推论。请对照原文核实。',
    ];
    for (const r of rows()) {
      lines.push(
        '',
        number(r.i) + '　' + r.title + '　·　' + r.status,
        ...r.sources.map((s) => '原文　' + s),
        (r.paired ? '检验主张　' : '') + r.caption,
      );
      const lens = r.reading;
      if (lens.speaker)
        lines.push('立场辨析　' + [lens.speaker, lens.reply].filter(Boolean).join(' · '));
      if (lens.marker) lines.push('原句措辞　' + lens.marker + ' · ' + lens.tone);
      if (lens.note) lines.push('检验提示　' + lens.note);
      if (r.check) lines.push('这条线索含有待核实的经验说法。');
      for (const lane of r.lanes) {
        lines.push('【' + lane.label + '】');
        if (!lane.items.length) lines.push('暂未收录。');
        for (const item of lane.items) {
          lines.push(item.name + ' · ' + item.title, item.why);
          if (item.ref) lines.push('阅读线索　' + item.ref);
        }
      }
      if (r.extra.length) lines.push('相关阅读　' + r.extra.join('、'));
    }
    if (state.report.facts.length) {
      lines.push('', '待核实的说法');
      for (const s of state.report.facts) {
        const check = evidenceCheck(s);
        lines.push('', check.label, '原文　' + s, check.note);
      }
    }
    return lines.join('\n');
  }
  return {
    header,
    page,
    list,
    exportReport,
    clear() {
      snapshot = [];
    },
  };
}
